/**
 * Milvus/han_workshop_bead_bridge.js
 * 东汉工坊 · 「琳琅珠玑 · 清透水晶串珠工坊」宿主桥接引擎
 * - 零侵入热插拔注册至 window.HanWorkshopApp ("bead" 工位)，零改动 app.min.js
 * - 七维名士上下文采集（严格读取 CompanionMemoryEngine 记忆胶囊，禁止旧版长期记忆）
 * - 双轨视觉 LLM 调度（多模态优先，失败自动降级纯文本）
 * - 三大共创玩法（我串·TA品鉴 / 6步你一珠我一珠接力 / TA串·我逐阶赏珠）+ 手绘落款 SVG 清洗
 * - 独立往期珠匣 IndexedDB（milvus_han_workshop_bead_idb）+ 随身行囊 + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  var BEAD_ENUMS = {
    preset: [
      "pastelCrystal", "seaSaltCrystal", "sakuraMist", "clearIceCrystal", "lavenderCrackle",
      "dawnChampagne", "frostedPink", "moonPearl",
      "ovalGem", "flowerBead", "heartBead", "starBead",
      "silverRingSpacer", "goldSpacer", "butterflyCharm", "teardropCharm"
    ],
    mainPreset: [
      "pastelCrystal", "seaSaltCrystal", "sakuraMist", "clearIceCrystal", "lavenderCrackle",
      "dawnChampagne", "frostedPink", "moonPearl"
    ],
    shapedPreset: ["ovalGem", "flowerBead", "heartBead", "starBead"],
    spacerPreset: ["silverRingSpacer", "goldSpacer"],
    charmPreset: ["butterflyCharm", "teardropCharm", "flowerBead", "heartBead", "starBead"],
    palette: ["dream_berry", "sea_salt", "sakura_fog", "violet_mist", "dawn_glow", "pure_ice"],
    internalTexture: ["cloud_ice", "cloud", "ice", "none"],
    braceletShape: ["circle", "ellipse", "arc", "free"],
    ropeStyle: ["clear_crystal", "berry_silk", "champagne_gold", "silver_chain"],
    scene: ["cream_velvet", "warm_sunlight", "moonlight_mist"],
    strungOrder: ["symmetric", "gradient", "alternating", "scattered"]
  };

  var AFFECTION_CRAFT_GUIDELINE =
    "【工艺心意法则（解耦性格流派与用心精致度）】\n" +
    "1. 凡是珍视、偏爱、爱慕对方（或关系亲密）的名士，哪怕性格清冷、克制、毒舌傲娇，也会暗自为对方倾注十成心血，绝不可敷衍了事。\n" +
    "2. 性格只决定审美流派（清冷冰透海盐/极光白 + 纯银素圈、温柔粉紫云雾 + 珍珠/花珠、华贵香槟金丝 + 鎏金花托等），情感深度决定工艺精致度：主珠数量应饱满（7~11颗），配色与冰裂层次和谐，并悉心点缀隔珠与主坠。\n" +
    "3. 唯有关系疏离或冷战时才可偏极简素净；正常亲近关系请充分调用主珠、润色、穿绳、隔珠、吊坠与赠礼题笺全部工艺维度。";

  var BEAD_ENUM_HINT_TEXT =
    "【合法枚举参数表（必须严格从中选择 ID）】\n" +
    "- 主珠 preset：pastelCrystal(梦幻冰莓水晶) | seaSaltCrystal(海盐冰蓝晶) | sakuraMist(樱雾粉水晶) | clearIceCrystal(极光白冰晶) | lavenderCrackle(紫雾薰衣草) | dawnChampagne(晨曦杏粉琉璃) | frostedPink(雾粉磨砂珠) | moonPearl(月光淡水珍珠)\n" +
    "- 异形主珠/吊坠 charm：ovalGem(冰莓椭圆主珠) | flowerBead(五瓣琉璃花珠) | heartBead(甜心粉蓝水晶) | starBead(星芒冰透珠) | butterflyCharm(幻彩冰蝶吊坠) | teardropCharm(冰露水滴吊坠)\n" +
    "- 隔珠 spacer：silverRingSpacer(纯银素圈隔珠) | goldSpacer(鎏金花托隔珠)\n" +
    "- 主题配色 paletteId：dream_berry(梦幻冰莓) | sea_salt(海盐冰蓝) | sakura_fog(樱花柔雾) | violet_mist(紫雾星云) | dawn_glow(晨曦香槟) | pure_ice(极光冰晶)\n" +
    "- 内部纹理 internalTexture：cloud_ice(云雾冰裂) | cloud(柔雾流云) | ice(爆花冰裂) | none(澄澈无纹)\n" +
    "- 圈型 braceletShape：circle(正圆手链) | ellipse(椭圆腕环) | arc(半弧展陈) | free(随形弧线)\n" +
    "- 穿绳 ropeStyleId：clear_crystal(透明水晶弹力线) | berry_silk(雾粉蚕丝线) | champagne_gold(香槟金丝线) | silver_chain(极细银链线)\n" +
    "- 布景 sceneId：cream_velvet(柔白丝绒) | warm_sunlight(午后暖阳) | moonlight_mist(月光冷雾)\n" +
    "- 排布节奏 strungOrder：symmetric(对称雅序) | gradient(渐色流光) | alternating(隔珠交错) | scattered(错落灵动)";

  var visionUnsupportedSession = false;

  function isValidHex(str) {
    return typeof str === "string" && /^#[0-9a-fA-F]{6}$/.test(str.trim());
  }

  function pickValid(val, list, fallback) {
    if (typeof val === "string" && list.indexOf(val.trim()) >= 0) return val.trim();
    return fallback;
  }

  function sanitizeMainBeads(rawList) {
    var out = [];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length; i++) {
        var id = typeof rawList[i] === "string" ? rawList[i].trim() : (rawList[i] && (rawList[i].preset || rawList[i].id));
        if (id && BEAD_ENUMS.preset.indexOf(id) >= 0) {
          out.push(id);
          if (out.length >= 11) break;
        }
      }
    }
    if (out.length < 5) {
      out = [
        "pastelCrystal", "seaSaltCrystal", "moonPearl", "lavenderCrackle",
        "sakuraMist", "clearIceCrystal", "pastelCrystal", "seaSaltCrystal"
      ];
    }
    return out;
  }

  function sanitizeSpacers(rawList) {
    var out = [];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length; i++) {
        var id = typeof rawList[i] === "string" ? rawList[i].trim() : (rawList[i] && (rawList[i].preset || rawList[i].id));
        if (id && BEAD_ENUMS.spacerPreset.indexOf(id) >= 0) {
          out.push(id);
          if (out.length >= 4) break;
        }
      }
    }
    if (out.length === 0) out = ["silverRingSpacer", "silverRingSpacer"];
    return out;
  }

  function sanitizeCharms(rawList) {
    var out = [];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length; i++) {
        var id = typeof rawList[i] === "string" ? rawList[i].trim() : (rawList[i] && (rawList[i].preset || rawList[i].id));
        if (id && (BEAD_ENUMS.charmPreset.indexOf(id) >= 0 || BEAD_ENUMS.shapedPreset.indexOf(id) >= 0)) {
          out.push(id);
          if (out.length >= 2) break;
        }
      }
    }
    if (out.length === 0) out = ["butterflyCharm"];
    return out;
  }

  function sanitizeColors(rawColors) {
    if (!Array.isArray(rawColors)) return null;
    var valid = rawColors.filter(isValidHex).map(function (c) { return c.trim(); });
    return valid.length >= 3 ? valid.slice(0, 3) : null;
  }

  function sanitizeSketchSvg(rawSvg, W, H) {
    var w = Math.max(80, Math.round(Number(W) || 236));
    var h = Math.max(36, Math.round(Number(H) || 52));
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

  function sanitizeBeadPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 6; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }
    var opacityNum = Number(r.opacity);
    if (!isFinite(opacityNum) || opacityNum < 0.45 || opacityNum > 1.0) opacityNum = 0.85;
    var spacingNum = Number(r.spacingMultiplier);
    if (!isFinite(spacingNum) || spacingNum < 0.88 || spacingNum > 1.25) spacingNum = 1.02;

    return {
      sceneId: pickValid(r.sceneId, BEAD_ENUMS.scene, "cream_velvet"),
      mainBeads: sanitizeMainBeads(r.mainBeads),
      paletteId: pickValid(r.paletteId, BEAD_ENUMS.palette, "dream_berry"),
      colors: sanitizeColors(r.colors),
      internalTexture: pickValid(r.internalTexture, BEAD_ENUMS.internalTexture, "cloud_ice"),
      opacity: opacityNum,
      braceletShape: pickValid(r.braceletShape, BEAD_ENUMS.braceletShape, "circle"),
      ropeStyleId: pickValid(r.ropeStyleId, BEAD_ENUMS.ropeStyle, "clear_crystal"),
      strungOrder: pickValid(r.strungOrder, BEAD_ENUMS.strungOrder, "symmetric"),
      spacingMultiplier: spacingNum,
      spacers: sanitizeSpacers(r.spacers),
      charms: sanitizeCharms(r.charms),
      title: String(r.title || "清露冰莓 · 琳琅手链").trim().slice(0, 18) || "清露冰莓 · 琳琅手链",
      to: String(r.to || "致：心上知音").trim().slice(0, 18) || "致：心上知音",
      msg: String(r.msg || "采撷晨曦微露与晶石柔光，串成腕间清辉，愿岁岁安宁澄澈。").trim().slice(0, 88),
      signatureSvg: sanitizeSketchSvg(r.signatureSvg || "", 236, 52),
      introNote: String(r.introNote || "这串水晶手链，我替你挑了几颗极清透的冰裂主珠，一步步看着我串罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "手链已串成封匣，戴在腕间衬你正好，愿它替我常伴左右。").trim().slice(0, 220),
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 琳琅珠玑」与「" + ctx.userPersona.name + "」一同亲手挑选并串制清透水晶手链。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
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

  async function callBeadLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
      "「" + ctx.userPersona.name + "」刚刚亲手串好了一串清透水晶手链送你赏鉴。\n" +
      "【手链工艺快照】\n" + String((payload && payload.summaryText) || "一串精致的清透水晶手链") + "\n\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      '{\n' +
      '  "reactionTag": "2~4字神态/心境标签，如爱不释手、眉眼含笑、暗自珍藏",\n' +
      '  "comment": "结合具体珠材、清透度、冰裂配色、银圈吊坠与题笺寄语的走心品评（55~115字）",\n' +
      '  "dialogue": "直接第一人称对「' + ctx.userPersona.name + '」说的一句话（20~55字）"\n' +
      '}';
    var raw = await callBeadLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw);
    if (parsed && (parsed.comment || parsed.dialogue)) {
      return {
        charName: ctx.charObj.name,
        reactionTag: String(parsed.reactionTag || "细细端详").trim().slice(0, 10),
        comment: String(parsed.comment || "").trim().slice(0, 200),
        dialogue: String(parsed.dialogue || "").trim().slice(0, 140)
      };
    }
    var plain = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    return {
      charName: ctx.charObj.name,
      reactionTag: "细细赏玩",
      comment: plain || "这串水晶澄澈温润，戴在腕间颇合心意。",
      dialogue: ""
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(5, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1步·寻珠入盘（返回 sceneId, mainBeads 6~9颗珠材ID数组）",
      "第2步·冰裂润色（返回 paletteId, 可选 colors 3色数组, internalTexture, opacity 0.65~0.98）",
      "第3步·择线引圈（返回 braceletShape, ropeStyleId）",
      "第4步·穿珠成链（返回 strungOrder, spacingMultiplier 0.92~1.16）",
      "第5步·银圈缀饰（返回 spacers 1~4颗隔珠数组, charms 1~2颗吊坠/异形珠数组）",
      "第6步·题笺封匣（返回 title, to, msg, signatureSvg, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + BEAD_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一珠·我一珠」水晶串珠接力共创。\n" +
      "当前手链进度：\n" + String((payload && payload.summaryText) || "刚铺开丝绒台面") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60字鲜活人设台词）与 `choiceText`（10~26字工艺选配摘要），以及本步骤对应字段。";

    var raw = await callBeadLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = {
      relayStep: stepIndex,
      charName: ctx.charObj.name,
      line: String(parsed.line || "这一步交给我来替你细细挑拣。").trim().slice(0, 120),
      choiceText: String(parsed.choiceText || "").trim().slice(0, 40)
    };

    if (stepIndex === 0) {
      decision.sceneId = pickValid(parsed.sceneId, BEAD_ENUMS.scene, "cream_velvet");
      decision.mainBeads = sanitizeMainBeads(parsed.mainBeads);
    } else if (stepIndex === 1) {
      decision.paletteId = pickValid(parsed.paletteId, BEAD_ENUMS.palette, "dream_berry");
      decision.colors = sanitizeColors(parsed.colors);
      decision.internalTexture = pickValid(parsed.internalTexture, BEAD_ENUMS.internalTexture, "cloud_ice");
      var op = Number(parsed.opacity);
      decision.opacity = (isFinite(op) && op >= 0.5 && op <= 1.0) ? op : 0.85;
    } else if (stepIndex === 2) {
      decision.braceletShape = pickValid(parsed.braceletShape, BEAD_ENUMS.braceletShape, "circle");
      decision.ropeStyleId = pickValid(parsed.ropeStyleId, BEAD_ENUMS.ropeStyle, "clear_crystal");
    } else if (stepIndex === 3) {
      decision.strungOrder = pickValid(parsed.strungOrder, BEAD_ENUMS.strungOrder, "symmetric");
      var sp = Number(parsed.spacingMultiplier);
      decision.spacingMultiplier = (isFinite(sp) && sp >= 0.88 && sp <= 1.25) ? sp : 1.02;
    } else if (stepIndex === 4) {
      decision.spacers = sanitizeSpacers(parsed.spacers);
      decision.charms = sanitizeCharms(parsed.charms);
    } else {
      decision.title = String(parsed.title || "清露冰莓 · 同心手链").trim().slice(0, 18) || "清露冰莓 · 同心手链";
      decision.to = String(parsed.to || ("致：" + ctx.userPersona.name)).trim().slice(0, 18);
      decision.msg = String(parsed.msg || "采撷方寸晶光，愿岁岁相伴澄澈。").trim().slice(0, 88);
      decision.signatureSvg = sanitizeSketchSvg(parsed.signatureSvg || "", 236, 52);
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + BEAD_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并串制一串专属清透水晶手链" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "sceneId": "合法布景ID",\n' +
      '  "mainBeads": ["7~10个合法主珠ID"],\n' +
      '  "paletteId": "合法主题配色ID",\n' +
      '  "colors": ["#HEX1", "#HEX2", "#HEX3"],\n' +
      '  "internalTexture": "cloud_ice|cloud|ice|none",\n' +
      '  "opacity": 0.85,\n' +
      '  "braceletShape": "circle|ellipse|arc|free",\n' +
      '  "ropeStyleId": "合法穿绳ID",\n' +
      '  "strungOrder": "symmetric|gradient|alternating|scattered",\n' +
      '  "spacingMultiplier": 1.02,\n' +
      '  "spacers": ["silverRingSpacer", "silverRingSpacer"],\n' +
      '  "charms": ["butterflyCharm"],\n' +
      '  "title": "雅致手链题名",\n' +
      '  "to": "致：' + ctx.userPersona.name + '",\n' +
      '  "msg": "题笺寄语（20~65字）",\n' +
      '  "signatureSvg": "极简透明底手绘落款/小徽记 <svg viewBox=\'0 0 236 52\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "stepLines": ["第1步寻珠入盘台词", "第2步冰裂润色台词", "第3步择线引圈台词", "第4步穿珠成链台词", "第5步银圈缀饰台词", "第6步题笺封匣台词"],\n' +
      '  "finalComment": "成品递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeBeadPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一串你亲手串制的水晶手链《" + String((payload && payload.name) || "水晶手链") + "》。\n" +
      "对方试戴赏玩后对你说：「" + String((payload && payload.feedback) || "我很喜欢") + "」\n" +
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

  var HISTORY_DB_NAME = "milvus_han_workshop_bead_idb";
  var HISTORY_STORE = "bracelets";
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
          g.fillStyle = "#FAF8F5";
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

  async function saveBeadHistoryRecord(payload) {
    var db = await openHistoryDB();
    var thumb = await compressDataUrl((payload && (payload.posterDataUrl || payload.dataUrl)) || "", 620, 0.80);
    var rec = {
      id: (payload && payload.id) || ("bead_" + Date.now() + "_" + Math.floor(Math.random() * 1000)),
      title: String((payload && (payload.title || payload.name)) || "琳琅水晶手链").slice(0, 26),
      desc: String((payload && (payload.desc || payload.summaryText)) || "").slice(0, 240),
      plaqueText: String((payload && payload.plaqueText) || "").slice(0, 24),
      charId: payload && payload.charId ? String(payload.charId) : "",
      charName: String((payload && payload.charName) || ""),
      mode: String((payload && payload.mode) || "solo"),
      makingNotes: Array.isArray(payload && payload.makingNotes) ? payload.makingNotes.slice(0, 8) : [],
      review: (payload && payload.review) || null,
      signatureSvg: String((payload && payload.signatureSvg) || ""),
      posterDataUrl: thumb,
      dataUrl: thumb,
      snapshot: (payload && payload.snapshot) || null,
      createdAt: (payload && payload.createdAt) || Date.now()
    };
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).put(rec);
      tx.oncomplete = function () { resolve({ ok: true, id: rec.id }); };
      tx.onerror = function () { reject(tx.error || new Error("保存历史失败")); };
    });
  }

  async function listBeadHistoryRecords() {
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

  async function deleteBeadHistoryRecord(id) {
    if (!id) return { ok: false };
    var db = await openHistoryDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).delete(id);
      tx.oncomplete = function () { resolve({ ok: true }); };
      tx.onerror = function () { resolve({ ok: false }); };
    });
  }

  async function saveBeadToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到随身行囊存储引擎" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 520, 0.80);
    var item = {
      id: "han_bead_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: String((payload && (payload.name || payload.title)) || "琳琅水晶手链").slice(0, 26),
      category: "东汉工坊",
      desc: String((payload && (payload.desc || payload.summaryText)) || "东汉工坊·琳琅珠玑手作水晶手链").slice(0, 220),
      icon: "bead",
      image: thumb,
      from: "东汉工坊 · 琳琅珠玑",
      createdAt: Date.now()
    };
    try {
      await bp.addItems([item]);
      return { ok: true, message: "已将《" + item.name + "》收入随身行囊" };
    } catch (e) {
      return { ok: false, message: "收入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendBeadToChat(payload) {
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
    var itemName = String((payload && (payload.name || payload.title)) || "琳琅水晶手链").slice(0, 26);
    var note = String((payload && (payload.note || payload.forwardNote)) || "").trim().slice(0, 60);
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
      return { ok: true, message: "已将手链纪念图发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function BeadWorkshopHostModal(props) {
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
        type: "WORKSHOP_BEAD_HOST_SYNC",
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

        if (data.type === "WORKSHOP_BEAD_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_BEAD_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_BEAD_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_BEAD_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_BEAD_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_BEAD_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_BEAD_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_BEAD_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_BEAD_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_BEAD_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_BEAD_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_BEAD_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_BEAD_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_BEAD_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_BEAD_SAVE_BACKPACK") {
          var bpRes = await saveBeadToBackpack(p);
          win.postMessage({ type: "WORKSHOP_BEAD_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_BEAD_SEND_CHAT") {
          var chRes = await sendBeadToChat(p);
          win.postMessage({ type: "WORKSHOP_BEAD_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_BEAD_SAVE_HISTORY") {
          var shRes = await saveBeadHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_BEAD_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_BEAD_LIST_HISTORY") {
          var lhRes = await listBeadHistoryRecords();
          win.postMessage({ type: "WORKSHOP_BEAD_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_BEAD_DELETE_HISTORY") {
          var dhRes = await deleteBeadHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_BEAD_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
          background: "#FAF8F5",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./串珠工坊.html",
        title: "东汉工坊 · 琳琅珠玑",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FAF8F5"
        }
      })
    );
  }

  // 热插拔入驻东汉工坊（动态追加 "bead" 工位，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("bead", {
      title: "琳琅珠玑",
      subtitle: "水晶串珠 · 共创",
      icon: "bead",
      badge: "AI 共创",
      accent: "#C97A9B",
      component: BeadWorkshopHostModal
    });
  }

  global.HanWorkshopBeadBridge = {
    version: "1.0.0",
    BEAD_ENUMS: BEAD_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeBeadPlan: sanitizeBeadPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveBeadToBackpack: saveBeadToBackpack,
    sendBeadToChat: sendBeadToChat,
    saveBeadHistoryRecord: saveBeadHistoryRecord,
    listBeadHistoryRecords: listBeadHistoryRecords,
    deleteBeadHistoryRecord: deleteBeadHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

