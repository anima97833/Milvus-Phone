/**
 * Milvus/han_workshop_stall_bridge.js
 * 「东汉工坊 · 东汉夜市摊（复刻烧烤摊 × 工坊手作饮品摆摊售卖 × 传讯名士顾客联动）」独立宿主桥接引擎
 *
 * 架构红线：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("night_stall", ...) 热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./复刻烧烤摊.html">，通过双向 postMessage 兼容 file:// 与 http://
 * 3. 只读拉取饮品工坊历史库 milvus_han_workshop_drink_idb，结合独立夜市库 milvus_han_workshop_stall_idb 管理定价/库存/账本
 * 4. 传讯名士真实头像 + 完整 6 维配置 + 开启的世界书 + 记忆胶囊，零卡顿双轨异步买单品评与小费结算
 * 5. 全程零 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000244";
  var PAGE_SRC = encodeURI("./复刻烧烤摊.html") + "?v=" + PAGE_VERSION;
  var AI_REPLY_PREF_KEY = "milvus_stall_ai_reply_enabled";
  var AI_EVENT_THROTTLE_MS = 12000;

  var DRINK_DB_NAME = "milvus_han_workshop_drink_idb";
  var DRINK_DB_VER = 1;
  var DRINK_STORE = "drinks";

  var SKEWER_DB_NAME = "milvus_han_workshop_skewer_idb";
  var SKEWER_DB_VER = 1;
  var SKEWER_STORE = "skewers";

  var TANGHULU_DB_NAME = "milvus_han_workshop_tanghulu_idb";
  var TANGHULU_DB_VER = 1;
  var TANGHULU_STORE = "tanghulus";

  var CAKE_DB_NAME = "milvus_han_workshop_cake_idb";
  var CAKE_DB_VER = 1;
  var CAKE_STORE = "cakes";

  var STALL_DB_NAME = "milvus_han_workshop_stall_idb";
  var STALL_DB_VER = 1;
  var STORE_MENU = "menu_config";
  var STORE_LEDGER = "sales_ledger";

  var _stallDbPromise = null;
  var _reactQueue = [];
  var _reactBusy = false;
  var _lastAiCallAt = 0;

  function getAiReplyEnabled() {
    try {
      if (global.localStorage) {
        var v = global.localStorage.getItem(AI_REPLY_PREF_KEY);
        if (v === "1" || v === "true") return true;
        if (v === "0" || v === "false") return false;
      }
    } catch (_) {}
    return false;
  }

  function setAiReplyEnabled(flag) {
    var on = Boolean(flag);
    try {
      if (global.localStorage) {
        global.localStorage.setItem(AI_REPLY_PREF_KEY, on ? "1" : "0");
      }
    } catch (_) {}
    return on;
  }

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function parseSingleObjectSafe(raw) {
    var cleaned = String(raw || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json|```/gi, "")
      .trim();
    var direct = safeJsonParse(cleaned, null);
    if (direct && typeof direct === "object" && !Array.isArray(direct)) return direct;
    var m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      var parsed = safeJsonParse(m[0], null);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    }
    return null;
  }

  // ==================== 1. IndexedDB：夜市独立库 + 饮品工坊只读库 ====================

  function openStallDB() {
    if (_stallDbPromise) return _stallDbPromise;
    _stallDbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(STALL_DB_NAME, STALL_DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_MENU)) {
          db.createObjectStore(STORE_MENU, { keyPath: "drinkId" });
        }
        if (!db.objectStoreNames.contains(STORE_LEDGER)) {
          db.createObjectStore(STORE_LEDGER, { keyPath: "id" });
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) { _stallDbPromise = null; reject(ev.target.error); };
    });
    return _stallDbPromise;
  }

  async function readCraftedDrinksFromDrinkDB(customReader) {
    if (typeof customReader === "function") {
      return (await customReader()) || [];
    }
    var list = [];
    try {
      if (typeof indexedDB !== "undefined") {
        var db = await new Promise(function (resolve, reject) {
          var req = indexedDB.open(DRINK_DB_NAME, DRINK_DB_VER);
          req.onupgradeneeded = function (ev) {
            var d = ev.target.result;
            if (!d.objectStoreNames.contains(DRINK_STORE)) {
              d.createObjectStore(DRINK_STORE, { keyPath: "id" });
            }
          };
          req.onsuccess = function (ev) { resolve(ev.target.result); };
          req.onerror = function (ev) { reject(ev.target.error); };
        });
        list = await new Promise(function (resolve) {
          try {
            var tx = db.transaction(DRINK_STORE, "readonly");
            var req = tx.objectStore(DRINK_STORE).getAll();
            req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
            req.onerror = function () { resolve([]); };
          } catch (_) { resolve([]); }
        });
        try { db.close(); } catch (_) {}
      }
    } catch (_) {
      list = [];
    }

    return list
      .filter(function (it) { return it && it.id && (it.cakeName || it.drinkName || it.name); })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
      .slice(0, 24)
      .map(function (it) {
        return {
          drinkId: String(it.id),
          name: String(it.cakeName || it.drinkName || it.name || "曲水特调").trim().slice(0, 24),
          desc: String(it.cakeDesc || it.desc || it.description || "东汉工坊亲手调制的特调饮品").trim().slice(0, 220),
          recipe: (it.recipe && typeof it.recipe === "object") ? it.recipe : null,
          posterDataUrl: String(it.posterDataUrl || ""),
          makerName: String(it.charName || "自制"),
          createdAt: Number(it.createdAt || Date.now())
        };
      });
  }

  async function getAllMenuConfigs() {
    try {
      var db = await openStallDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_MENU, "readonly");
        var req = tx.objectStore(STORE_MENU).getAll();
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
    } catch (_) {
      return [];
    }
  }

  async function saveMenuConfig(cfg) {
    if (!cfg || !cfg.drinkId) throw new Error("缺少饮品 ID");
    var clean = {
      drinkId: String(cfg.drinkId),
      listed: Boolean(cfg.listed),
      price: Math.max(5, Math.min(999, Math.round(Number(cfg.price) || 45))),
      stock: Math.max(0, Math.min(99, Math.round(Number(cfg.stock) || 0))),
      soldCount: Math.max(0, Math.round(Number(cfg.soldCount) || 0)),
      updatedAt: Date.now()
    };
    try {
      var db = await openStallDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_MENU, "readwrite");
        tx.objectStore(STORE_MENU).put(clean);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
    } catch (_) {}
    return clean;
  }

  async function getMergedCraftMenu(customDrinkReader) {
    var drinks = await readCraftedDrinksFromDrinkDB(customDrinkReader);
    var configs = await getAllMenuConfigs();
    var cfgMap = {};
    for (var i = 0; i < configs.length; i++) {
      cfgMap[configs[i].drinkId] = configs[i];
    }
    return drinks.map(function (d, idx) {
      var c = cfgMap[d.drinkId];
      return {
        drinkId: d.drinkId,
        name: d.name,
        desc: d.desc,
        recipe: d.recipe || null,
        posterDataUrl: d.posterDataUrl,
        makerName: d.makerName,
        createdAt: d.createdAt,
        // 默认前 3 款自动上架，方便玩家进夜市立刻开卖
        listed: c ? Boolean(c.listed) : (idx < 3),
        price: c ? c.price : 45,
        stock: c ? c.stock : 5,
        soldCount: c ? c.soldCount : 0
      };
    });
  }

  async function readCraftedSkewersFromSkewerDB(customReader) {
    if (typeof customReader === "function") {
      return (await customReader()) || [];
    }
    var list = [];
    try {
      if (typeof indexedDB !== "undefined") {
        var db = await new Promise(function (resolve, reject) {
          var req = indexedDB.open(SKEWER_DB_NAME, SKEWER_DB_VER);
          req.onupgradeneeded = function (ev) {
            var d = ev.target.result;
            if (!d.objectStoreNames.contains(SKEWER_STORE)) {
              d.createObjectStore(SKEWER_STORE, { keyPath: "id" });
            }
          };
          req.onsuccess = function (ev) { resolve(ev.target.result); };
          req.onerror = function (ev) { reject(ev.target.error); };
        });
        list = await new Promise(function (resolve) {
          try {
            var tx = db.transaction(SKEWER_STORE, "readonly");
            var req = tx.objectStore(SKEWER_STORE).getAll();
            req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
            req.onerror = function () { resolve([]); };
          } catch (_) { resolve([]); }
        });
        try { db.close(); } catch (_) {}
      }
    } catch (_) {
      list = [];
    }

    return list
      .filter(function (it) { return it && it.id && (it.cakeName || it.title || it.name); })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
      .slice(0, 24)
      .map(function (it) {
        return {
          skewerId: String(it.id),
          menuKey: "skewer_" + String(it.id),
          name: String(it.cakeName || it.title || it.name || "烟火烤串").trim().slice(0, 24),
          desc: String(it.cakeDesc || it.desc || "东汉烤串工坊亲手研制的烤串").trim().slice(0, 220),
          spriteDataUrl: String(it.spriteDataUrl || ""),
          posterDataUrl: String(it.posterDataUrl || ""),
          skewerRecipe: (it.skewerRecipe && typeof it.skewerRecipe === "object") ? it.skewerRecipe : null,
          makerName: String(it.charName || "自制"),
          createdAt: Number(it.createdAt || Date.now())
        };
      });
  }

  async function getMergedCraftSkewers(customSkewerReader) {
    var skewers = await readCraftedSkewersFromSkewerDB(customSkewerReader);
    var configs = await getAllMenuConfigs();
    var cfgMap = {};
    for (var i = 0; i < configs.length; i++) {
      cfgMap[configs[i].drinkId] = configs[i];
    }
    return skewers.map(function (s, idx) {
      var key = s.menuKey || ("skewer_" + s.skewerId);
      var c = cfgMap[key];
      return {
        skewerId: s.skewerId,
        menuKey: key,
        drinkId: key,
        name: s.name,
        desc: s.desc,
        spriteDataUrl: s.spriteDataUrl,
        posterDataUrl: s.posterDataUrl,
        skewerRecipe: s.skewerRecipe || null,
        makerName: s.makerName,
        createdAt: s.createdAt,
        // 默认前 4 款自动上架，直接替换夜市摊烤串种类
        listed: c ? Boolean(c.listed) : (idx < 4),
        price: c ? c.price : 28,
        stock: c ? c.stock : 8,
        soldCount: c ? c.soldCount : 0
      };
    });
  }

  async function readAllFromReadonlyIDB(dbName, dbVer, storeName) {
    try {
      if (typeof indexedDB === "undefined") return [];
      var db = await new Promise(function (resolve, reject) {
        var req = indexedDB.open(dbName, dbVer);
        req.onupgradeneeded = function (ev) {
          var d = ev.target.result;
          if (!d.objectStoreNames.contains(storeName)) {
            d.createObjectStore(storeName, { keyPath: "id" });
          }
        };
        req.onsuccess = function (ev) { resolve(ev.target.result); };
        req.onerror = function (ev) { reject(ev.target.error); };
      });
      var list = await new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, "readonly");
          var req = tx.objectStore(storeName).getAll();
          req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
          req.onerror = function () { resolve([]); };
        } catch (_) { resolve([]); }
      });
      try { db.close(); } catch (_) {}
      return list;
    } catch (_) {
      return [];
    }
  }

  async function readCraftedTanghulusFromDB(customReader) {
    var list = typeof customReader === "function"
      ? ((await customReader()) || [])
      : await readAllFromReadonlyIDB(TANGHULU_DB_NAME, TANGHULU_DB_VER, TANGHULU_STORE);
    return list
      .filter(function (it) { return it && it.id && (it.cakeName || it.title || it.name); })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
      .slice(0, 24)
      .map(function (it) {
        return {
          tanghuluId: String(it.id),
          menuKey: "tanghulu_" + String(it.id),
          name: String(it.cakeName || it.title || it.name || "锦绣糖葫芦").trim().slice(0, 24),
          desc: String(it.cakeDesc || it.desc || "锦绣糖坊亲手研制的冰糖葫芦").trim().slice(0, 220),
          spriteDataUrl: String(it.spriteDataUrl || ""),
          posterDataUrl: String(it.posterDataUrl || ""),
          tanghuluRecipe: (it.tanghuluRecipe && typeof it.tanghuluRecipe === "object") ? it.tanghuluRecipe : null,
          makerName: String(it.charName || "自制"),
          createdAt: Number(it.createdAt || Date.now())
        };
      });
  }

  async function getMergedCraftTanghulus(customReader) {
    var items = await readCraftedTanghulusFromDB(customReader);
    var configs = await getAllMenuConfigs();
    var cfgMap = {};
    for (var i = 0; i < configs.length; i++) cfgMap[configs[i].drinkId] = configs[i];
    return items.map(function (t, idx) {
      var key = t.menuKey || ("tanghulu_" + t.tanghuluId);
      var c = cfgMap[key];
      return {
        tanghuluId: t.tanghuluId,
        menuKey: key,
        drinkId: key,
        name: t.name,
        desc: t.desc,
        spriteDataUrl: t.spriteDataUrl,
        posterDataUrl: t.posterDataUrl,
        tanghuluRecipe: t.tanghuluRecipe || null,
        makerName: t.makerName,
        createdAt: t.createdAt,
        listed: c ? Boolean(c.listed) : (idx < 4),
        price: c ? c.price : 25,
        stock: c ? c.stock : 8,
        soldCount: c ? c.soldCount : 0
      };
    });
  }

  async function readCraftedCakesFromDB(customReader) {
    var list = typeof customReader === "function"
      ? ((await customReader()) || [])
      : await readAllFromReadonlyIDB(CAKE_DB_NAME, CAKE_DB_VER, CAKE_STORE);
    return list
      .filter(function (it) { return it && it.id && (it.cakeName || it.title || it.name); })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
      .slice(0, 24)
      .map(function (it) {
        return {
          cakeId: String(it.id),
          menuKey: "cake_" + String(it.id),
          name: String(it.cakeName || it.title || it.name || "暖光手作蛋糕").trim().slice(0, 24),
          desc: String(it.cakeDesc || it.desc || "东汉工坊亲手裱花的手作糕点").trim().slice(0, 220),
          spriteDataUrl: String(it.spriteDataUrl || ""),
          posterDataUrl: String(it.posterDataUrl || ""),
          edition: String(it.edition || "modern"),
          makerName: String(it.charName || "自制"),
          createdAt: Number(it.createdAt || Date.now())
        };
      });
  }

  async function getMergedCraftCakes(customReader) {
    var items = await readCraftedCakesFromDB(customReader);
    var configs = await getAllMenuConfigs();
    var cfgMap = {};
    for (var i = 0; i < configs.length; i++) cfgMap[configs[i].drinkId] = configs[i];
    return items.map(function (k, idx) {
      var key = k.menuKey || ("cake_" + k.cakeId);
      var c = cfgMap[key];
      return {
        cakeId: k.cakeId,
        menuKey: key,
        drinkId: key,
        name: k.name,
        desc: k.desc,
        spriteDataUrl: k.spriteDataUrl,
        posterDataUrl: k.posterDataUrl,
        edition: k.edition,
        makerName: k.makerName,
        createdAt: k.createdAt,
        listed: c ? Boolean(c.listed) : (idx < 4),
        price: c ? c.price : 55,
        stock: c ? c.stock : 6,
        soldCount: c ? c.soldCount : 0
      };
    });
  }

  async function putLedgerRecord(rec) {
    try {
      var db = await openStallDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_LEDGER, "readwrite");
        tx.objectStore(STORE_LEDGER).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
    } catch (_) {}
    return rec;
  }

  async function listSalesLedger(limit) {
    try {
      var db = await openStallDB();
      var all = await new Promise(function (resolve) {
        var tx = db.transaction(STORE_LEDGER, "readonly");
        var req = tx.objectStore(STORE_LEDGER).getAll();
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
      all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return all.slice(0, limit || 120);
    } catch (_) {
      return [];
    }
  }

  function computeLedgerSummary(records) {
    var list = Array.isArray(records) ? records : [];
    var todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    var t0 = todayStart.getTime();

    var todayRevenue = 0;
    var totalRevenue = 0;
    var craftDrinksSold = 0;
    var itemStats = {};
    var guestStats = {};

    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r) continue;
      var paid = Number(r.totalPaid || r.basePrice || 0);
      totalRevenue += paid;
      if ((r.createdAt || 0) >= t0) todayRevenue += paid;
      if (r.itemType === "craft_drink") craftDrinksSold++;

      var iKey = r.itemName || "未知餐品";
      if (!itemStats[iKey]) {
        itemStats[iKey] = { name: iKey, itemType: r.itemType || "skewer", count: 0, revenue: 0 };
      }
      itemStats[iKey].count++;
      itemStats[iKey].revenue += paid;

      var gKey = r.charId || r.charName || "guest";
      if (!guestStats[gKey]) {
        guestStats[gKey] = {
          charId: r.charId || "",
          charName: r.charName || "广陵食客",
          charAvatar: r.charAvatar || "",
          visits: 0,
          spent: 0
        };
      }
      guestStats[gKey].visits++;
      guestStats[gKey].spent += paid;
      if (!guestStats[gKey].charAvatar && r.charAvatar) guestStats[gKey].charAvatar = r.charAvatar;
    }

    var hotItems = Object.keys(itemStats).map(function (k) { return itemStats[k]; })
      .sort(function (a, b) { return b.count - a.count || b.revenue - a.revenue; })
      .slice(0, 8);

    var topGuests = Object.keys(guestStats).map(function (k) { return guestStats[k]; })
      .sort(function (a, b) { return b.spent - a.spent || b.visits - a.visits; })
      .slice(0, 8);

    return {
      todayRevenue: todayRevenue,
      totalRevenue: totalRevenue,
      totalOrders: list.length,
      craftDrinksSold: craftDrinksSold,
      hotItems: hotItems,
      topGuests: topGuests,
      recentSales: list.slice(0, 40)
    };
  }

  // ==================== 2. 传讯名士、心纸居立绘与全链路上下文采集 ====================

  async function resolveSpriteUrl(raw) {
    if (!raw) return "";
    var val = raw;
    if (typeof val === "object") {
      val = val.url || val.src || val.dataUrl || val.id || "";
    }
    if (typeof val !== "string" || !val.trim()) return "";
    val = val.trim();
    if (
      val.indexOf("data:") === 0 ||
      val.indexOf("http://") === 0 ||
      val.indexOf("https://") === 0 ||
      val.indexOf("./") === 0 ||
      val.indexOf("/") === 0 ||
      val.indexOf("blob:") === 0
    ) {
      return val;
    }
    if (typeof global.resolveAvatarUrl === "function") {
      try {
        var resolved = await Promise.resolve(global.resolveAvatarUrl(val, ""));
        if (resolved && typeof resolved === "string") return resolved;
      } catch (_) {}
    }
    return val;
  }

  async function readMansionSpritesMap(customReader) {
    if (typeof customReader === "function") {
      return (await customReader()) || {};
    }
    var rawMap = null;
    // 一级数据源：心纸居 IndexedDB (USER_SETTINGS / mansion_character_sprites)
    try {
      if (typeof global.openDB === "function" && global.STORES && global.STORES.USER_SETTINGS) {
        var db = await global.openDB();
        rawMap = await new Promise(function (resolve) {
          try {
            var tx = db.transaction(global.STORES.USER_SETTINGS, "readonly");
            var req = tx.objectStore(global.STORES.USER_SETTINGS).get("mansion_character_sprites");
            req.onsuccess = function () {
              var val = req.result && req.result.value;
              resolve(val && typeof val === "object" ? val : null);
            };
            req.onerror = function () { resolve(null); };
          } catch (_) { resolve(null); }
        });
      }
    } catch (_) {
      rawMap = null;
    }

    // 二级数据源：localStorage 降级 (t8_mansion_custom_avatars)
    if (!rawMap && global.localStorage) {
      var localMap = safeJsonParse(global.localStorage.getItem("t8_mansion_custom_avatars") || "null", null);
      if (localMap && typeof localMap === "object") rawMap = localMap;
    }

    if (!rawMap || typeof rawMap !== "object") return {};

    var out = {};
    var keys = Object.keys(rawMap);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var arr = Array.isArray(rawMap[k]) ? rawMap[k] : (rawMap[k] ? [rawMap[k]] : []);
      var resolvedList = [];
      for (var j = 0; j < arr.length && resolvedList.length < 3; j++) {
        var url = await resolveSpriteUrl(arr[j]);
        if (url) resolvedList.push(url);
      }
      if (resolvedList.length > 0) out[k] = resolvedList;
    }
    return out;
  }

  function attachMansionSprites(customers, spritesMap) {
    var map = spritesMap || {};
    return customers.map(function (c) {
      var cid = String(c.charId || "");
      var cname = String(c.name || "");
      var sprites = map[cid] || map["char_" + cid] || map[cname] || [];
      if (!Array.isArray(sprites)) sprites = [];
      return Object.assign({}, c, {
        mansionSprites: sprites,
        sprite: sprites[0] || ""
      });
    });
  }

  async function loadMessengerCustomers(opts) {
    var spritesMap = await readMansionSpritesMap(opts && opts.customSpritesReader);

    // 优先复用 StarIsleSeaAI.syncIdentities（已内置全链路情侣空间同源头像解析 + 6维配置）
    if (global.StarIsleSeaAI && typeof global.StarIsleSeaAI.syncIdentities === "function") {
      try {
        var synced = await global.StarIsleSeaAI.syncIdentities();
        if (synced && Array.isArray(synced.characters) && synced.characters.length > 0) {
          var mapped = synced.characters.map(function (c) {
            return {
              charId: String(c.charIdStr || c.charId || c.id || "").replace(/^char_/, ""),
              name: c.name,
              avatar: c.avatar || "",
              mbti: c.mbti || "",
              constellation: c.constellation || "",
              speakingStyle: c.speakingStyle || "",
              personality: c.personality || "",
              background: c.background || ""
            };
          });
          return {
            userPersona: synced.userPersona || { name: "主公" },
            customers: attachMansionSprites(mapped, spritesMap)
          };
        }
      } catch (_) {}
    }

    // 兜底直接读取 chatCharacterStore / t8_chat_list
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var fromDb = await global.chatCharacterStore.getAll();
        if (Array.isArray(fromDb) && fromDb.length > 0) rawList = fromDb;
      }
    } catch (_) {}
    if (rawList.length === 0 && global.localStorage) {
      rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
    }

    var customers = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!c || typeof c !== "object" || c.isGroup || c.type === "group") continue;
      var cidStr = String(c.id || "").trim();
      if (!cidStr || /avatar|config|setting|cache|meta/i.test(cidStr)) continue;
      var pf = c.profile || {};
      var name = String(c.name || pf.name || "").trim();
      if (!name) continue;
      customers.push({
        charId: cidStr,
        name: name,
        avatar: String(c.avatar || pf.avatar || ""),
        mbti: String(pf.mbti || c.mbti || ""),
        constellation: String(pf.constellation || c.constellation || ""),
        speakingStyle: String(pf.style || pf.speakingStyle || pf.languageStyle || c.style || ""),
        personality: String(pf.personality || c.personality || ""),
        background: String(pf.background || pf.description || c.background || "")
      });
    }
    return { userPersona: { name: "主公" }, customers: attachMansionSprites(customers, spritesMap) };
  }

  async function readEnabledWorldBook(maxChars) {
    var limit = maxChars || 700;
    try {
      if (global.StarIsleSeaAI && typeof global.StarIsleSeaAI.readWorldBookSummary === "function") {
        var s = await global.StarIsleSeaAI.readWorldBookSummary(limit);
        if (s) return String(s);
      }
    } catch (_) {}
    try {
      if (typeof global.getWorldBookContext === "function") {
        var wb = await global.getWorldBookContext();
        if (wb && String(wb).trim()) return String(wb).trim().slice(0, limit);
      }
    } catch (_) {}
    return "";
  }

  async function readCapsulesForChar(charId) {
    if (!charId) return "";
    try {
      if (global.StarIsleSeaAI && typeof global.StarIsleSeaAI.readCompanionCapsules === "function") {
        return String((await global.StarIsleSeaAI.readCompanionCapsules(charId, 500)) || "");
      }
    } catch (_) {}
    return "";
  }

  // ==================== 3. 名士买单 AI 品评与小费引擎 ====================

  function buildLocalFallbackReaction(sale) {
    var price = Number(sale.basePrice || 45);
    var exact = Boolean(sale.isExactMatch);
    var tip = exact ? (price >= 120 ? 0 : Math.floor(Math.random() * 14) + 6) : 0;
    var comment = exact
      ? (price >= 150
        ? "「你这杯「" + sale.itemName + "」定价倒是敢开口，不过滋味确实不差，钱给你放案上了。」"
        : "「这杯「" + sale.itemName + "」调得合我心意，顺手多留几钱作茶资。」")
      : "「我原本点的不是这道，罢了，既然端上来了便尝一口，下回别端错了。」";
    return {
      comment: comment,
      moodTag: exact ? (price >= 150 ? "吐槽买单" : "满意打赏") : "将就收下",
      tipAmount: tip
    };
  }

  async function callGuestReactionLlm(sale, charObj, userName, opts) {
    var customFn = opts && typeof opts.customLlmFn === "function" ? opts.customLlmFn : null;
    if (!customFn && typeof global.sendToLLM !== "function") {
      return buildLocalFallbackReaction(sale);
    }

    var sixLines = [
      "- 角色姓名与ID：" + charObj.name + "（ID：" + charObj.charId + "）"
    ];
    if (charObj.mbti) sixLines.push("- MBTI：" + charObj.mbti);
    if (charObj.constellation) sixLines.push("- 星座：" + charObj.constellation);
    if (charObj.speakingStyle) sixLines.push("- 语言风格（必须100%严格遵从）：" + String(charObj.speakingStyle).slice(0, 260));
    if (charObj.personality) sixLines.push("- 性格特点：" + String(charObj.personality).slice(0, 220));
    if (charObj.background) sixLines.push("- 个人背景：" + String(charObj.background).slice(0, 240));

    var wb = await readEnabledWorldBook(600);
    var caps = await readCapsulesForChar(charObj.charId);
    var priceNote = sale.basePrice >= 150
      ? "（注意：摊主把这杯定价高达 " + sale.basePrice + " 钱，明显在整活溢价/宰客，请按你自己的性格和身家自然吐槽、砍价或豪爽买单！）"
      : (sale.basePrice <= 20 ? "（定价很实惠仅 " + sale.basePrice + " 钱）" : "");

    var eventType = String(sale.eventType || "serve_complete");
    var eventScene = "";
    if (eventType === "wrong_item") {
      eventScene = "【突发状况：上错餐品】你原本点的是「" + (sale.wantedItemName || "所点餐品") + "」，摊主却端来了「" + (sale.itemName || "别的东西") + "」。请按你的真实性格自然表示拒收、纠正或轻声调侃（tipAmount 必须为 0）。";
    } else if (eventType === "burnt_item") {
      eventScene = "【突发状况：火候不对】摊主把" + (sale.cookStatus === "raw" ? "还没烤熟夹生的" : "烤焦发黑的") + "「" + (sale.itemName || "烤串") + "」端给了你。请按你的真实性格吐槽火候或拒收（tipAmount 必须为 0）。";
    } else if (eventType === "timeout") {
      eventScene = "【突发状况：时辰已过】你等了许久（「" + (sale.wantedItemName || "所点餐品") + "」始终未上齐），时辰已过准备拂袖离席。请按你的真实性格留下一句简短告辞或微愠之语（tipAmount 必须为 0）。";
    } else {
      eventScene = [
        "【本次消费详情】",
        "- 你所点餐品：" + (sale.wantedItemName || sale.itemName),
        "- 摊主实际端给你：" + sale.itemName + (sale.itemType === "craft_drink" ? "（摊主在东汉饮品工坊亲手调制的特调！）" : ""),
        sale.itemDesc ? "- 饮品真实配方与外观：" + sale.itemDesc : "",
        sale.stars ? "- 综合服务星级：" + sale.stars + "星（满分3星）" : "",
        "- 标价：" + sale.basePrice + " 钱 " + priceNote
      ].filter(Boolean).join("\n");
    }

    var sysPrompt = [
      "你现在就是「" + charObj.name + "」，此刻正坐在「" + userName + "」摆的东汉夜市烧烤饮品摊前。",
      "【你的完整 6 维设定（最高优先级，绝不 OOC、绝不写成油腻套话或客服腔）】\n" + sixLines.join("\n"),
      "严格要求：仅输出合法 JSON，comment 控制在 18~60 字，完全用你本人的说话口吻和断句，绝不使用任何 Emoji；tipAmount 为 0~35 的整数小费（非正常成交事件必须为 0）。"
    ].join("\n\n");

    var userPrompt = [
      wb ? "【世界书背景】" + wb : "",
      caps ? "【你们近期记忆胶囊】" + caps : "",
      eventScene,
      '请严格返回 JSON：{"comment":"18~60字贴合本人说话风格的台词","moodTag":"2~5字反应标签","tipAmount":0}'
    ].filter(Boolean).join("\n");

    var lastErr = null;
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        var raw = "";
        if (customFn) {
          raw = String((await customFn([
            { role: "system", content: sysPrompt },
            { role: "user", content: userPrompt }
          ])) || "");
        } else {
          raw = await new Promise(function (resolve, reject) {
            global.sendToLLM(
              [
                { role: "system", content: sysPrompt },
                { role: "user", content: userPrompt }
              ],
              { disableMCP: true, temperature: 0.88, top_p: 0.92, max_tokens: 420 },
              function (res) { resolve(String(res || "")); },
              function (err) { reject(new Error(String(err || "LLM_ERR"))); }
            );
          });
        }
        var parsed = parseSingleObjectSafe(raw);
        if (parsed && parsed.comment) {
          return {
            comment: String(parsed.comment).trim().slice(0, 95),
            moodTag: String(parsed.moodTag || "夜市尝鲜").trim().slice(0, 8),
            tipAmount: Math.max(0, Math.min(50, Math.round(Number(parsed.tipAmount) || 0)))
          };
        }
      } catch (err) {
        lastErr = err;
      }
      if (attempt === 0) await delay(1000);
    }
    return buildLocalFallbackReaction(sale);
  }

  /**
   * 核心成交落盘：立刻扣库存 + 写账本 + 返回初始结果，并可异步触发名士 AI 品评与追加小费
   */
  async function recordSaleAndReact(payload, opts) {
    var p = payload || {};
    var now = Date.now();
    var basePrice = Math.max(5, Math.min(999, Math.round(Number(p.basePrice) || 30)));
    var rec = {
      id: "sale_" + now + "_" + Math.random().toString(36).slice(2, 6),
      charId: String(p.charId || ""),
      charName: String(p.charName || "广陵食客"),
      charAvatar: String(p.charAvatar || ""),
      isHostChar: Boolean(p.isHostChar),
      itemType: String(p.itemType || "skewer"),
      itemId: String(p.itemId || ""),
      itemName: String(p.itemName || "夜市餐品"),
      itemDesc: String(p.itemDesc || ""),
      wantedItemName: String(p.wantedItemName || p.itemName || ""),
      isExactMatch: p.isExactMatch !== false,
      basePrice: basePrice,
      tipAmount: 0,
      totalPaid: basePrice,
      comment: "",
      moodTag: "成交入账",
      createdAt: now
    };

    // 若售出的是工坊手作饮品或手作烤串，统一扣减库存并增加销量
    var updatedMenu = null;
    var craftIds = Array.isArray(p.craftDrinkIds) && p.craftDrinkIds.length > 0
      ? p.craftDrinkIds.slice()
      : (rec.itemType === "craft_drink" && rec.itemId ? [rec.itemId] : []);
    if (Array.isArray(p.craftSkewerIds) && p.craftSkewerIds.length > 0) {
      for (var si = 0; si < p.craftSkewerIds.length; si++) {
        var sid = String(p.craftSkewerIds[si] || "");
        if (sid) craftIds.push(sid.indexOf("skewer_") === 0 ? sid : ("skewer_" + sid));
      }
    }
    if (Array.isArray(p.craftTanghuluIds) && p.craftTanghuluIds.length > 0) {
      for (var ti = 0; ti < p.craftTanghuluIds.length; ti++) {
        var tid = String(p.craftTanghuluIds[ti] || "");
        if (tid) craftIds.push(tid.indexOf("tanghulu_") === 0 ? tid : ("tanghulu_" + tid));
      }
    }
    if (Array.isArray(p.craftCakeIds) && p.craftCakeIds.length > 0) {
      for (var ki = 0; ki < p.craftCakeIds.length; ki++) {
        var kid = String(p.craftCakeIds[ki] || "");
        if (kid) craftIds.push(kid.indexOf("cake_") === 0 ? kid : ("cake_" + kid));
      }
    }
    if (craftIds.length > 0) {
      var allCfg = await getAllMenuConfigs();
      for (var ci = 0; ci < craftIds.length; ci++) {
        var cid = String(craftIds[ci] || "");
        if (!cid) continue;
        var exist = allCfg.find(function (c) { return c.drinkId === cid; });
        updatedMenu = await saveMenuConfig({
          drinkId: cid,
          listed: exist ? exist.listed : true,
          price: exist ? exist.price : basePrice,
          stock: Math.max(0, (exist ? exist.stock : 5) - 1),
          soldCount: (exist ? exist.soldCount : 0) + 1
        });
        // 更新内存缓存以便同单多杯同款能连续扣减
        if (exist) {
          exist.stock = updatedMenu.stock;
          exist.soldCount = updatedMenu.soldCount;
        } else {
          allCfg.push(updatedMenu);
        }
      }
    }

    // 系统默认小费与短评（AI 开关关闭时直接采用，零 LLM 消耗）
    var sysTip = Math.max(0, Math.min(80, Math.round(Number(p.systemTip) || 0)));
    rec.tipAmount = sysTip;
    rec.totalPaid = rec.basePrice + rec.tipAmount;
    rec.comment = String(p.systemComment || "").trim().slice(0, 95);
    rec.moodTag = String(p.systemMoodTag || "成交入账").trim().slice(0, 8);
    await putLedgerRecord(rec);

    var aiOn = (opts && typeof opts.forceAi === "boolean") ? opts.forceAi : getAiReplyEnabled();
    var reaction = null;
    var usedAi = false;
    if (aiOn && rec.isHostChar && rec.charId) {
      var nowTs = Date.now();
      var bypass = Boolean(opts && opts.bypassThrottle);
      if (bypass || (nowTs - _lastAiCallAt >= AI_EVENT_THROTTLE_MS)) {
        _lastAiCallAt = nowTs;
        var roster = await loadMessengerCustomers(opts);
        var charObj = roster.customers.find(function (c) { return String(c.charId) === rec.charId; }) || {
          charId: rec.charId,
          name: rec.charName
        };
        reaction = await callGuestReactionLlm(
          Object.assign({}, rec, { eventType: "serve_complete", stars: p.stars || 3 }),
          charObj,
          roster.userPersona.name || "主公",
          opts
        );
        usedAi = true;
        rec.tipAmount = Math.max(sysTip, reaction.tipAmount || 0);
        rec.totalPaid = rec.basePrice + rec.tipAmount;
        rec.comment = reaction.comment || rec.comment;
        rec.moodTag = reaction.moodTag || "夜市尝鲜";
        await putLedgerRecord(rec);
      }
    }

    return {
      sale: rec,
      updatedMenu: updatedMenu,
      usedAi: usedAi
    };
  }

  /**
   * 经营事件 AI 反应（wrong_item / burnt_item / timeout），受 AI 回复开关与 12s 节流保护
   */
  async function handleGuestEvent(payload, opts) {
    var p = payload || {};
    var aiOn = (opts && typeof opts.forceAi === "boolean") ? opts.forceAi : getAiReplyEnabled();
    if (!aiOn || !p.isHostChar || !p.charId) {
      return { ok: true, skippedAi: true };
    }
    var nowTs = Date.now();
    var bypass = Boolean(opts && opts.bypassThrottle);
    if (!bypass && (nowTs - _lastAiCallAt < AI_EVENT_THROTTLE_MS)) {
      return { ok: true, skippedAi: true, throttled: true };
    }
    _lastAiCallAt = nowTs;
    var roster = await loadMessengerCustomers(opts);
    var charObj = roster.customers.find(function (c) { return String(c.charId) === String(p.charId); }) || {
      charId: String(p.charId),
      name: String(p.charName || "广陵名士")
    };
    var reaction = await callGuestReactionLlm({
      eventType: String(p.eventType || "wrong_item"),
      itemName: String(p.itemName || ""),
      wantedItemName: String(p.wantedItemName || ""),
      cookStatus: String(p.cookStatus || ""),
      basePrice: Number(p.basePrice || 0),
      isExactMatch: false
    }, charObj, roster.userPersona.name || "主公", opts);
    return {
      ok: true,
      skippedAi: false,
      reaction: {
        charId: charObj.charId,
        charName: charObj.name,
        charAvatar: String(p.charAvatar || charObj.avatar || ""),
        eventType: String(p.eventType || "wrong_item"),
        comment: reaction.comment || "",
        moodTag: reaction.moodTag || "微露异色",
        tipAmount: 0
      }
    };
  }

  async function forwardLedgerToChat(payload) {
    var charId = String((payload && payload.charId) || "").trim();
    var text = String((payload && payload.text) || "").trim();
    if (!charId || !text) throw new Error("请选择传讯对象并确保战报内容非空");

    var msgObj = {
      id: "stall_fwd_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      text: text,
      isMe: true,
      timestamp: Date.now(),
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    if (global.chatMessageStore && typeof global.chatMessageStore.addMessage === "function") {
      await global.chatMessageStore.addMessage(charId, msgObj);
    } else if (global.localStorage) {
      var k = "t8_chat_messages_" + charId;
      var arr = safeJsonParse(global.localStorage.getItem(k) || "[]", []);
      arr.push(msgObj);
      global.localStorage.setItem(k, JSON.stringify(arr));
    }
    return { ok: true, message: "已将夜市营业战报发往传讯" };
  }

  // ==================== 4. 宿主全屏 iframe 容器 + 热插拔注册 ====================

  function setDesktopPetPaused(flag) {
    try {
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(Boolean(flag));
      }
    } catch (_) {}
  }

  function NightStallWorkshopPage(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var onClose = props && props.onClose;
    var iframeRef = useRef(null);

    useEffect(function () {
      setDesktopPetPaused(true);
      return function () { setDesktopPetPaused(false); };
    }, []);

    useEffect(function () {
      function replyToFrame(type, reqId, payload) {
        try {
          if (iframeRef.current && iframeRef.current.contentWindow) {
            iframeRef.current.contentWindow.postMessage(
              Object.assign({ type: type, reqId: reqId || "" }, payload || {}),
              "*"
            );
          }
        } catch (_) {}
      }

      function onMessage(e) {
        if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
        var data = e.data;
        if (!data || typeof data !== "object" || typeof data.type !== "string") return;
        if (data.type.indexOf("WORKSHOP_STALL_") !== 0) return;

        var reqId = data.reqId || "";

        if (data.type === "WORKSHOP_STALL_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }

        if (data.type === "WORKSHOP_STALL_INIT" || data.type === "WORKSHOP_STALL_REFRESH_DRINKS") {
          Promise.all([
            loadMessengerCustomers(),
            getMergedCraftMenu(),
            getMergedCraftSkewers(),
            getMergedCraftTanghulus(),
            getMergedCraftCakes(),
            listSalesLedger(120)
          ]).then(function (arr) {
            replyToFrame(data.type + "_RES", reqId, {
              ok: true,
              data: {
                userPersona: arr[0].userPersona,
                customers: arr[0].customers,
                craftDrinks: arr[1],
                craftSkewers: arr[2],
                craftTanghulus: arr[3],
                craftCakes: arr[4],
                ledgerSummary: computeLedgerSummary(arr[5]),
                aiReplyEnabled: getAiReplyEnabled()
              }
            });
          }).catch(function (err) {
            replyToFrame(data.type + "_RES", reqId, { ok: false, error: (err && err.message) || "INIT_FAILED" });
          });
          return;
        }

        if (data.type === "WORKSHOP_STALL_SET_PREFS") {
          var pObj = data.payload || data;
          var nextAi = setAiReplyEnabled(Boolean(pObj.aiReplyEnabled));
          replyToFrame("WORKSHOP_STALL_SET_PREFS_RES", reqId, { ok: true, data: { aiReplyEnabled: nextAi } });
          return;
        }

        if (data.type === "WORKSHOP_STALL_GUEST_EVENT") {
          handleGuestEvent(data.payload || data).then(function (res) {
            replyToFrame("WORKSHOP_STALL_GUEST_EVENT_RES", reqId, { ok: true, data: res });
          }).catch(function (err) {
            replyToFrame("WORKSHOP_STALL_GUEST_EVENT_RES", reqId, { ok: false, error: (err && err.message) || "EVENT_FAILED" });
          });
          return;
        }

        if (data.type === "WORKSHOP_STALL_SAVE_MENU") {
          saveMenuConfig(data.payload || data).then(function (saved) {
            replyToFrame("WORKSHOP_STALL_SAVE_MENU_RES", reqId, { ok: true, data: saved });
          }).catch(function (err) {
            replyToFrame("WORKSHOP_STALL_SAVE_MENU_RES", reqId, { ok: false, error: (err && err.message) || "SAVE_FAILED" });
          });
          return;
        }

        if (data.type === "WORKSHOP_STALL_RECORD_SALE") {
          // 限制并发排队，避免连点爆 API 限流
          if (_reactQueue.length >= 2) {
            _reactQueue.shift();
          }
          _reactQueue.push({ reqId: reqId, payload: data.payload || data });
          (async function drain() {
            if (_reactBusy) return;
            _reactBusy = true;
            try {
              while (_reactQueue.length > 0) {
                var task = _reactQueue.shift();
                try {
                  var res = await recordSaleAndReact(task.payload);
                  var latestLedger = await listSalesLedger(120);
                  replyToFrame("WORKSHOP_STALL_RECORD_SALE_RES", task.reqId, {
                    ok: true,
                    data: {
                      sale: res.sale,
                      updatedMenu: res.updatedMenu,
                      ledgerSummary: computeLedgerSummary(latestLedger)
                    }
                  });
                } catch (err) {
                  replyToFrame("WORKSHOP_STALL_RECORD_SALE_RES", task.reqId, {
                    ok: false,
                    error: (err && err.message) || "SALE_FAILED"
                  });
                }
              }
            } finally {
              _reactBusy = false;
            }
          })();
          return;
        }

        if (data.type === "WORKSHOP_STALL_FORWARD_LEDGER") {
          forwardLedgerToChat(data.payload || data).then(function (res) {
            replyToFrame("WORKSHOP_STALL_FORWARD_LEDGER_RES", reqId, { ok: true, data: res });
          }).catch(function (err) {
            replyToFrame("WORKSHOP_STALL_FORWARD_LEDGER_RES", reqId, { ok: false, error: (err && err.message) || "FWD_FAILED" });
          });
          return;
        }
      }

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h("div", {
      id: "milvus-han-workshop-stall-overlay",
      style: {
        position: "fixed",
        inset: 0,
        zIndex: 99992,
        width: "100%",
        height: "100dvh",
        maxHeight: "100%",
        background: "#1B1523",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden"
      }
    }, h("iframe", {
      ref: iframeRef,
      title: "东汉夜市摊 · 曲水烧烤摊",
      src: PAGE_SRC,
      style: {
        flex: 1,
        width: "100%",
        height: "100%",
        border: "none",
        display: "block",
        background: "#1B1523"
      }
    }));
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("night_stall", {
        title: "东汉夜市摊",
        subtitle: "Night Stall",
        icon: "stall",
        status: "ready",
        component: NightStallWorkshopPage
      });
    }
  }
  registerNow();

  global.HanWorkshopStallEngine = {
    version: "2.2.0",
    pageSrc: PAGE_SRC,
    getAiReplyEnabled: getAiReplyEnabled,
    setAiReplyEnabled: setAiReplyEnabled,
    readMansionSpritesMap: readMansionSpritesMap,
    readCraftedDrinksFromDrinkDB: readCraftedDrinksFromDrinkDB,
    getMergedCraftMenu: getMergedCraftMenu,
    readCraftedSkewersFromSkewerDB: readCraftedSkewersFromSkewerDB,
    getMergedCraftSkewers: getMergedCraftSkewers,
    readCraftedTanghulusFromDB: readCraftedTanghulusFromDB,
    getMergedCraftTanghulus: getMergedCraftTanghulus,
    readCraftedCakesFromDB: readCraftedCakesFromDB,
    getMergedCraftCakes: getMergedCraftCakes,
    saveMenuConfig: saveMenuConfig,
    recordSaleAndReact: recordSaleAndReact,
    handleGuestEvent: handleGuestEvent,
    listSalesLedger: listSalesLedger,
    computeLedgerSummary: computeLedgerSummary,
    loadMessengerCustomers: loadMessengerCustomers,
    forwardLedgerToChat: forwardLedgerToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

