/**
 * Milvus/han_workshop_scabbard_bridge.js
 * 「东汉工坊 · 云章锦鞘（汉风刀鞘/剑鞘装饰工坊）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("scabbard", ...) 自动热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./刀鞘剑鞘.html">，通过 postMessage (WORKSHOP_SCAB_*) 兼容 file:// 与 http://
 * 3. 七维上下文按需采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 记忆胶囊 + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 9 维鞘饰枚举（2 器型 / 7 风格 / 三色配色 / 6 材质 / 7 边框 / 13 纹样分置上中下三区 / 5 铭牌 / 10 挂件 / 4 场景 / 落款 SVG）
 * 5. 独立历史库 milvus_han_workshop_scabbard_idb + 存入行囊(backpackStore.addItems) + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_SCABBARD_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_SCABBARD_BRIDGE_LOADED__ = true;

  var SCABBARD_ENUMS = {
    type: ["sword", "knife"],
    style: ["black_peony", "sakura_dream", "mint_hydrangea", "crimson_crane", "gothic_violet", "bronze_antique", "elegant_plain"],
    material: ["lacquer", "wood", "fabric", "silk", "matte", "jade"],
    border: ["none", "single-line", "double-line", "geometric", "cloud-frame", "fret-frame", "lace-band"],
    zone: ["upper", "middle", "lower"],
    pattern: [
      "peony_scroll", "sakura", "hydrangea", "maple", "thorn_rose",
      "dragon_cloud", "tassel_seal", "cloud", "thunder", "fret",
      "water", "mountain", "floral_vine"
    ],
    nameplateStyle: ["cloud", "rounded", "rectangle", "bronze", "jade"],
    ornament: [
      "pearl_ring_tassel", "top_ribbon_bow", "origami_crane_bell", "heart_cloud_chain",
      "butterfly_pearl_chain", "key_gem_chain", "mini_tassel", "jade_bead_drop",
      "red_knot_charm", "cloud_gold_charm"
    ],
    scene: ["paper", "dark_wood", "silk_buff", "mist_gray"]
  };

  var SCABBARD_ENUM_HINT_TEXT =
    "【云章锦鞘 · 汉风刀鞘/剑鞘装饰工坊 8 回合完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 器型 type：sword(剑鞘装饰·华章) / knife(刀鞘装饰·流云)\n" +
    "- 预设风格 style：black_peony(玄黑鎏金) / sakura_dream(粉樱甜梦) / mint_hydrangea(碧波紫阳) / crimson_crane(锦绣丹枫) / gothic_violet(紫夜荆棘) / bronze_antique(青铜古韵) / elegant_plain(素雅云间)\n" +
    "- 三色配色 primaryColor / secondaryColor / accentColor（十六进制，如玄黑 #222126、朱红 #B52B28、藏青 #253852、墨绿 #2D4F46、樱花粉 #F5C3CE、薄荷碧 #7EC8BE、暗金 #C89B4B、鎏金 #E6C27A、朱砂 #C44741）\n" +
    "- 鞘面材质 material：lacquer(温润漆面) / wood(细腻木纹) / fabric(经纬布纹) / silk(菱格锦纹) / matte(柔和哑光) / jade(温润玉石)\n" +
    "- 鞘缘边框 borderType：none(无框) / single-line(单线金边) / double-line(双线夹边) / geometric(几何连续) / cloud-frame(云气卷草) / fret-frame(汉式回纹) / lace-band(蕾丝绑带)\n" +
    "- 上/中/下三段纹样 patterns（数组 2~3 项，每项 {\"type\":\"合法纹样ID\",\"zone\":\"upper|middle|lower\",\"color\":\"#HEX\",\"scale\":0.9~1.2}）：\n" +
    "  * 花卉：peony_scroll(鎏金牡丹纹) / sakura(烂漫樱花簇) / hydrangea(紫阳绣球花) / thorn_rose(荆棘暗夜玫) / floral_vine(缠枝花叶蔓)\n" +
    "  * 传统自然：dragon_cloud(盘金云龙纹) / tassel_seal(朱砂花押穗) / cloud(汉宫流云纹) / maple(丹枫红叶纹) / thunder(青铜云雷纹) / fret(吉祥方回纹) / water(沧浪水波纹) / mountain(远山叠嶂纹)\n" +
    "- 装饰铭牌：nameplateStyle 为 cloud(云头金匾) / rounded(圆角雅牌) / rectangle(方正碑牌) / bronze(青铜铭牌) / jade(碧玉佩牌)；nameplateText 为 2~4 字鞘铭（如「玄霜」「长歌」「归鸿」）\n" +
    "- 挂件流苏 ornaments（数组 1~2 项合法 ID）：pearl_ring_tassel(珍珠金环穗) / top_ribbon_bow(鞘口大蝴蝶) / origami_crane_bell(千纸鹤金铃) / heart_cloud_chain(粉樱云朵链) / butterfly_pearl_chain(灵蝶珍珠链) / key_gem_chain(紫晶古钥链) / mini_tassel(小巧流苏坠) / jade_bead_drop(双玉连珠坠) / red_knot_charm(朱砂盘长结) / cloud_gold_charm(鎏金祥云片)\n" +
    "- 展示场景 scene：paper(宣纸白) / dark_wood(深色木桌) / silk_buff(米黄绢布) / mist_gray(浅灰雅室)。";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与汉风装鞘法则（非常重要）】\n" +
    "1. 请结合你的角色设定、世界书、记忆胶囊与近期传讯关系判断对收礼人的情感温度：\n" +
    "   - 若你是**爱慕、偏爱、深爱、宠溺或格外珍视对方**的角色：宝剑配锦鞘乃汉末重器与护身信物，即便平日清冷克制、毒舌嘴硬，也会暗自用心装点——选上等大漆/玉石/锦缎、配精致云气或回纹边框、上中下三段错落排布 2~3 处主次分明的纹样、镌刻专属鞘铭并缀以流苏玉坠，绝不敷衍！\n" +
    "   - 清冷/克制但深爱型：走【玄黑鎏金/青铜古韵雅致高定】——玄黑漆面或青铜木纹 + 云气卷草/汉式回纹框 + 云龙/牡丹/雷纹/远山 + 云头金匾或碧玉佩牌 + 珍珠金环穗/双玉连珠坠。\n" +
    "   - 热烈/温柔/宠溺型：走【锦绣丹枫/粉樱碧波华贵高定】——朱红漆面/菱格锦纹/温润玉石 + 丹枫/樱花/绣球三段饱满纹饰 + 鞘口缎带结与千纸鹤金铃/灵蝶珍珠链。\n" +
    "   - 只有当你们确实疏离或冷战敷衍时，才选素雅无框极简款。\n" +
    "2. 防空洞法则：上/中/下三段至少布 2~3 处纹样，并启用铭牌镌刻专属题字，让修长鞘身气韵贯通。";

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

  function sanitizePatterns(rawPatterns, fallbackAccent) {
    var out = [];
    var usedZones = {};
    var zonesOrder = ["upper", "middle", "lower"];
    if (Array.isArray(rawPatterns)) {
      for (var i = 0; i < rawPatterns.length; i++) {
        var item = rawPatterns[i];
        var ptype = typeof item === "string" ? item : (item && (item.type || item.id));
        if (!ptype || SCABBARD_ENUMS.pattern.indexOf(ptype) < 0) continue;
        var zone = (item && SCABBARD_ENUMS.zone.indexOf(item.zone) >= 0) ? item.zone : zonesOrder[out.length % 3];
        if (usedZones[zone]) {
          zone = zonesOrder.find(function (z) { return !usedZones[z]; }) || zone;
        }
        usedZones[zone] = true;
        out.push({
          type: ptype,
          zone: zone,
          color: (item && isValidHex(item.color)) ? item.color.trim() : (fallbackAccent || "#E6C27A"),
          scale: clampNum(item && item.scale, 0.85, 1.25, 1.05),
          opacity: clampNum(item && item.opacity, 0.75, 1.0, 0.94)
        });
        if (out.length >= 3) break;
      }
    }
    if (out.length === 0) {
      out = [
        { type: "tassel_seal", zone: "upper", color: "#C44741", scale: 1.0, opacity: 0.95 },
        { type: "dragon_cloud", zone: "middle", color: "#E6C27A", scale: 1.05, opacity: 0.92 },
        { type: "peony_scroll", zone: "lower", color: "#E6C27A", scale: 1.15, opacity: 0.96 }
      ];
    }
    return out;
  }

  function sanitizeOrnaments(rawOrns, fallbackAccent) {
    var out = [];
    var seen = {};
    if (Array.isArray(rawOrns)) {
      for (var i = 0; i < rawOrns.length; i++) {
        var o = rawOrns[i];
        var id = typeof o === "string" ? o : (o && (o.type || o.id));
        if (!id || SCABBARD_ENUMS.ornament.indexOf(id) < 0 || seen[id]) continue;
        seen[id] = true;
        var pos = id === "top_ribbon_bow"
          ? { x: 0.49, y: 0.14 }
          : (out.length % 2 === 0 ? { x: 0.35, y: 0.26 } : { x: 0.59, y: 0.30 });
        out.push({
          type: id,
          color: (o && isValidHex(o.color)) ? o.color.trim() : (fallbackAccent || "#E6C27A"),
          x: pos.x,
          y: pos.y
        });
        if (out.length >= 2) break;
      }
    }
    if (out.length === 0) {
      out = [{ type: "pearl_ring_tassel", color: fallbackAccent || "#E6C27A", x: 0.34, y: 0.25 }];
    }
    return out;
  }

  function sanitizeSketchSvg(rawSvg, W, H) {
    var w = Math.max(80, Math.round(Number(W) || 220));
    var h = Math.max(40, Math.round(Number(H) || 64));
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

  function sanitizeScabbardPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var primary = isValidHex(r.primaryColor) ? r.primaryColor.trim() : "#222126";
    var secondary = isValidHex(r.secondaryColor) ? r.secondaryColor.trim() : "#C89B4B";
    var accent = isValidHex(r.accentColor) ? r.accentColor.trim() : "#E6C27A";

    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 8; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }

    return {
      type: pickValid(r.type, SCABBARD_ENUMS.type, "sword"),
      style: pickValid(r.style, SCABBARD_ENUMS.style, "black_peony"),
      colors: { primary: primary, secondary: secondary, accent: accent },
      material: pickValid(r.material, SCABBARD_ENUMS.material, "lacquer"),
      borderType: pickValid(r.borderType, SCABBARD_ENUMS.border, "cloud-frame"),
      borderColor: isValidHex(r.borderColor) ? r.borderColor.trim() : secondary,
      patterns: sanitizePatterns(r.patterns, accent),
      nameplateStyle: pickValid(r.nameplateStyle, SCABBARD_ENUMS.nameplateStyle, "cloud"),
      nameplateText: String(r.nameplateText || "玄霜").trim().slice(0, 4) || "玄霜",
      ornaments: sanitizeOrnaments(r.ornaments, accent),
      scene: pickValid(r.scene, SCABBARD_ENUMS.scene, "silk_buff"),
      name: String(r.name || "云章鎏金锦鞘").trim().slice(0, 16) || "云章鎏金锦鞘",
      signatureSvg: sanitizeSketchSvg(r.signatureSvg || "", 220, 64),
      introNote: String(r.introNote || "这具锦鞘，我替你细细选了漆面与纹章，一步步看着罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "锦鞘已成，利刃归鞘，愿护你一路长安。").trim().slice(0, 220),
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 云章锦鞘」与「" + ctx.userPersona.name + "」一同亲手装点汉风刀鞘/剑鞘。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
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

  async function callScabbardLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
      "「" + ctx.userPersona.name + "」刚刚亲手装点了一具汉风刀鞘/剑鞘送你鉴赏。\n" +
      "【锦鞘工艺快照】\n" + String((payload && payload.summaryText) || "一具精致的汉风剑鞘") + "\n\n" +
      "请你以「" + ctx.charObj.name + "」的身份，结合具体器型、材质、边框、上中下三段纹样、铭牌题字与挂件流苏给出走心点评（60~140 字）。" +
      "禁止说“真好看谢谢你”这类敷衍套话，直接第一人称开口。";
    var reply = await callScabbardLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    return {
      charName: ctx.charObj.name,
      comment: String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(7, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1回合·择定剑鞘/刀鞘器型与预设风格（返回 type, style）",
      "第2回合·调配三色配色（返回 primaryColor, secondaryColor, accentColor 十六进制）",
      "第3回合·遴选鞘面材质（返回 material）",
      "第4回合·镶嵌鞘缘边框（返回 borderType, borderColor）",
      "第5回合·排布上/中/下三段纹样（返回 patterns 数组 2~3 项）",
      "第6回合·镌刻装饰铭牌与鞘铭（返回 nameplateStyle, nameplateText）",
      "第7回合·缀饰鞘口与侧挂件（返回 ornaments 数组 1~2 项）",
      "第8回合·定展示景致、题名与手绘落款（返回 scene, name, signatureSvg, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + SCABBARD_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一步·我一步」锦鞘装饰接力共创。\n" +
      "当前锦鞘进度：\n" + String((payload && payload.summaryText) || "刚起手") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60 字鲜活人设台词）以及本回合对应字段。";

    var raw = await callScabbardLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = { relayStep: stepIndex, line: String(parsed.line || "这一步交给我来装点。").trim().slice(0, 120) };

    if (stepIndex === 0) {
      decision.type = pickValid(parsed.type, SCABBARD_ENUMS.type, "sword");
      decision.style = pickValid(parsed.style, SCABBARD_ENUMS.style, "black_peony");
    } else if (stepIndex === 1) {
      decision.colors = {
        primary: isValidHex(parsed.primaryColor) ? parsed.primaryColor.trim() : "#222126",
        secondary: isValidHex(parsed.secondaryColor) ? parsed.secondaryColor.trim() : "#C89B4B",
        accent: isValidHex(parsed.accentColor) ? parsed.accentColor.trim() : "#E6C27A"
      };
    } else if (stepIndex === 2) {
      decision.material = pickValid(parsed.material, SCABBARD_ENUMS.material, "lacquer");
    } else if (stepIndex === 3) {
      decision.borderType = pickValid(parsed.borderType, SCABBARD_ENUMS.border, "cloud-frame");
      decision.borderColor = isValidHex(parsed.borderColor) ? parsed.borderColor.trim() : "#C89B4B";
    } else if (stepIndex === 4) {
      decision.patterns = sanitizePatterns(parsed.patterns, "#E6C27A");
    } else if (stepIndex === 5) {
      decision.nameplateStyle = pickValid(parsed.nameplateStyle, SCABBARD_ENUMS.nameplateStyle, "cloud");
      decision.nameplateText = String(parsed.nameplateText || "玄霜").trim().slice(0, 4) || "玄霜";
    } else if (stepIndex === 6) {
      decision.ornaments = sanitizeOrnaments(parsed.ornaments, "#E6C27A");
    } else {
      decision.scene = pickValid(parsed.scene, SCABBARD_ENUMS.scene, "silk_buff");
      decision.name = String(parsed.name || "云章同心锦鞘").trim().slice(0, 16) || "云章同心锦鞘";
      decision.signatureSvg = sanitizeSketchSvg(parsed.signatureSvg || "", 220, 64);
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + SCABBARD_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并装点一具专属汉风刀鞘/剑鞘" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "type": "sword|knife",\n' +
      '  "style": "合法风格ID",\n' +
      '  "primaryColor": "#HEX",\n' +
      '  "secondaryColor": "#HEX",\n' +
      '  "accentColor": "#HEX",\n' +
      '  "material": "合法材质ID",\n' +
      '  "borderType": "合法边框ID",\n' +
      '  "borderColor": "#HEX",\n' +
      '  "patterns": [{"type":"合法纹样ID","zone":"upper","color":"#HEX"},{"type":"合法纹样ID","zone":"middle","color":"#HEX"},{"type":"合法纹样ID","zone":"lower","color":"#HEX"}],\n' +
      '  "nameplateStyle": "合法铭牌ID",\n' +
      '  "nameplateText": "2~4字鞘铭",\n' +
      '  "ornaments": ["合法挂件ID1"],\n' +
      '  "scene": "合法场景ID",\n' +
      '  "name": "雅致锦鞘名",\n' +
      '  "signatureSvg": "可选：极简透明底落款印记 <svg viewBox=\'0 0 220 64\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "stepLines": ["第1步择型台词", "第2步配色台词", "第3步选材质台词", "第4步镶边框台词", "第5步排三段纹样台词", "第6步镌铭牌台词", "第7步缀挂件台词", "第8步礼成赠鞘台词"],\n' +
      '  "finalComment": "成品递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeScabbardPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一具你亲手装点的汉风锦鞘《" + String((payload && payload.name) || "锦鞘") + "》。\n" +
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

  var HISTORY_DB_NAME = "milvus_han_workshop_scabbard_idb";
  var HISTORY_STORE = "scabbards";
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
      req.onerror = function (e) { reject(e.target.error || new Error("打开锦鞘历史库失败")); };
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

  async function saveScabbardHistoryRecord(payload) {
    try {
      var db = await openHistoryDB();
      var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 620, 0.82);
      var rec = {
        id: (payload && payload.id) || ("scab_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
        name: String((payload && payload.name) || "云章锦鞘").slice(0, 28),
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

  async function listScabbardHistoryRecords() {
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

  async function deleteScabbardHistoryRecord(id) {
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

  async function saveScabbardToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到「我的背包」存储模块" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 560, 0.82);
    var itemName = String((payload && payload.name) || "云章锦鞘").slice(0, 26);
    var item = {
      id: "hanscab_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: itemName,
      category: "东汉工坊",
      desc: String((payload && payload.summaryText) || "东汉工坊亲手装点的汉风刀剑锦鞘").slice(0, 140),
      description: String((payload && payload.summaryText) || "东汉工坊亲手装点的汉风刀剑锦鞘").slice(0, 140),
      merchant: "东汉工坊 · 云章锦鞘",
      type: "汉风锦鞘",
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

  async function sendScabbardToChat(payload) {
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
    var itemName = String((payload && payload.name) || "云章锦鞘").slice(0, 26);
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
      return { ok: true, message: "已将锦鞘画卷发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function ScabbardWorkshopHostModal(props) {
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
        type: "WORKSHOP_SCAB_HOST_SYNC",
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

        if (data.type === "WORKSHOP_SCAB_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_SCAB_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_SCAB_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_SCAB_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_SCAB_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_SCAB_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_SCAB_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_SCAB_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_SCAB_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_SCAB_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_SCAB_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_SCAB_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_SCAB_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_SCAB_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_SCAB_SAVE_BACKPACK") {
          var bpRes = await saveScabbardToBackpack(p);
          win.postMessage({ type: "WORKSHOP_SCAB_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_SCAB_SEND_CHAT") {
          var chRes = await sendScabbardToChat(p);
          win.postMessage({ type: "WORKSHOP_SCAB_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_SCAB_SAVE_HISTORY") {
          var shRes = await saveScabbardHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_SCAB_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_SCAB_LIST_HISTORY") {
          var lhRes = await listScabbardHistoryRecords();
          win.postMessage({ type: "WORKSHOP_SCAB_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_SCAB_DELETE_HISTORY") {
          var dhRes = await deleteScabbardHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_SCAB_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
          background: "#F9F4EA",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./刀鞘剑鞘.html",
        title: "东汉工坊 · 云章锦鞘",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#F9F4EA"
        }
      })
    );
  }

  // 热插拔入驻东汉工坊（动态追加 "scabbard" 工位，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("scabbard", {
      title: "云章锦鞘",
      subtitle: "刀剑锦鞘 · 共创",
      icon: "scabbard",
      badge: "AI 共创",
      accent: "#C44741",
      component: ScabbardWorkshopHostModal
    });
  }

  global.HanWorkshopScabbardBridge = {
    version: "1.0.0",
    SCABBARD_ENUMS: SCABBARD_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeScabbardPlan: sanitizeScabbardPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveScabbardToBackpack: saveScabbardToBackpack,
    sendScabbardToChat: sendScabbardToChat,
    saveScabbardHistoryRecord: saveScabbardHistoryRecord,
    listScabbardHistoryRecords: listScabbardHistoryRecords,
    deleteScabbardHistoryRecord: deleteScabbardHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

