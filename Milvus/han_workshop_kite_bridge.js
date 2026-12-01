/**
 * Milvus/han_workshop_kite_bridge.js
 * 东汉工坊 · 「云鸢工坊 · 纸鸢制作」宿主桥接引擎
 * - 零侵入热插拔注册至 window.HanWorkshopApp ("kite" 工位)，零改动 app.min.js
 * - 七维名士上下文采集（严格读取 CompanionMemoryEngine 记忆胶囊，禁止旧版长期记忆）
 * - 双轨视觉 LLM 调度 + 中转 500 瞬断自动退避重试
 * - 三大共创玩法（我制·TA赏鸢 / 7步你一步我一步接力 / TA制·我逐阶赏鸢）+ 手绘落款 SVG 清洗
 * - 独立往期鸢阁 IndexedDB（milvus_han_workshop_kite_idb）+ 随身行囊 + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  var KITE_ENUMS = {
    kiteType: ["swallow", "butterfly", "dragonfly", "fish", "hardwing", "diamond"],
    material: ["xuan_paper", "silk_cloth", "bark_paper", "antique_buff", "translucent"],
    pattern: [
      "wc_cloud", "wc_lotus", "wc_mountain", "wc_wave", "wc_sun_cloud",
      "wc_gourd", "wc_plum", "wc_ruyi", "wc_lion", "wc_reeds"
    ],
    tailStyle: [
      "green_twin_streamers", "long_catfish_ribbon", "swallow_ribbons",
      "diamond_bow_tail", "cloud_chimes", "short_tassels", "none"
    ],
    scene: ["diary_paper", "spring_meadow", "mist_mountain", "sunset_sky"]
  };

  var AFFECTION_CRAFT_GUIDELINE =
    "【工艺心意法则（解耦性格流派与用心精致度）】\n" +
    "1. 凡是珍视、偏爱、爱慕对方（或关系亲密）的名士，哪怕性格清冷、克制、毒舌傲娇，也会暗自为对方倾注十成心血，绝不可敷衍了事。\n" +
    "2. 性格只决定审美流派（清冷雅致选故宫沙燕/青绿菱形 + 远山沧浪寒梅 + 祥云玉坠流苏；灵动热烈选幻彩送饭蝶/金鳞锦鲤 + 珊瑚卷云宝相莲 + 翠绿长飘带；大气古朴选云肩硬翅 + 醒狮托月祥云），情感深度决定工艺精致度：蒙面须三色协调、水彩纹样 2~3 枚对称落墨，并题写雅致春词与缀饰尾带。\n" +
    "3. 唯有关系疏离或冷战时才可偏极简素面；正常亲近关系请充分调用造型、竹骨、水彩三色蒙面、纹样题字、尾饰飘带与放飞画境全部 7 道维度。";

  var KITE_ENUM_HINT_TEXT =
    "【合法枚举参数表（必须严格从中选择 ID）】\n" +
    "- 6 种纸鸢造型 kiteType：swallow(故宫沙燕纸鸢) | butterfly(幻彩送饭蝶鸢) | dragonfly(朱砂蜻蜓纸鸢) | fish(金鳞锦鲤纸鸢) | hardwing(云肩硬翅纸鸢) | diamond(青绿菱形纸鸢)\n" +
    "- 5 种蒙面材质 material：xuan_paper(手绘宣纸) | silk_cloth(清透丝绢) | bark_paper(古法皮纸) | antique_buff(仿古澄心纸) | translucent(半透蝉翼纱)\n" +
    "- 10 款水彩纹样 patternId：wc_cloud(珊瑚卷云) | wc_lotus(宝相瑞莲) | wc_mountain(青绿远山) | wc_wave(沧浪翻波) | wc_sun_cloud(托月祥云) | wc_gourd(青玉福禄) | wc_plum(折枝寒梅) | wc_ruyi(如意云头) | wc_lion(醒狮瑞首) | wc_reeds(翠荷听雨)\n" +
    "- 7 种尾饰 tailStyle：green_twin_streamers(翠绿双长飘带) | long_catfish_ribbon(鲶鱼折叠长尾带) | swallow_ribbons(沙燕双分流细穗) | diamond_bow_tail(花结连珠长尾串) | cloud_chimes(祥云玉坠双流苏) | short_tassels(轻巧双短纸穗) | none(无尾饰)\n" +
    "- 4 种放飞云海画境 scene：diary_paper(手账宣纸) | spring_meadow(草长莺飞春野) | mist_mountain(青绿云海) | sunset_sky(拂堤杨柳暮霞)";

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
      { patternId: "wc_lotus", color: fallbackColor || "#E07A68", x: 0.5, y: 0.42, scale: 1.05, mirror: false },
      { patternId: "wc_cloud", color: "#E89C6C", x: 0.27, y: 0.37, scale: 0.9, mirror: true }
    ];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length; i++) {
        var p = rawList[i];
        var pid = typeof p === "string" ? p.trim() : (p && (p.patternId || p.type || p.id));
        if (!pid || KITE_ENUMS.pattern.indexOf(pid) < 0) continue;
        var x = (p && isFinite(Number(p.x))) ? Math.max(0.18, Math.min(0.82, Number(p.x))) : (out.length === 0 ? 0.5 : 0.28);
        var y = (p && isFinite(Number(p.y))) ? Math.max(0.22, Math.min(0.72, Number(p.y))) : 0.42;
        var sc = (p && isFinite(Number(p.scale))) ? Math.max(0.65, Math.min(1.4, Number(p.scale))) : 1.0;
        var col = (p && isValidHex(p.color)) ? p.color.trim() : (fallbackColor || "#E07A68");
        var mirror = p && typeof p.mirror === "boolean" ? p.mirror : (Math.abs(x - 0.5) > 0.08);
        out.push({ patternId: pid, color: col, x: x, y: y, scale: sc, mirror: mirror });
        if (out.length >= 3) break;
      }
    }
    return out.length > 0 ? out : defaults;
  }

  function sanitizeSketchSvg(rawSvg, W, H) {
    var w = Math.max(80, Math.round(Number(W) || 240));
    var h = Math.max(36, Math.round(Number(H) || 64));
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

  function sanitizeKitePlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 7; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }
    var thickness = Number(r.thickness);
    if (!isFinite(thickness) || thickness < 3 || thickness > 8) thickness = 5;
    var tailLen = Number(r.tailLength);
    if (!isFinite(tailLen) || tailLen < 0.65 || tailLen > 1.45) tailLen = 1.05;

    return {
      kiteType: pickValid(r.kiteType, KITE_ENUMS.kiteType, "swallow"),
      frameColor: isValidHex(r.frameColor) ? r.frameColor.trim() : "#8C6942",
      thickness: thickness,
      curvedStyle: r.curvedStyle !== false,
      showSubRibs: r.showSubRibs !== false,
      material: pickValid(r.material, KITE_ENUMS.material, "xuan_paper"),
      primaryColor: isValidHex(r.primaryColor) ? r.primaryColor.trim() : "#326B96",
      secondaryColor: isValidHex(r.secondaryColor) ? r.secondaryColor.trim() : "#F7F1E3",
      accentColor: isValidHex(r.accentColor) ? r.accentColor.trim() : "#D96B4E",
      patterns: sanitizePatterns(r.patterns, "#E07A68"),
      inscribedText: String(r.inscribedText || "").trim().slice(0, 6),
      tailStyle: pickValid(r.tailStyle, KITE_ENUMS.tailStyle, "swallow_ribbons"),
      tailColor: isValidHex(r.tailColor) ? r.tailColor.trim() : "#5E9E6E",
      tailLength: tailLen,
      wingTassels: r.wingTassels !== false,
      viewCheck: r.viewCheck === "exploded" ? "exploded" : "front",
      scene: pickValid(r.scene, KITE_ENUMS.scene, "spring_meadow"),
      flyEnabled: r.flyEnabled !== false,
      name: String(r.name || "草长莺飞·春风沙燕").trim().slice(0, 16) || "草长莺飞·春风沙燕",
      signatureSvg: sanitizeSketchSvg(r.signatureSvg || "", 240, 64),
      introNote: String(r.introNote || "这只春日纸鸢，我为你削好了竹骨、备齐了水彩宣纸，一步步看我扎成放飞罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "纸鸢已成，忙趁东风放起，愿它载着我的心意扶摇直上。").trim().slice(0, 220),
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 云鸢工坊」与「" + ctx.userPersona.name + "」一同亲手扎制并放飞古风纸鸢。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
      "【角色六维设定】\n" + ctx.charProfileText,
      "【对方（玩家）身份】\n" + ctx.userPersonaText
    ];
    if (ctx.coupleBondHint) parts.push("【亲密关系】\n" + ctx.coupleBondHint);
    if (ctx.worldBookText) parts.push("【世界书背景】\n" + ctx.worldBookText);
    if (ctx.memoryCapsuleText) parts.push("【记忆胶囊】\n" + ctx.memoryCapsuleText);
    if (ctx.recentChatText) parts.push("【传讯近期对话】\n" + ctx.recentChatText);
    return parts.join("\n\n");
  }

  // ==================== 2. 双轨视觉 LLM 调度 + 500 抗抖动重试 ====================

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

  async function callKiteLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
      "「" + ctx.userPersona.name + "」刚刚亲手扎制了一只古风纸鸢邀你同游赏鸢。\n" +
      "【纸鸢工艺快照】\n" + String((payload && payload.summaryText) || "一只清雅古风纸鸢") + "\n\n" +
      "请你以「" + ctx.charObj.name + "」的身份，结合具体纸鸢谱式、竹骨架、水彩蒙面色泽、纹样题字、尾饰飘带与放飞景致给出走心点评（60~140 字）。" +
      "禁止说“真好看谢谢你”这类敷衍套话，直接第一人称开口。";
    var reply = await callKiteLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    return {
      charName: ctx.charObj.name,
      comment: String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(6, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1步·选造型（返回 kiteType）",
      "第2步·设计骨架（返回 frameColor, thickness 3~8, curvedStyle, showSubRibs）",
      "第3步·制作蒙面（返回 material, primaryColor, secondaryColor, accentColor）",
      "第4步·绘制纹样（返回 patterns 2~3枚数组, 可选 inscribedText 2~6字春词）",
      "第5步·添加尾饰（返回 tailStyle, tailColor, tailLength, wingTassels）",
      "第6步·组装完成（返回 viewCheck: front|exploded）",
      "第7步·放飞展示（返回 scene, flyEnabled, name, signatureSvg, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + KITE_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一步·我一步」春日扎纸鸢接力共创。\n" +
      "当前纸鸢进度：\n" + String((payload && payload.summaryText) || "刚起手择鸢") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60 字鲜活人设台词）以及本步骤对应字段。";

    var raw = await callKiteLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = {
      relayStep: stepIndex,
      charName: ctx.charObj.name,
      line: String(parsed.line || "这一步便交给我来细细扎制。").trim().slice(0, 120)
    };

    if (stepIndex === 0) {
      decision.kiteType = pickValid(parsed.kiteType, KITE_ENUMS.kiteType, "swallow");
    } else if (stepIndex === 1) {
      decision.frameColor = isValidHex(parsed.frameColor) ? parsed.frameColor.trim() : "#8C6942";
      var th = Number(parsed.thickness);
      decision.thickness = (isFinite(th) && th >= 3 && th <= 8) ? th : 5;
      decision.curvedStyle = parsed.curvedStyle !== false;
      decision.showSubRibs = parsed.showSubRibs !== false;
    } else if (stepIndex === 2) {
      decision.material = pickValid(parsed.material, KITE_ENUMS.material, "xuan_paper");
      decision.primaryColor = isValidHex(parsed.primaryColor) ? parsed.primaryColor.trim() : "#326B96";
      decision.secondaryColor = isValidHex(parsed.secondaryColor) ? parsed.secondaryColor.trim() : "#F7F1E3";
      decision.accentColor = isValidHex(parsed.accentColor) ? parsed.accentColor.trim() : "#D96B4E";
    } else if (stepIndex === 3) {
      decision.patterns = sanitizePatterns(parsed.patterns, "#E07A68");
      decision.inscribedText = String(parsed.inscribedText || "").trim().slice(0, 6);
    } else if (stepIndex === 4) {
      decision.tailStyle = pickValid(parsed.tailStyle, KITE_ENUMS.tailStyle, "swallow_ribbons");
      decision.tailColor = isValidHex(parsed.tailColor) ? parsed.tailColor.trim() : "#5E9E6E";
      var tl = Number(parsed.tailLength);
      decision.tailLength = (isFinite(tl) && tl >= 0.65 && tl <= 1.45) ? tl : 1.05;
      decision.wingTassels = parsed.wingTassels !== false;
    } else if (stepIndex === 5) {
      decision.viewCheck = parsed.viewCheck === "exploded" ? "exploded" : "front";
    } else {
      decision.scene = pickValid(parsed.scene, KITE_ENUMS.scene, "spring_meadow");
      decision.flyEnabled = parsed.flyEnabled !== false;
      decision.name = String(parsed.name || "东风同心纸鸢").trim().slice(0, 16) || "东风同心纸鸢";
      decision.signatureSvg = sanitizeSketchSvg(parsed.signatureSvg || "", 240, 64);
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + KITE_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并扎制一只专属古风纸鸢" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "kiteType": "合法6种纸鸢造型ID",\n' +
      '  "frameColor": "#HEX",\n' +
      '  "thickness": 5,\n' +
      '  "curvedStyle": true,\n' +
      '  "showSubRibs": true,\n' +
      '  "material": "合法5种材质ID",\n' +
      '  "primaryColor": "#HEX",\n' +
      '  "secondaryColor": "#HEX",\n' +
      '  "accentColor": "#HEX",\n' +
      '  "patterns": [{"patternId":"合法纹样ID","color":"#HEX","x":0.5,"y":0.42,"scale":1.05,"mirror":false},{"patternId":"合法纹样ID","color":"#HEX","x":0.28,"y":0.37,"scale":0.9,"mirror":true}],\n' +
      '  "inscribedText": "2~6字春日题词",\n' +
      '  "tailStyle": "合法尾饰ID",\n' +
      '  "tailColor": "#HEX",\n' +
      '  "tailLength": 1.05,\n' +
      '  "wingTassels": true,\n' +
      '  "viewCheck": "front",\n' +
      '  "scene": "diary_paper|spring_meadow|mist_mountain|sunset_sky",\n' +
      '  "flyEnabled": true,\n' +
      '  "name": "雅致纸鸢名",\n' +
      '  "signatureSvg": "极简透明底手绘落款/印记 <svg viewBox=\'0 0 240 64\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "stepLines": ["第1步选造型台词", "第2步扎竹骨台词", "第3步糊蒙面台词", "第4步绘纹样台词", "第5步缀尾饰台词", "第6步整装查验台词", "第7步东风放飞台词"],\n' +
      '  "finalComment": "纸鸢递给对方共放时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeKitePlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一只你亲手扎制的古风纸鸢《" + String((payload && payload.name) || "纸鸢") + "》。\n" +
      "对方赏玩放飞后对你说：「" + String((payload && payload.feedback) || "我很喜欢") + "」\n" +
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

  var HISTORY_DB_NAME = "milvus_han_workshop_kite_idb";
  var HISTORY_STORE = "kites";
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
          var h = img.naturalHeight || img.height || 750;
          var limit = maxDim || 640;
          var ratio = Math.min(1, limit / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * ratio));
          var ch = Math.max(1, Math.round(h * ratio));
          var c = document.createElement("canvas");
          c.width = cw;
          c.height = ch;
          var g = c.getContext("2d");
          g.fillStyle = "#F7F4ED";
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

  async function saveKiteHistoryRecord(payload) {
    var db = await openHistoryDB();
    var thumb = await compressDataUrl((payload && (payload.posterDataUrl || payload.dataUrl)) || "", 620, 0.80);
    var rec = {
      id: (payload && payload.id) || ("kite_" + Date.now() + "_" + Math.floor(Math.random() * 1000)),
      name: String((payload && (payload.name || payload.title)) || "草长莺飞沙燕鸢").slice(0, 26),
      kiteType: String((payload && payload.kiteType) || "swallow"),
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

  async function listKiteHistoryRecords() {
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

  async function deleteKiteHistoryRecord(id) {
    if (!id) return { ok: false };
    var db = await openHistoryDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).delete(id);
      tx.oncomplete = function () { resolve({ ok: true }); };
      tx.onerror = function () { resolve({ ok: false }); };
    });
  }

  async function saveKiteToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到随身行囊存储引擎" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 520, 0.80);
    var item = {
      id: "han_kite_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: String((payload && (payload.name || payload.title)) || "草长莺飞沙燕鸢").slice(0, 26),
      category: "东汉工坊",
      desc: String((payload && (payload.comment || payload.summaryText)) || "东汉工坊·云鸢工坊手作古风纸鸢").slice(0, 220),
      icon: "kite",
      image: thumb,
      from: "东汉工坊 · 云鸢工坊",
      createdAt: Date.now()
    };
    try {
      await bp.addItems([item]);
      return { ok: true, message: "已将《" + item.name + "》收入随身行囊" };
    } catch (e) {
      return { ok: false, message: "收入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendKiteToChat(payload) {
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
    var itemName = String((payload && (payload.name || payload.title)) || "草长莺飞沙燕鸢").slice(0, 26);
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
      return { ok: true, message: "已将纸鸢画卷发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function KiteWorkshopHostModal(props) {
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
        type: "WORKSHOP_KITE_HOST_SYNC",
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

        if (data.type === "WORKSHOP_KITE_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_KITE_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_KITE_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_KITE_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_KITE_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITE_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_KITE_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_KITE_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITE_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_KITE_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_KITE_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITE_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_KITE_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_KITE_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_KITE_SAVE_BACKPACK") {
          var bpRes = await saveKiteToBackpack(p);
          win.postMessage({ type: "WORKSHOP_KITE_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_KITE_SEND_CHAT") {
          var chRes = await sendKiteToChat(p);
          win.postMessage({ type: "WORKSHOP_KITE_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_KITE_SAVE_HISTORY") {
          var shRes = await saveKiteHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_KITE_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_KITE_LIST_HISTORY") {
          var lhRes = await listKiteHistoryRecords();
          win.postMessage({ type: "WORKSHOP_KITE_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_KITE_DELETE_HISTORY") {
          var dhRes = await deleteKiteHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_KITE_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
          background: "#F7F4ED",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./纸鸢制作.html",
        title: "东汉工坊 · 云鸢工坊",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#F7F4ED"
        }
      })
    );
  }

  // 热插拔入驻东汉工坊（动态追加 "kite" 工位，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("kite", {
      title: "云鸢工坊",
      subtitle: "春日纸鸢 · 共创",
      icon: "kite",
      badge: "AI 共创",
      accent: "#4E7D73",
      component: KiteWorkshopHostModal
    });
  }

  global.HanWorkshopKiteBridge = {
    version: "1.0.0",
    KITE_ENUMS: KITE_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeKitePlan: sanitizeKitePlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveKiteToBackpack: saveKiteToBackpack,
    sendKiteToChat: sendKiteToChat,
    saveKiteHistoryRecord: saveKiteHistoryRecord,
    listKiteHistoryRecords: listKiteHistoryRecords,
    deleteKiteHistoryRecord: deleteKiteHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

