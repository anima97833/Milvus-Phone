/**
 * Milvus/han_workshop_box_bridge.js
 * 「东汉工坊 · 云霓百宝匣（古风盒匣手作与自由绘画工坊）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("slot_6", ...) 自动热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./百宝匣.html">，通过 postMessage (WORKSHOP_BOX_*) 兼容 file:// 与 http://
 * 3. 七维上下文按需采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 记忆胶囊 + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 10 维盒匣枚举（10 盒型 / 6 盖形 / 12 材质 / 6 配色预设 / 8 边框 / 12 纹样 / 6 配件 / 6 分格 / 6 衬布 / 盒内题铭）+ 手绘简笔画 SVG 贴盒
 * 5. 独立历史库 milvus_han_workshop_box_idb + 存入行囊(backpackStore.addItems) + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_BOX_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_BOX_BRIDGE_LOADED__ = true;

  var BOX_ENUMS = {
    boxType: ["jewelry", "dressing", "treasure", "food", "medicine", "incense", "wooden", "letter", "multilayer", "custom"],
    lidStyle: ["flat", "arch", "dome", "double", "petal", "han"],
    material: ["nacre_black", "mosaic_tile", "lacquer", "rosewood", "ebony", "bamboo", "brocade", "silk", "jade", "bronze", "leather", "paper"],
    colorPreset: ["dunhuang_nacre", "pastel_mosaic", "han_cinnabar", "bronze_ancient", "ink_jade", "sandalwood"],
    border: ["none", "single", "double", "fret", "cloud", "diamond", "floral", "metal_wrap"],
    pattern: [
      "butterfly_strip", "golden_swallow", "eight_star", "dunhuang_lozenge",
      "turquoise_scroll", "lotus_tendril", "watercolor_tulip", "crystal_drop",
      "clover_tile", "cloud_classic", "fret_round", "dragon_totem"
    ],
    ornament: ["brass_clasp", "corner_gold", "jade_plaque", "ring_tassel", "pearl_studs", "butterfly_pin"],
    interiorLayout: ["single", "double", "triple", "grid6", "jewelry", "letter"],
    interiorLining: ["red_velvet", "navy_silk", "cream_cloth", "Pine_green", "lotus_pink", "plain_paper"]
  };

  var COLOR_PRESET_MAP = {
    dunhuang_nacre: { primary: "#181820", secondary: "#3EB4A2", accent: "#E5B95C", lidColor: "#1D1D28" },
    pastel_mosaic: { primary: "#F4DCE0", secondary: "#7EB8DA", accent: "#E8889C", lidColor: "#FCECEF" },
    han_cinnabar: { primary: "#7B2926", secondary: "#2A1E1B", accent: "#D4A553", lidColor: "#8C302C" },
    bronze_ancient: { primary: "#2E4F48", secondary: "#203631", accent: "#C49B54", lidColor: "#365C54" },
    ink_jade: { primary: "#2B3138", secondary: "#5A8F84", accent: "#E0D6C3", lidColor: "#323942" },
    sandalwood: { primary: "#5E3A28", secondary: "#3D2418", accent: "#CFA358", lidColor: "#6B432F" }
  };

  var BOX_ENUM_HINT_TEXT =
    "【云霓百宝匣 · 古风盒匣工坊 8 回合完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 盒型 boxType：jewelry(首饰盒) / dressing(梳妆盒) / treasure(八角百宝盒) / food(双层提梁食盒) / medicine(九宫药盒) / incense(圆形香盒) / wooden(乌木藏匣) / letter(修长信笺盒) / multilayer(三叠多层盒) / custom(椭圆自定义盒)\n" +
    "- 盒盖 lidStyle：flat(平盖) / arch(弧形盝顶盖) / dome(圆顶穹盖) / double(重檐双层盖) / petal(海棠花瓣盖) / han(汉式坡盖)\n" +
    "- 表面材质 material：nacre_black(黑漆螺钿) / mosaic_tile(虹彩方砖) / lacquer(朱金大漆) / rosewood(紫檀红木) / ebony(千年乌木) / bamboo(湘妃竹木) / brocade(云霞锦缎) / silk(流光丝绸) / jade(羊脂白玉) / bronze(古朴青铜) / leather(哑光皮革) / paper(宣纸素笺)\n" +
    "- 古风配色 preset colorPreset：dunhuang_nacre(敦煌螺钿黑金松石) / pastel_mosaic(水彩幻梦粉蓝) / han_cinnabar(汉宫朱红鎏金) / bronze_ancient(青铜古韵) / ink_jade(墨玉清雅) / sandalwood(檀香木色)\n" +
    "- 多面边框 lidBorder & frontBorder：none(无边框) / single(单线金边) / double(双线夹框) / fret(汉式回纹框) / cloud(卷云边框) / diamond(菱格连珠) / floral(翠叶缠枝) / metal_wrap(鎏金包角边)\n" +
    "- 多面纹样 patterns（数组 3~5 项，每项 {\"surface\":\"lidTop|bodyFront\",\"patternId\":\"合法ID\",\"color\":\"#HEX\",\"x\":0.25~0.75,\"y\":0.3~0.7}）：\n" +
    "  * 螺钿华纹：butterfly_strip(彩蝶菱锦带) / golden_swallow(流金双飞燕) / eight_star(八芒曜星花) / dunhuang_lozenge(连珠菱花格) / turquoise_scroll(翠羽金卷云) / lotus_tendril(蓝莲翠叶蔓)\n" +
    "  * 水彩清韵：watercolor_tulip(水彩郁金香) / crystal_drop(碧玉水滴钻) / clover_tile(四叶蓝花砖)\n" +
    "  * 汉风吉纹：cloud_classic(汉宫祥云纹) / fret_round(团寿回纹章) / dragon_totem(盘金瑞龙纹)\n" +
    "- 立体配件 ornaments（数组 2~4 项，合法 ID）：brass_clasp(如意云纹锁扣) / corner_gold(鎏金镂空角花) / jade_plaque(碧玉团花嵌片) / ring_tassel(金环彩丝流苏) / pearl_studs(四隅螺钿珠钉) / butterfly_pin(立体彩蝶金饰)\n" +
    "- 盒内分格 interiorLayout：single(单格通舱) / double(双格对分) / triple(三格品字) / grid6(六格百宝) / jewelry(首饰戒枕) / letter(书斋信笺)\n" +
    "- 盒内衬布 interiorLining：red_velvet(绛红绒布) / navy_silk(深蓝绸布) / cream_cloth(米白软布) / Pine_green(墨绿锦衬) / lotus_pink(藕粉绫罗) / plain_paper(素色宣纸)\n" +
    "- 盒内题铭 inscription：2~12 字雅致题款（如「长乐未央」「赠君藏珍」）。";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与古法髹漆制匣法则（非常重要）】\n" +
    "1. 请结合你的角色设定、世界书、记忆胶囊与近期传讯关系判断对收礼人的情感温度：\n" +
    "   - 若你是**爱慕、偏爱、深爱、宠溺或格外珍视对方**的角色：百宝匣乃藏珍寄情之器，即便你平日清冷、克制、傲娇或嘴硬，也会暗自用心打磨——盒盖顶面与盒体正面均配齐雅致边框、3~5 层主次呼应的纹样、2~4 件鎏金/玉饰配件与走心盒内题铭，绝不敷衍！\n" +
    "   - 清冷/克制但深爱型：走【墨玉螺钿清雅高定】——黑漆螺钿/羊脂白玉/乌木 + 墨玉清雅或敦煌螺钿配色 + 鎏金包角/汉式回纹框 + 流金双飞燕/蓝莲翠叶蔓/汉宫祥云 + 碧玉团花嵌片与如意锁扣。\n" +
    "   - 热烈/温柔/宠溺型：走【汉宫朱金华贵高定】——朱金大漆/云霞锦缎/虹彩方砖 + 汉宫朱红或水彩幻梦配色 + 菱格连珠/翠叶缠枝框 + 彩蝶菱锦带/八芒曜星花/水彩郁金香 + 金环流苏、立体彩蝶与绛红绒衬。\n" +
    "   - 只有当你们确实疏离或冷战敷衍时，才选素面极简款。\n" +
    "2. 全通道防空洞：务必同时照顾盒盖顶面（lidTop）与盒体正面（bodyFront）的边框和纹样，让 3D 立体成匣一眼惊艳。";

  var visionUnsupportedSession = false;

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function isValidHex(c) {
    return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c.trim());
  }

  function sanitizeBoxPatterns(rawPatterns) {
    var out = [];
    if (Array.isArray(rawPatterns)) {
      for (var i = 0; i < rawPatterns.length; i++) {
        var item = rawPatterns[i];
        var pid = typeof item === "string" ? item : (item && (item.patternId || item.id));
        if (!pid || BOX_ENUMS.pattern.indexOf(pid) < 0) continue;
        var surf = (item && item.surface === "bodyFront") ? "bodyFront" : "lidTop";
        var col = (item && isValidHex(item.color)) ? item.color.trim() : "#E5B95C";
        out.push({
          surface: surf,
          patternId: pid,
          color: col,
          x: clampNum(item && item.x, 0.2, 0.8, surf === "lidTop" ? (i % 2 === 0 ? 0.35 : 0.65) : 0.5),
          y: clampNum(item && item.y, 0.25, 0.78, 0.5),
          scale: clampNum(item && item.scale, 0.65, 1.35, 1.0)
        });
        if (out.length >= 6) break;
      }
    }
    if (out.length === 0) {
      out = [
        { surface: "lidTop", patternId: "butterfly_strip", color: "#3EB4A2", x: 0.34, y: 0.5, scale: 1.0 },
        { surface: "lidTop", patternId: "golden_swallow", color: "#E8C374", x: 0.66, y: 0.48, scale: 1.0 },
        { surface: "bodyFront", patternId: "turquoise_scroll", color: "#3EB4A2", x: 0.5, y: 0.5, scale: 1.0 }
      ];
    }
    return out;
  }

  function sanitizeBoxOrnaments(rawOrns) {
    var out = [];
    var seen = {};
    if (Array.isArray(rawOrns)) {
      for (var i = 0; i < rawOrns.length; i++) {
        var o = rawOrns[i];
        var id = typeof o === "string" ? o : (o && (o.type || o.id));
        if (!id || BOX_ENUMS.ornament.indexOf(id) < 0 || seen[id]) continue;
        seen[id] = true;
        out.push(id);
        if (out.length >= 4) break;
      }
    }
    if (out.length === 0) out = ["brass_clasp", "corner_gold"];
    return out;
  }

  function sanitizeSketchSvg(rawSvg, W, H) {
    var w = Math.max(80, Math.round(Number(W) || 320));
    var h = Math.max(80, Math.round(Number(H) || 240));
    if (!rawSvg || typeof rawSvg !== "string") return "";
    var s = rawSvg.trim();
    var match = s.match(/<svg[\s\S]*?<\/svg>/i);
    if (!match) return "";
    s = match[0];
    s = s
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/javascript\s*:/gi, "")
      .replace(/<rect[^>]*fill\s*=\s*["'](?:#fff(?:fff)?|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))["'][^>]*\/?>/gi, "")
      .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, "&amp;");

    // 强制注入明确像素 width / height / xmlns / viewBox，避免 Chromium canvas.drawImage 留白
    s = s.replace(/<svg\b([^>]*)>/i, function (_, attrs) {
      var a = String(attrs || "");
      if (!/\bxmlns\s*=/i.test(a)) a += ' xmlns="http://www.w3.org/2000/svg"';
      if (!/\bviewBox\s*=/i.test(a)) a += ' viewBox="0 0 ' + w + " " + h + '"';
      a = a.replace(/\bwidth\s*=\s*["'][^"']*["']/gi, "").replace(/\bheight\s*=\s*["'][^"']*["']/gi, "");
      return '<svg width="' + w + '" height="' + h + '" ' + a.trim() + ">";
    });
    return s;
  }

  function sanitizeBoxPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var presetId = pickValid(r.colorPreset, BOX_ENUMS.colorPreset, "dunhuang_nacre");
    var presetCols = COLOR_PRESET_MAP[presetId] || COLOR_PRESET_MAP.dunhuang_nacre;
    var colors = {
      primary: isValidHex(r.primaryColor) ? r.primaryColor.trim() : presetCols.primary,
      secondary: isValidHex(r.secondaryColor) ? r.secondaryColor.trim() : presetCols.secondary,
      accent: isValidHex(r.accentColor) ? r.accentColor.trim() : presetCols.accent,
      lidColor: isValidHex(r.lidColor) ? r.lidColor.trim() : presetCols.lidColor
    };
    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 8; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }
    return {
      boxType: pickValid(r.boxType, BOX_ENUMS.boxType, "treasure"),
      lidStyle: pickValid(r.lidStyle, BOX_ENUMS.lidStyle, "double"),
      material: pickValid(r.material, BOX_ENUMS.material, "nacre_black"),
      colorPreset: presetId,
      colors: colors,
      lidBorder: pickValid(r.lidBorder, BOX_ENUMS.border, "diamond"),
      frontBorder: pickValid(r.frontBorder, BOX_ENUMS.border, "single"),
      patterns: sanitizeBoxPatterns(r.patterns),
      sketchSvg: sanitizeSketchSvg(r.sketchSvg || "", 320, 220),
      sketchNote: String(r.sketchNote || "").trim().slice(0, 60),
      ornaments: sanitizeBoxOrnaments(r.ornaments),
      interiorLayout: pickValid(r.interiorLayout, BOX_ENUMS.interiorLayout, "grid6"),
      interiorLining: pickValid(r.interiorLining, BOX_ENUMS.interiorLining, "red_velvet"),
      inscription: String(r.inscription || "长乐藏珍").trim().slice(0, 14) || "长乐藏珍",
      boxName: String(r.boxName || "云霓螺钿百宝匣").trim().slice(0, 20) || "云霓螺钿百宝匣",
      introNote: String(r.introNote || "这只百宝匣，我替你细细挑了料子，一步步看罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "匣已成，你且打开瞧瞧合不合心意。").trim().slice(0, 220),
      stepLines: stepLines
    };
  }

  // ==================== 1. 七维上下文采集器（严格读取记忆胶囊） ====================

  async function loadAllCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var stored = await global.chatCharacterStore.getAll();
        if (Array.isArray(stored) && stored.length > 0) rawList = stored;
      }
    } catch (_) {}
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) rawList = global.__T8_LIVE_CHATS;
    if (rawList.length === 0) {
      try {
        var localList = JSON.parse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]");
        if (Array.isArray(localList)) rawList = localList;
      } catch (_) {}
    }

    var charSettingsMap = {};
    try {
      var csRaw = global.localStorage && global.localStorage.getItem("character_settings");
      if (csRaw) charSettingsMap = JSON.parse(csRaw) || {};
    } catch (_) {}

    var seen = {};
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!c || typeof c !== "object") continue;
      if (String(c.id || "").indexOf("group") === 0 || c.type === "group" || c.type === "decor" || c.type === "moments") continue;
      var cname = String(c.name || (c.profile && c.profile.name) || "").trim();
      var cidKey = String(c.id != null ? c.id : cname);
      if (!cname || !cidKey || seen[cidKey]) continue;
      seen[cidKey] = true;

      var prof = (c.profile && typeof c.profile === "object") ? c.profile : {};
      var extra = charSettingsMap[cidKey] || charSettingsMap[cname] || {};
      out.push({
        rawId: c.id,
        id: cidKey,
        name: cname,
        avatar: c.avatar || prof.avatar || "",
        mbti: prof.mbti || extra.mbti || "",
        zodiac: prof.constellation || prof.zodiac || extra.zodiac || "",
        languageStyle: prof.style || extra.languageStyle || "",
        personality: prof.personality || extra.personality || "",
        background: prof.background || extra.background || ""
      });
    }
    return out;
  }

  function loadActiveUserPersona() {
    var fallback = { name: "殿下", identity: "", personality: "", background: "" };
    try {
      var ls = global.localStorage;
      if (!ls) return fallback;
      var activeId = ls.getItem("active_persona_id") || ls.getItem("active_user_persona_id") || "";
      var list = JSON.parse(ls.getItem("user_personas") || "[]");
      if (Array.isArray(list) && list.length > 0) {
        var found = list.find(function (p) { return p && String(p.id) === String(activeId); }) || list[0];
        if (found) {
          return {
            name: String(found.name || found.nickname || "殿下").trim() || "殿下",
            identity: String(found.identity || found.role || "").trim(),
            personality: String(found.personality || "").trim(),
            background: String(found.background || found.desc || "").trim()
          };
        }
      }
      var nick = ls.getItem("t8_user_nickname");
      if (nick) fallback.name = nick;
    } catch (_) {}
    return fallback;
  }

  async function collectCharacterFullContext(charId) {
    var allChars = await loadAllCharacters();
    var charObj = allChars.find(function (c) {
      return String(c.id) === String(charId) || String(c.name) === String(charId);
    }) || allChars[0] || {
      rawId: charId, id: String(charId || "guest"), name: "名士",
      mbti: "", zodiac: "", languageStyle: "", personality: "", background: ""
    };

    var userPersona = loadActiveUserPersona();

    // 1. 开启的世界书（上限 1500 字）
    var worldBookText = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldBookText = String(await global.getWorldBookContext(charObj.name) || "").slice(0, 1500);
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wb = await global.worldBookStore.getData();
        if (Array.isArray(wb)) {
          worldBookText = wb
            .filter(function (e) { return e && e.enable !== false && (e.content || e.text); })
            .map(function (e) { return String(e.title || e.key || "") + "：" + String(e.content || e.text || ""); })
            .join("\n")
            .slice(0, 1500);
        }
      }
    } catch (_) {}

    // 2. 记忆胶囊（严格走 CompanionMemoryEngine，禁止读旧版长期记忆）
    var memoryCapsuleText = "";
    try {
      var cme = global.CompanionMemoryEngine;
      var capsuleItems = [];
      var summaryItems = [];
      if (cme && typeof cme.getCapsules === "function") {
        var rawCaps = await cme.getCapsules(String(charObj.id));
        if (Array.isArray(rawCaps)) capsuleItems = rawCaps;
      }
      if (cme && typeof cme.dbGetAllByChar === "function" && cme.STORE_SUMMARIES) {
        var rawSums = await cme.dbGetAllByChar(cme.STORE_SUMMARIES, String(charObj.id));
        if (Array.isArray(rawSums)) summaryItems = rawSums.filter(function (s) { return s && !s.archived && s.text; });
      }
      var pinnedCaps = capsuleItems.filter(function (c) { return c && c.pinned && c.text; });
      var normalCaps = capsuleItems.filter(function (c) { return c && !c.pinned && c.text; });
      var orderedCaps = pinnedCaps.concat(normalCaps.slice(-6));
      var lines = [];
      var usedChars = 0;
      for (var ci = 0; ci < orderedCaps.length; ci++) {
        var cap = orderedCaps[ci];
        var prefix = cap.pinned ? "[置顶胶囊] " : "[记忆胶囊] ";
        var body = String(cap.text || "").replace(/\s+/g, " ").trim().slice(0, 320);
        if (!body) continue;
        if (usedChars + body.length > 1350 && lines.length > 0) break;
        lines.push(prefix + body);
        usedChars += body.length;
      }
      if (summaryItems.length > 0 && usedChars < 1200) {
        summaryItems.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        var recentSums = summaryItems.slice(0, 3);
        for (var si = 0; si < recentSums.length; si++) {
          var sm = recentSums[si];
          var sBody = String(sm.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
          if (!sBody) continue;
          if (usedChars + sBody.length > 1550) break;
          lines.push("[" + (sm.day || "日总结") + "] " + sBody);
          usedChars += sBody.length;
        }
      }
      memoryCapsuleText = lines.join("\n");
    } catch (_) {}

    // 3. 传讯近 15 条上下文
    var recentChatLines = [];
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var res = await global.chatHistoryStore.getMessages(charObj.rawId != null ? charObj.rawId : charObj.id, 1, 20);
        var msgs = (res && Array.isArray(res.messages)) ? res.messages : [];
        recentChatLines = msgs
          .filter(function (m) { return m && m.text && String(m.text).indexOf("data:image") !== 0; })
          .slice(-15)
          .map(function (m) {
            return (m.isMe ? userPersona.name : charObj.name) + "：" + String(m.text).replace(/\s+/g, " ").slice(0, 120);
          });
      }
    } catch (_) {}

    // 4. 情侣空间亲密提示
    var coupleBondHint = "";
    try {
      var ls = global.localStorage;
      if (ls) {
        var coupleRaw =
          ls.getItem("couple_space_partner") ||
          ls.getItem("couple_partner_id") ||
          ls.getItem("milvus_couple_partner") ||
          ls.getItem("t8_couple_partner") ||
          "";
        if (coupleRaw && (String(coupleRaw).indexOf(String(charObj.id)) >= 0 || String(coupleRaw).indexOf(charObj.name) >= 0)) {
          coupleBondHint = "你们在「情侣空间」中已结为亲密伴侣，彼此感情深厚。";
        }
      }
    } catch (_) {}

    var charProfileText =
      "- 角色姓名与ID：" + charObj.name + "（ID: " + charObj.id + "）\n" +
      "- MBTI：" + (charObj.mbti || "未设定") + "\n" +
      "- 星座：" + (charObj.zodiac || "未设定") + "\n" +
      "- 语言风格：" + (charObj.languageStyle || "贴合古风人物自然表达") + "\n" +
      "- 性格特点：" + (charObj.personality || "鲜活有分寸") + "\n" +
      "- 个人背景：" + (charObj.background || "汉末名士");

    var userPersonaText =
      "- 称呼/姓名：" + userPersona.name +
      (userPersona.identity ? "\n- 身份：" + userPersona.identity : "") +
      (userPersona.personality ? "\n- 性格：" + userPersona.personality : "") +
      (userPersona.background ? "\n- 背景：" + userPersona.background : "");

    return {
      charObj: charObj,
      userPersona: userPersona,
      charProfileText: charProfileText,
      userPersonaText: userPersonaText,
      worldBookText: worldBookText,
      memoryCapsuleText: memoryCapsuleText,
      recentChatText: recentChatLines.join("\n"),
      coupleBondHint: coupleBondHint
    };
  }

  function buildSharedSystemPrompt(ctx) {
    var parts = [
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 云霓百宝匣」与「" + ctx.userPersona.name + "」一同打造古风百宝匣。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不说教或使用机械套话。",
      "【角色六维设定】\n" + ctx.charProfileText,
      "【对方（玩家）身份】\n" + ctx.userPersonaText
    ];
    if (ctx.coupleBondHint) parts.push("【亲密关系】\n" + ctx.coupleBondHint);
    if (ctx.worldBookText) parts.push("【世界书背景】\n" + ctx.worldBookText);
    if (ctx.memoryCapsuleText) parts.push("【记忆胶囊】\n" + ctx.memoryCapsuleText);
    if (ctx.recentChatText) parts.push("【传讯近期对话】\n" + ctx.recentChatText);
    return parts.join("\n\n");
  }

  // ==================== 2. 双轨视觉 LLM 调度与 JSON 容错解析 ====================

  function invokeSendToLLM(messages, opts) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("宿主未配置 sendToLLM"));
        return;
      }
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) { settled = true; reject(new Error("AI 响应超时")); }
      }, 45000);
      try {
        global.sendToLLM(
          messages,
          Object.assign({ disableMCP: true, temperature: 0.85, top_p: 0.92 }, opts || {}),
          function (reply) {
            if (!settled) { settled = true; clearTimeout(timer); resolve(String(reply || "")); }
          },
          function (err) {
            if (!settled) { settled = true; clearTimeout(timer); reject(new Error(String(err || "AI 调用失败"))); }
          }
        );
      } catch (e) {
        if (!settled) { settled = true; clearTimeout(timer); reject(e); }
      }
    });
  }

  async function callBoxLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
    var canTryVision = Boolean(
      imageDataUrl &&
      typeof imageDataUrl === "string" &&
      imageDataUrl.indexOf("data:image/") === 0 &&
      !visionUnsupportedSession
    );
    if (canTryVision) {
      try {
        return await invokeSendToLLM([
          { role: "system", content: sysPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userPrompt },
              { type: "image_url", image_url: { url: imageDataUrl } }
            ]
          }
        ]);
      } catch (err) {
        visionUnsupportedSession = true;
      }
    }
    return await invokeSendToLLM([
      { role: "system", content: sysPrompt },
      { role: "user", content: userPrompt }
    ]);
  }

  function extractJsonSafe(raw) {
    var s = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) s = fence[1].trim();
    var start = s.indexOf("{");
    var end = s.lastIndexOf("}");
    if (start >= 0 && end > start) s = s.slice(start, end + 1);
    try {
      return JSON.parse(s);
    } catch (_) {
      return null;
    }
  }

  // ==================== 3. 三大共创玩法 AI 编排 ====================

  // 模式 A：我做 · TA 鉴赏
  async function handleCharTaste(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "「" + ctx.userPersona.name + "」刚刚亲手做好了一只百宝匣送你鉴赏。\n" +
      "【成品工艺快照】\n" + String((payload && payload.summaryText) || "一只精致的古风百宝匣") + "\n\n" +
      "请你以「" + ctx.charObj.name + "」的身份，结合上面的具体盒型、材质、配色、多面纹样、配件与盒内题铭给出走心点评（60~140 字）。" +
      "禁止说“真好看谢谢你”这类敷衍套话，要具体点出令你动容或合你心意的细节，并以第一人称直接开口。";
    var reply = await callBoxLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    return {
      charName: ctx.charObj.name,
      comment: String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    };
  }

  // 模式 B：你一步 · TA 一步接力（8 回合）
  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(7, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1回合·定盒型与盒盖（返回 boxType, lidStyle）",
      "第2回合·选材质与古风配色（返回 material, colorPreset）",
      "第3回合·镶嵌盖顶与盒正边框（返回 lidBorder, frontBorder）",
      "第4回合·布置盒盖与盒身多面纹样（返回 patterns 数组 2~4 项）",
      "第5回合·盒盖手绘落笔简笔画（可选返回 sketchSvg 与 sketchNote，或留空跳过）",
      "第6回合·缀饰立体锁扣配件（返回 ornaments 数组 2~4 项）",
      "第7回合·选定盒内分格、衬布与题铭（返回 interiorLayout, interiorLining, inscription）",
      "第8回合·题名封匣并寄语（返回 boxName, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + BOX_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一步·我一步」百宝匣接力。\n" +
      "当前盒匣进度：\n" + String((payload && payload.summaryText) || "刚起手") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象（不要额外 Markdown 说明），必须包含字段 `line`（你做这一步时对对方说的一句鲜活人设台词，20~60 字）以及本回合对应字段。";

    var raw = await callBoxLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = { relayStep: stepIndex, line: String(parsed.line || "这一步交给我来添一笔。").trim().slice(0, 120) };

    if (stepIndex === 0) {
      decision.boxType = pickValid(parsed.boxType, BOX_ENUMS.boxType, "treasure");
      decision.lidStyle = pickValid(parsed.lidStyle, BOX_ENUMS.lidStyle, "double");
    } else if (stepIndex === 1) {
      decision.material = pickValid(parsed.material, BOX_ENUMS.material, "nacre_black");
      decision.colorPreset = pickValid(parsed.colorPreset, BOX_ENUMS.colorPreset, "dunhuang_nacre");
      decision.colors = COLOR_PRESET_MAP[decision.colorPreset];
    } else if (stepIndex === 2) {
      decision.lidBorder = pickValid(parsed.lidBorder, BOX_ENUMS.border, "diamond");
      decision.frontBorder = pickValid(parsed.frontBorder, BOX_ENUMS.border, "single");
    } else if (stepIndex === 3) {
      decision.patterns = sanitizeBoxPatterns(parsed.patterns);
    } else if (stepIndex === 4) {
      decision.sketchSvg = sanitizeSketchSvg(parsed.sketchSvg || "", 320, 220);
      decision.sketchNote = String(parsed.sketchNote || "").trim().slice(0, 60);
    } else if (stepIndex === 5) {
      decision.ornaments = sanitizeBoxOrnaments(parsed.ornaments);
    } else if (stepIndex === 6) {
      decision.interiorLayout = pickValid(parsed.interiorLayout, BOX_ENUMS.interiorLayout, "grid6");
      decision.interiorLining = pickValid(parsed.interiorLining, BOX_ENUMS.interiorLining, "red_velvet");
      decision.inscription = String(parsed.inscription || "长乐藏珍").trim().slice(0, 14) || "长乐藏珍";
    } else {
      decision.boxName = String(parsed.boxName || "云霓同心宝匣").trim().slice(0, 20) || "云霓同心宝匣";
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  // 模式 C：TA 做 · 我鉴赏（一次生成全部 8 步，前端严格由用户手动推进）
  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + BOX_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并打造一只专属古风百宝匣" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "boxType": "合法盒型ID",\n' +
      '  "lidStyle": "合法盒盖ID",\n' +
      '  "material": "合法材质ID",\n' +
      '  "colorPreset": "合法配色预设ID",\n' +
      '  "lidBorder": "盖顶边框ID",\n' +
      '  "frontBorder": "盒正边框ID",\n' +
      '  "patterns": [{"surface":"lidTop","patternId":"合法纹样ID","color":"#HEX","x":0.35,"y":0.5},{"surface":"lidTop","patternId":"合法纹样ID","color":"#HEX","x":0.66,"y":0.48},{"surface":"bodyFront","patternId":"合法纹样ID","color":"#HEX","x":0.5,"y":0.5}],\n' +
      '  "sketchSvg": "可选：一段极简透明底古风手绘简笔画 <svg viewBox=\'0 0 320 220\'>...</svg>，仅用 path/circle/line 勾勒（如小花/小燕/月牙/印记），不画白色背景矩形",\n' +
      '  "sketchNote": "若画了简笔画，写一句简短说明",\n' +
      '  "ornaments": ["合法配件ID1", "合法配件ID2"],\n' +
      '  "interiorLayout": "合法分格ID",\n' +
      '  "interiorLining": "合法衬布ID",\n' +
      '  "inscription": "2~12字盒内题铭",\n' +
      '  "boxName": "雅致盒匣名称",\n' +
      '  "stepLines": ["第1步选盒型盖形台词", "第2步选材质配色台词", "第3步选多面边框台词", "第4步排布纹样台词", "第5步手绘落笔台词", "第6步装锁扣配件台词", "第7步铺内衬题铭台词", "第8步封匣赠礼台词"],\n' +
      '  "finalComment": "成品递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeBoxPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  // 用户赏鉴反馈 -> 名士二次回应
  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一只你亲手做的百宝匣《" + String((payload && payload.boxName) || "百宝匣") + "》。\n" +
      "对方看完后对你说：「" + String((payload && payload.feedback) || "我很喜欢") + "」\n" +
      "请以「" + ctx.charObj.name + "」的语气自然回应对方（40~110 字），贴合你们此刻的关系氛围。";
    var reply = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    return {
      charName: ctx.charObj.name,
      reply: String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    };
  }

  // ==================== 4. 独立历史库 + 行囊 + 传讯画框大图转发 ====================

  var HISTORY_DB_NAME = "milvus_han_workshop_box_idb";
  var HISTORY_STORE = "boxes";
  var _histDbPromise = null;

  function openHistoryDB() {
    if (_histDbPromise) return _histDbPromise;
    _histDbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(HISTORY_DB_NAME, 1);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function (e) { resolve(e.target.result); };
      req.onerror = function (e) { reject(e.target.error || new Error("打开百宝匣历史库失败")); };
    });
    return _histDbPromise;
  }

  function compressDataUrl(dataUrl, maxSide, quality) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof Image === "undefined" || typeof document === "undefined") {
        resolve(dataUrl || "");
        return;
      }
      var img = new Image();
      img.onerror = function () { resolve(dataUrl); };
      img.onload = function () {
        try {
          var limit = maxSide || 680;
          var w = img.naturalWidth || img.width || 600;
          var h = img.naturalHeight || img.height || 750;
          if (w > limit || h > limit) {
            var r = Math.min(limit / w, limit / h);
            w = Math.max(1, Math.round(w * r));
            h = Math.max(1, Math.round(h * r));
          }
          var c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL("image/jpeg", quality || 0.84) || dataUrl);
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    });
  }

  async function saveBoxHistoryRecord(payload) {
    try {
      var db = await openHistoryDB();
      var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 620, 0.82);
      var rec = {
        id: (payload && payload.id) || ("box_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
        name: String((payload && payload.boxName) || "云霓百宝匣").slice(0, 28),
        mode: String((payload && payload.mode) || "solo"),
        charId: String((payload && payload.charId) || ""),
        charName: String((payload && payload.charName) || ""),
        summaryText: String((payload && payload.summaryText) || "").slice(0, 400),
        comment: String((payload && payload.comment) || "").slice(0, 400),
        stepNotes: Array.isArray(payload && payload.stepNotes) ? payload.stepNotes.slice(0, 10) : [],
        image: thumb,
        createdAt: Date.now()
      };
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(HISTORY_STORE, "readwrite");
        tx.objectStore(HISTORY_STORE).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (e) { reject(e.target.error); };
      });
      return { ok: true, record: rec };
    } catch (e) {
      return { ok: false, message: String(e && e.message || e) };
    }
  }

  async function listBoxHistoryRecords() {
    try {
      var db = await openHistoryDB();
      var list = await new Promise(function (resolve) {
        var tx = db.transaction(HISTORY_STORE, "readonly");
        var req = tx.objectStore(HISTORY_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { resolve([]); };
      });
      list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return { ok: true, list: list };
    } catch (e) {
      return { ok: false, list: [] };
    }
  }

  async function deleteBoxHistoryRecord(id) {
    if (!id) return { ok: false };
    try {
      var db = await openHistoryDB();
      await new Promise(function (resolve) {
        var tx = db.transaction(HISTORY_STORE, "readwrite");
        tx.objectStore(HISTORY_STORE).delete(id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      });
      return { ok: true };
    } catch (_) {
      return { ok: false };
    }
  }

  async function saveBoxToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到「我的背包」存储模块" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 560, 0.82);
    var itemName = String((payload && payload.boxName) || "云霓百宝匣").slice(0, 26);
    var item = {
      id: "hanbox_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: itemName,
      category: "东汉工坊",
      desc: String((payload && payload.summaryText) || "东汉工坊亲手髹漆造就的古风百宝匣").slice(0, 140),
      description: String((payload && payload.summaryText) || "东汉工坊亲手髹漆造就的古风百宝匣").slice(0, 140),
      merchant: "东汉工坊 · 云霓百宝匣",
      type: "古风百宝匣",
      price: 0,
      image: thumb,
      from: String((payload && payload.charName) || "亲手造物"),
      createdAt: Date.now(),
      acquiredAt: Date.now()
    };
    try {
      await bp.addItems([item]);
      return { ok: true, message: "已收入「设置 → 隐私 → 我的背包」：" + itemName };
    } catch (e) {
      return { ok: false, message: "存入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendBoxToChat(payload) {
    var rawCharId = payload && payload.charId;
    if (rawCharId === undefined || rawCharId === null || String(rawCharId).trim() === "") {
      return { ok: false, message: "请先选择一位要转发的传讯好友" };
    }
    var chStore = global.chatHistoryStore;
    if (!chStore || typeof chStore.saveMessage !== "function") {
      return { ok: false, message: "未检测到传讯消息存储模块" };
    }

    // 保留原汁原味的 targetChar.id 类型（数字 ID 不可强转字符串！）
    var targetChar = null;
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var allChars = await global.chatCharacterStore.getAll();
        if (Array.isArray(allChars)) {
          targetChar = allChars.find(function (c) {
            return c && (String(c.id) === String(rawCharId) || (payload.charName && String(c.name) === String(payload.charName)));
          }) || null;
        }
      }
    } catch (_) {}

    var finalTargetId = targetChar ? targetChar.id : rawCharId;
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 680, 0.84);
    var itemName = String((payload && payload.boxName) || "云霓百宝匣").slice(0, 26);
    var note = String((payload && payload.note) || "").trim().slice(0, 60);
    var now = new Date();
    var timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");

    var msg = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      text: "《" + itemName + "》" + (note ? " · " + note : "") + "（东汉工坊手作纪念图）",
      content: thumb,
      type: "image",
      isEmoji: false,
      isMe: true,
      time: timeStr,
      timestamp: Date.now()
    };

    try {
      await chStore.saveMessage(finalTargetId, msg);
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { charId: finalTargetId } }));
        global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { charId: finalTargetId } }));
      }
      return { ok: true, message: "已将百宝匣画卷发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function BoxWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var onClose = props && (props.onBack || props.onClose);
    var iframeRef = React.useRef(null);

    var pushLightSync = React.useCallback(async function () {
      var win = iframeRef.current && iframeRef.current.contentWindow;
      if (!win) return;
      var chars = await loadAllCharacters();
      var userPersona = loadActiveUserPersona();
      win.postMessage({
        type: "WORKSHOP_BOX_HOST_SYNC",
        payload: {
          characters: chars.map(function (c) { return { id: c.id, name: c.name, avatar: c.avatar }; }),
          userName: userPersona.name,
          hasLLM: typeof global.sendToLLM === "function"
        }
      }, "*");
    }, []);

    React.useEffect(function () {
      var onMessage = async function (ev) {
        var data = ev && ev.data;
        if (!data || typeof data !== "object" || !data.type) return;
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (win && ev.source && ev.source !== win) return;

        if (data.type === "WORKSHOP_BOX_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_BOX_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_BOX_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_BOX_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_BOX_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_BOX_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_BOX_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_BOX_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_BOX_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_BOX_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_BOX_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_BOX_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_BOX_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_BOX_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_BOX_SAVE_BACKPACK") {
          var bpRes = await saveBoxToBackpack(p);
          win.postMessage({ type: "WORKSHOP_BOX_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_BOX_SEND_CHAT") {
          var chRes = await sendBoxToChat(p);
          win.postMessage({ type: "WORKSHOP_BOX_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_BOX_SAVE_HISTORY") {
          var shRes = await saveBoxHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_BOX_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_BOX_LIST_HISTORY") {
          var lhRes = await listBoxHistoryRecords();
          win.postMessage({ type: "WORKSHOP_BOX_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_BOX_DELETE_HISTORY") {
          var dhRes = await deleteBoxHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_BOX_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose, pushLightSync]);

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99990,
          background: "#FAF6F1",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./百宝匣.html",
        title: "东汉工坊 · 云霓百宝匣",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FAF6F1"
        }
      })
    );
  }

  // 自动热插拔入驻东汉工坊 slot_6（零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("slot_6", {
      title: "云霓百宝匣",
      subtitle: "古风盒匣 · 共创",
      icon: "treasurebox",
      badge: "AI 共创",
      accent: "#C89B4B",
      component: BoxWorkshopHostModal
    });
  }

  global.HanWorkshopBoxBridge = {
    version: "1.0.0",
    BOX_ENUMS: BOX_ENUMS,
    COLOR_PRESET_MAP: COLOR_PRESET_MAP,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeBoxPlan: sanitizeBoxPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveBoxToBackpack: saveBoxToBackpack,
    sendBoxToChat: sendBoxToChat,
    saveBoxHistoryRecord: saveBoxHistoryRecord,
    listBoxHistoryRecords: listBoxHistoryRecords,
    deleteBoxHistoryRecord: deleteBoxHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

