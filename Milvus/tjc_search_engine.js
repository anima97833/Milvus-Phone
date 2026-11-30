/**
 * Milvus/tjc_search_engine.js
 * 太疾驰商城 ·「AI 关键词搜货 × 猜您喜欢」独立模块化引擎（Phase 1）
 *
 * 职责：
 * 1. 关键词搜索调用 AI 生成 4~6 个高度契合的同类东汉商品，自动融合世界书设定
 * 2. 竞态请求保护（Sequence Token）+ 多层容错 JSON 解析 + 失败静默重试 1 次
 * 3. 严格字段与价格归一化（兼容 parsePriceAndUnit / 结算 / 钱包 / 代付 / 评价 / 背包 / 同游）
 * 4. 渐进式生图桥接（window.generateTjcImagesProgressive）+ 简约古风矢量 SVG 兜底
 * 5. 搜索结果缓存（tjcStore）、「换一批」避重刷新、最近 8 条搜索历史胶囊与同游上下文桥接
 */
(function (global) {
  "use strict";

  var HISTORY_LS_KEY = "tjc_search_history_v1";
  var LATEST_CACHE_KEY = "search_recommend_latest";
  var FOOD_HISTORY_LS_KEY = "tjc_food_search_history_v1";
  var FOOD_LATEST_CACHE_KEY = "food_search_latest";
  var HOT_FOOD_KEYWORDS = ["炙羊排", "胡饼", "冰酪", "汤饼", "桂花糕", "炙肉"];
  var CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  var MAX_HISTORY = 8;

  var BG_PALETTE = ["#FBEBC9", "#D0EBEB", "#FADBD8", "#D5F5E3", "#E8DAEF", "#F3E5D8"];
  var TITLE_PALETTE = ["#7A5230", "#3B6570", "#8B4246", "#3D6B54", "#664A7A", "#6E543E"];

  var DEFAULT_RECOMMEND_PRODUCTS = [
    {
      id: "rec_1",
      shopName: "丝人心作",
      productName: "《龙女三审负心王》",
      price: "170金",
      reviewsCount: "1w+",
      intro: "丝人心作的最新力作，不容错过。",
      bgColor: "#FBEBC9",
      iconColor: "#7A5230",
      variants: [
        { name: "精装版", price: "170金" },
        { name: "平装版", price: "100金" }
      ]
    },
    {
      id: "rec_2",
      shopName: "华佗养生堂",
      productName: "五禽戏教学简牌",
      price: "80钱",
      reviewsCount: "999+",
      intro: "强身健体，延年益寿。",
      bgColor: "#D0EBEB",
      iconColor: "#3B6570",
      variants: [
        { name: "初级版", price: "80钱" },
        { name: "高级版", price: "200钱" }
      ]
    }
  ];

  var _activeSeq = 0;
  var _activeFoodSeq = 0;

  // ==================== 1. 中文/范围价格强归一化 ====================

  function chineseToNumber(str) {
    if (!str) return NaN;
    var map = { "零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
    var unitMap = { "十": 10, "百": 100, "千": 1000, "万": 10000 };
    var total = 0;
    var current = 0;
    var matchedAny = false;
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (map[ch] !== undefined) {
        current = map[ch];
        matchedAny = true;
      } else if (unitMap[ch] !== undefined) {
        var u = unitMap[ch];
        if (current === 0 && u === 10) current = 1;
        total += current * u;
        current = 0;
        matchedAny = true;
      }
    }
    total += current;
    return matchedAny && total > 0 ? total : NaN;
  }

  function normalizePrice(raw, fallbackAmount, fallbackUnit) {
    var fbNum = Math.max(1, Number(fallbackAmount) || 50);
    var fbUnit = fallbackUnit || "钱";
    if (raw === undefined || raw === null) return fbNum + fbUnit;
    var s = String(raw).trim();
    if (!s) return fbNum + fbUnit;

    // 提取货币单位
    var unitMatch = s.match(/(五铢钱|文钱|贯|金|银|两|钱|匹布|斛米)/);
    var unit = unitMatch ? unitMatch[1] : fbUnit;
    if (unit === "五铢钱" || unit === "文钱") unit = "钱";

    // 优先提取阿拉伯数字（含范围价如 30-50钱 -> 取 30）
    var numMatch = s.match(/(\d+(?:\.\d+)?)/);
    if (numMatch) {
      var n = Math.max(1, Math.round(parseFloat(numMatch[1])));
      if (Number.isFinite(n) && n > 0) return n + unit;
    }

    // 尝试解析中文数字（如 五十钱、二百钱、两金）
    var cnMatch = s.match(/[零〇一二两三四五六七八九十百千万]+/);
    if (cnMatch) {
      var cnNum = chineseToNumber(cnMatch[0]);
      if (Number.isFinite(cnNum) && cnNum > 0) return cnNum + unit;
    }

    return fbNum + unit;
  }

  function extractBasePriceParts(priceStr) {
    var m = String(priceStr || "50钱").match(/(\d+)([^\d]*)/);
    return {
      amount: m ? Math.max(1, parseInt(m[1], 10)) : 50,
      unit: (m && m[2] && m[2].trim()) || "钱"
    };
  }

  // ==================== 2. 多层容错 JSON 数组解析器 ====================

  function tryParseJson(text) {
    try {
      return JSON.parse(text);
    } catch (_) {
      return null;
    }
  }

  function unwrapArray(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === "object") {
      var keys = ["products", "items", "list", "data", "goods", "results"];
      for (var i = 0; i < keys.length; i++) {
        if (Array.isArray(parsed[keys[i]])) return parsed[keys[i]];
      }
    }
    return null;
  }

  function parseProductsArraySafe(reply) {
    if (!reply || typeof reply !== "string") return null;
    var cleaned = reply
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "")
      .replace(/[\u201C\u201D]/g, "\"")
      .trim();

    // 1. 优先复用全局解析器
    if (typeof global.safeParseJSONArray === "function") {
      try {
        var r0 = global.safeParseJSONArray(cleaned);
        if (Array.isArray(r0) && r0.length > 0) return r0;
      } catch (_) {}
    }

    // 2. 直接解析（含对象包装解包）
    var direct = unwrapArray(tryParseJson(cleaned));
    if (direct && direct.length > 0) return direct;

    // 3. 截取最外层 [...] 并修复尾逗号
    var firstBracket = cleaned.indexOf("[");
    var lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      var sub = cleaned.slice(firstBracket, lastBracket + 1).replace(/,\s*([}\]])/g, "$1");
      var arr = unwrapArray(tryParseJson(sub));
      if (arr && arr.length > 0) return arr;
    }

    // 4. 截断抢救：若模型输出半截未闭合，截取到最后一个完整 "}" 后强行闭合 "]"
    if (firstBracket !== -1) {
      var sliceFrom = cleaned.slice(firstBracket);
      var lastBrace = sliceFrom.lastIndexOf("}");
      if (lastBrace > 0) {
        var salvaged = sliceFrom.slice(0, lastBrace + 1).replace(/,\s*$/g, "") + "]";
        salvaged = salvaged.replace(/,\s*([}\]])/g, "$1");
        var arr2 = unwrapArray(tryParseJson(salvaged));
        if (arr2 && arr2.length > 0) return arr2;
      }
    }

    return null;
  }

  // ==================== 3. 商品结构强归一化（100% 对齐常规商品） ====================

  function buildFallbackSvgThumb(item) {
    var title = String(item.productName || "东汉好物").slice(0, 8)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    var shop = String(item.shopName || "太疾驰严选").slice(0, 10)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    var bg = item.bgColor || "#FBEBC9";
    var accent = item.iconColor || "#7A5230";
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240" viewBox="0 0 360 240">' +
      '<rect width="360" height="240" fill="' + bg + '"/>' +
      '<rect x="14" y="14" width="332" height="212" rx="14" fill="none" stroke="' + accent + '" stroke-opacity="0.28" stroke-width="1.5" stroke-dasharray="6 4"/>' +
      '<circle cx="180" cy="96" r="40" fill="#ffffff" fill-opacity="0.52" stroke="' + accent + '" stroke-opacity="0.35" stroke-width="1.5"/>' +
      '<path d="M164 108 L180 74 L196 108 Z M172 96 H188" fill="none" stroke="' + accent + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<text x="180" y="166" text-anchor="middle" font-family="serif" font-size="18" font-weight="bold" fill="' + accent + '">' + title + '</text>' +
      '<text x="180" y="192" text-anchor="middle" font-family="serif" font-size="12" fill="' + accent + '" fill-opacity="0.72">' + shop + '</text>' +
      '</svg>';
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function normalizeSearchProduct(raw, idx, keyword) {
    var item = raw && typeof raw === "object" ? raw : {};
    var safeKw = String(keyword || "东汉好物").trim();
    var basePrice = normalizePrice(item.price, 40 + idx * 25, "钱");
    var parts = extractBasePriceParts(basePrice);

    var rawVariants = Array.isArray(item.variants) ? item.variants : [];
    var variants = rawVariants
      .filter(function (v) { return v && (v.name || v.price); })
      .slice(0, 4)
      .map(function (v, vi) {
        return {
          name: String(v.name || (vi === 0 ? "标准款" : "精装款")).trim().slice(0, 20),
          price: normalizePrice(v.price, Math.round(parts.amount * (1 + vi * 0.6)), parts.unit)
        };
      });

    if (variants.length < 2) {
      variants = [
        { name: "素雅实用款", price: basePrice },
        { name: "匠心精装款", price: Math.max(parts.amount + 20, Math.round(parts.amount * 1.8)) + parts.unit }
      ];
    }

    var bgColor = BG_PALETTE[idx % BG_PALETTE.length];
    var iconColor = TITLE_PALETTE[idx % TITLE_PALETTE.length];
    var productName = String(item.productName || item.name || (safeKw + " · 严选款")).trim().slice(0, 26);
    var shopName = String(item.shopName || item.shop || "太疾驰严选商坊").trim().slice(0, 18);
    var intro = String(item.intro || item.description || ("契合「" + safeKw + "」的东汉人气好物，掌柜实拍严选，童叟无欺。")).trim().slice(0, 120);
    var reviewsCount = String(item.reviewsCount || (idx === 0 ? "1w+" : (idx % 2 === 0 ? "999+" : "500+"))).trim().slice(0, 10);
    var imagePrompt = String(item.imagePrompt || "").trim();
    if (!imagePrompt || /[\u4e00-\u9fa5]/.test(imagePrompt)) {
      imagePrompt = "Traditional Han dynasty artisan craft commodity product photography on warm wooden tray, soft studio lighting, exquisite details, no text, no watermark";
    }

    var normalized = {
      id: "tjc_search_" + Date.now() + "_" + idx + "_" + Math.random().toString(36).slice(2, 5),
      shopName: shopName,
      productName: productName,
      price: variants[0].price,
      reviewsCount: reviewsCount,
      intro: intro,
      imagePrompt: imagePrompt,
      image: typeof item.image === "string" && item.image ? item.image : "",
      bgColor: bgColor,
      iconColor: iconColor,
      searchKeyword: safeKw,
      category: "搜索",
      variants: variants
    };

    return normalized;
  }

  // ==================== 4. 搜索历史与缓存管理 ====================

  function getSearchHistory() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(HISTORY_LS_KEY);
      var arr = JSON.parse(raw || "[]");
      return Array.isArray(arr) ? arr.filter(Boolean).slice(0, MAX_HISTORY) : [];
    } catch (_) {
      return [];
    }
  }

  function recordSearchHistory(keyword) {
    var kw = String(keyword || "").trim().slice(0, 30);
    if (!kw) return getSearchHistory();
    var list = getSearchHistory().filter(function (x) { return x !== kw; });
    list.unshift(kw);
    list = list.slice(0, MAX_HISTORY);
    try {
      if (global.localStorage) global.localStorage.setItem(HISTORY_LS_KEY, JSON.stringify(list));
    } catch (_) {}
    return list;
  }

  function clearSearchHistory() {
    try {
      if (global.localStorage) global.localStorage.removeItem(HISTORY_LS_KEY);
    } catch (_) {}
    return [];
  }

  function getKeywordCacheKey(keyword) {
    return "search_kw_" + String(keyword || "").trim().toLowerCase();
  }

  async function saveLastSearch(keyword, items) {
    if (!global.tjcStore || typeof global.tjcStore.set !== "function") return;
    var payload = {
      keyword: String(keyword || "").trim(),
      items: Array.isArray(items) ? items : [],
      savedAt: Date.now()
    };
    try {
      await global.tjcStore.set(LATEST_CACHE_KEY, payload);
      if (payload.keyword && payload.items.length > 0) {
        await global.tjcStore.set(getKeywordCacheKey(payload.keyword), payload);
      }
    } catch (_) {}
  }

  async function loadLastSearch() {
    if (!global.tjcStore || typeof global.tjcStore.get !== "function") return null;
    try {
      var rec = await global.tjcStore.get(LATEST_CACHE_KEY);
      if (rec && Array.isArray(rec.items) && rec.items.length > 0) {
        return rec;
      }
    } catch (_) {}
    return null;
  }

  async function clearLastSearch() {
    if (!global.tjcStore || typeof global.tjcStore.set !== "function") return;
    try {
      await global.tjcStore.set(LATEST_CACHE_KEY, null);
    } catch (_) {}
  }

  async function loadKeywordCache(keyword) {
    if (!global.tjcStore || typeof global.tjcStore.get !== "function") return null;
    try {
      var rec = await global.tjcStore.get(getKeywordCacheKey(keyword));
      if (rec && Array.isArray(rec.items) && rec.items.length > 0) {
        if (Date.now() - (Number(rec.savedAt) || 0) < CACHE_TTL_MS) {
          return rec.items;
        }
      }
    } catch (_) {}
    return null;
  }

  // ==================== 5. 核心 AI 搜索生成入口 ====================

  function buildSearchPrompts(keyword, worldContext, excludeNames, strictMode) {
    var sysPrompt = strictMode
      ? "你是太疾驰商城商品数据引擎。请仅输出严格合法的纯 JSON 数组（以 [ 开头，] 结尾），禁止任何 Markdown 代码块、注释或额外解释文字。"
      : "你是一个深谙东汉历史又充满现代电商网感与幽默感的太疾驰商城商品搜索引擎。";

    var avoidBlock = Array.isArray(excludeNames) && excludeNames.length > 0
      ? "\n【避重提示】以下商品刚刚已展示，请勿重复，生成全新的一批同类商品：" + excludeNames.slice(0, 8).join("、") + "\n"
      : "";

    var userPrompt =
      "【世界设定】\n" + (worldContext || "无特定背景设定") + "\n\n" +
      "【用户搜索关键词】：" + keyword + "\n" +
      avoidBlock + "\n" +
      "【任务】\n" +
      "请严格围绕用户的搜索关键词「" + keyword + "」，生成 4 到 6 个高度契合的同类东汉电商商品数据（覆盖平价实用、匠心精品、趣味整活等不同层次）。\n" +
      "要求：\n" +
      "1. 所有商品必须与关键词「" + keyword + "」直接高度相关，符合东汉历史物产或世界设定允许的合理延展。\n" +
      "2. 店名与简介兼具古风韵味与现代网感/谐音梗。\n" +
      "3. 价格与款式价格必须使用「阿拉伯数字 + 东汉货币单位」（例如 \"48钱\"、\"160钱\"、\"12金\"、\"2两\"），严禁出现纯中文数字或「面议」。\n" +
      "4. 每个商品必须包含 2-3 个不同规格款式（variants），含 name 与 price。\n" +
      "5. 每个商品必须包含 reviewsCount（如 \"1w+\"、\"999+\"、\"600+\"）以及纯英文商品静物视觉描述 imagePrompt（15-35 英文词，柔光静物摆拍，严禁文字与人物）。\n" +
      "6. 仅输出纯 JSON 数组，以 [ 开头、] 结尾，不要包含 ```json 标记。\n\n" +
      "返回示例：\n" +
      "[\n" +
      "  {\n" +
      "    \"shopName\": \"洛阳巧匠直营坊\",\n" +
      "    \"productName\": \"青玉兰花步摇发簪\",\n" +
      "    \"price\": \"88钱\",\n" +
      "    \"reviewsCount\": \"2k+\",\n" +
      "    \"intro\": \"戴上步步生莲，掌柜含泪让利，绣衣楼同款工艺！\",\n" +
      "    \"imagePrompt\": \"Exquisite Han dynasty celadon jade hairpin with delicate magnolia blossom carving on silk cloth, soft warm studio product photography, no text\",\n" +
      "    \"variants\": [\n" +
      "      { \"name\": \"素雅青玉款\", \"price\": \"88钱\" },\n" +
      "      { \"name\": \"鎏金镶珠礼盒装\", \"price\": \"220钱\" }\n" +
      "    ]\n" +
      "  }\n" +
      "]";

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  function invokeLLMOnce(sysPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("NO_API"));
        return;
      }
      try {
        global.sendToLLM(
          [
            { role: "system", content: sysPrompt },
            { role: "user", content: userPrompt }
          ],
          null,
          function (reply) { resolve(reply); },
          function (err) { reject(err || new Error("LLM_ERROR")); }
        );
      } catch (e) {
        reject(e);
      }
    });
  }

  /**
   * 执行关键词搜货：
   * @param {string} rawKeyword
   * @param {object} options { forceRefresh, excludeNames, onUpdate(list, meta), onDone(list, meta), onError(msg) }
   */
  async function searchProducts(rawKeyword, options) {
    var opts = options || {};
    var keyword = String(rawKeyword || "").trim().slice(0, 30);
    if (!keyword) {
      if (typeof opts.onError === "function") opts.onError("请输入想搜寻的东汉好物关键词");
      return null;
    }

    var mySeq = ++_activeSeq;
    recordSearchHistory(keyword);

    // 1. 非强制刷新时，优先命中 24h 本地关键词缓存（毫秒直出，省 API）
    if (!opts.forceRefresh) {
      var cached = await loadKeywordCache(keyword);
      if (mySeq !== _activeSeq) return null;
      if (cached && cached.length > 0) {
        await saveLastSearch(keyword, cached);
        if (typeof opts.onUpdate === "function") opts.onUpdate(cached, { keyword: keyword, fromCache: true });
        if (typeof opts.onDone === "function") opts.onDone(cached, { keyword: keyword, fromCache: true });
        return cached;
      }
    }

    if (typeof global.sendToLLM !== "function") {
      if (typeof opts.onError === "function") opts.onError("尚未配置 AI 接口，请先前往「设置 → API 配置」后重试");
      return null;
    }

    var worldContext = "无特定背景设定";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldContext = (await global.getWorldBookContext()) || worldContext;
      }
    } catch (_) {}
    if (mySeq !== _activeSeq) return null;

    var parsedArr = null;
    var lastErr = null;

    // 2. 最多尝试 2 次（第 2 次启用严格纯 JSON 系统提示静默重试）
    for (var attempt = 0; attempt < 2; attempt++) {
      var prompts = buildSearchPrompts(keyword, worldContext, opts.excludeNames, attempt === 1);
      try {
        var reply = await invokeLLMOnce(prompts.sysPrompt, prompts.userPrompt);
        if (mySeq !== _activeSeq) return null;
        parsedArr = parseProductsArraySafe(reply);
        if (Array.isArray(parsedArr) && parsedArr.length > 0) break;
      } catch (err) {
        if (mySeq !== _activeSeq) return null;
        lastErr = err;
        if (err && err.message === "NO_API") break;
      }
    }

    if (mySeq !== _activeSeq) return null;

    if (!Array.isArray(parsedArr) || parsedArr.length === 0) {
      var errMsg = lastErr && lastErr.message === "NO_API"
        ? "未检测到可用 API 接口，请先在设置中配置"
        : "飞鹰搜货未能解析返回结果，请稍后重试或换个关键词";
      if (typeof opts.onError === "function") opts.onError(errMsg);
      return null;
    }

    // 严格保留 4~6 件商品
    var normalized = parsedArr.slice(0, 6).map(function (item, idx) {
      return normalizeSearchProduct(item, idx, keyword);
    });

    // 先把文本与基础卡片立即上屏，不阻塞用户浏览与下单
    await saveLastSearch(keyword, normalized);
    if (mySeq !== _activeSeq) return null;
    if (typeof opts.onUpdate === "function") opts.onUpdate(normalized, { keyword: keyword, fromCache: false });
    if (typeof opts.onDone === "function") opts.onDone(normalized, { keyword: keyword, fromCache: false });

    // 3. 后台渐进式生图（若已配置生图 API，则静默逐张补图并实时刷新卡片与缓存）
    if (typeof global.generateTjcImagesProgressive === "function") {
      try {
        global.generateTjcImagesProgressive(
          normalized,
          "搜索",
          getKeywordCacheKey(keyword),
          function (updatedList) {
            if (mySeq !== _activeSeq || !Array.isArray(updatedList)) return;
            var merged = updatedList.map(function (it, i) {
              return {
                ...normalized[i],
                ...it,
                id: (normalized[i] && normalized[i].id) || it.id,
                bgColor: (normalized[i] && normalized[i].bgColor) || BG_PALETTE[i % BG_PALETTE.length],
                iconColor: (normalized[i] && normalized[i].iconColor) || TITLE_PALETTE[i % TITLE_PALETTE.length],
                searchKeyword: keyword
              };
            });
            saveLastSearch(keyword, merged);
            if (typeof opts.onUpdate === "function") opts.onUpdate(merged, { keyword: keyword, imageProgress: true });
          },
          { w: 512, h: 512 }
        );
      } catch (_) {}
    }

    return normalized;
  }

  // ==================== 6. 同游伴侣上下文 & 轻量历史胶囊渲染 ====================

  function buildCoShopContext(activeKeyword, recommendProducts) {
    if (!activeKeyword || !Array.isArray(recommendProducts) || recommendProducts.length === 0) {
      return "";
    }
    var summary = recommendProducts
      .slice(0, 6)
      .map(function (p) { return "店名:" + p.shopName + ",商品:" + p.productName + ",价格:" + p.price; })
      .join("；");
    return "用户刚刚在太疾驰搜索了【" + activeKeyword + "】，猜您喜欢中呈现了以下同类商品：" + summary;
  }

  function renderHistoryBar(props) {
    var React = global.React;
    if (!React || !props) return null;
    var h = React.createElement;
    var history = Array.isArray(props.history) ? props.history : [];
    if (history.length === 0) return null;

    return h("div", {
      style: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        marginTop: "8px",
        overflowX: "auto",
        paddingBottom: "2px"
      },
      className: "no-scrollbar"
    }, [
      h("span", {
        key: "lbl",
        style: { fontSize: "11px", color: "#6E5A5A", flexShrink: 0, fontWeight: "600" }
      }, "常搜"),
      history.map(function (kw) {
        return h("button", {
          key: kw,
          type: "button",
          disabled: Boolean(props.isSearching),
          onClick: function () { if (props.onSelect) props.onSelect(kw); },
          style: {
            flexShrink: 0,
            padding: "2px 9px",
            borderRadius: "999px",
            border: "1px solid rgba(26,26,26,0.18)",
            background: "rgba(255,255,255,0.78)",
            color: "#3A2F2F",
            fontSize: "11px",
            cursor: "pointer"
          }
        }, kw);
      }),
      h("button", {
        key: "clr",
        type: "button",
        onClick: function () { if (props.onClear) props.onClear(); },
        style: {
          flexShrink: 0,
          marginLeft: "auto",
          padding: "2px 6px",
          border: "none",
          background: "transparent",
          color: "#8C7676",
          fontSize: "11px",
          cursor: "pointer"
        }
      }, "清空")
    ]);
  }

  // ==================== 7. 餐饮 AI 搜食域（4~6 家餐食外卖商家，与常规餐饮 100% 同等待遇） ====================

  function getFoodSearchHistory() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(FOOD_HISTORY_LS_KEY);
      var arr = JSON.parse(raw || "[]");
      return Array.isArray(arr) ? arr.filter(Boolean).slice(0, MAX_HISTORY) : [];
    } catch (_) {
      return [];
    }
  }

  function recordFoodSearchHistory(keyword) {
    var kw = String(keyword || "").trim().slice(0, 30);
    if (!kw) return getFoodSearchHistory();
    var list = getFoodSearchHistory().filter(function (x) { return x !== kw; });
    list.unshift(kw);
    list = list.slice(0, MAX_HISTORY);
    try {
      if (global.localStorage) global.localStorage.setItem(FOOD_HISTORY_LS_KEY, JSON.stringify(list));
    } catch (_) {}
    return list;
  }

  function clearFoodSearchHistory() {
    try {
      if (global.localStorage) global.localStorage.removeItem(FOOD_HISTORY_LS_KEY);
    } catch (_) {}
    return [];
  }

  function getFoodKeywordCacheKey(keyword) {
    return "food_search_kw_" + String(keyword || "").trim().toLowerCase();
  }

  async function saveLastFoodSearch(keyword, items) {
    if (!global.tjcStore || typeof global.tjcStore.set !== "function") return;
    var payload = {
      keyword: String(keyword || "").trim(),
      items: Array.isArray(items) ? items : [],
      savedAt: Date.now()
    };
    try {
      await global.tjcStore.set(FOOD_LATEST_CACHE_KEY, payload);
      if (payload.keyword && payload.items.length > 0) {
        await global.tjcStore.set(getFoodKeywordCacheKey(payload.keyword), payload);
      }
    } catch (_) {}
  }

  async function loadLastFoodSearch() {
    if (!global.tjcStore || typeof global.tjcStore.get !== "function") return null;
    try {
      var rec = await global.tjcStore.get(FOOD_LATEST_CACHE_KEY);
      if (rec && Array.isArray(rec.items) && rec.items.length > 0) {
        return rec;
      }
    } catch (_) {}
    return null;
  }

  async function clearLastFoodSearch() {
    if (!global.tjcStore || typeof global.tjcStore.set !== "function") return;
    try {
      await global.tjcStore.set(FOOD_LATEST_CACHE_KEY, null);
    } catch (_) {}
  }

  async function loadFoodKeywordCache(keyword) {
    if (!global.tjcStore || typeof global.tjcStore.get !== "function") return null;
    try {
      var rec = await global.tjcStore.get(getFoodKeywordCacheKey(keyword));
      if (rec && Array.isArray(rec.items) && rec.items.length > 0) {
        if (Date.now() - (Number(rec.savedAt) || 0) < CACHE_TTL_MS) {
          return rec.items;
        }
      }
    } catch (_) {}
    return null;
  }

  function normalizeFoodMerchant(raw, idx, keyword) {
    var item = raw && typeof raw === "object" ? raw : {};
    var safeKw = String(keyword || "东汉美食").trim();
    var price = normalizePrice(item.price, 28 + idx * 14, "钱");
    var salesMatch = String(item.monthlySales || "").match(/(\d+)/);
    var monthlySales = salesMatch ? salesMatch[1] : String(420 + idx * 195);
    var shopName = String(item.shopName || item.shop || ("洛阳" + safeKw.slice(0, 4) + "食肆")).trim().slice(0, 18);
    var foodName = String(item.foodName || item.productName || item.name || ("招牌" + safeKw)).trim().slice(0, 24);
    var intro = String(item.intro || item.description || ("热气腾腾现做「" + safeKw + "」，烟火气十足，一口入魂！")).trim().slice(0, 60);
    var location = String(item.location || ["洛阳城东市大街", "建业秦淮食坊", "许昌南门夜市", "广陵运河码头", "长安朱雀坊"][idx % 5]).trim().slice(0, 20);
    var manager = String(item.manager || ["李掌柜", "王大厨", "阿巧娘", "周师傅", "孙小二"][idx % 5]).trim().slice(0, 12);
    var isDiscount = typeof item.isDiscount === "boolean" ? item.isDiscount : (idx === 0 || idx === 3);
    var imagePrompt = String(item.imagePrompt || "").trim();
    if (!imagePrompt || /[\u4e00-\u9fa5]/.test(imagePrompt)) {
      imagePrompt = "Appetizing traditional Han dynasty freshly cooked gourmet dish served in antique celadon tableware on warm wooden table, steam rising, food photography, no text, no watermark";
    }

    return {
      id: "tjc_food_search_" + Date.now() + "_" + idx + "_" + Math.random().toString(36).slice(2, 5),
      shopName: shopName,
      foodName: foodName,
      price: price,
      intro: intro,
      location: location,
      manager: manager,
      monthlySales: monthlySales,
      isDiscount: isDiscount,
      imagePrompt: imagePrompt,
      image: typeof item.image === "string" && item.image ? item.image : "",
      searchKeyword: safeKw,
      category: "搜索"
    };
  }

  function buildFoodSearchPrompts(keyword, worldContext, excludeNames, strictMode) {
    var sysPrompt = strictMode
      ? "你是太疾驰餐饮外卖数据引擎。请仅输出严格合法的纯 JSON 数组（以 [ 开头，] 结尾），禁止 Markdown 代码块或任何额外解释文字。"
      : "你是一个深谙东汉饮食文化又充满现代外卖平台网感与幽默感的太疾驰餐饮搜食引擎。";

    var avoidBlock = Array.isArray(excludeNames) && excludeNames.length > 0
      ? "\n【避重提示】以下商家或菜品刚刚已展示，请勿重复，生成全新 4~6 家同类餐食商家：" + excludeNames.slice(0, 8).join("、") + "\n"
      : "";

    var userPrompt =
      "【世界设定】\n" + (worldContext || "无特定背景设定") + "\n\n" +
      "【客官搜食关键词】：" + keyword + "\n" +
      avoidBlock + "\n" +
      "【任务】\n" +
      "请严格围绕客官想吃的关键词「" + keyword + "」，生成 4 到 6 家以【东汉现制餐食、汤羹、炙烤、糕点、饮品】为主的外卖商家数据。\n" +
      "要求：\n" +
      "1. 所有招牌菜品（foodName）必须以餐食吃喝为主，且高度契合关键词「" + keyword + "」，符合东汉饮食背景（不可出现辣椒、西红柿、玉米、土豆等明清才传入的食材）。\n" +
      "2. 店名（shopName）要有东汉烟火气与现代网感/谐音梗（如「祢雪冰衡」「张飞精肉」「广陵王私厨」）。\n" +
      "3. 价格（price）必须使用「阿拉伯数字 + 东汉货币单位」（如 \"35钱\"、\"68钱\"、\"2金\"），严禁中文数字或「面议」。\n" +
      "4. 每家必须包含 location（店铺位置）、manager（主理人）、monthlySales（纯数字月售，如 \"1280\"）、intro（15-28字带网感美食介绍）、isDiscount（布尔值，1-2家为true）。\n" +
      "5. 每家必须附带纯英文美食摄影描述 imagePrompt（15-35 英文词，热气腾腾食欲摆拍，严禁文字与人物）。\n" +
      "6. 严格返回纯 JSON 数组，以 [ 开头、] 结尾，不要包含 ```json 标记。\n\n" +
      "返回示例：\n" +
      "[\n" +
      "  {\n" +
      "    \"shopName\": \"长安炙羊深夜坊\",\n" +
      "    \"foodName\": \"秘制胡麻炙羊排配胡饼\",\n" +
      "    \"price\": \"68钱\",\n" +
      "    \"intro\": \"炭火现烤滋滋冒油，夜巡回府来一份香迷糊了！\",\n" +
      "    \"location\": \"洛阳城东市夜市\",\n" +
      "    \"manager\": \"李掌柜\",\n" +
      "    \"monthlySales\": \"1420\",\n" +
      "    \"isDiscount\": true,\n" +
      "    \"imagePrompt\": \"Charcoal grilled Han dynasty lamb ribs with toasted sesame flatbread on dark ceramic platter, warm lantern lighting, appetizing food photography, no text\"\n" +
      "  }\n" +
      "]";

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  async function searchFoodMerchants(rawKeyword, options) {
    var opts = options || {};
    var keyword = String(rawKeyword || "").trim().slice(0, 30);
    if (!keyword) {
      if (typeof opts.onError === "function") opts.onError("请输入想吃的餐食关键词");
      return null;
    }

    var mySeq = ++_activeFoodSeq;
    recordFoodSearchHistory(keyword);

    if (!opts.forceRefresh) {
      var cached = await loadFoodKeywordCache(keyword);
      if (mySeq !== _activeFoodSeq) return null;
      if (cached && cached.length > 0) {
        await saveLastFoodSearch(keyword, cached);
        if (typeof opts.onUpdate === "function") opts.onUpdate(cached, { keyword: keyword, fromCache: true });
        if (typeof opts.onDone === "function") opts.onDone(cached, { keyword: keyword, fromCache: true });
        return cached;
      }
    }

    if (typeof global.sendToLLM !== "function") {
      if (typeof opts.onError === "function") opts.onError("尚未配置 AI 接口，请先前往「设置 → API 配置」后重试");
      return null;
    }

    var worldContext = "无特定背景设定";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldContext = (await global.getWorldBookContext()) || worldContext;
      }
    } catch (_) {}
    if (mySeq !== _activeFoodSeq) return null;

    var parsedArr = null;
    var lastErr = null;
    for (var attempt = 0; attempt < 2; attempt++) {
      var prompts = buildFoodSearchPrompts(keyword, worldContext, opts.excludeNames, attempt === 1);
      try {
        var reply = await invokeLLMOnce(prompts.sysPrompt, prompts.userPrompt);
        if (mySeq !== _activeFoodSeq) return null;
        parsedArr = parseProductsArraySafe(reply);
        if (Array.isArray(parsedArr) && parsedArr.length > 0) break;
      } catch (err) {
        if (mySeq !== _activeFoodSeq) return null;
        lastErr = err;
        if (err && err.message === "NO_API") break;
      }
    }

    if (mySeq !== _activeFoodSeq) return null;

    if (!Array.isArray(parsedArr) || parsedArr.length === 0) {
      var errMsg = lastErr && lastErr.message === "NO_API"
        ? "未检测到可用 API 接口，请先在设置中配置"
        : "飞鹰探店未能解析返回结果，请稍后重试或换个美食词";
      if (typeof opts.onError === "function") opts.onError(errMsg);
      return null;
    }

    var normalized = parsedArr.slice(0, 6).map(function (item, idx) {
      return normalizeFoodMerchant(item, idx, keyword);
    });

    await saveLastFoodSearch(keyword, normalized);
    if (mySeq !== _activeFoodSeq) return null;
    if (typeof opts.onUpdate === "function") opts.onUpdate(normalized, { keyword: keyword, fromCache: false });
    if (typeof opts.onDone === "function") opts.onDone(normalized, { keyword: keyword, fromCache: false });

    if (typeof global.generateTjcImagesProgressive === "function") {
      try {
        global.generateTjcImagesProgressive(
          normalized,
          "搜索",
          getFoodKeywordCacheKey(keyword),
          function (updatedList) {
            if (mySeq !== _activeFoodSeq || !Array.isArray(updatedList)) return;
            var merged = updatedList.map(function (it, i) {
              return {
                ...normalized[i],
                ...it,
                id: (normalized[i] && normalized[i].id) || it.id,
                searchKeyword: keyword,
                category: "搜索"
              };
            });
            saveLastFoodSearch(keyword, merged);
            if (typeof opts.onUpdate === "function") opts.onUpdate(merged, { keyword: keyword, imageProgress: true });
          },
          { w: 600, h: 400 }
        );
      } catch (_) {}
    }

    return normalized;
  }

  function buildFoodCoShopContext(activeKeyword, foodList) {
    if (!activeKeyword || !Array.isArray(foodList) || foodList.length === 0) return "";
    var summary = foodList
      .slice(0, 6)
      .map(function (m) { return "店名:" + m.shopName + ",招牌菜:" + m.foodName + ",价格:" + m.price; })
      .join("；");
    return "用户刚刚在太疾驰餐饮页搜索了【" + activeKeyword + "】，搜出以下餐食外卖商家：" + summary;
  }

  global.TjcSearchEngine = {
    DEFAULT_RECOMMEND_PRODUCTS: DEFAULT_RECOMMEND_PRODUCTS,
    HOT_FOOD_KEYWORDS: HOT_FOOD_KEYWORDS,
    normalizePrice: normalizePrice,
    parseProductsArraySafe: parseProductsArraySafe,
    normalizeSearchProduct: normalizeSearchProduct,
    buildFallbackSvgThumb: buildFallbackSvgThumb,
    getSearchHistory: getSearchHistory,
    recordSearchHistory: recordSearchHistory,
    clearSearchHistory: clearSearchHistory,
    loadLastSearch: loadLastSearch,
    clearLastSearch: clearLastSearch,
    searchProducts: searchProducts,
    buildCoShopContext: buildCoShopContext,
    renderHistoryBar: renderHistoryBar,
    // 餐饮搜食域
    normalizeFoodMerchant: normalizeFoodMerchant,
    getFoodSearchHistory: getFoodSearchHistory,
    recordFoodSearchHistory: recordFoodSearchHistory,
    clearFoodSearchHistory: clearFoodSearchHistory,
    loadLastFoodSearch: loadLastFoodSearch,
    clearLastFoodSearch: clearLastFoodSearch,
    searchFoodMerchants: searchFoodMerchants,
    buildFoodCoShopContext: buildFoodCoShopContext
  };
})(window);

