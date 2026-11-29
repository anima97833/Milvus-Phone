/**
 * Milvus/godot_cartridge_store.js
 * 傩·掌机 · Godot Web (HTML5/WASM) 卡带持久化存储与 ZIP 体检模块（Phase 1）
 *
 * 设计原则：
 * 1. 零侵入主程序（不修改 Milvus/app.min.js），不内置任何第三方游戏素材（零版权风险）
 * 2. 独立 IndexedDB（milvus_godot_cartridges_idb），列表读取按轻量元数据返回，防止大体积 .wasm 撑爆内存
 * 3. 四项入库体检：
 *    - 误传拦截（区分 Godot 源码工程包 / Windows .exe 包 / 残缺 Web 包）
 *    - GDPC .pck 二进制头精确解析 Godot 引擎版本号（如 4.4.1）
 *    - SharedArrayBuffer 多线程依赖嗅探（提前拦截 GitHub Pages 不兼容的多线程导出）
 *    - 自动提取封面缩略图、默认键位预设与体积预警
 */
(function (global) {
  "use strict";

  var DB_NAME = "milvus_godot_cartridges_idb";
  var DB_VER = 1;
  var STORE_NAME = "cartridges";
  var CDN_JSZIP = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";

  var CARTRIDGE_COLORS = ["#475569", "#3B82F6", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899", "#0F766E"];
  var CARTRIDGE_EMOJIS = ["🕹️", "👾", "🚀", "⚔️", "🤖", "💎", "🔥", "⭐"];

  // 预设键位模板（可在 Phase 2/3 中按单张卡带自由切换）
  var KEYMAP_PRESETS = {
    platformer_shoot: {
      id: "platformer_shoot",
      label: "横版动作 / 射击 (A/D + Space + 触屏瞄准)",
      up: { code: "Space", key: " ", keyCode: 32 },
      down: { code: "KeyS", key: "s", keyCode: 83 },
      left: { code: "KeyA", key: "a", keyCode: 65 },
      right: { code: "KeyD", key: "d", keyCode: 68 },
      a: { code: "Space", key: " ", keyCode: 32 },
      b: { code: "MouseLeft", key: "MouseLeft", keyCode: 0 },
      start: { code: "Enter", key: "Enter", keyCode: 13 },
      select: { code: "Escape", key: "Escape", keyCode: 27 }
    },
    classic_arrows: {
      id: "classic_arrows",
      label: "经典方向键 (↑↓←→ + Z/X)",
      up: { code: "ArrowUp", key: "ArrowUp", keyCode: 38 },
      down: { code: "ArrowDown", key: "ArrowDown", keyCode: 40 },
      left: { code: "ArrowLeft", key: "ArrowLeft", keyCode: 37 },
      right: { code: "ArrowRight", key: "ArrowRight", keyCode: 39 },
      a: { code: "KeyZ", key: "z", keyCode: 90 },
      b: { code: "KeyX", key: "x", keyCode: 88 },
      start: { code: "Enter", key: "Enter", keyCode: 13 },
      select: { code: "Escape", key: "Escape", keyCode: 27 }
    }
  };

  var MIME_MAP = {
    html: "text/html; charset=utf-8",
    htm: "text/html; charset=utf-8",
    js: "application/javascript; charset=utf-8",
    mjs: "application/javascript; charset=utf-8",
    wasm: "application/wasm",
    pck: "application/octet-stream",
    json: "application/json; charset=utf-8",
    css: "text/css; charset=utf-8",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    svg: "image/svg+xml",
    ico: "image/x-icon",
    wav: "audio/wav",
    ogg: "audio/ogg",
    mp3: "audio/mpeg"
  };

  function guessMime(path) {
    var m = String(path || "").toLowerCase().match(/\.([a-z0-9]+)$/);
    return (m && MIME_MAP[m[1]]) || "application/octet-stream";
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(2) + " MB";
  }

  function normalizeZipPath(p) {
    return String(p || "")
      .normalize("NFC")
      .replace(/\\/g, "/")
      .replace(/^\.\/+/, "")
      .replace(/^\/+/, "");
  }

  function stripCommonRootFolder(paths) {
    if (!paths || !paths.length) return "";
    var firstSlash = paths[0].indexOf("/");
    if (firstSlash <= 0) return "";
    var candidate = paths[0].slice(0, firstSlash + 1);
    for (var i = 1; i < paths.length; i++) {
      if (paths[i].indexOf(candidate) !== 0) return "";
    }
    return candidate;
  }

  function parseGodotPckVersion(arrayBuffer) {
    try {
      if (!arrayBuffer || arrayBuffer.byteLength < 20) return "";
      var dv = new DataView(arrayBuffer);
      // 'GDPC' little-endian = 0x43504447
      if (dv.getUint32(0, true) !== 0x43504447) return "";
      var maj = dv.getUint32(8, true);
      var min = dv.getUint32(12, true);
      var pat = dv.getUint32(16, true);
      if (maj >= 2 && maj <= 10) return maj + "." + min + "." + pat;
      return "";
    } catch (_) {
      return "";
    }
  }

  function detectThreadedExport(htmlText, jsText, pathList) {
    var html = String(htmlText || "");
    // 1) Godot 4.3/4.4 HTML 模板会显式输出 `const GODOT_THREADS_ENABLED = false/true;`
    //    注意：即使单线程导出，Godot 4.4 的 GODOT_CONFIG 里仍可能保留 ensureCrossOriginIsolationHeaders:true，不可拿它当多线程依据！
    if (/GODOT_THREADS_ENABLED\s*=\s*false/i.test(html)) {
      return false;
    }
    if (/GODOT_THREADS_ENABLED\s*=\s*true/i.test(html)) {
      return true;
    }
    // 2) 兜底检测是否存在多线程 pthread worker 文件（排除 audio.worklet.js / audio.position.worklet.js）
    var hasWorkerFile = (pathList || []).some(function (p) {
      return /\.worker\.js$/i.test(p) && !/worklet\.js$/i.test(p);
    });
    if (hasWorkerFile) return true;
    // 3) 兼容旧模板显式声明 threads: true
    return /["']?threads["']?\s*:\s*true\b/i.test(html);
  }

  function extractHtmlTitle(htmlText) {
    var m = String(htmlText || "").match(/<title[^>]*>([^<]+)<\/title>/i);
    if (!m) return "";
    var t = m[1].trim();
    if (!t || /^(index|godot|game|untitled)$/i.test(t)) return "";
    return t.slice(0, 28);
  }

  function makeCoverDataUrl(blob) {
    return new Promise(function (resolve) {
      if (!blob || typeof global.document === "undefined" || typeof URL === "undefined") {
        resolve("");
        return;
      }
      var u = URL.createObjectURL(blob);
      var im = new Image();
      im.onload = function () {
        try {
          var size = 128;
          var cv = global.document.createElement("canvas");
          cv.width = size;
          cv.height = size;
          var ctx = cv.getContext("2d");
          var s = Math.min(size / (im.naturalWidth || 1), size / (im.naturalHeight || 1));
          var dw = (im.naturalWidth || size) * s;
          var dh = (im.naturalHeight || size) * s;
          ctx.drawImage(im, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
          URL.revokeObjectURL(u);
          resolve(cv.toDataURL("image/png"));
        } catch (_) {
          URL.revokeObjectURL(u);
          resolve("");
        }
      };
      im.onerror = function () {
        URL.revokeObjectURL(u);
        resolve("");
      };
      im.src = u;
    });
  }

  async function ensureJSZip() {
    if (typeof global.JSZip === "function") return global.JSZip;
    if (typeof global.document === "undefined") {
      throw new Error("未找到 JSZip 运行库");
    }
    await new Promise(function (resolve, reject) {
      var s = global.document.createElement("script");
      s.src = CDN_JSZIP;
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error("无法加载 JSZip 解压库，请检查网络连接")); };
      global.document.head.appendChild(s);
    });
    if (typeof global.JSZip !== "function") throw new Error("JSZip 加载失败");
    return global.JSZip;
  }

  // ==================== IndexedDB Persistence Layer ====================

  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB 本地存储"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () {
        dbPromise = null;
        reject(req.error || new Error("无法打开 Godot 卡带库 IndexedDB"));
      };
    });
    return dbPromise;
  }

  function emitUpdated() {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("nuo-godot-cartridges-updated"));
      }
    } catch (_) {}
  }

  function toMetaRecord(rec) {
    if (!rec) return null;
    return {
      id: rec.id,
      kind: "godot",
      title: rec.title || "未命名 Godot 卡带",
      emoji: rec.emoji || "🕹️",
      color: rec.color || "#475569",
      engineVersion: rec.engineVersion || "",
      threaded: Boolean(rec.threaded),
      entryHtml: rec.entryHtml || "index.html",
      fileCount: rec.fileCount || (rec.files ? Object.keys(rec.files).length : 0),
      totalBytes: Number(rec.totalBytes) || 0,
      formattedSize: formatBytes(rec.totalBytes || 0),
      coverDataUrl: rec.coverDataUrl || "",
      keymapId: rec.keymapId || "platformer_shoot",
      keymap: rec.keymap || KEYMAP_PRESETS.platformer_shoot,
      warnings: Array.isArray(rec.warnings) ? rec.warnings : [],
      bestScore: Number(rec.bestScore) || 0,
      lastPlayedAt: rec.lastPlayedAt || rec.createdAt || 0,
      createdAt: rec.createdAt || 0
    };
  }

  async function listCartridgeMetas() {
    var db = await openDB();
    return await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, "readonly");
      var req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = function () {
        var rows = Array.isArray(req.result) ? req.result : [];
        var metas = rows.map(toMetaRecord).filter(Boolean);
        metas.sort(function (a, b) {
          return (b.lastPlayedAt || b.createdAt || 0) - (a.lastPlayedAt || a.createdAt || 0);
        });
        resolve(metas);
      };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function getCartridge(id) {
    if (!id) return null;
    var db = await openDB();
    return await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, "readonly");
      var req = tx.objectStore(STORE_NAME).get(String(id));
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function saveCartridge(record) {
    if (!record || !record.id) throw new Error("无效的 Godot 卡带记录");
    var db = await openDB();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error("写入 Godot 卡带失败（可能超出浏览器存储配额）")); };
    });
    emitUpdated();
    return toMetaRecord(record);
  }

  async function updateCartridgeMeta(id, patch) {
    var existing = await getCartridge(id);
    if (!existing) return null;
    var merged = Object.assign({}, existing, patch || {});
    merged.id = existing.id;
    merged.files = existing.files;
    return await saveCartridge(merged);
  }

  async function deleteCartridge(id) {
    if (!id) return;
    var db = await openDB();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(String(id));
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
    emitUpdated();
  }

  async function getStorageStats() {
    var metas = await listCartridgeMetas();
    var totalBytes = metas.reduce(function (acc, item) { return acc + (Number(item.totalBytes) || 0); }, 0);
    return {
      count: metas.length,
      totalBytes: totalBytes,
      formattedSize: formatBytes(totalBytes)
    };
  }

  // ==================== ZIP Inspection & Health Check (四项入库体检) ====================

  /**
   * 仅体检不入库（也可供单元测试与预览调用）
   * @param {File|Blob|ArrayBuffer|Uint8Array} zipSource
   * @param {Object} [opts] { fileName?: string, onProgress?: (msg: string) => void }
   */
  async function inspectZipPackage(zipSource, opts) {
    var report = (opts && typeof opts.onProgress === "function") ? opts.onProgress : function () {};
    var JSZip = await ensureJSZip();
    report("正在打开压缩包并扫描文件结构…");

    var zip = await JSZip.loadAsync(zipSource);
    var rawEntries = [];
    zip.forEach(function (relPath, entry) {
      if (entry.dir) return;
      var norm = normalizeZipPath(relPath);
      if (!norm || /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)(\/|$)/i.test(norm)) return;
      rawEntries.push({ norm: norm, entry: entry });
    });

    if (rawEntries.length === 0) {
      throw new Error("压缩包为空，未找到任何文件。");
    }

    var prefix = stripCommonRootFolder(rawEntries.map(function (r) { return r.norm; }));
    var entryMap = {};
    var pathList = [];
    rawEntries.forEach(function (r) {
      var rel = prefix ? r.norm.slice(prefix.length) : r.norm;
      if (!rel) return;
      entryMap[rel] = r.entry;
      pathList.push(rel);
    });

    // 1) 体检项 1：误传诊断（源码包 / Windows .exe 包 / 残缺 Web 包）
    var htmlFiles = pathList.filter(function (p) { return /\.html?$/i.test(p); });
    var wasmFiles = pathList.filter(function (p) { return /\.wasm$/i.test(p); });
    var pckFiles = pathList.filter(function (p) { return /\.pck$/i.test(p); });
    var jsFiles = pathList.filter(function (p) { return /\.js$/i.test(p) && !/worklet|worker/i.test(p); });
    var hasProjectGodot = pathList.some(function (p) { return /(^|\/)project\.godot$/i.test(p); });
    var hasExe = pathList.some(function (p) { return /\.exe$/i.test(p); });

    if (wasmFiles.length === 0 && hasProjectGodot) {
      throw new Error(
        "检测到这是 Godot 原工程源码包（含 project.godot），浏览器无法直接运行源码。\n" +
        "请在 Godot 中：① 右上角渲染器切为 Compatibility；② Project → Export → Web，关闭 Thread Support（单线程）；③ 导出为 index.html 并将导出目录打包成 .zip 后再导入。"
      );
    }
    if (wasmFiles.length === 0 && hasExe) {
      throw new Error(
        "检测到这是 Windows 桌面导出包（含 .exe），网页掌机无法运行 .exe。\n" +
        "请在 Godot 中改用 Web (HTML5) 模板并关闭 Thread Support 导出后打包成 .zip 导入。"
      );
    }

    var missing = [];
    if (!htmlFiles.length) missing.push(".html 入口页");
    if (!jsFiles.length) missing.push(".js 引导脚本");
    if (!wasmFiles.length) missing.push(".wasm 引擎文件");
    if (!pckFiles.length) missing.push(".pck 游戏资源包");
    if (missing.length > 0) {
      throw new Error(
        "这不是完整的 Godot Web 导出包，缺少关键文件：" + missing.join("、") + "。\n" +
        "请确认已将 Godot Web 导出的全部文件（含 index.html / .js / .wasm / .pck）一起打包进 .zip。"
      );
    }

    // 优先选根目录的 index.html
    var entryHtml =
      htmlFiles.find(function (p) { return /^index\.html?$/i.test(p); }) ||
      htmlFiles.sort(function (a, b) { return a.split("/").length - b.split("/").length; })[0];
    var mainJs =
      jsFiles.find(function (p) { return p.indexOf("/") < 0; }) || jsFiles[0];
    var mainPck =
      pckFiles.find(function (p) { return p.indexOf("/") < 0; }) || pckFiles[0];

    report("正在体检 Godot 引擎版本与线程模式…");
    var htmlText = await entryMap[entryHtml].async("string");
    var jsText = await entryMap[mainJs].async("string");
    var pckBuf = await entryMap[mainPck].async("arraybuffer");

    // 2) 体检项 2：解析 GDPC .pck 版本号
    var engineVersion = parseGodotPckVersion(pckBuf);
    if (!engineVersion) {
      var vm = jsText.match(/Godot Engine v?(\d+\.\d+(?:\.\d+)?)/i);
      if (vm) engineVersion = vm[1];
    }

    // 3) 体检项 3：多线程 SharedArrayBuffer 嗅探
    var threaded = detectThreadedExport(htmlText, jsText, pathList);
    var warnings = [];
    var isIsolated = Boolean(typeof global.crossOriginIsolated !== "undefined" && global.crossOriginIsolated);

    if (threaded && !isIsolated) {
      if (!(opts && opts.allowThreaded)) {
        throw new Error(
          "检测到该卡带启用了「多线程 Web 导出（依赖 SharedArrayBuffer）」，在当前网页 / GitHub Pages 环境下会直接报错无法运行。\n" +
          "修复方法：在 Godot 导出预设（Web）中取消勾选「Thread Support」，重新导出单线程版本并打包成 .zip 即可！"
        );
      }
      warnings.push("该卡带启用了多线程导出，在未开启 COOP/COEP 隔离头的环境中可能无法启动。");
    }

    if (typeof global.location !== "undefined" && global.location && global.location.protocol === "file:") {
      warnings.push("当前为本地 file:// 协议打开，部分浏览器可能限制 WASM/音效权限，建议通过本地 HTTP 服务或 GitHub Pages 游玩。");
    }

    var fallbackTitle = String((opts && opts.fileName) || (zipSource && zipSource.name) || "Godot 掌机卡带")
      .replace(/\.zip$/i, "")
      .trim();
    var title = extractHtmlTitle(htmlText) || fallbackTitle || "Godot 掌机卡带";

    return {
      entryHtml: entryHtml,
      mainJs: mainJs,
      mainPck: mainPck,
      title: title,
      engineVersion: engineVersion || "4.x",
      threaded: threaded,
      warnings: warnings,
      pathList: pathList,
      entryMap: entryMap
    };
  }

  /**
   * 完整导入流程：体检 → 解压为带精确 MIME 的 Blob 映射 → 提取封面 → 写入 IndexedDB
   */
  async function importZipCartridge(file, opts) {
    var report = (opts && typeof opts.onProgress === "function") ? opts.onProgress : function () {};
    var inspected = await inspectZipPackage(file, {
      fileName: file && file.name,
      allowThreaded: Boolean(opts && opts.allowThreaded),
      onProgress: report
    });

    var files = {};
    var totalBytes = 0;
    var coverCandidateBlob = null;
    var paths = inspected.pathList;

    for (var i = 0; i < paths.length; i++) {
      var rel = paths[i];
      if (i === 0 || i % 3 === 0 || i === paths.length - 1) {
        report("正在封装卡带文件 (" + (i + 1) + "/" + paths.length + ")…");
      }
      var ab = await inspected.entryMap[rel].async("arraybuffer");
      var mime = guessMime(rel);
      var blob = new Blob([ab], { type: mime });
      files[rel] = blob;
      totalBytes += blob.size;

      if (!coverCandidateBlob && /(^|\/)(icon|cover|logo)\.(png|webp|jpg|jpeg|svg)$/i.test(rel)) {
        coverCandidateBlob = blob;
      }
    }

    if (!coverCandidateBlob) {
      var anyImg = paths.find(function (p) { return /\.(png|webp|jpg|jpeg|svg)$/i.test(p); });
      if (anyImg) coverCandidateBlob = files[anyImg];
    }

    // 4) 体检项 4：大体积预警（> 80MB）
    var warnings = inspected.warnings.slice();
    if (totalBytes > 80 * 1024 * 1024) {
      warnings.push("卡带体积较大（" + formatBytes(totalBytes) + "），手机端加载耗时较长，建议开启 VRAM 纹理压缩。");
    }

    report("正在生成卡带封面并写入本地卡带库…");
    var coverDataUrl = coverCandidateBlob ? await makeCoverDataUrl(coverCandidateBlob) : "";
    var now = Date.now();
    var color = CARTRIDGE_COLORS[Math.floor(Math.random() * CARTRIDGE_COLORS.length)];
    var emoji = CARTRIDGE_EMOJIS[Math.floor(Math.random() * CARTRIDGE_EMOJIS.length)];

    var record = {
      id: "godot_" + now + "_" + Math.random().toString(36).slice(2, 6),
      kind: "godot",
      title: inspected.title,
      emoji: emoji,
      color: color,
      engineVersion: inspected.engineVersion,
      threaded: inspected.threaded,
      entryHtml: inspected.entryHtml,
      files: files,
      fileCount: paths.length,
      totalBytes: totalBytes,
      coverDataUrl: coverDataUrl,
      keymapId: "platformer_shoot",
      keymap: KEYMAP_PRESETS.platformer_shoot,
      warnings: warnings,
      bestScore: 0,
      lastPlayedAt: now,
      createdAt: now
    };

    return await saveCartridge(record);
  }

  global.NuoGodotCartridgeStore = {
    version: "1.0.0",
    DB_NAME: DB_NAME,
    KEYMAP_PRESETS: KEYMAP_PRESETS,
    formatBytes: formatBytes,
    parseGodotPckVersion: parseGodotPckVersion,
    inspectZipPackage: inspectZipPackage,
    importZipCartridge: importZipCartridge,
    listCartridgeMetas: listCartridgeMetas,
    getCartridge: getCartridge,
    saveCartridge: saveCartridge,
    updateCartridgeMeta: updateCartridgeMeta,
    deleteCartridge: deleteCartridge,
    getStorageStats: getStorageStats
  };
})(typeof window !== "undefined" ? window : globalThis);
