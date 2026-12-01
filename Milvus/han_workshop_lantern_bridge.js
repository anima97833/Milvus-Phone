/**
 * Milvus/han_workshop_lantern_bridge.js
 * 东汉工坊 · 「云华灯坊 · 华灯之上」宿主桥接引擎
 * - 零侵入热插拔注册至 window.HanWorkshopApp ("lantern" 工位)，零改动 app.min.js
 * - 七维名士上下文采集（严格读取 CompanionMemoryEngine 记忆胶囊，禁止旧版长期记忆）
 * - 双轨视觉 LLM 调度（多模态优先，失败自动降级纯文本）
 * - 三大共创玩法（我制·TA赏灯 / 7步你一步我一步接力 / TA制·我逐阶赏灯）+ 手绘落款 SVG 清洗
 * - 独立往期灯阁 IndexedDB（milvus_han_workshop_lantern_idb）+ 随身行囊 + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  var LANTERN_ENUMS = {
    type: ["palace6", "palace8", "pavilion_vase", "carousel", "round", "gourd", "cylinder"],
    preset: ["blue_butterfly", "jade_chrysanthemum", "crimson_vase", "talisman_ink"],
    topStyle: ["blue_dome", "gold_crown", "carved_wood", "simple_cap"],
    borderStyle: ["simple", "filigree", "gold_rim"],
    material: ["aurora_gauze", "silk", "xuan_paper", "antique_paper", "cut_paper", "plain_gauze"],
    pattern: [
      "glow_butterfly", "pink_chrysanthemum", "turquoise_vase", "plum_blossom", "lotus_bloom",
      "koi_pair", "white_crane", "cloud_dragon", "fret_border", "star_sparkles"
    ],
    tasselStyle: ["rainbow_ribbons", "pink_green_pearls", "four_red_white", "long_talisman", "classic_red_knot"],
    colorTemp: ["warm_gold", "peach_glow", "ice_cyan"],
    sceneBg: ["night_courtyard", "lantern_street", "warm_study", "day_paper"]
  };

  var AFFECTION_CRAFT_GUIDELINE =
    "【工艺心意法则（解耦性格流派与用心精致度）】\n" +
    "1. 凡是珍视、偏爱、爱慕对方（或关系亲密）的名士，哪怕性格清冷、克制、毒舌傲娇，也会暗自为对方倾注十成心血，绝不可敷衍了事。\n" +
    "2. 性格只决定审美流派（清冷疏离选冰蓝飞檐/书卷圆柱灯 + 仙鹤寒梅/冰蓝萤光；温润雅致选重檐八角宫灯/翠玉粉菊 + 莲花珍珠穗；华贵炽热选雕花重檐楼阁灯/走马灯 + 流云瑞兽/暖烛鎏金），情感深度决定工艺精致度：灯面须精心铺陈 2~3 层纹样，并搭配题字、长穗与暖烛光晕。\n" +
    "3. 唯有关系疏离或冷战时才可偏极简素灯；正常亲近关系请充分调用灯型、飞檐骨架、灯衣双色材质、灯面纹样题字、流苏飘带、烛光色温与夜景画境全部 7 道维度。";

  var LANTERN_ENUM_HINT_TEXT =
    "【合法枚举参数表（必须严格从中选择 ID）】\n" +
    "- 7 种灯型 type：palace6(飞檐六角宫灯) | palace8(重檐八角宫灯) | pavilion_vase(雕花重檐楼阁灯) | carousel(流云走马灯) | round(满月圆形灯笼) | gourd(三叠葫芦云灯) | cylinder(书卷圆柱灯笼)\n" +
    "- 4 套主题预设 preset：blue_butterfly(幻彩蝶梦) | jade_chrysanthemum(翠玉粉菊) | crimson_vase(博古花瓶) | talisman_ink(墨韵符飘)\n" +
    "- 4 种檐顶 topStyle：blue_dome(冰蓝飞檐金环顶) | gold_crown(镂空金冠翘角檐) | carved_wood(重檐雕花乌木顶) | simple_cap(简约素雅箍口顶)\n" +
    "- 3 种雕花边 borderStyle：simple(素边) | filigree(镂空花丝) | gold_rim(描金边)\n" +
    "- 6 种灯衣材质 material：aurora_gauze(幻彩流光纱) | silk(翠玉渐变绢) | xuan_paper(设色熟宣纸) | antique_paper(仿古草木纸) | cut_paper(朱砂剪纸面) | plain_gauze(素色朦胧纱)\n" +
    "- 10 种灯面纹样 patternId：glow_butterfly(幻彩灵蝶) | pink_chrysanthemum(粉菊金菊) | turquoise_vase(青瓶折枝) | plum_blossom(疏影寒梅) | lotus_bloom(碧水净莲) | koi_pair(吉庆双鲤) | white_crane(仙鹤乘云) | cloud_dragon(流云瑞兽) | fret_border(吉祥回纹) | star_sparkles(星芒萤火)\n" +
    "- 5 种流苏飘带 tasselStyle：rainbow_ribbons(虹彩飘带蓝珠穗) | pink_green_pearls(粉绿飘带珍珠链) | four_red_white(四檐红珠白蓝穗) | long_talisman(古篆双符文长飘带) | classic_red_knot(传统中国结朱红流苏)\n" +
    "- 3 种烛光色温 colorTemp：warm_gold(暖烛鎏金) | peach_glow(绯桃柔光) | ice_cyan(冰蓝萤光)\n" +
    "- 4 种陈列夜景 sceneBg：night_courtyard(窗边夜景) | lantern_street(上元灯街) | warm_study(木案书斋) | day_paper(白昼宣纸)";

  var visionUnsupportedSession = false;

  function isValidHex(str) {
    return typeof str === "string" && /^#[0-9a-fA-F]{6}$/.test(str.trim());
  }

  function pickValid(val, list, fallback) {
    if (typeof val === "string" && list.indexOf(val.trim()) >= 0) return val.trim();
    return fallback;
  }

  function sanitizePatterns(rawList, fallbackColor) {
    var out = [];
    var defaults = [
      { patternId: "glow_butterfly", color: fallbackColor || "#FFF6D6", x: 0.5, y: 0.48, scale: 1.2 },
      { patternId: "star_sparkles", color: "#FFFFFF", x: 0.5, y: 0.40, scale: 1.05 }
    ];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length; i++) {
        var p = rawList[i];
        var pid = typeof p === "string" ? p.trim() : (p && (p.patternId || p.type || p.id));
        if (!pid || LANTERN_ENUMS.pattern.indexOf(pid) < 0) continue;
        var x = (p && isFinite(Number(p.x))) ? Math.max(0.15, Math.min(0.85, Number(p.x))) : (out.length === 0 ? 0.5 : (out.length === 1 ? 0.24 : 0.76));
        var y = (p && isFinite(Number(p.y))) ? Math.max(0.22, Math.min(0.78, Number(p.y))) : 0.48;
        var sc = (p && isFinite(Number(p.scale))) ? Math.max(0.65, Math.min(1.45, Number(p.scale))) : 1.1;
        var col = (p && isValidHex(p.color)) ? p.color.trim() : (fallbackColor || "#FFF6D6");
        out.push({ patternId: pid, color: col, x: x, y: y, scale: sc });
        if (out.length >= 3) break;
      }
    }
    return out.length > 0 ? out : defaults;
  }

  function sanitizeSketchSvg(rawSvg, W, H) {
    var w = Math.max(80, Math.round(Number(W) || 220));
    var h = Math.max(36, Math.round(Number(H) || 56));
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

  function sanitizeLanternPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 7; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }
    var opacity = Number(r.opacity);
    if (!isFinite(opacity) || opacity < 0.6 || opacity > 1.0) opacity = 0.90;
    var tasselLen = Number(r.tasselLength);
    if (!isFinite(tasselLen) || tasselLen < 0.7 || tasselLen > 1.35) tasselLen = 1.05;
    var brightness = Number(r.brightness);
    if (!isFinite(brightness) || brightness < 0.55 || brightness > 1.2) brightness = 0.94;
    var glowRadius = Number(r.glowRadius);
    if (!isFinite(glowRadius) || glowRadius < 0.75 || glowRadius > 1.55) glowRadius = 1.18;

    return {
      type: pickValid(r.type, LANTERN_ENUMS.type, "palace6"),
      preset: pickValid(r.preset, LANTERN_ENUMS.preset, "blue_butterfly"),
      frameColor: isValidHex(r.frameColor) ? r.frameColor.trim() : "#D9B468",
      roofColor: isValidHex(r.roofColor) ? r.roofColor.trim() : "#76A4D4",
      topStyle: pickValid(r.topStyle, LANTERN_ENUMS.topStyle, "blue_dome"),
      borderStyle: pickValid(r.borderStyle, LANTERN_ENUMS.borderStyle, "filigree"),
      material: pickValid(r.material, LANTERN_ENUMS.material, "aurora_gauze"),
      surfaceColor: isValidHex(r.surfaceColor) ? r.surfaceColor.trim() : "#D8CEF2",
      surfaceColor2: isValidHex(r.surfaceColor2) ? r.surfaceColor2.trim() : "#9ECAE8",
      opacity: opacity,
      patterns: sanitizePatterns(r.patterns, "#FFF6D6"),
      inscribedText: String(r.inscribedText || "").trim().slice(0, 6),
      tasselStyle: pickValid(r.tasselStyle, LANTERN_ENUMS.tasselStyle, "rainbow_ribbons"),
      tasselColor: isValidHex(r.tasselColor) ? r.tasselColor.trim() : "#76A4D4",
      tasselLength: tasselLen,
      isLit: r.isLit !== false,
      colorTemp: pickValid(r.colorTemp, LANTERN_ENUMS.colorTemp, "warm_gold"),
      brightness: brightness,
      glowRadius: glowRadius,
      sceneBg: pickValid(r.sceneBg, LANTERN_ENUMS.sceneBg, "night_courtyard"),
      name: String(r.name || "上元星辉宫灯").trim().slice(0, 16) || "上元星辉宫灯",
      signatureSvg: sanitizeSketchSvg(r.signatureSvg || "", 220, 56),
      introNote: String(r.introNote || "这盏上元花灯，我为你挑了飞檐骨架与流光纱面，一步步看我扎成点亮罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "华灯已燃，愿这盏暖烛星辉照亮你岁岁长安。").trim().slice(0, 220),
      stepLines: stepLines
    };
  }

  // ==================== 1. 七维上下文采集器（严格读取记忆胶囊） ====================

  async function loadAllCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var fromStore = await global.chatCharacterStore.getAll();
        if (Array.isArray(fromStore) && fromStore.length > 0) rawList = fromStore;
      }
    } catch (_) {}
    if (!rawList.length && Array.isArray(global.__T8_LIVE_CHATS) && global.__T8_LIVE_CHATS.length) {
      rawList = global.__T8_LIVE_CHATS;
    }
    if (!rawList.length) {
      try {
        var cached = JSON.parse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]");
        if (Array.isArray(cached)) rawList = cached;
      } catch (_) {}
    }

    var settingsMap = {};
    try {
      var sRaw = JSON.parse((global.localStorage && global.localStorage.getItem("character_settings")) || "{}");
      if (sRaw && typeof sRaw === "object") settingsMap = sRaw;
    } catch (_) {}

    var seen = {};
    var result = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!c || c.isGroup) continue;
      var rawId = c.id != null ? c.id : c.name;
      var idStr = String(rawId || "");
      if (!idStr || seen[idStr]) continue;
      seen[idStr] = true;
      var extra = settingsMap[idStr] || settingsMap[c.name] || {};
      result.push({
        rawId: rawId,
        id: idStr,
        name: String(c.name || c.nickname || extra.name || "名士").trim(),
        avatar: c.avatar || c.icon || "",
        mbti: String(c.mbti || extra.mbti || "").trim(),
        zodiac: String(c.zodiac || extra.zodiac || "").trim(),
        languageStyle: String(c.languageStyle || c.speakingStyle || extra.languageStyle || extra.speakingStyle || "").trim(),
        personality: String(c.personality || c.persona || extra.personality || extra.persona || "").trim(),
        background: String(c.background || c.bio || c.setting || extra.background || extra.setting || "").trim()
      });
    }
    return result;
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 云华灯坊」与「" + ctx.userPersona.name + "」一同亲手扎制中式古风花灯。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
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

  function invokeSendToLLMSingle(messages, opts) {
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

  async function invokeSendToLLM(messages, opts) {
    try {
      return await invokeSendToLLMSingle(messages, opts);
    } catch (firstErr) {
      var msg = String(firstErr && firstErr.message || firstErr || "");
      var retryable = /500|do_request_failed|upstream|timeout|超时|Failed to fetch|network/i.test(msg);
      if (!retryable) throw firstErr;
      await new Promise(function (r) { setTimeout(r, 1500); });
      return await invokeSendToLLMSingle(messages, opts);
    }
  }

  async function callLanternLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
      } catch (_) {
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
      "「" + ctx.userPersona.name + "」刚刚亲手扎制并点亮了一盏古风花灯邀你共赏。\n" +
      "【花灯工艺快照】\n" + String((payload && payload.summaryText) || "一盏清雅古风宫灯") + "\n\n" +
      "请你以「" + ctx.charObj.name + "」的身份，结合具体灯型、飞檐骨架、灯衣材质、纹样题字、流苏与烛光夜景给出走心点评（60~140 字）。" +
      "禁止说“真好看谢谢你”这类敷衍套话，直接第一人称开口。";
    var reply = await callLanternLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    return {
      charName: ctx.charObj.name,
      comment: String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(6, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1步·选灯型（返回 type, preset）",
      "第2步·搭灯架（返回 frameColor, roofColor, topStyle, borderStyle）",
      "第3步·制作灯面（返回 material, surfaceColor, surfaceColor2, opacity）",
      "第4步·绘制纹样（返回 patterns 2~3枚数组, 可选 inscribedText 2~6字题字）",
      "第5步·添加装饰（返回 tasselStyle, tasselColor, tasselLength）",
      "第6步·点亮灯体（返回 isLit, colorTemp, brightness, glowRadius）",
      "第7步·完成展示（返回 sceneBg, name, signatureSvg, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + LANTERN_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一步·我一步」上元制灯接力共创。\n" +
      "当前花灯进度：\n" + String((payload && payload.summaryText) || "刚起手择灯") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60 字鲜活人设台词）以及本步骤对应字段。";

    var raw = await callLanternLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = {
      relayStep: stepIndex,
      charName: ctx.charObj.name,
      line: String(parsed.line || "这一步便交给我来细细扎制。").trim().slice(0, 120)
    };

    if (stepIndex === 0) {
      decision.type = pickValid(parsed.type, LANTERN_ENUMS.type, "palace6");
      decision.preset = pickValid(parsed.preset, LANTERN_ENUMS.preset, "blue_butterfly");
    } else if (stepIndex === 1) {
      decision.frameColor = isValidHex(parsed.frameColor) ? parsed.frameColor.trim() : "#D9B468";
      decision.roofColor = isValidHex(parsed.roofColor) ? parsed.roofColor.trim() : "#76A4D4";
      decision.topStyle = pickValid(parsed.topStyle, LANTERN_ENUMS.topStyle, "blue_dome");
      decision.borderStyle = pickValid(parsed.borderStyle, LANTERN_ENUMS.borderStyle, "filigree");
    } else if (stepIndex === 2) {
      decision.material = pickValid(parsed.material, LANTERN_ENUMS.material, "aurora_gauze");
      decision.surfaceColor = isValidHex(parsed.surfaceColor) ? parsed.surfaceColor.trim() : "#D8CEF2";
      decision.surfaceColor2 = isValidHex(parsed.surfaceColor2) ? parsed.surfaceColor2.trim() : "#9ECAE8";
      var op = Number(parsed.opacity);
      decision.opacity = (isFinite(op) && op >= 0.6 && op <= 1.0) ? op : 0.90;
    } else if (stepIndex === 3) {
      decision.patterns = sanitizePatterns(parsed.patterns, "#FFF6D6");
      decision.inscribedText = String(parsed.inscribedText || "").trim().slice(0, 6);
    } else if (stepIndex === 4) {
      decision.tasselStyle = pickValid(parsed.tasselStyle, LANTERN_ENUMS.tasselStyle, "rainbow_ribbons");
      decision.tasselColor = isValidHex(parsed.tasselColor) ? parsed.tasselColor.trim() : "#76A4D4";
      var tl = Number(parsed.tasselLength);
      decision.tasselLength = (isFinite(tl) && tl >= 0.7 && tl <= 1.35) ? tl : 1.05;
    } else if (stepIndex === 5) {
      decision.isLit = parsed.isLit !== false;
      decision.colorTemp = pickValid(parsed.colorTemp, LANTERN_ENUMS.colorTemp, "warm_gold");
      var br = Number(parsed.brightness);
      decision.brightness = (isFinite(br) && br >= 0.55 && br <= 1.2) ? br : 0.94;
      var gr = Number(parsed.glowRadius);
      decision.glowRadius = (isFinite(gr) && gr >= 0.75 && gr <= 1.55) ? gr : 1.18;
    } else {
      decision.sceneBg = pickValid(parsed.sceneBg, LANTERN_ENUMS.sceneBg, "night_courtyard");
      decision.name = String(parsed.name || "上元同心宫灯").trim().slice(0, 16) || "上元同心宫灯";
      decision.signatureSvg = sanitizeSketchSvg(parsed.signatureSvg || "", 220, 56);
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + LANTERN_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并扎制一盏专属中式古风花灯" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "type": "合法7种灯型ID",\n' +
      '  "preset": "合法4套预设ID",\n' +
      '  "frameColor": "#HEX",\n' +
      '  "roofColor": "#HEX",\n' +
      '  "topStyle": "合法檐顶ID",\n' +
      '  "borderStyle": "simple|filigree|gold_rim",\n' +
      '  "material": "合法6种灯衣材质ID",\n' +
      '  "surfaceColor": "#HEX",\n' +
      '  "surfaceColor2": "#HEX",\n' +
      '  "opacity": 0.90,\n' +
      '  "patterns": [{"patternId":"合法纹样ID","color":"#HEX","x":0.5,"y":0.48,"scale":1.2},{"patternId":"合法纹样ID","color":"#HEX","x":0.25,"y":0.52,"scale":0.95}],\n' +
      '  "inscribedText": "2~6字灯谜或祝词",\n' +
      '  "tasselStyle": "合法流苏飘带ID",\n' +
      '  "tasselColor": "#HEX",\n' +
      '  "tasselLength": 1.05,\n' +
      '  "isLit": true,\n' +
      '  "colorTemp": "warm_gold|peach_glow|ice_cyan",\n' +
      '  "brightness": 0.95,\n' +
      '  "glowRadius": 1.2,\n' +
      '  "sceneBg": "night_courtyard|lantern_street|warm_study|day_paper",\n' +
      '  "name": "雅致花灯题名",\n' +
      '  "signatureSvg": "极简透明底手绘落款/印记 <svg viewBox=\'0 0 220 56\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "stepLines": ["第1步选灯型台词", "第2步搭灯架台词", "第3步制灯面台词", "第4步绘纹样台词", "第5步缀流苏台词", "第6步点亮灯体台词", "第7步完成赠灯台词"],\n' +
      '  "finalComment": "华灯递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeLanternPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一盏你亲手扎制点亮的古风花灯《" + String((payload && payload.name) || "花灯") + "》。\n" +
      "对方赏灯后对你说：「" + String((payload && payload.feedback) || "我很喜欢") + "」\n" +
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

  var HISTORY_DB_NAME = "milvus_han_workshop_lantern_idb";
  var HISTORY_STORE = "lanterns";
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
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("IndexedDB 打开失败")); };
    });
    return _histDbPromise;
  }

  function compressDataUrl(dataUrl, maxDim, quality) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof dataUrl !== "string" || dataUrl.indexOf("data:image/") !== 0) {
        resolve(dataUrl || "");
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width || 600;
          var h = img.naturalHeight || img.height || 800;
          var limit = maxDim || 640;
          var ratio = Math.min(1, limit / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * ratio));
          var ch = Math.max(1, Math.round(h * ratio));
          var c = document.createElement("canvas");
          c.width = cw;
          c.height = ch;
          var g = c.getContext("2d");
          g.fillStyle = "#FAF5EC";
          g.fillRect(0, 0, cw, ch);
          g.drawImage(img, 0, 0, cw, ch);
          resolve(c.toDataURL("image/jpeg", quality || 0.82));
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  async function saveLanternHistoryRecord(payload) {
    var db = await openHistoryDB();
    var thumb = await compressDataUrl((payload && (payload.posterDataUrl || payload.dataUrl)) || "", 620, 0.80);
    var rec = {
      id: (payload && payload.id) || ("lantern_" + Date.now() + "_" + Math.floor(Math.random() * 1000)),
      name: String((payload && (payload.name || payload.title)) || "云华上元宫灯").slice(0, 26),
      type: String((payload && payload.type) || "palace6"),
      summaryText: String((payload && payload.summaryText) || "").slice(0, 260),
      charId: payload && payload.charId ? String(payload.charId) : "",
      charName: String((payload && payload.charName) || ""),
      mode: String((payload && payload.mode) || "solo"),
      comment: String((payload && payload.comment) || "").slice(0, 320),
      signatureSvg: String((payload && payload.signatureSvg) || ""),
      thumb: thumb,
      projectData: (payload && payload.projectData) || null,
      createdAt: (payload && payload.createdAt) || Date.now()
    };
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).put(rec);
      tx.oncomplete = function () { resolve({ ok: true, id: rec.id }); };
      tx.onerror = function () { reject(tx.error || new Error("保存历史失败")); };
    });
  }

  async function listLanternHistoryRecords() {
    var db = await openHistoryDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(HISTORY_STORE, "readonly");
      var req = tx.objectStore(HISTORY_STORE).getAll();
      req.onsuccess = function () {
        var list = Array.isArray(req.result) ? req.result : [];
        list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        resolve({ ok: true, records: list.slice(0, 40) });
      };
      req.onerror = function () { resolve({ ok: true, records: [] }); };
    });
  }

  async function deleteLanternHistoryRecord(id) {
    if (!id) return { ok: false };
    var db = await openHistoryDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).delete(id);
      tx.oncomplete = function () { resolve({ ok: true }); };
      tx.onerror = function () { resolve({ ok: false }); };
    });
  }

  async function saveLanternToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到随身行囊存储引擎" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 520, 0.80);
    var item = {
      id: "han_lantern_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: String((payload && (payload.name || payload.title)) || "云华上元宫灯").slice(0, 26),
      category: "东汉工坊",
      desc: String((payload && (payload.comment || payload.summaryText)) || "东汉工坊·云华灯坊手作古风花灯").slice(0, 220),
      icon: "lantern",
      image: thumb,
      from: "东汉工坊 · 云华灯坊",
      createdAt: Date.now()
    };
    try {
      await bp.addItems([item]);
      return { ok: true, message: "已将《" + item.name + "》收入随身行囊" };
    } catch (e) {
      return { ok: false, message: "收入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendLanternToChat(payload) {
    var chStore = global.chatHistoryStore;
    if (!chStore || typeof chStore.saveMessage !== "function") {
      return { ok: false, message: "未检测到传讯消息存储引擎" };
    }
    var rawCharId = payload && payload.charId;
    if (rawCharId == null || rawCharId === "") {
      return { ok: false, message: "请先选择要发送的名士" };
    }

    // 保留原汁原味的 targetChar.id 类型（数字 ID 不可强转字符串！）
    var targetChar = null;
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var chars = await global.chatCharacterStore.getAll();
        if (Array.isArray(chars)) {
          targetChar = chars.find(function (c) {
            return c && (String(c.id) === String(rawCharId) || String(c.name) === String(payload.charName || ""));
          }) || null;
        }
      }
    } catch (_) {}

    var finalTargetId = targetChar ? targetChar.id : rawCharId;
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 680, 0.84);
    var itemName = String((payload && (payload.name || payload.title)) || "云华上元宫灯").slice(0, 26);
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
      return { ok: true, message: "已将花灯画卷发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function LanternWorkshopHostModal(props) {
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
        type: "WORKSHOP_LANTERN_HOST_SYNC",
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

        if (data.type === "WORKSHOP_LANTERN_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_LANTERN_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_LANTERN_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_LANTERN_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_LANTERN_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_LANTERN_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_LANTERN_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_LANTERN_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_LANTERN_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_LANTERN_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_LANTERN_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_LANTERN_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_LANTERN_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_LANTERN_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_LANTERN_SAVE_BACKPACK") {
          var bpRes = await saveLanternToBackpack(p);
          win.postMessage({ type: "WORKSHOP_LANTERN_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_LANTERN_SEND_CHAT") {
          var chRes = await sendLanternToChat(p);
          win.postMessage({ type: "WORKSHOP_LANTERN_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_LANTERN_SAVE_HISTORY") {
          var shRes = await saveLanternHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_LANTERN_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_LANTERN_LIST_HISTORY") {
          var lhRes = await listLanternHistoryRecords();
          win.postMessage({ type: "WORKSHOP_LANTERN_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_LANTERN_DELETE_HISTORY") {
          var dhRes = await deleteLanternHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_LANTERN_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
          background: "#FAF5EC",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./华灯之上.html",
        title: "东汉工坊 · 云华灯坊",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FAF5EC"
        }
      })
    );
  }

  // 热插拔入驻东汉工坊（动态追加 "lantern" 工位，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("lantern", {
      title: "云华灯坊",
      subtitle: "上元花灯 · 共创",
      icon: "lantern",
      badge: "AI 共创",
      accent: "#CF4E58",
      component: LanternWorkshopHostModal
    });
  }

  global.HanWorkshopLanternBridge = {
    version: "1.0.0",
    LANTERN_ENUMS: LANTERN_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeLanternPlan: sanitizeLanternPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveLanternToBackpack: saveLanternToBackpack,
    sendLanternToChat: sendLanternToChat,
    saveLanternHistoryRecord: saveLanternHistoryRecord,
    listLanternHistoryRecords: listLanternHistoryRecords,
    deleteLanternHistoryRecord: deleteLanternHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

