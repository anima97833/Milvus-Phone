/**
 * Milvus/image_gen_hub_engine.js (v1.0)
 * 多协议统一生图调度核心 + 角色外貌锚点 & 本地参考图库（零 Emoji，纯前端零强制后端）
 * 职责：
 *  1. 4 大生图协议统一抽象：
 *     - openai_compat : OpenAI / 硅基流动 / 智谱 CogView / 火山方舟 / NewAPI 等同步 /images/generations
 *     - novelai       : NovelAI V3 / V4 / V4.5 & 砂糖绘画等兼容中转（含 JSZip 纯前端自动解包 ZIP）
 *     - async_task    : 异步任务轮询协议（GPT Image 2 / MxAPI 提交任务 + 定时轮询 + AbortController）
 *     - builtin_free  : 内置免费源（Pollinations，支持可选 Key，受太疾驰按需点击生图开关联动）
 *  2. 平滑向下兼容 localStorage("image_generation_api_config")，老用户 Key 零丢失
 *  3. FNV-1a 配置签名绿灯 + 低成本连通检测 + 模型列表拉取 + 可选自定义反代前缀
 *  4. 角色级外貌锚点（CharImageAnchorStore）+ 本地参考图 IndexedDB（milvus_img_ref_idb，彻底绕过图床 CORS）
 *  5. 商业 API 失败严格抛出 ImageGenError 并记录诊断日志，绝不静默吞错回退到 402 源
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_IMAGE_GEN_HUB_LOADED__) return;
  global.__MILVUS_IMAGE_GEN_HUB_LOADED__ = true;

  const CONFIG_STORAGE_KEY = "image_generation_api_config";
  const CHAR_ANCHOR_STORAGE_KEY = "milvus_char_img_anchors_v1";
  const REF_IDB_NAME = "milvus_img_ref_idb";
  const REF_IDB_STORE = "refs";

  const DEFAULT_NAI_QUALITY_TAGS = "very aesthetic, masterpiece, high quality, absurdres";
  const DEFAULT_NAI_NEGATIVE_TAGS =
    "lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, watermark, signature";

  const PROTOCOLS = [
    { id: "openai_compat", label: "OpenAI 兼容", desc: "硅基流动 / 智谱 / OpenAI / NewAPI 等同步生图" },
    { id: "novelai", label: "NovelAI", desc: "NAI V3 / V4 / V4.5 及砂糖绘画等兼容中转（自动解包 ZIP）" },
    { id: "async_task", label: "异步任务", desc: "GPT Image 2 / MxAPI 等异步队列轮询与参考脸生图" },
    { id: "builtin_free", label: "内置免费", desc: "免商业 API 快速体验（支持填可选 Pollinations Key）" }
  ];

  const PROVIDER_PRESETS = {
    siliconflow: {
      key: "siliconflow",
      name: "硅基流动 (SiliconFlow)",
      protocol: "openai_compat",
      url: "https://api.siliconflow.cn/v1",
      defaultModel: "black-forest-labs/FLUX.1-schnell",
      size: "1024x1024"
    },
    zhipu: {
      key: "zhipu",
      name: "智谱清言 (CogView)",
      protocol: "openai_compat",
      url: "https://open.bigmodel.cn/api/paas/v4",
      defaultModel: "cogview-3-plus",
      size: "1024x1024"
    },
    openai: {
      key: "openai",
      name: "OpenAI / 通用中转",
      protocol: "openai_compat",
      url: "https://api.openai.com/v1",
      defaultModel: "dall-e-3",
      size: "1024x1024"
    },
    novelai_sugar: {
      key: "novelai_sugar",
      name: "NovelAI / 兼容中转",
      protocol: "novelai",
      url: "https://image.novelai.net",
      defaultModel: "nai-diffusion-4-5-full",
      size: "832x1216"
    },
    mxapi_gpt_image: {
      key: "mxapi_gpt_image",
      name: "GPT Image 2 (异步任务)",
      protocol: "async_task",
      url: "https://open.mxapi.org",
      defaultModel: "gpt-image-2",
      size: "1024x1536"
    },
    builtin_free: {
      key: "builtin_free",
      name: "内置免费 (Pollinations)",
      protocol: "builtin_free",
      url: "https://image.pollinations.ai",
      defaultModel: "flux",
      size: "768x1024"
    }
  };

  function diag() {
    return global.ImageGenDiagnostics || null;
  }

  function makeError(message, details) {
    const d = diag();
    if (d && typeof d.createError === "function") {
      return d.createError(message, details);
    }
    const err = new Error(message || "图片生成失败");
    Object.assign(err, details || {});
    return err;
  }

  async function readErrBody(res) {
    const d = diag();
    if (d && typeof d.readErrorResponse === "function") {
      return d.readErrorResponse(res);
    }
    try {
      return String(await res.text()).slice(0, 1000);
    } catch (e) {
      return "";
    }
  }

  // ==========================================
  // 1. 统一配置读写、迁移与 FNV-1a 绿灯签名
  // ==========================================
  function defaultConfig() {
    return {
      enabled: false,
      protocol: "builtin_free",
      provider: "siliconflow",
      url: "https://api.siliconflow.cn/v1",
      apiKey: "",
      model: "black-forest-labs/FLUX.1-schnell",
      size: "1024x1024",
      quality: "standard",
      timeout: 120,
      proxyPrefix: "",
      // NovelAI 专属参数
      naiWidth: 832,
      naiHeight: 1216,
      naiSteps: 28,
      naiScale: 5,
      naiSampler: "k_euler_ancestral",
      naiQualityToggle: true,
      // 异步任务专属参数
      asyncChannel: "default",
      asyncAspectRatio: "9:16",
      asyncResolution: "2K",
      // 内置免费可选 Key
      pollinationsApiKey: "",
      fetchedModels: [],
      verifiedAt: 0,
      verifiedSignature: ""
    };
  }

  function normalizeConfig(raw) {
    const base = defaultConfig();
    if (!raw || typeof raw !== "object") return base;
    const merged = { ...base, ...raw };

    // 平滑兼容老版配置（无 protocol 字段时自动推导）
    if (!raw.protocol) {
      const hasCommercial = Boolean(merged.enabled !== false && String(merged.apiKey || "").trim() && String(merged.url || "").trim());
      merged.protocol = hasCommercial ? "openai_compat" : "builtin_free";
    }
    if (merged.protocol === "builtin_free") {
      merged.enabled = false;
    } else if (raw.enabled === undefined) {
      merged.enabled = Boolean(String(merged.apiKey || "").trim() && String(merged.url || "").trim());
    }
    return merged;
  }

  function loadConfig() {
    try {
      if (!global.localStorage) return defaultConfig();
      const raw = global.localStorage.getItem(CONFIG_STORAGE_KEY);
      if (!raw) return defaultConfig();
      return normalizeConfig(JSON.parse(raw));
    } catch (e) {
      return defaultConfig();
    }
  }

  function saveConfig(next) {
    const normalized = normalizeConfig(next);
    try {
      if (global.localStorage) {
        global.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(normalized));
      }
    } catch (e) { }
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-image-config-changed", { detail: normalized }));
      }
    } catch (e) { }
    return normalized;
  }

  function computeConfigSignature(cfg) {
    const c = normalizeConfig(cfg);
    const input = [
      c.protocol,
      String(c.url || "").trim().replace(/\/+$/, ""),
      String(c.apiKey || "").trim(),
      String(c.model || "").trim(),
      String(c.proxyPrefix || "").trim().replace(/\/+$/, ""),
      String(c.asyncChannel || "")
    ].join("\u0000");
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  function isConfigVerified(cfg) {
    if (!cfg || !cfg.verifiedAt || !cfg.verifiedSignature) return false;
    return cfg.verifiedSignature === computeConfigSignature(cfg);
  }

  function hasConfiguredAIImageAPI(cfgOverride) {
    const c = cfgOverride ? normalizeConfig(cfgOverride) : loadConfig();
    if (c.protocol === "builtin_free" || c.enabled === false) return false;
    return Boolean(String(c.apiKey || "").trim() && String(c.url || "").trim());
  }

  // ==========================================
  // 2. 反代前缀与端点归一化
  // ==========================================
  function applyProxyPrefix(targetUrl, proxyPrefix) {
    const prefix = String(proxyPrefix || "").trim();
    if (!prefix) return targetUrl;
    if (prefix.includes("{url}")) {
      return prefix.replace("{url}", encodeURIComponent(targetUrl));
    }
    const cleanPrefix = prefix.replace(/\/+$/, "");
    if (cleanPrefix.endsWith("=") || cleanPrefix.includes("?")) {
      return `${cleanPrefix}${encodeURIComponent(targetUrl)}`;
    }
    return `${cleanPrefix}/${targetUrl}`;
  }

  function resolveOpenAICompatEndpoint(rawUrl, provider) {
    let endpoint = String(rawUrl || "").trim();
    if (!/^https?:\/\//i.test(endpoint)) endpoint = "https://" + endpoint;
    if (provider === "zhipu" || endpoint.includes("bigmodel.cn")) {
      if (!endpoint.includes("/images/generations")) {
        endpoint = endpoint.replace(/\/+$/, "");
        if (!endpoint.includes("/v4") && !endpoint.includes("api/paas")) endpoint += "/api/paas/v4";
        endpoint += "/images/generations";
      }
    } else if (!endpoint.includes("/images/generations")) {
      endpoint = endpoint.replace(/\/+$/, "");
      if (!endpoint.includes("/v1") && !endpoint.includes("/api")) endpoint += "/v1";
      endpoint += "/images/generations";
    }
    return endpoint;
  }

  function resolveNovelAIEndpoint(rawUrl) {
    let raw = String(rawUrl || "https://image.novelai.net").trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw;
    try {
      const u = new URL(raw);
      if (/\.loliyc\.com$/i.test(u.hostname) && /\/(?:api\/generate|generate)$/i.test(u.pathname)) {
        return `${u.origin}/novelai`;
      }
    } catch (e) { }
    if (/\/(?:ai\/generate-image|novelai)$/i.test(raw)) return raw;
    return `${raw.replace(/\/(?:ai\/generate-image|api\/generate|generate|novelai)$/i, "")}/ai/generate-image`;
  }

  function resolveAsyncTaskBase(rawUrl) {
    let raw = String(rawUrl || "https://open.mxapi.org").trim().replace(/\/+$/, "");
    if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw;
    return raw.replace(/\/api\/v[12](?:\/.*)?$/i, "");
  }

  // ==========================================
  // 3. 本地参考图 IndexedDB（绕过外链图床 CORS）
  // ==========================================
  let _refDbPromise = null;
  function openRefDB() {
    if (_refDbPromise) return _refDbPromise;
    _refDbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      const req = indexedDB.open(REF_IDB_NAME, 1);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(REF_IDB_STORE)) {
          db.createObjectStore(REF_IDB_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = (ev) => resolve(ev.target.result);
      req.onerror = (ev) => reject(ev.target.error || new Error("打开参考图库失败"));
    });
    return _refDbPromise;
  }

  async function saveLocalRefImage(charId, dataUrl) {
    const id = String(charId || "").trim();
    if (!id || !dataUrl) return false;
    const db = await openRefDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(REF_IDB_STORE, "readwrite");
      tx.objectStore(REF_IDB_STORE).put({ id, dataUrl: String(dataUrl), updatedAt: Date.now() });
      tx.oncomplete = () => resolve(true);
      tx.onerror = (e) => reject(e.target.error || new Error("保存参考图失败"));
    });
  }

  async function getLocalRefImage(charId) {
    const id = String(charId || "").trim();
    if (!id) return "";
    try {
      const db = await openRefDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(REF_IDB_STORE, "readonly");
        const req = tx.objectStore(REF_IDB_STORE).get(id);
        req.onsuccess = () => resolve((req.result && req.result.dataUrl) || "");
        req.onerror = () => resolve("");
      });
    } catch (e) {
      return "";
    }
  }

  async function deleteLocalRefImage(charId) {
    const id = String(charId || "").trim();
    if (!id) return;
    try {
      const db = await openRefDB();
      await new Promise((resolve) => {
        const tx = db.transaction(REF_IDB_STORE, "readwrite");
        tx.objectStore(REF_IDB_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) { }
  }

  // ==========================================
  // 4. 角色级外貌锚点与分层 Prompt 组装
  // ==========================================
  function readAllCharAnchors() {
    try {
      if (!global.localStorage) return {};
      const raw = global.localStorage.getItem(CHAR_ANCHOR_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function defaultCharAnchor() {
    return {
      enabled: false,
      allowProactive: true,
      appearanceAnchors: "",
      characterTags: "",
      userTags: "",
      styleTags: "",
      qualityTags: DEFAULT_NAI_QUALITY_TAGS,
      negativeTags: DEFAULT_NAI_NEGATIVE_TAGS,
      disableQualityTags: false,
      referenceImageUrl: "",
      hasLocalRef: false,
      referenceStrength: 0.6
    };
  }

  function getCharAnchor(charId) {
    const id = String(charId || "").trim();
    if (!id) return defaultCharAnchor();
    const all = readAllCharAnchors();
    return { ...defaultCharAnchor(), ...(all[id] || {}) };
  }

  function saveCharAnchor(charId, patch) {
    const id = String(charId || "").trim();
    if (!id) return defaultCharAnchor();
    const all = readAllCharAnchors();
    const next = { ...defaultCharAnchor(), ...(all[id] || {}), ...(patch || {}) };
    all[id] = next;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(CHAR_ANCHOR_STORAGE_KEY, JSON.stringify(all));
      }
    } catch (e) { }
    return next;
  }

  function splitTags(value) {
    return String(value || "")
      .replace(/&#x20;|&nbsp;/gi, " ")
      .split(/[，,\n]+/)
      .map((t) => t.trim())
      .filter(Boolean);
  }

  function isExplicitImageRequest(text) {
    const val = String(text || "").trim();
    if (!val) return false;
    return /(?:生图|(?:拍|发|来|给|传|生成|画).{0,8}(?:自拍|照片|相片|图片|张图|一张)|(?:想|要|让我|给我).{0,8}(?:看|看看).{0,8}(?:你|样子|照片|自拍)|看看.{0,6}(?:你|样子)|(?:自拍|照片|相片).{0,5}(?:给我|发我|看看)|show\s+me|send\s+(?:me\s+)?(?:a\s+)?(?:selfie|photo|picture))/i.test(val);
  }

  function buildCharacterPrompt(charId, scenePrompt, opts) {
    const o = opts || {};
    const protocol = o.protocol || loadConfig().protocol || "openai_compat";
    const anchor = o.anchorOverride || getCharAnchor(charId);
    const charName = String(o.charName || "the character").trim();
    const selfie = Boolean(o.selfie);
    const includeUser = Boolean(o.includeUser);
    const scene = String(scenePrompt || "").trim();

    if (protocol === "novelai") {
      const selfieTags = selfie ? "selfie, looking at viewer, solo, upper body, phone camera perspective" : "";
      const layers = [
        anchor.disableQualityTags ? "" : (anchor.qualityTags || DEFAULT_NAI_QUALITY_TAGS),
        anchor.styleTags || "",
        anchor.characterTags || anchor.appearanceAnchors || "",
        includeUser ? (anchor.userTags || "") : "",
        selfieTags,
        scene
      ];
      const seen = new Set();
      const out = [];
      for (const tag of layers.flatMap(splitTags)) {
        const key = tag.toLowerCase().replace(/\s+/g, " ");
        if (!seen.has(key)) {
          seen.add(key);
          out.push(tag);
        }
      }
      return {
        prompt: out.join(", "),
        negative: splitTags(anchor.negativeTags || DEFAULT_NAI_NEGATIVE_TAGS).join(", ")
      };
    }

    // OpenAI 兼容 / 异步任务 / 内置：结构化身份锁定自然语言 Prompt
    const idAnchors = String(anchor.appearanceAnchors || anchor.characterTags || "").trim();
    const styleLine = String(anchor.styleTags || "").trim();
    if (!idAnchors && !styleLine && !includeUser) {
      return { prompt: scene, negative: String(anchor.negativeTags || "").trim() };
    }
    const parts = [`Create one polished, natural-looking illustration of ${charName}.`];
    if (idAnchors) parts.push(`IDENTITY ANCHORS:\n${idAnchors}`);
    if (includeUser && anchor.userTags) parts.push(`COMPANION ANCHORS:\n${anchor.userTags}`);
    if (scene) parts.push(`SCENE REQUEST:\n${scene}`);
    if (selfie) parts.push("CAMERA: Natural handheld selfie composition, candid eye contact.");
    if (styleLine) parts.push(`VISUAL STYLE:\n${styleLine}`);
    parts.push("No captions, watermarks, UI overlays or split panels.");
    return {
      prompt: parts.join("\n\n"),
      negative: String(anchor.negativeTags || "").trim()
    };
  }

  // ==========================================
  // 5. 参考图解析（优先本地 IndexedDB，次选 URL 转 Base64）
  // ==========================================
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("读取图片数据失败"));
      reader.readAsDataURL(blob);
    });
  }

  function stripDataUrlPrefix(dataUrl) {
    return String(dataUrl || "").replace(/^data:image\/[^;]+;base64,/i, "").trim();
  }

  async function resolveReferenceBase64(charId, anchor, proxyPrefix) {
    // 1. 优先读取本地 IndexedDB 参考图（零 CORS 风险）
    if (anchor && anchor.hasLocalRef && charId) {
      const localData = await getLocalRefImage(charId);
      if (localData) return stripDataUrlPrefix(localData);
    }
    // 2. 次选外链 URL
    const url = String((anchor && anchor.referenceImageUrl) || "").trim();
    if (!url) return "";
    if (/^data:image\//i.test(url)) return stripDataUrlPrefix(url);
    if (!/^https?:\/\//i.test(url)) return "";

    const reqUrl = applyProxyPrefix(url, proxyPrefix);
    let res;
    try {
      res = await fetch(reqUrl);
    } catch (cause) {
      throw makeError("无法读取参考图（可能存在图床 CORS 跨域限制）", {
        provider: "参考图读取",
        stage: "读取参考图",
        endpoint: url,
        cause
      });
    }
    if (!res.ok) {
      throw makeError("读取参考图失败", {
        provider: "参考图读取",
        stage: "读取参考图",
        endpoint: url,
        status: res.status,
        statusText: res.statusText
      });
    }
    const blob = await res.blob();
    const dataUrl = await blobToDataUrl(blob);
    return stripDataUrlPrefix(dataUrl);
  }

  // ==========================================
  // 6. 四大协议执行器
  // ==========================================
  function extractImageFromJson(data) {
    if (!data || typeof data !== "object") return "";
    if (Array.isArray(data.data) && data.data.length > 0) {
      const first = data.data[0];
      if (typeof first === "string") return first.startsWith("http") || first.startsWith("data:") ? first : `data:image/png;base64,${first}`;
      if (first && first.url) return first.url;
      if (first && first.b64_json) return `data:image/png;base64,${first.b64_json}`;
    }
    if (Array.isArray(data.images) && data.images.length > 0) {
      const first = data.images[0];
      if (typeof first === "string") return first.startsWith("http") || first.startsWith("data:") ? first : `data:image/png;base64,${first}`;
      if (first && first.url) return first.url;
      if (first && first.b64_json) return `data:image/png;base64,${first.b64_json}`;
    }
    if (typeof data.url === "string" && data.url) return data.url;
    if (typeof data.image_url === "string" && data.image_url) return data.image_url;
    if (typeof data.image === "string" && data.image) {
      return data.image.startsWith("http") || data.image.startsWith("data:") ? data.image : `data:image/png;base64,${data.image}`;
    }
    if (typeof data.b64_json === "string" && data.b64_json) {
      return `data:image/png;base64,${data.b64_json}`;
    }
    return "";
  }

  async function generateOpenAICompat(cfg, prompt, opts) {
    const o = opts || {};
    const apiKey = String(cfg.apiKey || "").trim();
    if (!apiKey) throw makeError("生图 API Key 尚未配置", { provider: "OpenAI 兼容协议", stage: "参数校验" });

    const rawEndpoint = resolveOpenAICompatEndpoint(cfg.url, cfg.provider);
    const endpoint = applyProxyPrefix(rawEndpoint, cfg.proxyPrefix);
    const model = o.model || cfg.model || "black-forest-labs/FLUX.1-schnell";
    const size = o.size || cfg.size || "1024x1024";
    const payload = { model, prompt, size, n: 1 };
    if (cfg.provider === "openai" || String(model).toLowerCase().includes("dall-e")) {
      payload.quality = cfg.quality || "standard";
      payload.response_format = "url";
    }

    const controller = new AbortController();
    const timeoutMs = Math.max(15, Number(cfg.timeout) || 120) * 1000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    if (o.signal) {
      o.signal.addEventListener("abort", () => controller.abort(), { once: true });
    }

    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
    } catch (cause) {
      clearTimeout(timer);
      throw makeError("浏览器未能连接生图接口", {
        provider: "OpenAI 兼容协议",
        stage: "提交生图请求",
        endpoint: rawEndpoint,
        cause
      });
    }
    clearTimeout(timer);

    if (!response.ok) {
      throw makeError("生图接口返回错误", {
        provider: "OpenAI 兼容协议",
        stage: "提交生图请求",
        endpoint: rawEndpoint,
        status: response.status,
        statusText: response.statusText,
        responseBody: await readErrBody(response)
      });
    }

    const data = await response.json().catch((cause) => {
      throw makeError("接口返回内容不是有效 JSON", {
        provider: "OpenAI 兼容协议",
        stage: "解析响应",
        endpoint: rawEndpoint,
        cause
      });
    });
    const imageUrl = extractImageFromJson(data);
    if (!imageUrl) {
      throw makeError("接口已返回，但未解析出图片地址或 Base64", {
        provider: "OpenAI 兼容协议",
        stage: "解析响应",
        endpoint: rawEndpoint,
        responseBody: JSON.stringify(data, null, 2).slice(0, 2000)
      });
    }
    return imageUrl;
  }

  function buildNovelAIPayload(cfg, prompt, negative, referenceBase64List, seed) {
    const width = Math.max(64, Math.round((Number(cfg.naiWidth) || 832) / 64) * 64);
    const height = Math.max(64, Math.round((Number(cfg.naiHeight) || 1216) / 64) * 64);
    const steps = Math.min(50, Math.max(1, Number(cfg.naiSteps) || 28));
    const scale = Math.min(20, Math.max(1, Number(cfg.naiScale) || 5));
    const neg = String(negative || DEFAULT_NAI_NEGATIVE_TAGS).trim();
    const refs = Array.isArray(referenceBase64List) ? referenceBase64List.filter(Boolean) : [];
    const refStrength = Math.min(1, Math.max(0, Number(cfg.referenceStrength) || 0.6));

    return {
      input: prompt,
      model: cfg.model || "nai-diffusion-4-5-full",
      action: "generate",
      parameters: {
        params_version: 3,
        width,
        height,
        scale,
        sampler: cfg.naiSampler || "k_euler_ancestral",
        steps,
        n_samples: 1,
        seed: seed || Math.floor(Math.random() * 0xffffffff),
        negative_prompt: neg,
        ucPreset: 0,
        qualityToggle: cfg.naiQualityToggle !== false,
        dynamic_thresholding: false,
        controlnet_strength: 1,
        legacy: false,
        add_original_image: false,
        cfg_rescale: 0,
        noise_schedule: "karras",
        use_coords: false,
        characterPrompts: [],
        reference_image_multiple: refs,
        reference_information_extracted_multiple: refs.map(() => 1),
        reference_strength_multiple: refs.map(() => refStrength),
        deliberate_euler_ancestral_bug: false,
        prefer_brownian: true,
        v4_prompt: { caption: { base_caption: prompt, char_captions: [] }, use_coords: false, use_order: true },
        v4_negative_prompt: { caption: { base_caption: neg, char_captions: [] }, legacy_uc: false }
      }
    };
  }

  async function generateNovelAI(cfg, prompt, opts) {
    const o = opts || {};
    const apiKey = String(cfg.apiKey || "").trim();
    if (!apiKey) throw makeError("NovelAI API Key 尚未配置", { provider: "NovelAI 协议", stage: "参数校验" });

    const rawEndpoint = resolveNovelAIEndpoint(cfg.url);
    const endpoint = applyProxyPrefix(rawEndpoint, cfg.proxyPrefix);
    const refs = Array.isArray(o.referenceBase64List) ? o.referenceBase64List.filter(Boolean) : [];
    const payload = buildNovelAIPayload(
      { ...cfg, referenceStrength: o.referenceStrength },
      prompt,
      o.negative,
      refs
    );

    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/zip, application/json, image/*",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: o.signal
      });
    } catch (cause) {
      throw makeError("浏览器未能连接 NovelAI 生图接口", {
        provider: "NovelAI 协议",
        stage: "提交生图请求",
        endpoint: rawEndpoint,
        cause
      });
    }

    if (!response.ok) {
      throw makeError("NovelAI 生图请求失败", {
        provider: "NovelAI 协议",
        stage: "提交生图请求",
        endpoint: rawEndpoint,
        status: response.status,
        statusText: response.statusText,
        responseBody: await readErrBody(response)
      });
    }

    const ct = String(response.headers.get("content-type") || "").toLowerCase();
    if (ct.startsWith("image/")) {
      const blob = await response.blob();
      return await blobToDataUrl(blob);
    }
    if (ct.includes("json")) {
      const data = await response.json().catch(() => null);
      const img = extractImageFromJson(data);
      if (img) return img;
      throw makeError("NovelAI 接口返回 JSON 但未包含图片", {
        provider: "NovelAI 协议",
        stage: "解析图片响应",
        endpoint: rawEndpoint,
        responseBody: JSON.stringify(data, null, 2).slice(0, 2000)
      });
    }

    // 标准 NovelAI ZIP 响应纯前端解包
    if (!global.JSZip || typeof global.JSZip.loadAsync !== "function") {
      throw makeError("接口返回了 ZIP 图片包，但前端 JSZip 组件尚未加载", {
        provider: "NovelAI 协议",
        stage: "解压 ZIP 响应",
        endpoint: rawEndpoint
      });
    }
    const buf = await response.arrayBuffer();
    const archive = await global.JSZip.loadAsync(buf).catch((cause) => {
      throw makeError("NovelAI 返回的不是可识别的图片或 ZIP 压缩包", {
        provider: "NovelAI 协议",
        stage: "解压 ZIP 响应",
        endpoint: rawEndpoint,
        cause
      });
    });
    const entry = Object.values(archive.files).find((f) => !f.dir && /\.(?:png|jpe?g|webp)$/i.test(f.name));
    if (!entry) {
      throw makeError("NovelAI ZIP 压缩包内未找到图片文件", {
        provider: "NovelAI 协议",
        stage: "解压 ZIP 响应",
        endpoint: rawEndpoint
      });
    }
    const base64 = await entry.async("base64");
    const mime = /\.jpe?g$/i.test(entry.name) ? "image/jpeg" : /\.webp$/i.test(entry.name) ? "image/webp" : "image/png";
    return `data:${mime};base64,${base64}`;
  }

  async function generateAsyncTask(cfg, prompt, opts) {
    const o = opts || {};
    const apiKey = String(cfg.apiKey || "").trim();
    if (!apiKey) throw makeError("异步生图 API Key 尚未配置", { provider: "异步任务协议", stage: "参数校验" });

    const base = resolveAsyncTaskBase(cfg.url);
    const submitRaw = `${base}/api/v2/gpt-image-2`;
    const submitEndpoint = applyProxyPrefix(submitRaw, cfg.proxyPrefix);
    const refUrls = Array.isArray(o.referenceUrls) ? o.referenceUrls.filter((u) => /^https?:\/\//i.test(u)) : [];

    let response;
    try {
      response = await fetch(submitEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "X-Channel": cfg.asyncChannel || "default"
        },
        body: JSON.stringify({
          prompt,
          image_size: o.size || cfg.size || "1024x1536",
          aspect_ratio: cfg.asyncAspectRatio || "9:16",
          resolution: cfg.asyncResolution || "2K",
          quality: cfg.asyncChannel === "official" ? "medium" : "low",
          reference_images: refUrls
        }),
        signal: o.signal
      });
    } catch (cause) {
      throw makeError("浏览器未能连接异步生图接口", {
        provider: "异步任务协议",
        stage: "提交生图任务",
        endpoint: submitRaw,
        cause
      });
    }

    if (!response.ok) {
      throw makeError("提交异步生图任务失败", {
        provider: "异步任务协议",
        stage: "提交生图任务",
        endpoint: submitRaw,
        status: response.status,
        statusText: response.statusText,
        responseBody: await readErrBody(response)
      });
    }

    const submitted = await response.json().catch((cause) => {
      throw makeError("异步接口返回的任务数据不是有效 JSON", {
        provider: "异步任务协议",
        stage: "解析任务响应",
        endpoint: submitRaw,
        cause
      });
    });
    const taskId = submitted && submitted.data && submitted.data.task_id;
    if (!taskId) {
      throw makeError((submitted && submitted.message) || "接口未返回 task_id", {
        provider: "异步任务协议",
        stage: "解析任务响应",
        endpoint: submitRaw,
        responseBody: JSON.stringify(submitted, null, 2).slice(0, 2000)
      });
    }

    // 轮询任务结果（默认每 4s 轮询，最多 45 次 = 180s）
    const intervalMs = o.pollIntervalMs || 4000;
    const maxAttempts = o.pollMaxAttempts || 45;
    for (let i = 0; i < maxAttempts; i++) {
      if (o.signal && o.signal.aborted) {
        throw makeError("已取消异步生图轮询", { provider: "异步任务协议", stage: "轮询任务结果", endpoint: submitRaw });
      }
      if (i > 0) await new Promise((r) => setTimeout(r, intervalMs));

      const pollRaw = `${base}/api/v2/gpt-image/task?task_id=${encodeURIComponent(String(taskId))}`;
      const pollEndpoint = applyProxyPrefix(pollRaw, cfg.proxyPrefix);
      let pollRes;
      try {
        pollRes = await fetch(pollEndpoint, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: o.signal
        });
      } catch (cause) {
        throw makeError("查询异步生图任务失败", {
          provider: "异步任务协议",
          stage: "轮询任务结果",
          endpoint: pollRaw,
          cause
        });
      }
      if (!pollRes.ok) {
        throw makeError("查询异步生图任务返回错误", {
          provider: "异步任务协议",
          stage: "轮询任务结果",
          endpoint: pollRaw,
          status: pollRes.status,
          statusText: pollRes.statusText,
          responseBody: await readErrBody(pollRes)
        });
      }
      const data = await pollRes.json().catch(() => null);
      const task = data && data.data;
      const status = String((task && task.status) || "").toLowerCase();
      if (status === "completed" || status === "success" || status === "succeeded") {
        const imgUrl = task && task.result && task.result.images && task.result.images[0];
        if (!imgUrl) {
          throw makeError("任务已完成但响应中无图片地址", {
            provider: "异步任务协议",
            stage: "解析任务结果",
            endpoint: pollRaw,
            responseBody: JSON.stringify(data, null, 2).slice(0, 2000)
          });
        }
        return new URL(imgUrl, `${base}/`).toString();
      }
      if (status === "failed" || status === "error" || status === "cancelled" || status === "canceled") {
        throw makeError((task && (task.error_msg || task.error)) || (data && data.message) || "服务端生图任务失败", {
          provider: "异步任务协议",
          stage: "服务端生成图片",
          endpoint: pollRaw,
          responseBody: JSON.stringify(data, null, 2).slice(0, 2000)
        });
      }
    }

    throw makeError("异步生图等待超时，请先到服务商后台确认是否已出图再决定是否重试", {
      provider: "异步任务协议",
      stage: "轮询任务结果",
      endpoint: `${base}/api/v2/gpt-image/task`
    });
  }

  function generateBuiltinFree(cfg, prompt, opts) {
    const o = opts || {};
    const cleanPrompt = String(prompt || "ancient Chinese scenic courtyard, detailed illustration").trim();
    const seed = Math.floor(Math.random() * 1000000);
    const hasStylePrefix = /\b(masterpiece|illustration|photorealistic|anime|chinese style|chinese aesthetic)\b/i.test(cleanPrompt);
    const enriched = hasStylePrefix ? cleanPrompt : `ancient Chinese style illustration, detailed scene, ${cleanPrompt}`;
    const sizeStr = String(o.size || cfg.size || "768x1024");
    const m = sizeStr.match(/(\d+)\s*x\s*(\d+)/i);
    const w = m ? Number(m[1]) : 768;
    const h = m ? Number(m[2]) : 1024;
    const model = o.model || cfg.model || "flux";
    const key = String(cfg.pollinationsApiKey || "").trim();
    const keyParam = key ? `&key=${encodeURIComponent(key)}` : "";
    return `https://image.pollinations.ai/prompt/${encodeURIComponent(enriched)}?width=${w}&height=${h}&seed=${seed}&nologo=true&enhance=false&model=${encodeURIComponent(model)}${keyParam}`;
  }

  // ==========================================
  // 7. 连通性探测 & 模型列表拉取
  // ==========================================
  async function testConnection(cfgInput) {
    const cfg = normalizeConfig(cfgInput || loadConfig());
    if (cfg.protocol === "builtin_free") {
      return { ok: true, message: "内置免费模式已就绪（无需商业 Key）" };
    }
    const apiKey = String(cfg.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 API Key");

    if (cfg.protocol === "async_task") {
      const raw = `${resolveAsyncTaskBase(cfg.url)}/api/v2/points/balance`;
      const res = await fetch(applyProxyPrefix(raw, cfg.proxyPrefix), {
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (!res.ok) throw new Error(`连接失败（HTTP ${res.status}）`);
      const data = await res.json().catch(() => null);
      if (!data || (data.code !== 200 && !data.data)) {
        throw new Error((data && data.message) || "余额接口返回格式异常");
      }
      return { ok: true, message: "异步任务接口连通正常" };
    }

    if (cfg.protocol === "novelai") {
      const raw = resolveNovelAIEndpoint(cfg.url);
      let res;
      try {
        res = await fetch(applyProxyPrefix(raw, cfg.proxyPrefix), {
          method: "OPTIONS",
          headers: { Authorization: `Bearer ${apiKey}` }
        });
      } catch (err) {
        throw new Error("浏览器无法直连该 NovelAI 地址（可能为网络或 CORS 限制，可尝试填写可选反代前缀）");
      }
      if (res.status >= 500) throw new Error(`NovelAI 端点服务端异常（HTTP ${res.status}）`);
      return { ok: true, message: "NovelAI 端点可达（无扣费探测通过）" };
    }

    // openai_compat：探测 /models
    const models = await fetchModels(cfg);
    return { ok: true, message: `连接成功，已识别 ${models.length} 个模型`, models };
  }

  async function fetchModels(cfgInput) {
    const cfg = normalizeConfig(cfgInput || loadConfig());
    if (cfg.protocol === "builtin_free") return ["flux", "turbo"];
    const apiKey = String(cfg.apiKey || "").trim();
    let baseUrl = String(cfg.url || "").trim().replace(/\/+$/, "");
    if (!baseUrl) throw new Error("请先填写生图 API 地址");
    if (!/^https?:\/\//i.test(baseUrl)) baseUrl = "https://" + baseUrl;
    baseUrl = baseUrl.replace(/\/(?:images\/generations|chat\/completions|ai\/generate-image|novelai)\/?$/i, "");

    let modelsUrl = `${baseUrl}/v1/models`;
    if (baseUrl.includes("bigmodel.cn")) {
      modelsUrl = baseUrl.endsWith("/v4") ? `${baseUrl}/models` : `${baseUrl}/api/paas/v4/models`;
    } else if (baseUrl.endsWith("/v1")) {
      modelsUrl = `${baseUrl}/models`;
    }

    const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    let res;
    try {
      res = await fetch(applyProxyPrefix(modelsUrl, cfg.proxyPrefix), { method: "GET", headers });
    } catch (err) {
      throw new Error("拉取模型失败：网络连接异常或目标接口未开启 CORS");
    }
    if (res.status === 404 && modelsUrl.endsWith("/v1/models")) {
      try {
        const alt = await fetch(applyProxyPrefix(`${baseUrl}/models`, cfg.proxyPrefix), { method: "GET", headers });
        if (alt.ok) res = alt;
      } catch (e) { }
    }
    if (!res.ok) throw new Error(`拉取模型失败（HTTP ${res.status}）`);
    const data = await res.json().catch(() => null);
    const rawList = Array.isArray(data) ? data : (Array.isArray(data && data.data) ? data.data : (Array.isArray(data && data.models) ? data.models : []));
    const ids = rawList.map((item) => (typeof item === "string" ? item : (item && (item.id || item.name || item.model)))).filter(Boolean);
    const uniq = Array.from(new Set(ids.map((s) => String(s).trim()).filter(Boolean)));
    if (uniq.length === 0) throw new Error("接口返回的模型列表为空");

    const isImg = (id) => /flux|sd|stable-diffusion|dall-e|cogview|kolors|midjourney|image|wanx|nai-|diffusion|paint/i.test(id);
    return [...uniq.filter(isImg), ...uniq.filter((m) => !isImg(m))];
  }

  // ==========================================
  // 8. 统一生图调度入口（兼容全站 window.generateAIImage）
  // ==========================================
  async function generateImage(prompt, customOptions) {
    const o = customOptions || {};
    const cfg = o.configOverride ? normalizeConfig(o.configOverride) : loadConfig();
    const startedAt = Date.now();

    // 兼容 MCP 预生成结果透传
    if (global.__lastMcpGeneratedImage && global.__lastMcpGeneratedImage.imageUrl) {
      const mcpUrl = global.__lastMcpGeneratedImage.imageUrl;
      global.__lastMcpGeneratedImage = null;
      return mcpUrl;
    }

    // 若传入了角色上下文且开启了角色锚点，自动拼装分层 Prompt
    const charId = o.charId || (o.charData && o.charData.id) || "";
    const charName = o.charName || (o.charData && o.charData.name) || "";
    const anchor = charId ? getCharAnchor(charId) : null;
    let finalPrompt = String(prompt || "").trim();
    let negative = o.negative || "";

    if (anchor && (anchor.enabled || o.forceCharAnchor)) {
      const built = buildCharacterPrompt(charId, finalPrompt, {
        protocol: cfg.protocol,
        anchorOverride: anchor,
        charName,
        selfie: Boolean(o.selfie),
        includeUser: Boolean(o.includeUser)
      });
      finalPrompt = built.prompt;
      negative = built.negative || negative;
    }

    const useBuiltin =
      cfg.protocol === "builtin_free" ||
      (!o.ignoreDisabled && cfg.enabled === false) ||
      (!String(cfg.apiKey || "").trim() && cfg.protocol !== "builtin_free" && !o.strictCommercial);

    const providerLabel = useBuiltin
      ? "内置免费生图"
      : (PROTOCOLS.find((p) => p.id === cfg.protocol) || { label: cfg.protocol }).label;

    const logCtx = {
      feature: o.feature || (charName ? `传讯生图 · ${charName}` : "通用生图"),
      provider: providerLabel,
      model: o.model || cfg.model,
      endpoint: cfg.url
    };

    try {
      let resultUrl = "";
      if (useBuiltin) {
        resultUrl = generateBuiltinFree(cfg, finalPrompt, o);
      } else if (cfg.protocol === "novelai") {
        let refs = [];
        if (anchor && (anchor.hasLocalRef || anchor.referenceImageUrl)) {
          const b64 = await resolveReferenceBase64(charId, anchor, cfg.proxyPrefix);
          if (b64) refs = [b64];
        }
        resultUrl = await generateNovelAI(cfg, finalPrompt, {
          ...o,
          negative,
          referenceBase64List: refs,
          referenceStrength: anchor ? anchor.referenceStrength : 0.6
        });
      } else if (cfg.protocol === "async_task") {
        const refUrls = anchor && anchor.referenceImageUrl ? [anchor.referenceImageUrl] : [];
        resultUrl = await generateAsyncTask(cfg, finalPrompt, { ...o, referenceUrls: refUrls });
      } else {
        resultUrl = await generateOpenAICompat(cfg, finalPrompt, o);
      }

      if (diag() && !o.skipLog) diag().recordSuccess(logCtx, startedAt);
      return resultUrl;
    } catch (err) {
      if (diag() && !o.skipLog) diag().recordFailure(err, logCtx, startedAt);
      throw err;
    }
  }

  async function generateForCharacter(charData, directive, customOptions) {
    const d = typeof directive === "string" ? { prompt: directive } : (directive || {});
    return generateImage(d.prompt || "", {
      ...(customOptions || {}),
      charData,
      charId: charData && charData.id,
      charName: charData && charData.name,
      selfie: Boolean(d.selfie),
      includeUser: Boolean(d.includeUser),
      forceCharAnchor: true
    });
  }

  const api = {
    version: "1.0.0",
    PROTOCOLS,
    PROVIDER_PRESETS,
    DEFAULT_NAI_QUALITY_TAGS,
    DEFAULT_NAI_NEGATIVE_TAGS,
    defaultConfig,
    normalizeConfig,
    loadConfig,
    saveConfig,
    computeConfigSignature,
    isConfigVerified,
    hasConfiguredAIImageAPI,
    applyProxyPrefix,
    resolveOpenAICompatEndpoint,
    resolveNovelAIEndpoint,
    resolveAsyncTaskBase,
    saveLocalRefImage,
    getLocalRefImage,
    deleteLocalRefImage,
    getCharAnchor,
    saveCharAnchor,
    isExplicitImageRequest,
    buildCharacterPrompt,
    buildNovelAIPayload,
    extractImageFromJson,
    testConnection,
    fetchModels,
    generateImage,
    generateForCharacter
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.ImageGenHub = api;
  }
})(typeof window !== "undefined" ? window : globalThis);

