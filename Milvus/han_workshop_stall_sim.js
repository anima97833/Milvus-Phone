/**
 * Milvus/han_workshop_stall_sim.js
 * 「东汉夜市 · 曲水烧烤摊」独立经营模拟内核引擎
 *
 * 职责边界：
 * 1. 纯逻辑状态机，零 DOM 耦合、零改动 Milvus/app.min.js、全程零 Emoji
 * 2. 夜市四更时辰周期（戌时 → 亥时 → 子时 → 丑时打烊）+ 弹窗多源暂停锁
 * 3. 稀疏自然客流调度器（空间错峰选位 + 冷却池防撞 + 动态入座间隔）
 * 4. 一客多单（1~3 件复合订单，仅混入用户亲手调制并上架的工坊特调 + 烤串，绝无模板饮品）
 * 5. 耐心条衰减与回血 + 错单退回不扣库存 / 火候失误拒收 / 超时离座 / 整单星级连击结算
 * 6. 高拟真本地古风系统反应台词库（AI 回复开关关闭时零消耗替代）
 */
(function (global) {
  "use strict";

  var SHIFT_DURATION = 180; // 单夜营业 180 秒（3 分钟）
  var MAX_QUEUE_LEN = 4;    // 候位队伍上限

  var SHICHEN_STAGES = [
    { id: "xu", name: "戌时 · 初市", start: 0, end: 45, minOcc: 1, maxOcc: 2, minGap: 4.5, maxGap: 7.5 },
    { id: "hai", name: "亥时 · 烟火", start: 45, end: 120, minOcc: 2, maxOcc: 3, minGap: 3.2, maxGap: 6.0 },
    { id: "zi", name: "子时 · 夜深", start: 120, end: 180, minOcc: 1, maxOcc: 2, minGap: 5.0, maxGap: 8.0 }
  ];

  var SKEWER_PREP_PROFILES = {
    leek:     { readySec: 2.2, burnSec: 6.2,  difficulty: 1, label: "快手" },
    tofu:     { readySec: 2.8, burnSec: 7.4,  difficulty: 1, label: "轻烤" },
    fish:     { readySec: 3.6, burnSec: 8.6,  difficulty: 2, label: "中火" },
    meatball: { readySec: 4.4, burnSec: 9.8,  difficulty: 2, label: "慢炙" },
    pork:     { readySec: 5.2, burnSec: 11.2, difficulty: 3, label: "厚肉" }
  };

  var HEAVY_SKEWER_INGS = [
    "foil_pork_brain", "foil_seafood_mix", "whole_crab", "whole_grilled_fish",
    "pork_belly", "chicken_wing", "sweet_potato", "stuffed_stinky_tofu"
  ];
  var MID_SKEWER_INGS = [
    "lamb_chunk", "beef_cube", "golden_fishball", "enoki_bacon",
    "scallion_meat", "sausage_link", "grilled_prawn", "squid_tentacle", "spiral_gluten"
  ];

  function getPrepProfile(type, craftObj) {
    if (SKEWER_PREP_PROFILES[type]) return SKEWER_PREP_PROFILES[type];
    var d = craftObj || {};
    var tStr = String(type || "");
    // 手作糖葫芦（cthl_ 前缀）按果颗数与夹心/奶皮复杂度定级
    if (tStr.indexOf("cthl_") === 0 || (d && d.tanghuluRecipe)) {
      var tr = d.tanghuluRecipe && typeof d.tanghuluRecipe === "object" ? d.tanghuluRecipe : null;
      var tids = tr && Array.isArray(tr.ingredientIds) ? tr.ingredientIds : [];
      var tDesc = String(d.desc || "");
      var complexThl = tids.length >= 5 || /奶皮|夹心|糯米|核桃|水晶糕/.test(tDesc);
      if (complexThl) return { readySec: 3.8, burnSec: 11.2, difficulty: 2, label: "精裹" };
      return { readySec: 2.4, burnSec: 9.8, difficulty: 1, label: "快挂" };
    }
    // 手作蛋糕（ccake_ 前缀）按层级与装饰复杂度定级
    if (tStr.indexOf("ccake_") === 0 || (d && d.cakeId)) {
      var cDesc = String(d.desc || "");
      var complexCake = /双层|三层|金箔|裱花|慕斯|流心|芝士/.test(cDesc) || cDesc.length > 48;
      if (complexCake) return { readySec: 4.4, burnSec: 13.0, difficulty: 3, label: "精裱" };
      return { readySec: 2.8, burnSec: 11.5, difficulty: 2, label: "轻裱" };
    }
    // 手作烤串（cskw_ 前缀）按食材种类与串块数量动态定级火候时长
    if (tStr.indexOf("cskw_") === 0 || (d && d.skewerRecipe)) {
      var sr = d.skewerRecipe && typeof d.skewerRecipe === "object" ? d.skewerRecipe : null;
      var ids = sr && Array.isArray(sr.ingredientIds) ? sr.ingredientIds : [];
      var descTxt = String(d.desc || "");
      var isHeavy = ids.length >= 4 || ids.some(function (id) { return HEAVY_SKEWER_INGS.indexOf(id) >= 0; }) ||
        /锡纸|整蟹|烤全鱼|五花肉|鸡翅|红薯|大臭豆腐/.test(descTxt);
      if (isHeavy) return { readySec: 4.8, burnSec: 10.8, difficulty: 3, label: "厚炙" };
      var isMid = ids.some(function (id) { return MID_SKEWER_INGS.indexOf(id) >= 0; }) ||
        /羊肉|牛肉|鱼丸|培根|肉段|开花肠|大明虾|鱿鱼|面筋/.test(descTxt);
      if (isMid) return { readySec: 3.6, burnSec: 8.8, difficulty: 2, label: "中火" };
      return { readySec: 2.4, burnSec: 6.8, difficulty: 1, label: "快手" };
    }
    // 工坊特调饮品按配方复杂度动态决定备杯时长
    var score = 0;
    var r = d.recipe && typeof d.recipe === "object" ? d.recipe : null;
    if (r) {
      score += Array.isArray(r.wines) ? r.wines.length * 1.4 : 2;
      score += Array.isArray(r.inWineGarnishes) ? r.inWineGarnishes.length : 0;
      score += Array.isArray(r.rimGarnishes) ? r.rimGarnishes.length : 0;
      if (r.rimCrustId && r.rimCrustId !== "none") score += 1;
      if (r.iceTypeId && r.iceTypeId !== "none") score += 0.8;
      if (r.stirrerId && r.stirrerId !== "none") score += 0.6;
      if (r.aromaId && r.aromaId !== "none") score += 1;
    } else {
      var desc = String(d.desc || "");
      var wineHits = (desc.match(/桂花蜜露|洛神石榴|青梅冰酿|丹橘蜜酒|西域葡酿|蝶豆青岚|荔枝玉露|梨花白/g) || []).length;
      var garnishHits = (desc.match(/青柠轮片|血橙半月|白桃果角|草莓切面|蓝莓三颗|鲜薄荷尖|迷迭香枝|金桂花枝|洛神干花|竹签串梅/g) || []).length;
      score = Math.max(1, wineHits) * 1.4 + garnishHits;
      if (/海盐霜边|桂花糖霜|乌梅朱砂|青茗盐边/.test(desc)) score += 1;
      if (/老冰球|凌阴方冰|碎雪刨冰/.test(desc)) score += 0.8;
      if (/柑橘喷雾|沉香冷烟/.test(desc)) score += 1;
    }
    if (score >= 6.5) return { readySec: 4.5, burnSec: 13.5, difficulty: 3, label: "繁工" };
    if (score >= 3.8) return { readySec: 3.2, burnSec: 12.0, difficulty: 2, label: "雅调" };
    return { readySec: 2.0, burnSec: 10.5, difficulty: 1, label: "简饮" };
  }

  var DEFAULT_SKEWERS = [
    { type: "meatball", name: "炭烤肉丸", price: 18, category: "grill" },
    { type: "fish", name: "香煎小鱼", price: 18, category: "grill" },
    { type: "pork", name: "滋滋五花", price: 18, category: "grill" },
    { type: "leek", name: "翠绿烤韭", price: 18, category: "grill" },
    { type: "tofu", name: "黄金豆皮", price: 18, category: "grill" }
  ];

  var FALLBACK_GUESTS = [
    { charId: "npc_1", name: "广陵食客", color: "#8aa8c7", hair: "#2e3846", isHostChar: false },
    { charId: "npc_2", name: "夜游书生", color: "#a393bf", hair: "#322b3d", isHostChar: false },
    { charId: "npc_3", name: "江湖侠客", color: "#c48d83", hair: "#3d2723", isHostChar: false },
    { charId: "npc_4", name: "隐士高人", color: "#8eb59b", hair: "#27382d", isHostChar: false },
    { charId: "npc_5", name: "富家小主", color: "#deb878", hair: "#47361e", isHostChar: false },
    { charId: "npc_6", name: "踏雪旅人", color: "#c5a0a9", hair: "#3d2b30", isHostChar: false }
  ];

  var DIALOGUE_BANK = {
    serve_3star: [
      "「火候与茶韵皆是上乘，{items}正合我意，多留几钱作赏。」",
      "「{items}端上来还带着微暖烟火气，这趟夜市没白来。」",
      "「手艺愈发精进了，这席{items}令人舒心，赏钱放在案头。」",
      "「难得在曲水边尝到这般用心的{items}，下回再来光顾。」",
      "「香气扑鼻，分寸拿捏得恰到好处，{items}甚得我心。」",
      "「不枉特意绕道而来，{items}滋味绝佳，多谢款待。」"
    ],
    serve_2star: [
      "「{items}滋味尚可，虽略等了片刻，倒也值得。」",
      "「{items}齐了，夜风微凉，正好吃些热乎的。」",
      "「手脚还算利落，{items}味道不错，银钱请收好。」",
      "「这桌{items}还算合口，改日闲来再坐。」",
      "「虽不算顶快，好在{items}都对味，结账吧。」"
    ],
    serve_1star: [
      "「总算上齐了，{items}险些叫我等凉了茶心。」",
      "「方才出了些岔子，罢了，{items}既已端来便算清账。」",
      "「今日摊前似乎格外忙乱，{items}且先收下，下回留心些。」",
      "「等得久了些，好在没空手而归，银钱在此。」"
    ],
    wrong_item: [
      "「我点的是{wanted}，怎端来一份{served}？快撤回去吧。」",
      "「这位掌柜，莫不是记混了桌号？我要的是{wanted}，并非{served}。」",
      "「{served}虽香，可我案上点的是{wanted}呀。」",
      "「端错啦，{wanted}还未上呢，这{served}还是留给别桌吧。」",
      "「咦？我明明要的是{wanted}，怎么递来个{served}？」"
    ],
    burnt_raw: [
      "「这串{served}还是生的，火候远远未到，快拿回去再烤烤！」",
      "「还没断生呢就端上来了？这{served}我可下不去口。」",
      "「掌柜莫急，{served}尚是夹生的，炭火再炙片刻才好。」",
      "「未熟之物怎好上席？拿回炭炉再翻两面吧。」"
    ],
    burnt_char: [
      "「这串{served}都烤成焦炭了，苦味冲鼻，快撤下去！」",
      "「火候过头啦，{served}黑得发苦，换一串新的来吧。」",
      "「哎呀，这{served}焦得没法入口，掌柜莫要走神呀。」",
      "「烤焦了可不能糊弄食客，这串{served}我不要。」"
    ],
    timeout: [
      "「时辰已过，{wanted}久候不至，恕我先行告辞。」",
      "「夜色渐深，实在等不得了，改日得空再来光顾吧。」",
      "「等了这许久仍未上齐，看来今日无缘一尝，告辞。」",
      "「炭火再香也经不住干等，先走一步了。」",
      "「更漏已转，尚有要事在身，这单便作罢吧。」"
    ],
    hurry: [
      "火候可好了？",
      "掌柜，我的单子还要多久？",
      "夜风渐凉，劳烦催一催。",
      "香味都飘过来了，何时上盘？"
    ]
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function randBetween(min, max, rng) {
    var r = typeof rng === "function" ? rng() : Math.random();
    return min + r * (max - min);
  }

  function pickOne(arr, rng) {
    if (!Array.isArray(arr) || arr.length === 0) return null;
    var r = typeof rng === "function" ? rng() : Math.random();
    return arr[Math.floor(r * arr.length) % arr.length];
  }

  function createSimulation(options) {
    var opts = options || {};
    var rng = typeof opts.rng === "function" ? opts.rng : Math.random;
    var shiftDuration = Number(opts.shiftDuration) > 0 ? Number(opts.shiftDuration) : SHIFT_DURATION;

    var state = {
      running: false,
      shiftEnded: false,
      elapsedSec: 0,
      reputation: 75,
      combo: 0,
      maxCombo: 0,
      spawnTimer: 1.2,
      guestSeq: 0,
      pauseReasons: {},
      seats: [null, null, null],
      waitingQueue: [],
      recentLeftCharIds: [],
      dialogueCursor: {},
      stats: {
        servedGuests: 0,
        perfectOrders: 0,
        wrongCount: 0,
        burntCount: 0,
        timeoutCount: 0,
        totalRevenue: 0,
        totalTips: 0,
        craftDrinksSold: 0
      }
    };

    var catalog = {
      customers: [],
      customerMode: "mixed", // "mixed" | "chars_only"
      craftDrinks: [],       // [{ typeKey, drinkId, name, desc, price, stock, listed }]
      craftSkewers: [],      // [{ typeKey, skewerId, name, desc, price, stock, listed, skewerRecipe }]
      craftTanghulus: [],    // [{ typeKey, tanghuluId, name, desc, price, stock, listed, tanghuluRecipe }]
      craftCakes: [],        // [{ typeKey, cakeId, name, desc, price, stock, listed }]
      useFallbackSkewers: false,
      skewers: DEFAULT_SKEWERS.slice()
    };

    function pickSystemDialogue(bucketKey, vars) {
      var list = DIALOGUE_BANK[bucketKey] || DIALOGUE_BANK.serve_2star;
      var idx = state.dialogueCursor[bucketKey] || 0;
      var tpl = list[idx % list.length];
      state.dialogueCursor[bucketKey] = (idx + 1) % list.length;
      var v = vars || {};
      return tpl
        .replace(/\{items\}/g, v.items || "餐品")
        .replace(/\{wanted\}/g, v.wanted || "所点餐品")
        .replace(/\{served\}/g, v.served || "餐品");
    }

    function getShichenInfo() {
      var sec = state.elapsedSec;
      if (sec >= shiftDuration) {
        return { id: "chou", name: "丑时 · 打烊", progress: 1, stage: SHICHEN_STAGES[2] };
      }
      var stage = SHICHEN_STAGES[0];
      for (var i = 0; i < SHICHEN_STAGES.length; i++) {
        if (sec >= SHICHEN_STAGES[i].start && sec < SHICHEN_STAGES[i].end) {
          stage = SHICHEN_STAGES[i];
          break;
        }
      }
      return {
        id: stage.id,
        name: stage.name,
        progress: clamp(sec / shiftDuration, 0, 1),
        stage: stage
      };
    }

    function isPaused() {
      return Object.keys(state.pauseReasons).length > 0;
    }

    function pause(reason) {
      state.pauseReasons[String(reason || "manual")] = true;
    }

    function resume(reason) {
      delete state.pauseReasons[String(reason || "manual")];
    }

    function setCatalog(patch) {
      if (!patch || typeof patch !== "object") return;
      if (Array.isArray(patch.customers)) catalog.customers = patch.customers.slice();
      if (patch.customerMode) catalog.customerMode = patch.customerMode;
      if (Array.isArray(patch.craftDrinks)) catalog.craftDrinks = patch.craftDrinks.slice();
      if (Array.isArray(patch.craftSkewers)) catalog.craftSkewers = patch.craftSkewers.slice();
      if (Array.isArray(patch.craftTanghulus)) catalog.craftTanghulus = patch.craftTanghulus.slice();
      if (Array.isArray(patch.craftCakes)) catalog.craftCakes = patch.craftCakes.slice();
      if (typeof patch.useFallbackSkewers === "boolean") catalog.useFallbackSkewers = patch.useFallbackSkewers;
      if (Array.isArray(patch.skewers) && patch.skewers.length > 0) catalog.skewers = patch.skewers.slice();
    }

    /**
     * 空间稀疏选位算法：
     * 尽量拉开在座客人间距（左座有人优先右座，右座有人优先左座，视觉上三三两两错落小酌）
     */
    function pickSparseSeat() {
      var empty = [];
      for (var i = 0; i < 3; i++) {
        if (!state.seats[i]) empty.push(i);
      }
      if (empty.length === 0) return -1;
      if (empty.length === 1) return empty[0];
      if (empty.length === 3) {
        return rng() < 0.72 ? (rng() < 0.5 ? 0 : 2) : 1;
      }
      // empty.length === 2（已有 1 人在座）
      if (state.seats[0]) return rng() < 0.82 ? 2 : 1;
      if (state.seats[2]) return rng() < 0.82 ? 0 : 1;
      // 中间座有人，左右任选
      return rng() < 0.5 ? 0 : 2;
    }

    function pickCustomerProfile() {
      var seatedIds = state.seats.filter(Boolean).map(function (g) { return g.charId; });
      var queuedIds = state.waitingQueue.map(function (g) { return g.charId; });
      var activeIds = seatedIds.concat(queuedIds);
      var hostList = catalog.customers || [];
      var useHost = hostList.length > 0 && (catalog.customerMode === "chars_only" || rng() < 0.84);

      if (useHost) {
        // 排除已在座 + 排队中 + 冷却池中的角色
        var freshPool = hostList.filter(function (c) {
          return activeIds.indexOf(c.charId) < 0 && state.recentLeftCharIds.indexOf(c.charId) < 0;
        });
        if (freshPool.length === 0) {
          freshPool = hostList.filter(function (c) { return activeIds.indexOf(c.charId) < 0; });
        }
        if (freshPool.length === 0) freshPool = hostList;
        var chosen = pickOne(freshPool, rng);
        var sprites = Array.isArray(chosen.mansionSprites) ? chosen.mansionSprites : [];
        var activeSprite = sprites.length > 0 ? pickOne(sprites, rng) : (chosen.sprite || "");
        return {
          charId: String(chosen.charId || ""),
          name: String(chosen.name || "广陵名士"),
          avatar: String(chosen.avatar || ""),
          sprite: activeSprite,
          mansionSprites: sprites,
          isHostChar: true
        };
      }

      var npcPool = FALLBACK_GUESTS.filter(function (g) { return seatedIds.indexOf(g.charId) < 0; });
      var npc = pickOne(npcPool.length > 0 ? npcPool : FALLBACK_GUESTS, rng);
      return Object.assign({ sprite: "", mansionSprites: [], avatar: "" }, npc);
    }

    /**
     * 四门类复合订单生成器（1~3 件，严格只从当前已上架且库存 > 0 的门类中抽单）
     */
    function generateOrder() {
      var listedDrinks = (catalog.craftDrinks || []).filter(function (d) { return d && d.listed && Number(d.stock) > 0; });
      var listedSkewers = (catalog.craftSkewers || []).filter(function (s) { return s && s.listed && Number(s.stock) > 0; });
      var listedTanghulus = (catalog.craftTanghulus || []).filter(function (t) { return t && t.listed && Number(t.stock) > 0; });
      var listedCakes = (catalog.craftCakes || []).filter(function (k) { return k && k.listed && Number(k.stock) > 0; });

      var hasAnyCraft = listedDrinks.length + listedSkewers.length + listedTanghulus.length + listedCakes.length > 0;
      var pools = [];
      if (listedSkewers.length > 0) {
        pools.push({
          cat: "grill",
          list: listedSkewers.map(function (s) {
            return { type: s.typeKey || ("cskw_" + s.skewerId), skewerId: s.skewerId, name: s.name, desc: s.desc || "", price: Number(s.price) || 28, craftObj: s, category: "grill" };
          })
        });
      } else if (catalog.useFallbackSkewers || !hasAnyCraft) {
        pools.push({
          cat: "grill",
          list: (catalog.skewers || DEFAULT_SKEWERS).map(function (s) {
            return { type: s.type, skewerId: "", name: s.name, desc: "", price: Number(s.price) || 18, craftObj: null, category: "grill" };
          })
        });
      }
      if (listedDrinks.length > 0) {
        pools.push({
          cat: "drink",
          list: listedDrinks.map(function (d) {
            return { type: d.typeKey || ("craft_" + d.drinkId), drinkId: d.drinkId, name: d.name, desc: d.desc || "", price: Number(d.price) || 45, craftObj: d, category: "drink" };
          })
        });
      }
      if (listedTanghulus.length > 0) {
        pools.push({
          cat: "tanghulu",
          list: listedTanghulus.map(function (t) {
            return { type: t.typeKey || ("cthl_" + t.tanghuluId), tanghuluId: t.tanghuluId, name: t.name, desc: t.desc || "", price: Number(t.price) || 25, craftObj: t, category: "tanghulu" };
          })
        });
      }
      if (listedCakes.length > 0) {
        pools.push({
          cat: "cake",
          list: listedCakes.map(function (k) {
            return { type: k.typeKey || ("ccake_" + k.cakeId), cakeId: k.cakeId, name: k.name, desc: k.desc || "", price: Number(k.price) || 55, craftObj: k, category: "cake" };
          })
        });
      }

      var r = rng();
      var itemCount = state.guestSeq < 2 ? (r < 0.55 ? 1 : 2) : (r < 0.45 ? 1 : (r < 0.85 ? 2 : 3));
      var items = [];
      for (var i = 0; i < itemCount; i++) {
        var pool = pickOne(pools, rng);
        var chosen = pickOne(pool.list, rng);
        var prep = getPrepProfile(chosen.type, chosen.craftObj);
        items.push({
          uid: "oi_" + (++state.guestSeq) + "_" + i,
          type: chosen.type,
          drinkId: chosen.drinkId || "",
          skewerId: chosen.skewerId || "",
          tanghuluId: chosen.tanghuluId || "",
          cakeId: chosen.cakeId || "",
          category: chosen.category,
          name: chosen.name,
          desc: chosen.desc || "",
          price: chosen.price,
          prepSec: prep.readySec,
          prepLabel: prep.label,
          done: false
        });
      }

      var totalPrice = items.reduce(function (sum, it) { return sum + it.price; }, 0);
      var sumReadySec = items.reduce(function (sum, it) { return sum + (it.prepSec || 3); }, 0);
      // 紧凑有节奏的耐心预算：1件约22~26s / 2件约35~40s / 3件约48~54s（随菜品难易度动态加权）
      var basePatience = items.length === 1 ? 20 : (items.length === 2 ? 30 : 40);
      var patienceMax = Math.round(basePatience + sumReadySec * 1.15);

      return {
        items: items,
        totalPrice: totalPrice,
        patienceMax: patienceMax,
        patienceLeft: patienceMax,
        mistakes: 0,
        hurried: false,
        servedVisuals: []
      };
    }

    function buildGuestEntity() {
      var profile = pickCustomerProfile();
      var order = generateOrder();
      return Object.assign({}, profile, {
        seatIndex: -1,
        mood: "calm", // "calm" | "waiting" | "anxious" | "happy" | "annoyed"
        arrivedAt: state.elapsedSec,
        order: order
      });
    }

    function spawnGuestAt(seatIndex) {
      var idx = typeof seatIndex === "number" ? seatIndex : pickSparseSeat();
      if (idx < 0 || idx > 2 || state.seats[idx]) return null;
      var guest = state.waitingQueue.length > 0 ? state.waitingQueue.shift() : buildGuestEntity();
      guest.seatIndex = idx;
      guest.arrivedAt = state.elapsedSec;
      state.seats[idx] = guest;
      return guest;
    }

    function enqueueWaitingGuest() {
      if (state.waitingQueue.length >= MAX_QUEUE_LEN) return null;
      var g = buildGuestEntity();
      state.waitingQueue.push(g);
      return g;
    }

    function promoteFromQueue(preferredSeatIndex) {
      if (state.waitingQueue.length === 0) return null;
      var idx = (typeof preferredSeatIndex === "number" && preferredSeatIndex >= 0 && preferredSeatIndex <= 2 && !state.seats[preferredSeatIndex])
        ? preferredSeatIndex
        : pickSparseSeat();
      if (idx < 0) return null;
      var nextGuest = state.waitingQueue.shift();
      nextGuest.seatIndex = idx;
      nextGuest.arrivedAt = state.elapsedSec;
      state.seats[idx] = nextGuest;
      return nextGuest;
    }

    function recordLeftCooldown(charId) {
      if (!charId) return;
      state.recentLeftCharIds.push(charId);
      if (state.recentLeftCharIds.length > 2) {
        state.recentLeftCharIds.shift();
      }
    }

    function removeGuest(seatIndex) {
      var g = state.seats[seatIndex];
      if (!g) return null;
      recordLeftCooldown(g.charId);
      state.seats[seatIndex] = null;
      return g;
    }

    function getShiftSummary() {
      var s = state.stats;
      var totalAttempts = s.servedGuests + s.timeoutCount;
      var perfectRate = totalAttempts > 0 ? Math.round((s.perfectOrders / totalAttempts) * 100) : 100;
      return {
        elapsedSec: Math.round(state.elapsedSec),
        reputation: state.reputation,
        maxCombo: state.maxCombo,
        servedGuests: s.servedGuests,
        perfectOrders: s.perfectOrders,
        perfectRate: perfectRate,
        wrongCount: s.wrongCount,
        burntCount: s.burntCount,
        timeoutCount: s.timeoutCount,
        totalRevenue: s.totalRevenue,
        totalTips: s.totalTips,
        craftDrinksSold: s.craftDrinksSold
      };
    }

    function startShift(resetAll) {
      state.running = true;
      state.shiftEnded = false;
      state.elapsedSec = 0;
      state.combo = 0;
      state.maxCombo = 0;
      state.spawnTimer = 1.2;
      state.seats = [null, null, null];
      state.waitingQueue = [];
      state.recentLeftCharIds = [];
      state.pauseReasons = {};
      if (resetAll !== false) {
        state.reputation = 75;
        state.stats = {
          servedGuests: 0,
          perfectOrders: 0,
          wrongCount: 0,
          burntCount: 0,
          timeoutCount: 0,
          totalRevenue: 0,
          totalTips: 0,
          craftDrinksSold: 0
        };
      }
      return getSnapshot();
    }

    function endShiftEarly() {
      state.running = false;
      state.shiftEnded = true;
      return { type: "shift_end", summary: getShiftSummary() };
    }

    function tick(dtSeconds) {
      var dt = Math.max(0, Math.min(2, Number(dtSeconds) || 0));
      var events = [];
      if (!state.running || state.shiftEnded || isPaused() || dt <= 0) {
        return { changed: false, events: events };
      }

      state.elapsedSec += dt;

      // 1. 推进在座客人的时辰耐心条
      for (var i = 0; i < 3; i++) {
        var g = state.seats[i];
        if (!g || !g.order) continue;
        g.order.patienceLeft = Math.max(0, g.order.patienceLeft - dt);
        var ratio = g.order.patienceLeft / g.order.patienceMax;

        if (ratio <= 0) {
          var wantedStr = g.order.items.filter(function (x) { return !x.done; }).map(function (x) { return x.name; }).join("、") || "餐品";
          var timeoutComment = pickSystemDialogue("timeout", { wanted: wantedStr });
          state.reputation = clamp(state.reputation - 8, 0, 100);
          state.combo = 0;
          state.stats.timeoutCount++;
          var leftGuest = removeGuest(i);
          events.push({
            type: "timeout",
            seatIndex: i,
            guest: leftGuest,
            wantedItemName: wantedStr,
            comment: timeoutComment,
            moodTag: "时辰已过",
            reputationDelta: -8
          });
        } else if (ratio < 0.22) {
          g.mood = "anxious";
        } else if (ratio < 0.5) {
          g.mood = "waiting";
          if (!g.order.hurried) {
            g.order.hurried = true;
            events.push({
              type: "guest_hurry",
              seatIndex: i,
              guest: g,
              text: pickSystemDialogue("hurry")
            });
          }
        }
      }

      // 2. 检查丑时打烊
      if (state.elapsedSec >= shiftDuration) {
        state.running = false;
        state.shiftEnded = true;
        events.push({ type: "shift_end", summary: getShiftSummary() });
        return { changed: true, events: events };
      }

      // 3. 稀疏自然客流 + 候位排队递补调度
      var shichen = getShichenInfo().stage;
      var occupied = state.seats.filter(Boolean).length;

      // 若有候位队伍且出现空位，自动按排队顺序递补入座
      if (state.waitingQueue.length > 0 && occupied < 3) {
        var promoted = promoteFromQueue();
        if (promoted) {
          events.push({ type: "guest_arrived", seatIndex: promoted.seatIndex, guest: promoted, fromQueue: true });
          events.push({ type: "queue_updated", queue: state.waitingQueue.slice() });
          occupied++;
        }
      }

      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        var targetOcc = shichen.minOcc;
        if (shichen.maxOcc > shichen.minOcc && rng() < 0.6) {
          targetOcc = shichen.minOcc + 1;
        }
        if (shichen.maxOcc >= 3 && rng() < 0.32) {
          targetOcc = 3;
        }
        if (occupied < targetOcc) {
          var spawned = spawnGuestAt();
          if (spawned) {
            events.push({ type: "guest_arrived", seatIndex: spawned.seatIndex, guest: spawned });
            events.push({ type: "queue_updated", queue: state.waitingQueue.slice() });
          }
        } else if (occupied >= 2 && state.waitingQueue.length < MAX_QUEUE_LEN && rng() < 0.62) {
          // 摊前已有客人在座时，后续来客依次排在候位队伍中，形成一个接一个排队效果
          var queued = enqueueWaitingGuest();
          if (queued) {
            events.push({ type: "queue_updated", queue: state.waitingQueue.slice() });
          }
        }
        state.spawnTimer = randBetween(shichen.minGap, shichen.maxGap, rng);
      }

      return { changed: true, events: events };
    }

    /**
     * 核心上菜判定：区分火候失误 / 上错餐品 / 局部打勾 / 整单完美结账
     */
    function serveItem(seatIndex, payload) {
      var p = payload || {};
      var guest = state.seats[seatIndex];
      if (!guest || !guest.order) {
        return { outcome: "no_guest", consumeItem: false, keepInventory: true };
      }

      var category = p.category || "grill";
      var itemName = String(p.name || p.type || "餐品");

      // 1. 烤串火候拦截：夹生(raw) 或 烤焦(burnt) 均拒收
      if (category === "grill" && (p.status === "raw" || p.status === "burnt")) {
        guest.order.mistakes++;
        guest.order.patienceLeft = Math.max(0, guest.order.patienceLeft - guest.order.patienceMax * 0.18);
        guest.mood = "annoyed";
        state.reputation = clamp(state.reputation - 5, 0, 100);
        state.combo = 0;
        state.stats.burntCount++;
        var isRaw = p.status === "raw";
        return {
          outcome: "burnt_item",
          cookStatus: p.status,
          consumeItem: true,
          keepInventory: false,
          reputationDelta: -5,
          comment: pickSystemDialogue(isRaw ? "burnt_raw" : "burnt_char", { served: itemName }),
          moodTag: isRaw ? "夹生拒收" : "烤焦拒收",
          guest: guest
        };
      }

      // 2. 匹配该客人未完成的订单项
      var targetIdx = -1;
      for (var i = 0; i < guest.order.items.length; i++) {
        var oi = guest.order.items[i];
        if (!oi.done && oi.type === p.type) {
          targetIdx = i;
          break;
        }
      }

      // 3. 上错餐品拦截：拒收、不白扣特调库存、扣耐心与口碑
      if (targetIdx < 0) {
        guest.order.mistakes++;
        guest.order.patienceLeft = Math.max(0, guest.order.patienceLeft - guest.order.patienceMax * 0.14);
        guest.mood = "annoyed";
        state.reputation = clamp(state.reputation - 3, 0, 100);
        state.combo = 0;
        state.stats.wrongCount++;
        var wantedNames = guest.order.items.filter(function (x) { return !x.done; }).map(function (x) { return x.name; }).join("、");
        return {
          outcome: "wrong_item",
          consumeItem: false,
          keepInventory: true,
          reputationDelta: -3,
          wantedItemName: wantedNames,
          comment: pickSystemDialogue("wrong_item", { wanted: wantedNames, served: itemName }),
          moodTag: "上错餐品",
          guest: guest
        };
      }

      // 4. 正确命中一项：打勾 + 放入多餐位陶盘 + 耐心回血 +12%
      var matched = guest.order.items[targetIdx];
      matched.done = true;
      guest.order.servedVisuals.push({
        type: matched.type,
        category: matched.category,
        name: matched.name,
        drinkId: matched.drinkId || ""
      });
      guest.order.patienceLeft = Math.min(
        guest.order.patienceMax,
        guest.order.patienceLeft + guest.order.patienceMax * 0.12
      );
      if (guest.order.patienceLeft / guest.order.patienceMax >= 0.45) {
        guest.mood = "calm";
      }

      var remaining = guest.order.items.filter(function (x) { return !x.done; });
      if (remaining.length > 0) {
        return {
          outcome: "partial_served",
          consumeItem: true,
          keepInventory: false,
          matchedItem: matched,
          remainingCount: remaining.length,
          guest: guest
        };
      }

      // 5. 整单全部上齐：星级评定 + 连击加成 + 小费 + 本地系统品评
      var ratio = guest.order.patienceLeft / guest.order.patienceMax;
      var mistakes = guest.order.mistakes;
      var stars = 1;
      if (mistakes === 0 && ratio >= 0.45) stars = 3;
      else if (ratio >= 0.2) stars = 2;

      var repDelta = stars === 3 ? 4 : (stars === 2 ? 2 : 0);
      state.reputation = clamp(state.reputation + repDelta, 0, 100);
      if (stars >= 2) {
        state.combo++;
        if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      } else {
        state.combo = 0;
      }

      var baseTotal = guest.order.totalPrice;
      var systemTip = 0;
      if (stars === 3) {
        systemTip = Math.round(baseTotal * 0.15) + Math.min(15, state.combo * 2);
      } else if (stars === 2) {
        systemTip = Math.round(baseTotal * 0.06);
      }
      var totalPaid = baseTotal + systemTip;

      var craftDrinkIds = guest.order.items
        .filter(function (x) { return x.category === "drink" && x.drinkId; })
        .map(function (x) { return x.drinkId; });
      var craftSkewerIds = guest.order.items
        .filter(function (x) { return x.category === "grill" && x.skewerId; })
        .map(function (x) { return x.skewerId; });
      var craftTanghuluIds = guest.order.items
        .filter(function (x) { return x.category === "tanghulu" && x.tanghuluId; })
        .map(function (x) { return x.tanghuluId; });
      var craftCakeIds = guest.order.items
        .filter(function (x) { return x.category === "cake" && x.cakeId; })
        .map(function (x) { return x.cakeId; });

      state.stats.servedGuests++;
      if (stars === 3) state.stats.perfectOrders++;
      state.stats.totalRevenue += totalPaid;
      state.stats.totalTips += systemTip;
      state.stats.craftDrinksSold += craftDrinkIds.length;

      var itemsSummary = guest.order.items.map(function (x) { return x.name; }).join("、");
      var commentKey = stars === 3 ? "serve_3star" : (stars === 2 ? "serve_2star" : "serve_1star");
      var moodTag = stars === 3 ? "三星盛赞" : (stars === 2 ? "满意买单" : "勉强结账");
      guest.mood = "happy";

      return {
        outcome: "serve_complete",
        consumeItem: true,
        keepInventory: false,
        matchedItem: matched,
        stars: stars,
        combo: state.combo,
        reputationDelta: repDelta,
        baseTotal: baseTotal,
        systemTip: systemTip,
        totalPaid: totalPaid,
        itemsSummary: itemsSummary,
        craftDrinkIds: craftDrinkIds,
        craftSkewerIds: craftSkewerIds,
        craftTanghuluIds: craftTanghuluIds,
        craftCakeIds: craftCakeIds,
        comment: pickSystemDialogue(commentKey, { items: itemsSummary }),
        moodTag: moodTag,
        guest: guest
      };
    }

    function getSnapshot() {
      return {
        running: state.running,
        shiftEnded: state.shiftEnded,
        paused: isPaused(),
        elapsedSec: state.elapsedSec,
        shiftDuration: shiftDuration,
        shichen: getShichenInfo(),
        reputation: state.reputation,
        combo: state.combo,
        maxCombo: state.maxCombo,
        seats: state.seats.slice(),
        waitingQueue: state.waitingQueue.slice(),
        stats: Object.assign({}, state.stats)
      };
    }

    return {
      setCatalog: setCatalog,
      startShift: startShift,
      endShiftEarly: endShiftEarly,
      pause: pause,
      resume: resume,
      isPaused: isPaused,
      tick: tick,
      pickSparseSeat: pickSparseSeat,
      spawnGuestAt: spawnGuestAt,
      enqueueWaitingGuest: enqueueWaitingGuest,
      promoteFromQueue: promoteFromQueue,
      removeGuest: removeGuest,
      serveItem: serveItem,
      getShichenInfo: getShichenInfo,
      getShiftSummary: getShiftSummary,
      getSnapshot: getSnapshot,
      pickSystemDialogue: pickSystemDialogue
    };
  }

  var api = {
    version: "1.1.0",
    SHIFT_DURATION: SHIFT_DURATION,
    MAX_QUEUE_LEN: MAX_QUEUE_LEN,
    SHICHEN_STAGES: SHICHEN_STAGES,
    SKEWER_PREP_PROFILES: SKEWER_PREP_PROFILES,
    DEFAULT_SKEWERS: DEFAULT_SKEWERS,
    getPrepProfile: getPrepProfile,
    createSimulation: createSimulation
  };

  global.HanStallSimEngine = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);

