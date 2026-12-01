/**
 * Milvus/tjc_builtin_ondemand_img.js
 * 太疾驰 ·「内置生图按需点击绘像」独立模块化引擎（Phase 1）
 *
 * 职责：
 * 1. 严格模式判定：仅在使用内置免费生图（Pollinations.ai Flux）且用户开启开关时生效；
 *    一旦配置并启用外部商业生图 API，本模块自动完全旁路不生效。
 * 2. 非侵入式包装 window.generateTjcImagesProgressive：内置按需模式下列表秒开、零并发图片请求。
 * 3. 严格 1 并发 FIFO 串行内置生图队列：绝不调用外部 API，内置 28s 超时、失败换 Seed 静默重试 1 次与 tjcStore 回写。
 * 4. 零 Emoji 纯简约矢量手绘 SVG UI：提供设置页开关卡（renderSettingsToggle）与卡片/详情按需绘像槽（renderOnDemandSlot）。
 */
(function (global) {
  "use strict";

  var SETTING_LS_KEY = "tjc_builtin_img_ondemand_v1";
  var IMG_API_CFG_KEY = "image_generation_api_config";
  var IMG_IDB_CACHE_KEY = "tjc_img_cache_v1";
  var IMG_IDB_MAX_ENTRIES = 160;
  var IMG_DATAURL_MAX_CHARS = 260000;
  var LOAD_TIMEOUT_MS = 28000;

  // 串行生图队列、状态订阅与独立 IndexedDB 图片缓存镜像
  var _queue = [];
  var _isProcessing = false;
  var _itemStatusMap = {}; // key -> { status: "idle"|"queued"|"loading"|"error"|"done", error?: string }
  var _inFlightPromises = {}; // key -> Promise
  var _listeners = new Set();
  var _idbImgMap = null;
  var _idbLoadPromise = null;

  function notifyListeners() {
    _listeners.forEach(function (fn) {
      try { fn(); } catch (_) {}
    });
  }

  function subscribe(fn) {
    if (typeof fn !== "function") return function () {};
    _listeners.add(fn);
    return function () { _listeners.delete(fn); };
  }

  // ==================== 1. 模式与开关判定（单一真相源） ====================

  function isUsingBuiltinImageMode() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(IMG_API_CFG_KEY);
      if (!raw) return true;
      var cfg = JSON.parse(raw);
      if (!cfg || cfg.enabled === false) return true;
      var hasKey = Boolean(cfg.apiKey && String(cfg.apiKey).trim());
      var hasUrl = Boolean(cfg.url && String(cfg.url).trim());
      return !(hasKey && hasUrl);
    } catch (_) {
      return true;
    }
  }

  function isOnDemandEnabled() {
    try {
      var v = global.localStorage && global.localStorage.getItem(SETTING_LS_KEY);
      if (v === null || v === undefined) return true; // 内置模式下默认开启，防并发炸图
      return v !== "0" && v !== "false";
    } catch (_) {
      return true;
    }
  }

  function setOnDemandEnabled(enabled) {
    var next = Boolean(enabled);
    try {
      if (global.localStorage) {
        global.localStorage.setItem(SETTING_LS_KEY, next ? "1" : "0");
      }
    } catch (_) {}
    notifyListeners();
    return next;
  }

  function shouldUseOnDemand() {
    return isUsingBuiltinImageMode() && isOnDemandEnabled();
  }

  function getItemAliasKey(item) {
    if (!item || typeof item !== "object") return "";
    var s = String(item.shopName || "").trim();
    var n = String(item.productName || item.foodName || item.name || "").trim();
    if (!s && !n) return "";
    return s + "::" + n;
  }

  function getItemKey(item) {
    if (!item || typeof item !== "object") return "";
    if (item.id !== undefined && item.id !== null && String(item.id).trim()) {
      return String(item.id);
    }
    return getItemAliasKey(item);
  }

  async function ensureIdbImgMapLoaded() {
    if (_idbImgMap && typeof _idbImgMap === "object") return _idbImgMap;
    if (_idbLoadPromise) return _idbLoadPromise;
    _idbLoadPromise = (async function () {
      var map = {};
      try {
        if (global.tjcStore && typeof global.tjcStore.get === "function") {
          var saved = await global.tjcStore.get(IMG_IDB_CACHE_KEY);
          if (saved && typeof saved === "object" && !Array.isArray(saved)) {
            map = saved;
          }
        }
      } catch (_) {}
      _idbImgMap = map;
      return _idbImgMap;
    })();
    return _idbLoadPromise;
  }

  function lookupCachedImageSync(item) {
    if (!_idbImgMap || !item) return "";
    var k1 = getItemKey(item);
    var k2 = getItemAliasKey(item);
    var rec = (k1 && _idbImgMap[k1]) || (k2 && _idbImgMap[k2]);
    return (rec && rec.url) ? String(rec.url) : "";
  }

  async function saveItemImageToIdb(item, imageVal) {
    if (!item || !imageVal) return;
    var map = await ensureIdbImgMapLoaded();
    var k1 = getItemKey(item);
    var k2 = getItemAliasKey(item);
    var now = Date.now();
    if (k1) map[k1] = { url: imageVal, ts: now };
    if (k2 && k2 !== k1) map[k2] = { url: imageVal, ts: now };

    // LRU 限额清理，避免 IndexedDB 无限膨胀
    var keys = Object.keys(map);
    if (keys.length > IMG_IDB_MAX_ENTRIES) {
      keys.sort(function (a, b) {
        return ((map[a] && map[a].ts) || 0) - ((map[b] && map[b].ts) || 0);
      });
      var dropCount = keys.length - IMG_IDB_MAX_ENTRIES;
      for (var i = 0; i < dropCount; i++) {
        delete map[keys[i]];
      }
    }

    try {
      if (global.tjcStore && typeof global.tjcStore.set === "function") {
        await global.tjcStore.set(IMG_IDB_CACHE_KEY, map);
      }
    } catch (_) {}
  }

  async function hydrateItemsWithIdbImages(items, cacheKey) {
    if (!Array.isArray(items) || items.length === 0) return items || [];
    var map = await ensureIdbImgMapLoaded();
    return items.map(function (it) {
      if (!it || typeof it !== "object") return it;
      var k1 = getItemKey(it);
      var k2 = getItemAliasKey(it);
      var rec = (k1 && map[k1]) || (k2 && map[k2]);
      var nextCacheKey = it._tjcCacheKey || cacheKey || "";
      if (rec && rec.url) {
        if (!it.image || (isUnverifiedPollinationsUrl(it.image) && !it._builtinImgReady)) {
          return Object.assign({}, it, {
            image: rec.url,
            _builtinImgReady: true,
            _tjcCacheKey: nextCacheKey
          });
        }
      }
      if (nextCacheKey && !it._tjcCacheKey) {
        return Object.assign({}, it, { _tjcCacheKey: nextCacheKey });
      }
      return it;
    });
  }

  function getItemStatus(item) {
    var key = getItemKey(item);
    return (key && _itemStatusMap[key]) || { status: "idle" };
  }

  function isUnverifiedPollinationsUrl(url) {
    return typeof url === "string" && url.indexOf("pollinations.ai") !== -1;
  }

  /**
   * 判断某商品/商家当前是否应显示「点击绘像」按需占位槽：
   * - 仅在 shouldUseOnDemand() 为真时返回 true
   * - 尚未有确认可用图片（无 image，或旧缓存里未验证的 pollinations.ai 外链）
   */
  function shouldShowOnDemandSlot(item) {
    if (!item || !shouldUseOnDemand()) return false;
    if (!item.image) return true;
    if (isUnverifiedPollinationsUrl(item.image) && !item._builtinImgReady) return true;
    return false;
  }

  // ==================== 2. 纯内置 Pollinations.ai 串行预加载引擎 ====================

  function buildBuiltinPollinationsUrl(item, forceNewSeed) {
    var w = Number(item && item._tjcImgW) || 512;
    var h = Number(item && item._tjcImgH) || 512;
    var prompt = (item && item._resolvedImgPrompt) || "";
    if (!prompt && typeof global.getTjcItemPrompt === "function") {
      prompt = global.getTjcItemPrompt(item, (item && item.category) || "");
    }
    if (!prompt) {
      prompt = "masterpiece, exquisite traditional Han dynasty commodity, studio product photography, 8k, no text, no watermark";
    }
    var seed = Math.floor(Math.random() * 9000000) + (forceNewSeed ? 100000 : 17);
    return (
      "https://image.pollinations.ai/prompt/" +
      encodeURIComponent(prompt) +
      "?width=" + w +
      "&height=" + h +
      "&seed=" + seed +
      "&nologo=true&enhance=false&model=flux"
    );
  }

  function compressImgToDataUrl(img) {
    try {
      if (typeof document === "undefined" || !img || !img.naturalWidth || !img.naturalHeight) return "";
      var maxSide = 600;
      var scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      var cw = Math.max(1, Math.round(img.naturalWidth * scale));
      var ch = Math.max(1, Math.round(img.naturalHeight * scale));
      var canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext("2d");
      if (!ctx) return "";
      ctx.drawImage(img, 0, 0, cw, ch);
      var dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      if (dataUrl && dataUrl.length <= IMG_DATAURL_MAX_CHARS) return dataUrl;
      var dataUrlLow = canvas.toDataURL("image/jpeg", 0.65);
      return (dataUrlLow && dataUrlLow.length <= IMG_DATAURL_MAX_CHARS) ? dataUrlLow : "";
    } catch (_) {
      return "";
    }
  }

  function preloadImageUrl(url, timeoutMs) {
    var loadOnce = function (useCors) {
      return new Promise(function (resolve, reject) {
        if (typeof Image === "undefined") {
          resolve(url);
          return;
        }
        var settled = false;
        var img = new Image();
        if (useCors) img.crossOrigin = "anonymous";
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          try { img.src = ""; } catch (_) {}
          reject(new Error("IMAGE_TIMEOUT"));
        }, timeoutMs || LOAD_TIMEOUT_MS);

        img.onload = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (img.naturalWidth > 0) {
            var localDataUrl = useCors ? compressImgToDataUrl(img) : "";
            resolve(localDataUrl || url);
          } else {
            reject(new Error("IMAGE_EMPTY"));
          }
        };
        img.onerror = function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error(useCors ? "IMAGE_CORS_OR_LOAD_ERROR" : "IMAGE_LOAD_ERROR"));
        };
        img.src = url;
      });
    };

    // 先尝试 CORS 加载以转存本地 DataURL 持久化；若远端不支持 CORS 则立即无损回退普通加载
    return loadOnce(true).catch(function (err) {
      if (err && err.message === "IMAGE_CORS_OR_LOAD_ERROR") {
        return loadOnce(false);
      }
      throw err;
    });
  }

  async function persistGeneratedImageToCache(item, loadedUrl) {
    // 1. 始终写入独立 IndexedDB 持久表（不依赖 item._tjcCacheKey，彻底杜绝默认菜品/搜索项丢图）
    await saveItemImageToIdb(item, loadedUrl);

    if (!global.tjcStore || typeof global.tjcStore.get !== "function" || typeof global.tjcStore.set !== "function") {
      return;
    }
    var cacheKey = item && item._tjcCacheKey;
    if (!cacheKey) return;
    var targetKey = getItemKey(item);
    var targetAlias = getItemAliasKey(item);
    var isMatch = function (it) {
      var k = getItemKey(it);
      var a = getItemAliasKey(it);
      return (targetKey && k === targetKey) || (targetAlias && a === targetAlias);
    };
    try {
      var cached = await global.tjcStore.get(cacheKey);
      if (Array.isArray(cached)) {
        var changed = false;
        var next = cached.map(function (it) {
          if (isMatch(it)) {
            changed = true;
            return Object.assign({}, it, { image: loadedUrl, _builtinImgReady: true, _tjcCacheKey: cacheKey });
          }
          return it;
        });
        if (changed) await global.tjcStore.set(cacheKey, next);
      } else if (cached && Array.isArray(cached.items)) {
        var changed2 = false;
        var nextItems = cached.items.map(function (it) {
          if (isMatch(it)) {
            changed2 = true;
            return Object.assign({}, it, { image: loadedUrl, _builtinImgReady: true, _tjcCacheKey: cacheKey });
          }
          return it;
        });
        if (changed2) {
          await global.tjcStore.set(cacheKey, Object.assign({}, cached, { items: nextItems }));
        }
      }
    } catch (_) {}
  }

  async function drainQueue() {
    if (_isProcessing) return;
    _isProcessing = true;
    while (_queue.length > 0) {
      var task = _queue.shift();
      var key = task.key;
      _itemStatusMap[key] = { status: "loading" };
      notifyListeners();

      var loadedUrl = "";
      var lastErr = null;
      // 最多尝试 2 次（第 2 次自动换新 Seed 规避瞬时节点抖动）
      for (var attempt = 0; attempt < 2; attempt++) {
        var candidateUrl = buildBuiltinPollinationsUrl(task.item, attempt > 0 || task.forceNewSeed);
        try {
          loadedUrl = await preloadImageUrl(candidateUrl, LOAD_TIMEOUT_MS);
          if (loadedUrl) break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (loadedUrl) {
        _itemStatusMap[key] = { status: "done" };
        var updatedItem = Object.assign({}, task.item, {
          image: loadedUrl,
          _builtinImgReady: true,
          _onDemandBuiltin: true
        });
        await persistGeneratedImageToCache(updatedItem, loadedUrl);
        delete _inFlightPromises[key];
        notifyListeners();
        task.resolve({ ok: true, url: loadedUrl, item: updatedItem });
      } else {
        var errMsg = lastErr && lastErr.message === "IMAGE_TIMEOUT" ? "绘制超时" : "绘制失败";
        _itemStatusMap[key] = { status: "error", error: errMsg };
        delete _inFlightPromises[key];
        notifyListeners();
        task.resolve({ ok: false, error: errMsg });
      }
    }
    _isProcessing = false;
  }

  function generateSingleItem(item, options) {
    var opts = options || {};
    var key = getItemKey(item);
    if (!key) return Promise.resolve({ ok: false, error: "无效商品项" });
    if (_inFlightPromises[key]) {
      return _inFlightPromises[key];
    }

    var p = new Promise(function (resolve) {
      _itemStatusMap[key] = { status: _isProcessing ? "queued" : "loading" };
      notifyListeners();
      _queue.push({
        key: key,
        item: item,
        forceNewSeed: Boolean(opts.forceNewSeed),
        resolve: resolve
      });
      drainQueue();
    });

    _inFlightPromises[key] = p;
    return p;
  }

  // ==================== 3. 非侵入式包装 window.generateTjcImagesProgressive ====================

  function installProgressiveHook() {
    var orig = global.generateTjcImagesProgressive;
    if (typeof orig !== "function" || orig.__tjcOnDemandWrapped) return;

    var wrapped = async function (items, category, cacheKey, onUpdate, fallbackSize) {
      if (!Array.isArray(items) || items.length === 0) return items;
      var hydrated = await hydrateItemsWithIdbImages(items, cacheKey);
      if (!shouldUseOnDemand()) {
        var resList = await orig.call(this, hydrated, category, cacheKey, onUpdate, fallbackSize);
        if (Array.isArray(resList)) {
          for (var ri = 0; ri < resList.length; ri++) {
            var rit = resList[ri];
            if (rit && rit.image && (!isUnverifiedPollinationsUrl(rit.image) || rit._builtinImgReady)) {
              saveItemImageToIdb(rit, rit.image).catch(function () {});
            }
          }
        }
        return resList;
      }

      var w = (fallbackSize && fallbackSize.w) || 512;
      var h = (fallbackSize && fallbackSize.h) || 512;
      var working = hydrated.map(function (it) {
        var prompt = typeof global.getTjcItemPrompt === "function"
          ? global.getTjcItemPrompt(it, category)
          : "masterpiece, exquisite ancient Chinese commodity, studio product photography, 8k, no text, no watermark";
        var keepExisting = Boolean(it && it.image && (!isUnverifiedPollinationsUrl(it.image) || it._builtinImgReady));
        return Object.assign({}, it, {
          _resolvedImgPrompt: prompt,
          _onDemandBuiltin: true,
          _tjcCacheKey: cacheKey || it._tjcCacheKey || "",
          _tjcImgW: w,
          _tjcImgH: h,
          image: keepExisting ? it.image : ""
        });
      });

      if (typeof onUpdate === "function") onUpdate(working.slice());
      if (global.tjcStore && cacheKey) {
        global.tjcStore.set(cacheKey, working).catch(function () {});
      }
      return working;
    };

    wrapped.__tjcOnDemandWrapped = true;
    wrapped.__origFn = orig;
    global.generateTjcImagesProgressive = wrapped;
  }

  // ==================== 4. 零 Emoji 纯简约矢量 SVG UI 控件 ====================

  function BrushIcon(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var s = (props && props.size) || 14;
    var c = (props && props.color) || "currentColor";
    return h("svg", {
      width: s,
      height: s,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: c,
      strokeWidth: 1.7,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { display: "inline-block", flexShrink: 0 }
    }, [
      h("path", { key: "p1", d: "M18.5 3.5 L20.5 5.5 L9.5 16.5 L6 17.5 L7 14 Z" }),
      h("path", { key: "p2", d: "M4 20 H13" })
    ]);
  }

  function RefreshIcon(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var s = (props && props.size) || 13;
    var c = (props && props.color) || "currentColor";
    return h("svg", {
      width: s,
      height: s,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: c,
      strokeWidth: 1.8,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { display: "inline-block", flexShrink: 0 }
    }, [
      h("path", { key: "p1", d: "M20 11 A8 8 0 1 0 18.2 16.2" }),
      h("path", { key: "p2", d: "M20 5 V11 H14" })
    ]);
  }

  function SpinnerIcon(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var s = (props && props.size) || 14;
    var c = (props && props.color) || "currentColor";
    return h("svg", {
      width: s,
      height: s,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: c,
      strokeWidth: 2,
      strokeLinecap: "round",
      className: "animate-spin",
      style: { display: "inline-block", flexShrink: 0 }
    }, [
      h("circle", { key: "c1", cx: "12", cy: "12", r: "9", strokeOpacity: "0.24" }),
      h("path", { key: "p1", d: "M12 3 A9 9 0 0 1 21 12" })
    ]);
  }

  // 设置页独立开关组件
  function TjcBuiltinImgSettingsCard() {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;

    var _tick = React.useState(0);
    var forceTick = _tick[1];
    React.useEffect(function () {
      return subscribe(function () { forceTick(function (v) { return v + 1; }); });
    }, []);

    var enabled = isOnDemandEnabled();
    var isBuiltin = isUsingBuiltinImageMode();

    return h("div", {
      style: {
        marginBottom: "18px",
        padding: "14px 16px",
        borderRadius: "14px",
        background: isBuiltin ? "linear-gradient(135deg, #FBF7F0 0%, #F4ECE0 100%)" : "#F5F5F4",
        border: isBuiltin ? "1px solid rgba(168, 128, 86, 0.34)" : "1px solid #E5E5E5"
      }
    }, [
      h("div", {
        key: "top",
        style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }
      }, [
        h("div", { key: "info", style: { minWidth: 0 } }, [
          h("div", {
            key: "t",
            style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", fontWeight: "700", color: "#3A2B22" }
          }, [
            h(BrushIcon, { key: "i", size: 15, color: "#8C5E35" }),
            h("span", { key: "s" }, "内置生图 · 太疾驰按需点击绘像")
          ]),
          h("div", {
            key: "d",
            style: { fontSize: "11.5px", color: "#786658", marginTop: "4px", lineHeight: 1.5 }
          }, "开启后，太疾驰商品与餐饮列表仅在点击「绘像」时纯内置串行生图，避免并发限流裂图；仅内置生图时生效，外部生图 API 自动不生效。")
        ]),
        h("label", {
          key: "sw",
          style: {
            position: "relative",
            display: "inline-block",
            width: "44px",
            height: "24px",
            flexShrink: 0,
            cursor: "pointer"
          }
        }, [
          h("input", {
            key: "cb",
            type: "checkbox",
            checked: enabled,
            onChange: function (e) { setOnDemandEnabled(e.target.checked); },
            style: { opacity: 0, width: 0, height: 0 }
          }),
          h("span", {
            key: "tr",
            style: {
              position: "absolute",
              inset: 0,
              borderRadius: "999px",
              background: enabled ? "#8FA99D" : "#D1CDC7",
              transition: "background 0.25s ease"
            }
          }),
          h("span", {
            key: "kn",
            style: {
              position: "absolute",
              top: "2px",
              left: enabled ? "22px" : "2px",
              width: "20px",
              height: "20px",
              borderRadius: "50%",
              background: "#FFFFFF",
              boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
              transition: "left 0.25s ease"
            }
          })
        ])
      ]),
      h("div", {
        key: "badge",
        style: {
          marginTop: "9px",
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "3px 9px",
          borderRadius: "999px",
          fontSize: "11px",
          fontWeight: "600",
          background: isBuiltin
            ? (enabled ? "rgba(94, 158, 118, 0.14)" : "rgba(140, 122, 107, 0.12)")
            : "rgba(184, 132, 66, 0.14)",
          color: isBuiltin
            ? (enabled ? "#3C7A57" : "#7A6A5D")
            : "#8C5E26"
        }
      }, isBuiltin
        ? (enabled ? "当前为内置生图 · 本开关已生效" : "当前为内置生图 · 开关已关闭（列表自动生图）")
        : "当前已启用外部生图 API · 本开关自动旁路不生效")
    ]);
  }

  // 卡片/详情按需绘像槽组件
  function TjcOnDemandImgSlot(props) {
    var React = global.React;
    if (!React || !props || !props.item) return null;
    var h = React.createElement;
    var item = props.item;

    var _tick = React.useState(0);
    var forceTick = _tick[1];
    React.useEffect(function () {
      return subscribe(function () { forceTick(function (v) { return v + 1; }); });
    }, []);

    var st = getItemStatus(item);
    var isBusy = st.status === "loading" || st.status === "queued";
    var isErr = st.status === "error";

    var handleTrigger = async function (ev, forceNewSeed) {
      if (ev) {
        ev.stopPropagation();
        ev.preventDefault();
      }
      if (isBusy) return;
      var res = await generateSingleItem(item, { forceNewSeed: Boolean(forceNewSeed) });
      if (res && res.ok && typeof props.onGenerated === "function") {
        props.onGenerated(res.url, res.item);
      }
    };

    // 重绘微按钮模式（用于详情页已有图片且处于内置生图时）
    if (props.regenOnly) {
      if (!isUsingBuiltinImageMode() || !item.image) return null;
      return h("button", {
        type: "button",
        disabled: isBusy,
        onClick: function (ev) { handleTrigger(ev, true); },
        title: "使用内置模型换图重绘",
        style: {
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          padding: "4px 9px",
          borderRadius: "999px",
          border: "1px solid rgba(255,255,255,0.45)",
          background: "rgba(28, 22, 18, 0.62)",
          color: "#F9F3E8",
          fontSize: "11px",
          fontWeight: "600",
          cursor: isBusy ? "wait" : "pointer",
          backdropFilter: "blur(4px)"
        }
      }, [
        isBusy ? h(SpinnerIcon, { key: "sp", size: 12, color: "#F9F3E8" }) : h(RefreshIcon, { key: "rf", size: 12, color: "#F9F3E8" }),
        h("span", { key: "tx" }, isBusy ? "重绘中" : "换图")
      ]);
    }

    if (!shouldShowOnDemandSlot(item)) return null;

    var compact = Boolean(props.compact);
    var labelText = st.status === "queued"
      ? "排队绘像…"
      : st.status === "loading"
        ? "内置绘像中…"
        : isErr
          ? (st.error + " · 重试")
          : "点击绘像";

    return h("button", {
      type: "button",
      disabled: isBusy,
      onClick: function (ev) { handleTrigger(ev, false); },
      style: {
        width: "100%",
        height: compact ? "100%" : "auto",
        minHeight: compact ? "68px" : "120px",
        borderRadius: compact ? "12px" : "16px",
        border: isErr ? "1px dashed rgba(180, 74, 58, 0.55)" : "1px dashed rgba(140, 108, 76, 0.42)",
        background: compact ? "rgba(255, 252, 245, 0.68)" : "linear-gradient(135deg, #FAF6EE 0%, #F1E9DC 100%)",
        color: isErr ? "#A34133" : "#6B523B",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: compact ? "4px" : "7px",
        padding: compact ? "8px 6px" : "16px 12px",
        cursor: isBusy ? "wait" : "pointer",
        fontSize: compact ? "11px" : "12.5px",
        fontWeight: "600",
        transition: "all 0.2s ease"
      }
    }, [
      isBusy
        ? h(SpinnerIcon, { key: "ico", size: compact ? 16 : 20, color: "#8C5E35" })
        : h(BrushIcon, { key: "ico", size: compact ? 15 : 19, color: isErr ? "#A34133" : "#8C5E35" }),
      h("span", { key: "lb" }, labelText),
      !compact && !isBusy && h("span", {
        key: "sub",
        style: { fontSize: "10.5px", color: "#9A846F", fontWeight: "400" }
      }, "纯内置生图 · 按需绘制防限流")
    ]);
  }

  function renderSettingsToggle() {
    var React = global.React;
    if (!React) return null;
    return React.createElement(TjcBuiltinImgSettingsCard, null);
  }

  function renderOnDemandSlot(props) {
    var React = global.React;
    if (!React) return null;
    return React.createElement(TjcOnDemandImgSlot, props);
  }

  // 立即尝试包装 window.generateTjcImagesProgressive 并预热 IndexedDB 图片缓存
  installProgressiveHook();
  ensureIdbImgMapLoaded().catch(function () {});

  global.TjcBuiltinImgEngine = {
    SETTING_LS_KEY: SETTING_LS_KEY,
    IMG_IDB_CACHE_KEY: IMG_IDB_CACHE_KEY,
    isUsingBuiltinImageMode: isUsingBuiltinImageMode,
    isOnDemandEnabled: isOnDemandEnabled,
    setOnDemandEnabled: setOnDemandEnabled,
    shouldUseOnDemand: shouldUseOnDemand,
    shouldShowOnDemandSlot: shouldShowOnDemandSlot,
    getItemStatus: getItemStatus,
    generateSingleItem: generateSingleItem,
    saveItemImageToIdb: saveItemImageToIdb,
    hydrateItemsWithIdbImages: hydrateItemsWithIdbImages,
    lookupCachedImageSync: lookupCachedImageSync,
    installProgressiveHook: installProgressiveHook,
    renderSettingsToggle: renderSettingsToggle,
    renderOnDemandSlot: renderOnDemandSlot
  };
})(window);

