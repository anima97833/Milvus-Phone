/**
 * Milvus/couple_bogujia_engine.js
 * 情侣空间 · 东汉博古展示架 · 数据聚合与多架位布局持久化引擎（Phase 1）
 *
 * 职责：
 * 1. 零副作用只读聚合东汉工坊 5 大来源（蛋糕/洛阳冰饮、茶饮、寻窑名瓷、东汉香囊、背包工坊手作含棉花娃娃）
 * 2. 自动识别当前伴侣归属与收赠方向（送给 TA / TA 送我 / 共创珍藏）
 * 3. 独立 IndexedDB（milvus_couple_bogujia_idb）持久化每位伴侣的多架位陈设、木料/画廊/灯光/装裱配置
 * 4. 槽位内嵌轻量 snapshot 与 <=320px 缩略图，防止原工坊删除后出现白图悬空引用
 * 5. 智能自动布展、换位、加架（甲乙丙丁……）
 */
(function (global) {
  "use strict";

  var SHELF_DB_NAME = "milvus_couple_bogujia_idb";
  var SHELF_DB_VER = 1;
  var SHELF_STORE = "shelves";
  var _shelfDbPromise = null;

  var RACK_STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];

  // 严格对应 架子.html 坐标系 X ∈ [-4.64, +4.64], Y ∈ [0.0, 16.88] 的 9 大精准展位槽位
  var BOGUJIA_SLOTS = [
    {
      id: "slot_top_left_a",
      label: "左上高层 · 左",
      xMin: -4.32,
      xMax: -1.72,
      yBase: 12.93,
      yTop: 15.96,
      recommended: ["porcelain", "doll", "sachet"],
      defaultFrame: "scroll"
    },
    {
      id: "slot_top_left_b",
      label: "左上高层 · 右",
      xMin: -1.62,
      xMax: 0.94,
      yBase: 12.93,
      yTop: 15.96,
      recommended: ["cake", "han_ice", "drink"],
      defaultFrame: "scroll"
    },
    {
      id: "slot_top_right",
      label: "右上抽屉顶格",
      xMin: 1.26,
      xMax: 4.32,
      yBase: 12.56,
      yTop: 15.96,
      recommended: ["sachet", "porcelain", "doll"],
      defaultFrame: "begonia"
    },
    {
      id: "slot_mid_left",
      label: "中左抽屉顶格",
      xMin: -4.32,
      xMax: -1.66,
      yBase: 9.61,
      yTop: 12.66,
      recommended: ["cake", "drink", "han_ice"],
      defaultFrame: "fan"
    },
    {
      id: "slot_center",
      label: "中央错落主位",
      xMin: -1.34,
      xMax: 0.94,
      yBase: 9.86,
      yTop: 12.66,
      recommended: ["doll", "porcelain", "sachet", "cake"],
      defaultFrame: "begonia"
    },
    {
      id: "slot_mid_right",
      label: "中部右侧阔格",
      xMin: 1.26,
      xMax: 4.32,
      yBase: 8.51,
      yTop: 11.24,
      recommended: ["han_ice", "cake", "drink"],
      defaultFrame: "scroll"
    },
    {
      id: "slot_low_left",
      label: "左下悬挑雅格",
      xMin: -2.64,
      xMax: 0.18,
      yBase: 5.06,
      yTop: 8.24,
      recommended: ["sachet", "porcelain", "drink"],
      defaultFrame: "fan"
    },
    {
      id: "slot_low_right",
      label: "右下抽屉高格",
      xMin: 0.86,
      xMax: 4.32,
      yBase: 2.52,
      yTop: 8.24,
      recommended: ["porcelain", "doll", "cake"],
      defaultFrame: "scroll"
    },
    {
      id: "slot_bottom_left",
      label: "底层台面 · 左",
      xMin: -4.32,
      xMax: -2.06,
      yBase: 0.93,
      yTop: 4.78,
      recommended: ["cake", "drink", "han_ice", "sachet"],
      defaultFrame: "card"
    }
  ];

  var WOOD_THEMES = {
    zitan: {
      id: "zitan",
      label: "紫檀胡桃",
      frontBase: "#3a2722",
      frontDark: "#241612",
      frontMid: "#4a332c",
      frontHighlight: "#694a3f",
      backBase: "#c99766",
      backDark: "#96683d",
      shelfTopStart: "#936a49",
      shelfTopMid: "#ad8059",
      shelfTopEnd: "#6d4c36",
      drawerBase: "#3d2924",
      drawerLine: "#9c7852"
    },
    huanghuali: {
      id: "huanghuali",
      label: "海南黄花梨",
      frontBase: "#6e4628",
      frontDark: "#4a2c16",
      frontMid: "#825431",
      frontHighlight: "#a67144",
      backBase: "#e0b57c",
      backDark: "#b5864e",
      shelfTopStart: "#b88652",
      shelfTopMid: "#d19e66",
      shelfTopEnd: "#8a5f35",
      drawerBase: "#694225",
      drawerLine: "#cfa56c"
    },
    suanzhi: {
      id: "suanzhi",
      label: "大红酸枝",
      frontBase: "#4c1f1a",
      frontDark: "#2e100d",
      frontMid: "#5e2822",
      frontHighlight: "#823c34",
      backBase: "#c78166",
      backDark: "#94543d",
      shelfTopStart: "#995842",
      shelfTopMid: "#b56e55",
      shelfTopEnd: "#6e3828",
      drawerBase: "#471d18",
      drawerLine: "#b8845d"
    },
    ebony: {
      id: "ebony",
      label: "乌木金丝楠",
      frontBase: "#221e1c",
      frontDark: "#120f0e",
      frontMid: "#302b28",
      frontHighlight: "#4f4742",
      backBase: "#b59665",
      backDark: "#82673d",
      shelfTopStart: "#7d6442",
      shelfTopMid: "#9c7e52",
      shelfTopEnd: "#57432a",
      drawerBase: "#26211e",
      drawerLine: "#c4a062"
    }
  };

  var BG_THEMES = {
    xuan: {
      id: "xuan",
      label: "宣纸米黄",
      background: "radial-gradient(circle at 50% 42%, #fbf6ec 0%, #f3eadb 68%, #e8dcc7 100%)",
      textColor: "#3b2c23",
      mutedColor: "#7a6655",
      panelBg: "rgba(251, 246, 236, 0.92)",
      panelBorder: "rgba(156, 120, 82, 0.28)"
    },
    white: {
      id: "white",
      label: "纯白画廊",
      background: "radial-gradient(circle at 50% 45%, #ffffff 0%, #fcfaf7 72%, #f4efe7 100%)",
      textColor: "#2e241f",
      mutedColor: "#78695e",
      panelBg: "rgba(255, 255, 255, 0.92)",
      panelBorder: "rgba(156, 120, 82, 0.24)"
    },
    dark: {
      id: "dark",
      label: "暗调展厅",
      background: "radial-gradient(circle at 50% 40%, #2a211d 0%, #1c1512 68%, #120d0b 100%)",
      textColor: "#f3eadf",
      mutedColor: "#b8a694",
      panelBg: "rgba(28, 21, 18, 0.92)",
      panelBorder: "rgba(212, 175, 115, 0.30)"
    }
  };

  var FRAME_SHAPES = [
    { id: "object", label: "器物直摆" },
    { id: "scroll", label: "宣纸卷轴" },
    { id: "begonia", label: "海棠窗格" },
    { id: "fan", label: "团扇圆镜" }
  ];

  // 各东汉工坊海报精确器物裁切区域（去除顶部标题与底部签文长图边框，仅保留器物主体）
  var WORKSHOP_POSTER_CROP = {
    porcelain: { rx: 0.035, ry: 0.098, rw: 0.93, rh: 0.68 },
    cake:      { rx: 0.035, ry: 0.098, rw: 0.93, rh: 0.68 },
    han_ice:   { rx: 0.035, ry: 0.098, rw: 0.93, rh: 0.68 },
    sachet:    { rx: 0.105, ry: 0.102, rw: 0.79, rh: 0.605 },
    drink:     { rx: 0.060, ry: 0.045, rw: 0.88, rh: 0.645 },
    doll:      { rx: 0.080, ry: 0.105, rw: 0.84, rh: 0.62 },
    other:     { rx: 0.050, ry: 0.095, rw: 0.90, rh: 0.66 }
  };

  var WORKSHOP_META = {
    porcelain: { id: "porcelain", label: "寻窑记制瓷坊", shortLabel: "名瓷" },
    sachet: { id: "sachet", label: "东汉香囊坊", shortLabel: "香囊" },
    cake: { id: "cake", label: "东汉蛋糕坊", shortLabel: "蛋糕" },
    han_ice: { id: "han_ice", label: "洛阳凌阴冰饮坊", shortLabel: "冰饮" },
    drink: { id: "drink", label: "东汉茶饮坊", shortLabel: "茶饮" },
    doll: { id: "doll", label: "东汉棉花娃娃坊", shortLabel: "棉娃" },
    other: { id: "other", label: "东汉工坊珍藏", shortLabel: "雅藏" }
  };

  // ==================== 1. 安全只读 IndexedDB 工具 ====================

  async function doesIDBExist(dbName) {
    if (typeof indexedDB === "undefined") return false;
    if (typeof indexedDB.databases === "function") {
      try {
        var list = await indexedDB.databases();
        if (Array.isArray(list)) {
          return list.some(function (d) { return d && d.name === dbName; });
        }
      } catch (_) {
        // 部分浏览器隐私模式可能禁用 databases()，回退至安全探测
      }
    }
    return true;
  }

  /**
   * 零副作用读取指定工坊 IDB：
   * 若数据库尚未初始化（触发 onupgradeneeded 且目标 store 不存在），立即 abort 事务并返回 []，
   * 绝不创建空库污染目标工坊的建表逻辑。
   */
  async function safeReadIDBStore(dbName, storeName) {
    if (typeof indexedDB === "undefined") return [];
    var maybeExists = await doesIDBExist(dbName);
    if (!maybeExists) return [];

    return new Promise(function (resolve) {
      var settled = false;
      var finish = function (arr) {
        if (!settled) {
          settled = true;
          resolve(Array.isArray(arr) ? arr : []);
        }
      };
      try {
        var req = indexedDB.open(dbName);
        var abortedByGuard = false;
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(storeName)) {
            abortedByGuard = true;
            try {
              ev.target.transaction.abort();
            } catch (_) {}
          }
        };
        req.onerror = function () {
          finish([]);
        };
        req.onblocked = function () {
          finish([]);
        };
        req.onsuccess = function (ev) {
          var db = ev.target.result;
          if (abortedByGuard || !db.objectStoreNames.contains(storeName)) {
            try { db.close(); } catch (_) {}
            finish([]);
            return;
          }
          try {
            var tx = db.transaction(storeName, "readonly");
            var getReq = tx.objectStore(storeName).getAll();
            getReq.onsuccess = function () {
              var res = Array.isArray(getReq.result) ? getReq.result : [];
              try { db.close(); } catch (_) {}
              finish(res);
            };
            getReq.onerror = function () {
              try { db.close(); } catch (_) {}
              finish([]);
            };
          } catch (_) {
            try { db.close(); } catch (_) {}
            finish([]);
          }
        };
      } catch (_) {
        finish([]);
      }
    });
  }

  // ==================== 2. 东汉工坊 5 大来源标准化聚合 ====================

  function normalizeDirection(rawMode) {
    var m = String(rawMode || "").toLowerCase();
    if (m.indexOf("char_make") !== -1 || m === "to_user") return "to_user";
    if (m.indexOf("user_make") !== -1 || m === "to_char") return "to_char";
    return "co_created";
  }

  function extractReviewText(review) {
    if (!review) return "";
    if (typeof review === "string") return review.trim();
    if (typeof review === "object") {
      var parts = [];
      if (review.comment) parts.push(String(review.comment).trim());
      else if (review.text) parts.push(String(review.text).trim());
      else if (review.content) parts.push(String(review.content).trim());
      else if (review.reaction) parts.push(String(review.reaction).trim());
      else if (review.dialogue) parts.push(String(review.dialogue).trim());
      if (review.tasteNote && parts.join("").indexOf(String(review.tasteNote)) === -1) {
        parts.push(String(review.tasteNote).trim());
      }
      if (review.thought && parts.length === 0) {
        parts.push(String(review.thought).trim());
      }
      return parts.filter(Boolean).join(" ").slice(0, 260);
    }
    return "";
  }

  function buildStandardItem(workshopKey, rec) {
    if (!rec || typeof rec !== "object") return null;
    var resolvedKey = workshopKey;
    if (workshopKey === "cake" && rec.edition === "han") {
      resolvedKey = "han_ice";
    }
    var meta = WORKSHOP_META[resolvedKey] || WORKSHOP_META.other;
    var rawId = String(rec.id || (Date.now() + "_" + Math.random().toString(36).slice(2, 6)));
    return {
      uid: resolvedKey + "::" + rawId,
      sourceId: rawId,
      workshop: resolvedKey,
      workshopLabel: meta.label,
      workshopShort: meta.shortLabel,
      title: String(rec.cakeName || rec.name || rec.title || meta.shortLabel).trim().slice(0, 32),
      desc: String(rec.cakeDesc || rec.description || rec.desc || "").trim().slice(0, 180),
      plaqueText: String(rec.plaqueText || "").trim().slice(0, 24),
      direction: normalizeDirection(rec.mode),
      charId: String(rec.charId || "").trim(),
      charName: String(rec.charName || "").trim(),
      image: String(rec.posterDataUrl || rec.image || rec.thumb || "").trim(),
      makingNotes: Array.isArray(rec.makingNotes) ? rec.makingNotes.filter(Boolean).slice(0, 8) : [],
      review: rec.review || null,
      reviewText: extractReviewText(rec.review),
      createdAt: Number(rec.createdAt || rec.acquiredAt || rec.timestamp || 0) || Date.now(),
      fromBackpack: false
    };
  }

  function detectBackpackWorkshop(item) {
    var id = String(item.id || "").toLowerCase();
    var merchant = String(item.merchant || "");
    var type = String(item.type || "");
    if (id.indexOf("doll_") === 0 || merchant.indexOf("棉花") !== -1 || type.indexOf("娃娃") !== -1 || type.indexOf("棉娃") !== -1) {
      return "doll";
    }
    if (id.indexOf("porcelain_") === 0 || merchant.indexOf("制瓷") !== -1 || merchant.indexOf("寻窑") !== -1 || type.indexOf("瓷") !== -1) {
      return "porcelain";
    }
    if (id.indexOf("sachet_") === 0 || merchant.indexOf("香囊") !== -1 || type.indexOf("香囊") !== -1) {
      return "sachet";
    }
    if (id.indexOf("han_ice_") === 0 || merchant.indexOf("凌阴") !== -1 || type.indexOf("冰饮") !== -1) {
      return "han_ice";
    }
    if (id.indexOf("drink_") === 0 || merchant.indexOf("茶饮") !== -1 || merchant.indexOf("奶茶") !== -1 || type.indexOf("茶饮") !== -1) {
      return "drink";
    }
    if (id.indexOf("cake_") === 0 || merchant.indexOf("蛋糕") !== -1 || type.indexOf("蛋糕") !== -1 || type.indexOf("甜品") !== -1) {
      return "cake";
    }
    return "other";
  }

  async function readBackpackWorkshopItems() {
    var bp = global.backpackStore;
    if (!bp) return [];
    var raw = [];
    try {
      if (typeof bp.getAll === "function") raw = await bp.getAll();
      else if (typeof bp.list === "function") raw = await bp.list();
      else if (typeof bp.getItems === "function") raw = await bp.getItems();
    } catch (_) {
      raw = [];
    }
    if (!Array.isArray(raw)) return [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var it = raw[i];
      if (!it || typeof it !== "object") continue;
      var merchant = String(it.merchant || "");
      var idStr = String(it.id || "");
      var isHanWorkshop =
        merchant.indexOf("东汉工坊") !== -1 ||
        merchant.indexOf("寻窑") !== -1 ||
        merchant.indexOf("凌阴") !== -1 ||
        /^(porcelain_|sachet_|cake_|han_ice_|drink_|doll_|han_doll_)/i.test(idStr);
      if (!isHanWorkshop) continue;

      var wKey = detectBackpackWorkshop(it);
      var meta = WORKSHOP_META[wKey] || WORKSHOP_META.other;
      out.push({
        uid: "bp_" + wKey + "::" + String(it.id || i),
        sourceId: String(it.id || i),
        workshop: wKey,
        workshopLabel: merchant || meta.label,
        workshopShort: meta.shortLabel,
        title: String(it.name || meta.shortLabel).trim().slice(0, 32),
        desc: String(it.description || "").trim().slice(0, 180),
        plaqueText: "",
        direction: normalizeDirection(it.mode),
        charId: String(it.charId || "").trim(),
        charName: String(it.charName || "").trim(),
        image: String(it.image || "").trim(),
        makingNotes: [],
        review: null,
        reviewText: "",
        createdAt: Number(it.acquiredAt || it.createdAt || 0) || Date.now(),
        fromBackpack: true
      });
    }
    return out;
  }

  function isItemMatchedToPartner(item, taCharacter) {
    if (!taCharacter) return true;
    var targetId = String(taCharacter.id || "").trim();
    var targetName = String(taCharacter.name || (taCharacter.profile && taCharacter.profile.name) || "").trim();
    if (!targetId && !targetName) return true;

    if (item.charId && targetId && String(item.charId) === targetId) return true;
    if (item.charName && targetName) {
      if (item.charName === targetName) return true;
      if (item.charName.indexOf(targetName) !== -1 || targetName.indexOf(item.charName) !== -1) return true;
    }
    return false;
  }

  /**
   * 汇总全部东汉工坊作品，并按当前伴侣拆分：
   * - partnerItems: 明确归属当前伴侣的作品
   * - unassignedItems: 未绑定角色（如行囊中的棉花娃娃/通用手作），可供用户手动上架
   * - allItems: 合并去重后的全量列表
   */
  async function collectHanWorkshopItems(taCharacter) {
    var results = await Promise.all([
      safeReadIDBStore("milvus_han_workshop_cake_idb", "cakes"),
      safeReadIDBStore("milvus_han_workshop_drink_idb", "drinks"),
      safeReadIDBStore("milvus_han_workshop_porcelain_idb", "porcelains"),
      safeReadIDBStore("milvus_han_workshop_sachet_idb", "sachets"),
      readBackpackWorkshopItems()
    ]);

    var idbItems = [];
    var pairs = [
      ["cake", results[0]],
      ["drink", results[1]],
      ["porcelain", results[2]],
      ["sachet", results[3]]
    ];
    for (var p = 0; p < pairs.length; p++) {
      var wKey = pairs[p][0];
      var list = pairs[p][1];
      for (var j = 0; j < list.length; j++) {
        var std = buildStandardItem(wKey, list[j]);
        if (std && std.image) idbItems.push(std);
      }
    }

    // 背包去重（避免同一件瓷器/蛋糕既在工坊历史又在背包里重复出现）
    var dedupFingerprints = new Set();
    idbItems.forEach(function (it) {
      dedupFingerprints.add(it.workshop + "|" + it.title);
    });

    var bpItems = results[4] || [];
    var merged = idbItems.slice();
    bpItems.forEach(function (it) {
      if (!it || !it.image) return;
      var fp = it.workshop + "|" + it.title;
      // 棉花娃娃无独立历史 IDB，始终保留；其余工坊按标题去重
      if (it.workshop === "doll" || !dedupFingerprints.has(fp)) {
        merged.push(it);
      }
    });

    merged.sort(function (a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });

    var partnerItems = [];
    var unassignedItems = [];
    var otherCharItems = [];
    merged.forEach(function (it) {
      if (isItemMatchedToPartner(it, taCharacter)) {
        partnerItems.push(it);
      } else if (!it.charId && !it.charName) {
        unassignedItems.push(it);
      } else {
        otherCharItems.push(it);
      }
    });

    return {
      partnerItems: partnerItems,
      unassignedItems: unassignedItems,
      otherCharItems: otherCharItems,
      allItems: merged
    };
  }

  // ==================== 3. 缩略图压缩与快照生成 ====================

  function compressThumbnail(dataUrl, maxSide, quality) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof dataUrl !== "string") {
        resolve("");
        return;
      }
      // 小体积矢量 SVG 直接原样保留，清晰无损
      if (dataUrl.indexOf("data:image/svg+xml") === 0 && dataUrl.length < 45000) {
        resolve(dataUrl);
        return;
      }
      if (typeof Image === "undefined" || typeof document === "undefined") {
        resolve(dataUrl);
        return;
      }
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onerror = function () { resolve(dataUrl); };
      img.onload = function () {
        try {
          var limit = maxSide || 320;
          var w = img.naturalWidth || img.width || 320;
          var h = img.naturalHeight || img.height || 320;
          if (w > limit || h > limit) {
            var ratio = Math.min(limit / w, limit / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          var out = canvas.toDataURL("image/jpeg", quality || 0.80);
          resolve(out || dataUrl);
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    });
  }

  /**
   * 从东汉工坊长图海报中自动裁切并抠出透明底「器物本身」PNG：
   * 1. 按各工坊真实海报坐标精确裁出器物区（剥离顶部标题、边框与底部长段签文）
   * 2. 从四边发起边缘连通 BFS 泛洪去底 + 柔边抗锯齿羽化（保护器物内部白色釉面/奶油不被误扣）
   * 3. 紧致裁剪透明白边并输出透明 PNG（<=360px）
   */
  function extractCraftObjectCutout(dataUrl, workshop, maxSide) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof dataUrl !== "string") {
        resolve("");
        return;
      }
      if (dataUrl.indexOf("data:image/svg+xml") === 0 && dataUrl.length < 45000) {
        resolve(dataUrl);
        return;
      }
      if (typeof Image === "undefined" || typeof document === "undefined") {
        resolve(dataUrl);
        return;
      }
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onerror = function () { resolve(dataUrl); };
      img.onload = function () {
        try {
          var nw = img.naturalWidth || img.width || 400;
          var nh = img.naturalHeight || img.height || 400;
          // 判断是否为竖版长图海报（高宽比 > 1.15），若是则精准裁取器物主体画布区
          var crop = WORKSHOP_POSTER_CROP[workshop] || WORKSHOP_POSTER_CROP.other;
          var sx = 0, sy = 0, sw = nw, sh = nh;
          if (nh / Math.max(1, nw) > 1.15) {
            sx = Math.round(nw * crop.rx);
            sy = Math.round(nh * crop.ry);
            sw = Math.max(16, Math.round(nw * crop.rw));
            sh = Math.max(16, Math.round(nh * crop.rh));
          }

          // 缩放至工作画布（长边 <= 340px，保证 BFS 泛洪速度 < 8ms）
          var workLimit = Math.min(340, maxSide || 340);
          var scale = Math.min(1, workLimit / Math.max(sw, sh));
          var cw = Math.max(16, Math.round(sw * scale));
          var ch = Math.max(16, Math.round(sh * scale));

          var canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          var ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);

          var imgData = ctx.getImageData(0, 0, cw, ch);
          var data = imgData.data;

          // 检查是否本来就有透明背景（例如透明 PNG 摆件）
          var alreadyTransparent = 0;
          for (var ti = 0; ti < cw * ch; ti += 7) {
            if (data[ti * 4 + 3] < 20) alreadyTransparent++;
          }

          if (alreadyTransparent < (cw * ch) / 7 * 0.08) {
            // 采样外框一圈颜色，求背景中位色（适应宣纸米色、纯白、浅粉、深色展台等多种底色）
            var samples = [];
            var stepX = Math.max(1, Math.floor(cw / 16));
            var stepY = Math.max(1, Math.floor(ch / 16));
            for (var bx = 0; bx < cw; bx += stepX) {
              samples.push(bx, (ch - 1) * cw + bx);
            }
            for (var by = 0; by < ch; by += stepY) {
              samples.push(by * cw, by * cw + (cw - 1));
            }
            var rs = [], gs = [], bs = [];
            for (var si = 0; si < samples.length; si++) {
              var off = samples[si] * 4;
              rs.push(data[off]);
              gs.push(data[off + 1]);
              bs.push(data[off + 2]);
            }
            rs.sort(function (a, b) { return a - b; });
            gs.sort(function (a, b) { return a - b; });
            bs.sort(function (a, b) { return a - b; });
            var mid = Math.floor(rs.length / 2);
            var bgR = rs[mid], bgG = gs[mid], bgB = bs[mid];

            // 边缘连通 BFS 泛洪去底（带局部邻域渐变适应，兼容工坊径向渐变底色）
            var totalPx = cw * ch;
            var visited = new Uint8Array(totalPx);
            var isBg = new Uint8Array(totalPx);
            var queue = new Int32Array(totalPx);
            var head = 0, tail = 0;
            var globalTol = 44; // 相对背景中位色的允许欧氏距离
            var stepTol = 22;   // 相邻像素渐变允许步长

            var pushSeed = function (idx) {
              if (visited[idx]) return;
              var o = idx * 4;
              var dr = data[o] - bgR;
              var dg = data[o + 1] - bgG;
              var db = data[o + 2] - bgB;
              if (dr * dr + dg * dg + db * db <= (globalTol + 14) * (globalTol + 14)) {
                visited[idx] = 1;
                isBg[idx] = 1;
                queue[tail++] = idx;
              }
            };

            for (var sx0 = 0; sx0 < cw; sx0++) {
              pushSeed(sx0);
              pushSeed((ch - 1) * cw + sx0);
            }
            for (var sy0 = 1; sy0 < ch - 1; sy0++) {
              pushSeed(sy0 * cw);
              pushSeed(sy0 * cw + (cw - 1));
            }

            var globalTolSq = globalTol * globalTol;
            var stepTolSq = stepTol * stepTol;
            var bgCount = tail;

            while (head < tail) {
              var cur = queue[head++];
              var cx = cur % cw;
              var cy = (cur - cx) / cw;
              var co = cur * 4;
              var cr = data[co], cg = data[co + 1], cb = data[co + 2];

              var neighbors = [];
              if (cx > 0) neighbors.push(cur - 1);
              if (cx < cw - 1) neighbors.push(cur + 1);
              if (cy > 0) neighbors.push(cur - cw);
              if (cy < ch - 1) neighbors.push(cur + cw);

              for (var ni = 0; ni < neighbors.length; ni++) {
                var nIdx = neighbors[ni];
                if (visited[nIdx]) continue;
                var no = nIdx * 4;
                var nr = data[no], ng = data[no + 1], nb = data[no + 2];
                var gdr = nr - bgR, gdg = ng - bgG, gdb = nb - bgB;
                var gDistSq = gdr * gdr + gdg * gdg + gdb * gdb;
                if (gDistSq <= globalTolSq) {
                  var sdr = nr - cr, sdg = ng - cg, sdb = nb - cb;
                  if (sdr * sdr + sdg * sdg + sdb * sdb <= stepTolSq) {
                    visited[nIdx] = 1;
                    isBg[nIdx] = 1;
                    queue[tail++] = nIdx;
                    bgCount++;
                  }
                }
              }
            }

            // 仅当去底比例合理（8% ~ 90%）时应用透明抠图；否则保留干净裁切图
            var bgRatio = bgCount / totalPx;
            if (bgRatio >= 0.08 && bgRatio <= 0.90) {
              for (var pi = 0; pi < totalPx; pi++) {
                if (isBg[pi]) {
                  data[pi * 4 + 3] = 0;
                }
              }
              // 1px 边缘柔和羽化，消除锯齿白边
              for (var ey = 1; ey < ch - 1; ey++) {
                for (var ex = 1; ex < cw - 1; ex++) {
                  var eIdx = ey * cw + ex;
                  if (isBg[eIdx]) continue;
                  var bgN = isBg[eIdx - 1] + isBg[eIdx + 1] + isBg[eIdx - cw] + isBg[eIdx + cw];
                  if (bgN > 0) {
                    var eo = eIdx * 4;
                    var edr = data[eo] - bgR, edg = data[eo + 1] - bgG, edb = data[eo + 2] - bgB;
                    var eDist = Math.sqrt(edr * edr + edg * edg + edb * edb);
                    if (eDist < globalTol * 1.45) {
                      data[eo + 3] = Math.round(data[eo + 3] * Math.max(0.25, Math.min(0.85, eDist / (globalTol * 1.45))));
                    }
                  }
                }
              }
              ctx.putImageData(imgData, 0, 0);
            }
          }

          // 计算非透明像素紧致外接框，裁去多余透明空白
          var finalData = ctx.getImageData(0, 0, cw, ch).data;
          var minX = cw, minY = ch, maxX = -1, maxY = -1;
          for (var fy = 0; fy < ch; fy++) {
            for (var fx = 0; fx < cw; fx++) {
              if (finalData[(fy * cw + fx) * 4 + 3] > 24) {
                if (fx < minX) minX = fx;
                if (fx > maxX) maxX = fx;
                if (fy < minY) minY = fy;
                if (fy > maxY) maxY = fy;
              }
            }
          }

          if (maxX > minX + 8 && maxY > minY + 8) {
            var pad = Math.max(4, Math.round(Math.max(maxX - minX, maxY - minY) * 0.04));
            var tx = Math.max(0, minX - pad);
            var ty = Math.max(0, minY - pad);
            var tw = Math.min(cw - tx, (maxX - minX + 1) + pad * 2);
            var th = Math.min(ch - ty, (maxY - minY + 1) + pad * 2);
            var outCanvas = document.createElement("canvas");
            outCanvas.width = tw;
            outCanvas.height = th;
            outCanvas.getContext("2d").drawImage(canvas, tx, ty, tw, th, 0, 0, tw, th);
            resolve(outCanvas.toDataURL("image/png") || dataUrl);
          } else {
            resolve(canvas.toDataURL("image/png") || dataUrl);
          }
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    });
  }

  async function buildSlotSnapshot(item) {
    var results = await Promise.all([
      compressThumbnail(item.image || "", 320, 0.80),
      extractCraftObjectCutout(item.image || "", item.workshop || "other", 340)
    ]);
    var thumb = results[0];
    var cutout = results[1] || thumb;
    return {
      snapshotVersion: 2,
      title: String(item.title || "东汉手作").slice(0, 32),
      desc: String(item.desc || "").slice(0, 160),
      workshop: item.workshop || "other",
      workshopLabel: item.workshopLabel || "东汉工坊",
      workshopShort: item.workshopShort || "雅藏",
      direction: item.direction || "co_created",
      plaqueText: String(item.plaqueText || "").slice(0, 24),
      reviewText: String(item.reviewText || "").slice(0, 220),
      makingNotes: Array.isArray(item.makingNotes) ? item.makingNotes.slice(0, 6) : [],
      createdAt: Number(item.createdAt) || Date.now(),
      thumb: thumb,
      cutout: cutout
    };
  }

  // ==================== 4. 博古架独立布局库 IndexedDB ====================

  function openShelfDB() {
    if (_shelfDbPromise) return _shelfDbPromise;
    _shelfDbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(SHELF_DB_NAME, SHELF_DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(SHELF_STORE)) {
          db.createObjectStore(SHELF_STORE, { keyPath: "charKey" });
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) {
        _shelfDbPromise = null;
        reject(ev.target.error);
      };
    });
    return _shelfDbPromise;
  }

  function resolveCharKey(taCharacter) {
    if (!taCharacter) return "default_couple";
    var id = String(taCharacter.id || "").trim();
    if (id) return "char_" + id;
    var name = String(taCharacter.name || "").trim();
    return name ? "name_" + name : "default_couple";
  }

  function createEmptyRack(index) {
    var stem = RACK_STEMS[index] || String(index + 1);
    return {
      rackId: "rack_" + Date.now() + "_" + index,
      rackName: stem + "架 · 雅藏",
      slots: {}
    };
  }

  function createDefaultShelfState(charKey) {
    return {
      charKey: charKey,
      woodTheme: "zitan",
      bgTheme: "xuan",
      spotIntensity: 100,
      defaultFrameShape: "object",
      activeRackIndex: 0,
      racks: [createEmptyRack(0)],
      updatedAt: Date.now()
    };
  }

  async function loadShelfState(taCharacter) {
    var charKey = resolveCharKey(taCharacter);
    try {
      var db = await openShelfDB();
      var rec = await new Promise(function (resolve) {
        var tx = db.transaction(SHELF_STORE, "readonly");
        var req = tx.objectStore(SHELF_STORE).get(charKey);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
      if (!rec || !Array.isArray(rec.racks) || rec.racks.length === 0) {
        return createDefaultShelfState(charKey);
      }
      var safeIdx = Math.max(0, Math.min(rec.racks.length - 1, Number(rec.activeRackIndex) || 0));
      return {
        charKey: charKey,
        woodTheme: WOOD_THEMES[rec.woodTheme] ? rec.woodTheme : "zitan",
        bgTheme: BG_THEMES[rec.bgTheme] ? rec.bgTheme : "xuan",
        spotIntensity: typeof rec.spotIntensity === "number" ? Math.max(0, Math.min(160, rec.spotIntensity)) : 100,
        defaultFrameShape: rec.defaultFrameShape || "scroll",
        activeRackIndex: safeIdx,
        racks: rec.racks.map(function (r, idx) {
          return {
            rackId: r && r.rackId ? r.rackId : "rack_" + idx,
            rackName: r && r.rackName ? r.rackName : ((RACK_STEMS[idx] || String(idx + 1)) + "架 · 雅藏"),
            slots: r && r.slots && typeof r.slots === "object" ? r.slots : {}
          };
        }),
        updatedAt: Number(rec.updatedAt) || Date.now()
      };
    } catch (_) {
      return createDefaultShelfState(charKey);
    }
  }

  async function saveShelfState(state) {
    if (!state || !state.charKey) return { ok: false };
    var toSave = {
      ...state,
      updatedAt: Date.now()
    };
    try {
      var db = await openShelfDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(SHELF_STORE, "readwrite");
        tx.objectStore(SHELF_STORE).put(toSave);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true, state: toSave };
    } catch (e) {
      return { ok: false, message: String(e && e.message || e) };
    }
  }

  // ==================== 5. 槽位编排与智能自动布展 ====================

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function getSlotMeta(slotId) {
    for (var i = 0; i < BOGUJIA_SLOTS.length; i++) {
      if (BOGUJIA_SLOTS[i].id === slotId) return BOGUJIA_SLOTS[i];
    }
    return BOGUJIA_SLOTS[0];
  }

  function getAllPlacedUids(state) {
    var set = new Set();
    if (!state || !Array.isArray(state.racks)) return set;
    state.racks.forEach(function (rack) {
      if (!rack || !rack.slots) return;
      Object.keys(rack.slots).forEach(function (sid) {
        var entry = rack.slots[sid];
        if (entry && entry.uid) set.add(entry.uid);
      });
    });
    return set;
  }

  async function placeItemInSlot(state, rackIndex, slotId, item, frameShape) {
    var next = cloneState(state);
    var rack = next.racks[rackIndex] || next.racks[0];
    if (!rack) return next;
    if (!rack.slots) rack.slots = {};

    // 若该藏品已在本架其他格，先腾出原位避免重复
    Object.keys(rack.slots).forEach(function (sid) {
      if (rack.slots[sid] && rack.slots[sid].uid === item.uid) {
        delete rack.slots[sid];
      }
    });

    var slotMeta = getSlotMeta(slotId);
    var snapshot = await buildSlotSnapshot(item);
    rack.slots[slotId] = {
      uid: item.uid,
      frameShape: frameShape || next.defaultFrameShape || "object",
      snapshot: snapshot,
      placedAt: Date.now()
    };
    return next;
  }

  function removeItemFromSlot(state, rackIndex, slotId) {
    var next = cloneState(state);
    var rack = next.racks[rackIndex];
    if (rack && rack.slots && rack.slots[slotId]) {
      delete rack.slots[slotId];
    }
    return next;
  }

  function swapSlots(state, rackIndex, slotIdA, slotIdB) {
    if (slotIdA === slotIdB) return state;
    var next = cloneState(state);
    var rack = next.racks[rackIndex];
    if (!rack || !rack.slots) return next;
    var a = rack.slots[slotIdA] || null;
    var b = rack.slots[slotIdB] || null;
    if (b) rack.slots[slotIdA] = b; else delete rack.slots[slotIdA];
    if (a) rack.slots[slotIdB] = a; else delete rack.slots[slotIdB];
    return next;
  }

  function updateSlotFrameShape(state, rackIndex, slotId, frameShape) {
    var next = cloneState(state);
    var rack = next.racks[rackIndex];
    if (rack && rack.slots && rack.slots[slotId]) {
      rack.slots[slotId].frameShape = frameShape;
    }
    return next;
  }

  function addNewRack(state) {
    var next = cloneState(state);
    if (!Array.isArray(next.racks)) next.racks = [];
    if (next.racks.length >= 10) return next;
    var newRack = createEmptyRack(next.racks.length);
    next.racks.push(newRack);
    next.activeRackIndex = next.racks.length - 1;
    return next;
  }

  /**
   * 智能自动布展：
   * 将尚未陈列的伴侣工坊藏品按推荐器型优先摆入当前架的空位（高格放瓷器/棉娃，矮格放甜点/香囊）
   */
  async function autoArrangeRack(state, rackIndex, candidateItems) {
    var next = cloneState(state);
    var rack = next.racks[rackIndex];
    if (!rack) return { state: next, placedCount: 0 };
    if (!rack.slots) rack.slots = {};

    var placedUids = getAllPlacedUids(next);
    var available = (candidateItems || []).filter(function (it) {
      return it && it.uid && !placedUids.has(it.uid);
    });
    if (available.length === 0) return { state: next, placedCount: 0 };

    var emptySlots = BOGUJIA_SLOTS.filter(function (s) {
      return !rack.slots[s.id];
    });
    if (emptySlots.length === 0) return { state: next, placedCount: 0 };

    var placedCount = 0;
    // 第一轮：按推荐工坊类别精准匹配空位
    for (var i = 0; i < emptySlots.length; i++) {
      var slot = emptySlots[i];
      var matchIdx = available.findIndex(function (it) {
        return slot.recommended.indexOf(it.workshop) !== -1;
      });
      if (matchIdx !== -1) {
        var picked = available.splice(matchIdx, 1)[0];
        var snap = await buildSlotSnapshot(picked);
        rack.slots[slot.id] = {
          uid: picked.uid,
          frameShape: next.defaultFrameShape || "object",
          snapshot: snap,
          placedAt: Date.now()
        };
        placedCount += 1;
      }
    }

    // 第二轮：其余空位按时间顺次补满
    var stillEmpty = BOGUJIA_SLOTS.filter(function (s) {
      return !rack.slots[s.id];
    });
    for (var k = 0; k < stillEmpty.length && available.length > 0; k++) {
      var slot2 = stillEmpty[k];
      var picked2 = available.shift();
      var snap2 = await buildSlotSnapshot(picked2);
      rack.slots[slot2.id] = {
        uid: picked2.uid,
        frameShape: next.defaultFrameShape || "object",
        snapshot: snap2,
        placedAt: Date.now()
      };
      placedCount += 1;
    }

    return { state: next, placedCount: placedCount };
  }

  /**
   * 自动将旧版槽位（未生成透明器物抠图 cutout）升级为 v2 器物直摆快照
   */
  async function upgradeShelfSnapshotsIfNeeded(state, liveItemsByUid) {
    if (!state || !Array.isArray(state.racks)) return { state: state, upgraded: false };
    var next = cloneState(state);
    var changed = false;
    for (var ri = 0; ri < next.racks.length; ri++) {
      var rack = next.racks[ri];
      if (!rack || !rack.slots) continue;
      var sids = Object.keys(rack.slots);
      for (var si = 0; si < sids.length; si++) {
        var entry = rack.slots[sids[si]];
        if (!entry) continue;
        var snap = entry.snapshot || {};
        if (!snap.cutout || (snap.snapshotVersion || 0) < 2) {
          var live = liveItemsByUid && entry.uid ? liveItemsByUid[entry.uid] : null;
          var srcImg = (live && live.image) || snap.thumb || "";
          var workshop = (live && live.workshop) || snap.workshop || "other";
          if (srcImg) {
            snap.cutout = await extractCraftObjectCutout(srcImg, workshop, 340);
            snap.snapshotVersion = 2;
            entry.snapshot = snap;
            if (!entry.frameShape || entry.frameShape === "card" || entry.frameShape === "scroll") {
              entry.frameShape = "object";
            }
            changed = true;
          }
        }
      }
    }
    if (changed) {
      next.defaultFrameShape = "object";
    }
    return { state: next, upgraded: changed };
  }

  /**
   * 合并实时工坊高清原图与槽位兜底快照（原工坊被删时无缝降级为旧藏留影）
   */
  function resolveSlotDisplayItem(slotEntry, liveItemsByUid) {
    if (!slotEntry) return null;
    var live = liveItemsByUid && slotEntry.uid ? liveItemsByUid[slotEntry.uid] : null;
    var snap = slotEntry.snapshot || {};
    if (live) {
      return {
        ...live,
        thumb: snap.thumb || live.image,
        cutout: snap.cutout || snap.thumb || live.image,
        frameShape: slotEntry.frameShape || "object",
        placedAt: slotEntry.placedAt || live.createdAt,
        isArchivedSnapshot: false
      };
    }
    return {
      uid: slotEntry.uid || "archived",
      workshop: snap.workshop || "other",
      workshopLabel: snap.workshopLabel || "东汉工坊",
      workshopShort: snap.workshopShort || "旧藏",
      title: snap.title || "东汉旧藏",
      desc: snap.desc || "",
      plaqueText: snap.plaqueText || "",
      direction: snap.direction || "co_created",
      image: snap.thumb || snap.cutout || "",
      thumb: snap.thumb || snap.cutout || "",
      cutout: snap.cutout || snap.thumb || "",
      makingNotes: Array.isArray(snap.makingNotes) ? snap.makingNotes : [],
      reviewText: snap.reviewText || "",
      createdAt: snap.createdAt || slotEntry.placedAt || Date.now(),
      frameShape: slotEntry.frameShape || "object",
      placedAt: slotEntry.placedAt || Date.now(),
      isArchivedSnapshot: true
    };
  }

  global.CoupleBogujiaEngine = {
    BOGUJIA_SLOTS: BOGUJIA_SLOTS,
    WOOD_THEMES: WOOD_THEMES,
    BG_THEMES: BG_THEMES,
    FRAME_SHAPES: FRAME_SHAPES,
    WORKSHOP_META: WORKSHOP_META,
    resolveCharKey: resolveCharKey,
    collectHanWorkshopItems: collectHanWorkshopItems,
    loadShelfState: loadShelfState,
    saveShelfState: saveShelfState,
    getAllPlacedUids: getAllPlacedUids,
    placeItemInSlot: placeItemInSlot,
    removeItemFromSlot: removeItemFromSlot,
    swapSlots: swapSlots,
    updateSlotFrameShape: updateSlotFrameShape,
    addNewRack: addNewRack,
    autoArrangeRack: autoArrangeRack,
    upgradeShelfSnapshotsIfNeeded: upgradeShelfSnapshotsIfNeeded,
    resolveSlotDisplayItem: resolveSlotDisplayItem,
    compressThumbnail: compressThumbnail,
    extractCraftObjectCutout: extractCraftObjectCutout
  };
})(window);

