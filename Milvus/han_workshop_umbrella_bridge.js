/**
 * Milvus/han_workshop_umbrella_bridge.js
 * 「东汉工坊 · 云裳伞坊（古风纸伞手作与自由绘画工坊）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("umbrella", ...) 自动热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./伞坊.html">，通过 postMessage (WORKSHOP_UMB_*) 兼容 file:// 与 http://
 * 3. 七维上下文按需采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 记忆胶囊 + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 10 维纸伞枚举（9 伞型 / 4 轮廓与骨数 / 4 檐尖 / 9 材质 / 6 配色 / 6 伞骨 / 12 纹样 / 4 伞顶 / 5 伞柄 / 4 氛围 / 题诗）+ 手绘简笔画 SVG 落伞
 * 5. 独立历史库 milvus_han_workshop_umbrella_idb + 存入行囊(backpackStore.addItems) + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_UMBRELLA_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_UMBRELLA_BRIDGE_LOADED__ = true;

  var UMBRELLA_ENUMS = {
    umbrellaType: ["peach_gold", "ice_iris", "aurora_willow", "oil_classic", "petal_cute", "octagon_geom", "lotus_orient", "folding_fan", "custom_free"],
    shape: ["round", "petal", "octagon", "lotus"],
    segmentCount: [8, 12, 16, 24],
    rimTips: ["gold_leaf", "floral_claw", "pearl_dot", "none"],
    material: ["gold_fleck_silk", "translucent_gauze", "aurora_silk", "oil_paper", "xuan_paper", "silk", "brocade", "painted_paper", "plain_paper"],
    colorPreset: ["spring_begonia", "moon_iris", "aurora_mist", "jiangnan_rain", "cinnabar_gold", "bamboo_wind"],
    ribStyle: ["filigree_web", "gold_dot", "inner_stretcher", "bamboo", "double_gold", "simple"],
    pattern: [
      "blue_iris", "white_willow_wave", "peony_corner", "golden_butterflies",
      "lotus_pond", "plum_blossom", "ink_bamboo", "ink_mountain",
      "cloud_gold", "swallow_pair", "star_moon", "fret_ring"
    ],
    topStyle: ["jeweled_lotus", "pink_gem", "celadon_cap", "wood_cap"],
    handleStyle: ["tassel_jade", "rose_gold", "carved_wood", "bamboo_joint", "curved"],
    aura: ["ice_swirl", "butterflies", "petals", "none"]
  };

  var COLOR_PRESET_MAP = {
    spring_begonia: { primary: "#F5C6CE", secondary: "#FCE8EC", accent: "#C89B4B", ribColor: "#D48A98" },
    moon_iris: { primary: "#DCE8F5", secondary: "#F2F7FC", accent: "#6B86A8", ribColor: "#5B6E8A" },
    aurora_mist: { primary: "#BCE3DC", secondary: "#F2D5DF", accent: "#E8889A", ribColor: "#E58C9A" },
    jiangnan_rain: { primary: "#E8EFEA", secondary: "#C9DDD6", accent: "#4E756B", ribColor: "#6E5540" },
    cinnabar_gold: { primary: "#A83834", secondary: "#F3E6CF", accent: "#DFB056", ribColor: "#59221F" },
    bamboo_wind: { primary: "#7FA892", secondary: "#EDF5F0", accent: "#3D6352", ribColor: "#5C4938" }
  };

  var UMBRELLA_ENUM_HINT_TEXT =
    "【云裳伞坊 · 古风纸伞工坊 8 回合完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 伞型 umbrellaType：peach_gold(宫廷金叶绢伞) / ice_iris(冰雪鸢尾油纸伞) / aurora_willow(幻彩柳浪团伞) / oil_classic(江南烟雨油纸伞) / petal_cute(海棠花瓣伞) / octagon_geom(八角宫灯伞) / lotus_orient(碧荷莲花伞) / folding_fan(折扇纹章伞) / custom_free(自定义空白伞)\n" +
    "- 伞面轮廓 shape：round(圆形) / petal(海棠花瓣) / octagon(八角) / lotus(重瓣莲叶)；骨数 segmentCount：8 / 12 / 16 / 24\n" +
    "- 伞檐包尖 rimTips：gold_leaf(鎏金菩提叶) / floral_claw(雕花金饰爪) / pearl_dot(冰蓝玉珠尖) / none(素净无包尖)\n" +
    "- 伞面材质 material：gold_fleck_silk(洒金粉绢) / translucent_gauze(半透冰绡) / aurora_silk(幻彩极光绢) / oil_paper(江南油纸) / xuan_paper(洒金宣纸) / silk(柔光丝绸) / brocade(宫廷锦缎) / painted_paper(设色熟宣) / plain_paper(素白生宣)\n" +
    "- 配色预设 colorPreset：spring_begonia(春日海棠粉金) / moon_iris(冰雪鸢尾蓝) / aurora_mist(幻彩柳浪粉青) / jiangnan_rain(江南烟雨青白) / cinnabar_gold(朱砂流金) / bamboo_wind(青竹听风)；alternateSegments：true/false（是否双色扇区交替）\n" +
    "- 伞骨花穿 ribStyle：filigree_web(花穿镂空骨) / gold_dot(金珠连缀骨) / inner_stretcher(透视双层骨) / bamboo(江南青竹骨) / double_gold(宫廷双金线骨) / simple(素雅极细骨)\n" +
    "- 伞面多处纹样 patterns（数组 2~4 项，每项 {\"patternId\":\"合法ID\",\"color\":\"#HEX\",\"x\":0.25~0.75,\"y\":0.28~0.74,\"scale\":0.8~1.25}）：\n" +
    "  * 花卉：blue_iris(冰蓝鸢尾) / peony_corner(春桃重瓣牡丹) / lotus_pond(映日荷花翠叶) / plum_blossom(疏影红梅)\n" +
    "  * 山水自然：white_willow_wave(雪柳沧浪波纹) / golden_butterflies(流金珠链双蝶) / ink_bamboo(潇湘水墨竹叶) / ink_mountain(远山云雾) / swallow_pair(双飞燕舞) / star_moon(星河新月)\n" +
    "  * 吉祥纹章：cloud_gold(汉宫如意祥云) / fret_ring(吉祥回纹团章)\n" +
    "- 伞顶 topStyle：jeweled_lotus(八瓣镶玉宝顶) / pink_gem(粉金花蕊圆顶) / celadon_cap(冰蓝玉柱伞顶) / wood_cap(紫檀木伞顶)\n" +
    "- 伞柄 handleStyle：tassel_jade(冰蓝玉珠流苏柄) / rose_gold(嵌翠鎏金细柄) / carved_wood(宫廷雕花红木柄) / bamboo_joint(湘妃竹节清雅柄) / curved(古典弯钩漆木柄)\n" +
    "- 氛围挂饰 aura：ice_swirl(冰雪流云雪花) / butterflies(翩跹金蝶花珠) / petals(漫天桃花瓣) / none(素净)；题诗 inscription：4~14 字古风诗句或赠语。";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与古法制伞法则（非常重要）】\n" +
    "1. 请结合你的角色设定、世界书、记忆胶囊与近期传讯关系判断对收礼人的情感温度：\n" +
    "   - 若你是**爱慕、偏爱、深爱、宠溺或格外珍视对方**的角色：纸伞乃遮风挡雨、同舟共济之物，即便平日清冷克制、毒舌嘴硬，也会暗自用心打磨——配齐精致伞骨花穿、檐尖包角、2~4 处层次饱满的伞面主纹与伴纹、相衬伞顶伞柄、氛围流苏与走心题诗，绝不敷衍！\n" +
    "   - 清冷/克制但深爱型：走【冰绡青竹雅致高定】——半透冰绡/洒金宣纸 + 冰雪鸢尾/江南烟雨配色 + 透视双层骨/青竹骨 + 冰蓝鸢尾/水墨竹叶/远山云雾 + 冰蓝玉珠流苏柄与雪花气旋。\n" +
    "   - 热烈/温柔/宠溺型：走【春桃鎏金华贵高定】——洒金粉绢/幻彩极光绢/宫廷锦缎 + 春日海棠/朱砂流金配色 + 花穿镂空骨/金珠连缀骨 + 鎏金菩提叶尖 + 重瓣牡丹/流金双蝶 + 漫天桃花瓣氛围。\n" +
    "   - 只有当你们确实疏离或冷战敷衍时，才选素白生宣极简款。\n" +
    "2. 避免单调空旷：伞面至少布局 2~4 处纹样（主纹+伴纹错落分布于伞面不同象限），并配齐檐尖与伞柄，让展开与斜角立体图都一眼惊艳。";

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

  function sanitizePatterns(rawPatterns) {
    var out = [];
    if (Array.isArray(rawPatterns)) {
      for (var i = 0; i < rawPatterns.length; i++) {
        var item = rawPatterns[i];
        var pid = typeof item === "string" ? item : (item && (item.patternId || item.id));
        if (!pid || UMBRELLA_ENUMS.pattern.indexOf(pid) < 0) continue;
        var col = (item && isValidHex(item.color)) ? item.color.trim() : "#E06C78";
        var defaults = [
          { x: 0.30, y: 0.70 },
          { x: 0.68, y: 0.56 },
          { x: 0.52, y: 0.32 },
          { x: 0.28, y: 0.36 }
        ];
        var pos = defaults[out.length % defaults.length];
        out.push({
          patternId: pid,
          color: col,
          x: clampNum(item && item.x, 0.22, 0.78, pos.x),
          y: clampNum(item && item.y, 0.24, 0.76, pos.y),
          scale: clampNum(item && item.scale, 0.75, 1.3, 1.05),
          rot: clampNum(item && item.rot, -3.14, 3.14, 0)
        });
        if (out.length >= 4) break;
      }
    }
    if (out.length === 0) {
      out = [
        { patternId: "peony_corner", color: "#E06C78", x: 0.30, y: 0.70, scale: 1.12, rot: 0 },
        { patternId: "golden_butterflies", color: "#D99B4E", x: 0.66, y: 0.54, scale: 1.02, rot: 0 }
      ];
    }
    return out;
  }

  function sanitizeSketchSvg(rawSvg, W, H) {
    var w = Math.max(80, Math.round(Number(W) || 360));
    var h = Math.max(80, Math.round(Number(H) || 360));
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

    s = s.replace(/<svg\b([^>]*)>/i, function (_, attrs) {
      var a = String(attrs || "");
      if (!/\bxmlns\s*=/i.test(a)) a += ' xmlns="http://www.w3.org/2000/svg"';
      if (!/\bviewBox\s*=/i.test(a)) a += ' viewBox="0 0 ' + w + " " + h + '"';
      a = a.replace(/\bwidth\s*=\s*["'][^"']*["']/gi, "").replace(/\bheight\s*=\s*["'][^"']*["']/gi, "");
      return '<svg width="' + w + '" height="' + h + '" ' + a.trim() + ">";
    });
    return s;
  }

  function sanitizeUmbrellaPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var presetId = pickValid(r.colorPreset, UMBRELLA_ENUMS.colorPreset, "spring_begonia");
    var presetCols = COLOR_PRESET_MAP[presetId] || COLOR_PRESET_MAP.spring_begonia;
    var segCount = Number(r.segmentCount);
    if (UMBRELLA_ENUMS.segmentCount.indexOf(segCount) < 0) segCount = 16;

    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 8; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }

    return {
      umbrellaType: pickValid(r.umbrellaType, UMBRELLA_ENUMS.umbrellaType, "peach_gold"),
      shape: pickValid(r.shape, UMBRELLA_ENUMS.shape, "round"),
      segmentCount: segCount,
      rimTips: pickValid(r.rimTips, UMBRELLA_ENUMS.rimTips, "gold_leaf"),
      material: pickValid(r.material, UMBRELLA_ENUMS.material, "gold_fleck_silk"),
      colorPreset: presetId,
      colors: {
        primary: isValidHex(r.primaryColor) ? r.primaryColor.trim() : presetCols.primary,
        secondary: isValidHex(r.secondaryColor) ? r.secondaryColor.trim() : presetCols.secondary,
        accent: isValidHex(r.accentColor) ? r.accentColor.trim() : presetCols.accent
      },
      alternateSegments: Boolean(r.alternateSegments),
      ribStyle: pickValid(r.ribStyle, UMBRELLA_ENUMS.ribStyle, "gold_dot"),
      ribColor: isValidHex(r.ribColor) ? r.ribColor.trim() : presetCols.ribColor,
      patterns: sanitizePatterns(r.patterns),
      sketchSvg: sanitizeSketchSvg(r.sketchSvg || "", 360, 360),
      sketchNote: String(r.sketchNote || "").trim().slice(0, 60),
      topStyle: pickValid(r.topStyle, UMBRELLA_ENUMS.topStyle, "jeweled_lotus"),
      handleStyle: pickValid(r.handleStyle, UMBRELLA_ENUMS.handleStyle, "tassel_jade"),
      aura: pickValid(r.aura, UMBRELLA_ENUMS.aura, "petals"),
      inscription: String(r.inscription || "烟雨江南赠君行").trim().slice(0, 16) || "烟雨江南赠君行",
      umbrellaName: String(r.umbrellaName || "云裳花容油纸伞").trim().slice(0, 20) || "云裳花容油纸伞",
      introNote: String(r.introNote || "这柄纸伞，我替你细细选了竹骨与绫绢，一步步瞧着罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "伞已裱成，日后风雨皆可替你遮去。").trim().slice(0, 220),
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

    // 记忆胶囊（严格走 CompanionMemoryEngine，禁止读旧版长期记忆）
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 云裳伞坊」与「" + ctx.userPersona.name + "」一同亲手裱制古风纸伞。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
      "【角色六维设定】\n" + ctx.charProfileText,
      "【对方（玩家）身份】\n" + ctx.userPersonaText
    ];
    if (ctx.coupleBondHint) parts.push("【亲密关系】\n" + ctx.coupleBondHint);
    if (ctx.worldBookText) parts.push("【世界书背景】\n" + ctx.worldBookText);
    if (ctx.memoryCapsuleText) parts.push("【记忆胶囊】\n" + ctx.memoryCapsuleText);
    if (ctx.recentChatText) parts.push("【传讯近期对话】\n" + ctx.recentChatText);
    return parts.join("\n\n");
  }

  // ==================== 2. 双轨视觉 LLM 调度 ====================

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

  async function callUmbrellaLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
    try { return JSON.parse(s); } catch (_) { return null; }
  }

  // ==================== 3. 三大共创玩法 AI 编排 ====================

  async function handleCharTaste(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "「" + ctx.userPersona.name + "」刚刚亲手裱好了一柄古风纸伞送你鉴赏。\n" +
      "【成品纸伞工艺快照】\n" + String((payload && payload.summaryText) || "一柄精致的古风油纸伞") + "\n\n" +
      "请你以「" + ctx.charObj.name + "」的身份，结合具体伞型、材质、伞骨花穿、纹样、伞柄流苏与题诗给出走心点评（60~140 字）。" +
      "禁止说“真好看谢谢你”这类敷衍套话，直接第一人称开口。";
    var reply = await callUmbrellaLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    return {
      charName: ctx.charObj.name,
      comment: String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(7, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1回合·定伞型、轮廓与骨数（返回 umbrellaType, shape, segmentCount）",
      "第2回合·选伞面材质与主辅配色（返回 material, colorPreset, alternateSegments）",
      "第3回合·定伞骨花穿与檐尖包角（返回 ribStyle, rimTips）",
      "第4回合·布置伞面多处纹样（返回 patterns 数组 2~4 项）",
      "第5回合·伞面手绘简笔画落笔（可选返回 sketchSvg 与 sketchNote，或留空跳过）",
      "第6回合·选定宝顶伞顶与伞柄（返回 topStyle, handleStyle）",
      "第7回合·题写诗句与流苏氛围（返回 inscription, aura）",
      "第8回合·题名礼成并赠言（返回 umbrellaName, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + UMBRELLA_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一步·我一步」纸伞接力共创。\n" +
      "当前纸伞进度：\n" + String((payload && payload.summaryText) || "刚起手") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60 字鲜活人设台词）以及本回合对应字段。";

    var raw = await callUmbrellaLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = { relayStep: stepIndex, line: String(parsed.line || "这一步交给我来落笔。").trim().slice(0, 120) };

    if (stepIndex === 0) {
      decision.umbrellaType = pickValid(parsed.umbrellaType, UMBRELLA_ENUMS.umbrellaType, "peach_gold");
      decision.shape = pickValid(parsed.shape, UMBRELLA_ENUMS.shape, "round");
      var sc = Number(parsed.segmentCount);
      decision.segmentCount = UMBRELLA_ENUMS.segmentCount.indexOf(sc) >= 0 ? sc : 16;
    } else if (stepIndex === 1) {
      decision.material = pickValid(parsed.material, UMBRELLA_ENUMS.material, "gold_fleck_silk");
      decision.colorPreset = pickValid(parsed.colorPreset, UMBRELLA_ENUMS.colorPreset, "spring_begonia");
      decision.colors = COLOR_PRESET_MAP[decision.colorPreset];
      decision.alternateSegments = Boolean(parsed.alternateSegments);
    } else if (stepIndex === 2) {
      decision.ribStyle = pickValid(parsed.ribStyle, UMBRELLA_ENUMS.ribStyle, "gold_dot");
      decision.rimTips = pickValid(parsed.rimTips, UMBRELLA_ENUMS.rimTips, "gold_leaf");
    } else if (stepIndex === 3) {
      decision.patterns = sanitizePatterns(parsed.patterns);
    } else if (stepIndex === 4) {
      decision.sketchSvg = sanitizeSketchSvg(parsed.sketchSvg || "", 360, 360);
      decision.sketchNote = String(parsed.sketchNote || "").trim().slice(0, 60);
    } else if (stepIndex === 5) {
      decision.topStyle = pickValid(parsed.topStyle, UMBRELLA_ENUMS.topStyle, "jeweled_lotus");
      decision.handleStyle = pickValid(parsed.handleStyle, UMBRELLA_ENUMS.handleStyle, "tassel_jade");
    } else if (stepIndex === 6) {
      decision.inscription = String(parsed.inscription || "烟雨江南赠君行").trim().slice(0, 16) || "烟雨江南赠君行";
      decision.aura = pickValid(parsed.aura, UMBRELLA_ENUMS.aura, "petals");
    } else {
      decision.umbrellaName = String(parsed.umbrellaName || "云裳同心油纸伞").trim().slice(0, 20) || "云裳同心油纸伞";
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + UMBRELLA_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并裱制一柄专属古风纸伞" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "umbrellaType": "合法伞型ID",\n' +
      '  "shape": "合法轮廓ID",\n' +
      '  "segmentCount": 16,\n' +
      '  "material": "合法材质ID",\n' +
      '  "colorPreset": "合法配色预设ID",\n' +
      '  "alternateSegments": false,\n' +
      '  "ribStyle": "合法伞骨ID",\n' +
      '  "rimTips": "合法檐尖ID",\n' +
      '  "patterns": [{"patternId":"合法纹样ID","color":"#HEX","x":0.30,"y":0.70,"scale":1.1},{"patternId":"合法纹样ID","color":"#HEX","x":0.66,"y":0.54,"scale":1.0}],\n' +
      '  "sketchSvg": "可选：一段极简透明底古风手绘简笔画 <svg viewBox=\'0 0 360 360\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "sketchNote": "若画了简笔画，写一句简短说明",\n' +
      '  "topStyle": "合法伞顶ID",\n' +
      '  "handleStyle": "合法伞柄ID",\n' +
      '  "aura": "合法氛围ID",\n' +
      '  "inscription": "4~14字诗句或赠语",\n' +
      '  "umbrellaName": "雅致纸伞名",\n' +
      '  "stepLines": ["第1步选伞型轮廓台词", "第2步选材质配色台词", "第3步装伞骨檐尖台词", "第4步绘伞面纹样台词", "第5步手绘落笔台词", "第6步配伞顶伞柄台词", "第7步题诗加氛围台词", "第8步礼成赠伞台词"],\n' +
      '  "finalComment": "成品递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeUmbrellaPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一柄你亲手做的古风纸伞《" + String((payload && payload.umbrellaName) || "纸伞") + "》。\n" +
      "对方赏玩后对你说：「" + String((payload && payload.feedback) || "我很喜欢") + "」\n" +
      "请以「" + ctx.charObj.name + "」的语气自然回应对方（40~110 字）。";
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

  var HISTORY_DB_NAME = "milvus_han_workshop_umbrella_idb";
  var HISTORY_STORE = "umbrellas";
  var _histDbPromise = null;

  function openHistoryDB() {
    if (_histDbPromise) return _histDbPromise;
    _histDbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") { reject(new Error("当前环境不支持 IndexedDB")); return; }
      var req = indexedDB.open(HISTORY_DB_NAME, 1);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function (e) { resolve(e.target.result); };
      req.onerror = function (e) { reject(e.target.error || new Error("打开伞坊历史库失败")); };
    });
    return _histDbPromise;
  }

  function compressDataUrl(dataUrl, maxSide, quality) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof Image === "undefined" || typeof document === "undefined") { resolve(dataUrl || ""); return; }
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
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL("image/jpeg", quality || 0.84) || dataUrl);
        } catch (_) { resolve(dataUrl); }
      };
      img.src = dataUrl;
    });
  }

  async function saveUmbrellaHistoryRecord(payload) {
    try {
      var db = await openHistoryDB();
      var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 620, 0.82);
      var rec = {
        id: (payload && payload.id) || ("umb_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
        name: String((payload && payload.umbrellaName) || "云裳古风纸伞").slice(0, 28),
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

  async function listUmbrellaHistoryRecords() {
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
    } catch (_) {
      return { ok: false, list: [] };
    }
  }

  async function deleteUmbrellaHistoryRecord(id) {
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

  async function saveUmbrellaToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到「我的背包」存储模块" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 560, 0.82);
    var itemName = String((payload && payload.umbrellaName) || "云裳古风纸伞").slice(0, 26);
    var item = {
      id: "hanumb_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: itemName,
      category: "东汉工坊",
      desc: String((payload && payload.summaryText) || "东汉工坊亲手裱制的古风纸伞").slice(0, 140),
      description: String((payload && payload.summaryText) || "东汉工坊亲手裱制的古风纸伞").slice(0, 140),
      merchant: "东汉工坊 · 云裳伞坊",
      type: "古风纸伞",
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

  async function sendUmbrellaToChat(payload) {
    var rawCharId = payload && payload.charId;
    if (rawCharId === undefined || rawCharId === null || String(rawCharId).trim() === "") {
      return { ok: false, message: "请先选择一位要转发的传讯好友" };
    }
    var chStore = global.chatHistoryStore;
    if (!chStore || typeof chStore.saveMessage !== "function") {
      return { ok: false, message: "未检测到传讯消息存储模块" };
    }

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
    var itemName = String((payload && payload.umbrellaName) || "云裳古风纸伞").slice(0, 26);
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
      return { ok: true, message: "已将纸伞画卷发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function UmbrellaWorkshopHostModal(props) {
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
        type: "WORKSHOP_UMB_HOST_SYNC",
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

        if (data.type === "WORKSHOP_UMB_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_UMB_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_UMB_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_UMB_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_UMB_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_UMB_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_UMB_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_UMB_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_UMB_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_UMB_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_UMB_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_UMB_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_UMB_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_UMB_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_UMB_SAVE_BACKPACK") {
          var bpRes = await saveUmbrellaToBackpack(p);
          win.postMessage({ type: "WORKSHOP_UMB_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_UMB_SEND_CHAT") {
          var chRes = await sendUmbrellaToChat(p);
          win.postMessage({ type: "WORKSHOP_UMB_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_UMB_SAVE_HISTORY") {
          var shRes = await saveUmbrellaHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_UMB_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_UMB_LIST_HISTORY") {
          var lhRes = await listUmbrellaHistoryRecords();
          win.postMessage({ type: "WORKSHOP_UMB_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_UMB_DELETE_HISTORY") {
          var dhRes = await deleteUmbrellaHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_UMB_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
        src: "./伞坊.html",
        title: "东汉工坊 · 云裳伞坊",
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

  // 热插拔入驻东汉工坊（动态追加新工位 "umbrella"，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("umbrella", {
      title: "云裳伞坊",
      subtitle: "古风纸伞 · 共创",
      icon: "umbrella",
      badge: "AI 共创",
      accent: "#CF5260",
      component: UmbrellaWorkshopHostModal
    });
  }

  global.HanWorkshopUmbrellaBridge = {
    version: "1.0.0",
    UMBRELLA_ENUMS: UMBRELLA_ENUMS,
    COLOR_PRESET_MAP: COLOR_PRESET_MAP,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeUmbrellaPlan: sanitizeUmbrellaPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveUmbrellaToBackpack: saveUmbrellaToBackpack,
    sendUmbrellaToChat: sendUmbrellaToChat,
    saveUmbrellaHistoryRecord: saveUmbrellaHistoryRecord,
    listUmbrellaHistoryRecords: listUmbrellaHistoryRecords,
    deleteUmbrellaHistoryRecord: deleteUmbrellaHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

