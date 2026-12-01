/**
 * Milvus/han_workshop_jewelry_bridge.js
 * 东汉工坊 · 「琳琅金银 · 古风花丝珠宝工坊」宿主桥接引擎
 * - 零侵入热插拔注册至 window.HanWorkshopApp ("jewelry" 工位)，零改动 app.min.js
 * - 七维名士上下文采集（严格读取 CompanionMemoryEngine 记忆胶囊，禁止旧版长期记忆）
 * - 双轨视觉 LLM 调度（多模态优先，失败自动降级纯文本）
 * - 三大共创玩法（我琢·TA品鉴 / 6步你一镶我一嵌接力 / TA琢·我逐阶赏玉）+ 手绘落款 SVG 清洗
 * - 独立往期妆匣 IndexedDB（milvus_han_workshop_jewelry_idb）+ 随身行囊 + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  var JEWEL_ENUMS = {
    category: ["earring", "stud", "hairpin", "buyao", "necklace", "brooch", "lapel"],
    style: [
      "s1_daisy_emerald", "s2_quatrefoil_trio", "s3_ocean_teardrop", "s4_starburst_drop",
      "s5_lace_pear", "s6_crescent_pearl", "s7_lotus_cage", "s8_sakura_vine",
      "s9_lily_pendulum", "s10_blossom_loop", "s11_double_aqua", "s12_leaf_tassel",
      "s13_vine_medallion", "s14_lantern_garnet"
    ],
    metalTheme: ["gold", "silver", "roseGold", "platinum", "bronze", "blackGold"],
    palette: [
      "b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8", "b9",
      "l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9"
    ],
    gemShape: ["teardrop", "emerald_oct", "oval", "diamond", "marquise", "round", "heart", "pearl"],
    setting: ["claw_bezel", "lotus_halo", "sunburst_halo", "filigree_scroll", "minimal_ring"],
    dropPreset: ["keep", "trio", "extra_pearl", "extra_teardrop"],
    pairMode: ["symmetric", "asymmetric", "single"]
  };

  var AFFECTION_CRAFT_GUIDELINE =
    "【工艺心意法则（解耦性格流派与用心精致度）】\n" +
    "1. 凡是珍视、偏爱、爱慕对方（或关系亲密）的名士，哪怕性格清冷、克制、毒舌傲娇，也会暗自为对方倾注十成心血，绝不可敷衍了事。\n" +
    "2. 性格只决定审美流派（清冷疏离选月光白银/极光铂金 + 星月蓝/冰蓝八角祖母绿切；温润雅致选宫廷黄金/晨曦玫瑰金 + 莲瓣花丝托与南海珍珠；深沉威严选玄夜黑金/复古青铜 + 宫灯八角坠或唐草镂空牌），情感深度决定工艺精致度：务必精选契合气质的一饰多用品类、花丝款式、主石琢型、垂坠流苏与兰闺题笺。\n" +
    "3. 唯有关系疏离或冷战时才可偏极简素圈；正常亲近关系请充分调用全部 6 道金工与宝石镶嵌维度。";

  var JEWEL_ENUM_HINT_TEXT =
    "【合法枚举参数表（必须严格从中选择 ID）】\n" +
    "- 7 大品类 category：earring(宫廷耳坠) | stud(精致耳钉) | hairpin(古典发簪) | buyao(流苏步摇) | necklace(华贵项链) | brooch(兰闺胸针) | lapel(衣襟压襟)\n" +
    "- 14 式花丝款式 styleId：s1_daisy_emerald(白菊方翠坠) | s2_quatrefoil_trio(紫晶四叶三坠) | s3_ocean_teardrop(沧海泪滴坠) | s4_starburst_drop(八芒星霞坠) | s5_lace_pear(翠露蕾丝坠) | s6_crescent_pearl(月华三珠坠) | s7_lotus_cage(莲台花笼坠) | s8_sakura_vine(繁樱垂珠坠) | s9_lily_pendulum(百合长摆坠) | s10_blossom_loop(白梅花环坠) | s11_double_aqua(双生海蓝坠) | s12_leaf_tassel(金叶玫瑰流苏) | s13_vine_medallion(玄藤镂空牌) | s14_lantern_garnet(宫灯八角坠)\n" +
    "- 6 种金属材质 metalThemeId：gold(宫廷黄金) | silver(月光白银) | roseGold(晨曦玫瑰金) | platinum(极光铂金) | bronze(复古青铜) | blackGold(玄夜黑金)\n" +
    "- 18 组宝石色卡 paletteId：蓝月系 b1(星月流露)~b9(极光淡紫) | 薰衣草系 l1(紫雾春露)~l9(幻彩晴空)\n" +
    "- 8 种主石琢型 gemShape：teardrop(水滴梨形) | emerald_oct(祖母绿八角) | oval(皇家椭圆) | diamond(星芒菱形) | marquise(马眼榄尖) | round(璀璨圆钻) | heart(甜心切面) | pearl(南海珍珠)\n" +
    "- 5 种镶嵌托座 setting：claw_bezel(四爪包镶) | lotus_halo(莲瓣花丝托) | sunburst_halo(星芒群镶托) | filigree_scroll(卷草镂空花托) | minimal_ring(极简素圈托)\n" +
    "- 垂坠方案 dropPreset：keep(保留原坠) | trio(三连星露垂坠) | extra_pearl(加挂南海珍珠坠) | extra_teardrop(加挂水滴晶坠)\n" +
    "- 展示方式 pairMode：symmetric(成对对称) | asymmetric(不对称鸳鸯) | single(单件特写)；dualMetalCompare：true/false(金银双生同屏)\n" +
    "- 底衬 sceneBgIdx：0(星月白绸) | 1(暮紫丝绒) | 2(暖玉素锦)";

  var visionUnsupportedSession = false;

  function pickValid(val, list, fallback) {
    if (typeof val === "string" && list.indexOf(val.trim()) >= 0) return val.trim();
    return fallback;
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

  function sanitizeJewelryPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 6; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }
    var sceneBgIdx = Math.round(Number(r.sceneBgIdx) || 0);
    if (!isFinite(sceneBgIdx) || sceneBgIdx < 0 || sceneBgIdx > 2) sceneBgIdx = 0;

    return {
      category: pickValid(r.category, JEWEL_ENUMS.category, "earring"),
      sceneBgIdx: sceneBgIdx,
      styleId: pickValid(r.styleId, JEWEL_ENUMS.style, "s3_ocean_teardrop"),
      paletteId: pickValid(r.paletteId, JEWEL_ENUMS.palette, "b1"),
      gemShape: pickValid(r.gemShape, JEWEL_ENUMS.gemShape, "teardrop"),
      setting: pickValid(r.setting, JEWEL_ENUMS.setting, "lotus_halo"),
      dropPreset: pickValid(r.dropPreset, JEWEL_ENUMS.dropPreset, "keep"),
      metalThemeId: pickValid(r.metalThemeId, JEWEL_ENUMS.metalTheme, "gold"),
      dualMetalCompare: Boolean(r.dualMetalCompare),
      pairMode: pickValid(r.pairMode, JEWEL_ENUMS.pairMode, "symmetric"),
      title: String(r.title || "星月海蓝 · 花丝华饰").trim().slice(0, 18) || "星月海蓝 · 花丝华饰",
      to: String(r.to || "致：心上知音").trim().slice(0, 18) || "致：心上知音",
      msg: String(r.msg || "金风玉露一相逢，采星河清透之色，嵌于累丝花托之间，愿岁岁生辉。").trim().slice(0, 88),
      signatureSvg: sanitizeSketchSvg(r.signatureSvg || "", 236, 52),
      introNote: String(r.introNote || "这件花丝首饰，我替你挑了清透晶石与精细累丝，一步步看我打制罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "金玉已成封匣，戴于发鬓耳畔定然衬你生辉。").trim().slice(0, 220),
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 琳琅金银」与「" + ctx.userPersona.name + "」一同亲手打制古风花丝镶嵌珠宝首饰。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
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

  async function callJewelLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
      "「" + ctx.userPersona.name + "」刚刚亲手打制了一件古风花丝珠宝首饰送你品鉴。\n" +
      "【珠宝工艺快照】\n" + String((payload && payload.summaryText) || "一件精致的古风花丝首饰") + "\n\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      '{\n' +
      '  "reactionTag": "2~4字神态/心境标签，如惊艳赞叹、眉眼含笑、暗自珍藏",\n' +
      '  "comment": "结合具体品类、花丝款式、金属材质、宝石色卡琢型与题笺寄语给出走心品评（55~115字）",\n' +
      '  "dialogue": "直接第一人称对「' + ctx.userPersona.name + '」说的一句话（20~55字）"\n' +
      '}';
    var raw = await callJewelLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw);
    if (parsed && (parsed.comment || parsed.dialogue)) {
      return {
        charName: ctx.charObj.name,
        reactionTag: String(parsed.reactionTag || "细细赏玉").trim().slice(0, 10),
        comment: String(parsed.comment || "").trim().slice(0, 200),
        dialogue: String(parsed.dialogue || "").trim().slice(0, 140)
      };
    }
    var plain = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    return {
      charName: ctx.charObj.name,
      reactionTag: "细细端详",
      comment: plain || "此饰累丝精巧、宝光澄澈，衬你定然生辉。",
      dialogue: ""
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(5, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1步·一饰多用（返回 category, sceneBgIdx 0~2）",
      "第2步·花丝主架（返回 styleId 14式花丝款式之一）",
      "第3步·镶嵌主石（返回 paletteId, gemShape, setting）",
      "第4步·垂坠流苏（返回 dropPreset: keep|trio|extra_pearl|extra_teardrop）",
      "第5步·金银双生（返回 metalThemeId, dualMetalCompare, pairMode）",
      "第6步·拆解封匣（返回 title, to, msg, signatureSvg, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + JEWEL_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一镶·我一嵌」古风花丝珠宝接力共创。\n" +
      "当前首饰进度：\n" + String((payload && payload.summaryText) || "刚启妆匣起稿") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60字鲜活人设台词）与 `choiceText`（10~26字工艺选配摘要），以及本步骤对应字段。";

    var raw = await callJewelLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = {
      relayStep: stepIndex,
      charName: ctx.charObj.name,
      line: String(parsed.line || "这一道金工便交给我来细细雕琢。").trim().slice(0, 120),
      choiceText: String(parsed.choiceText || "").trim().slice(0, 40)
    };

    if (stepIndex === 0) {
      decision.category = pickValid(parsed.category, JEWEL_ENUMS.category, "earring");
      var sIdx = Math.round(Number(parsed.sceneBgIdx) || 0);
      decision.sceneBgIdx = (isFinite(sIdx) && sIdx >= 0 && sIdx <= 2) ? sIdx : 0;
    } else if (stepIndex === 1) {
      decision.styleId = pickValid(parsed.styleId, JEWEL_ENUMS.style, "s3_ocean_teardrop");
    } else if (stepIndex === 2) {
      decision.paletteId = pickValid(parsed.paletteId, JEWEL_ENUMS.palette, "b1");
      decision.gemShape = pickValid(parsed.gemShape, JEWEL_ENUMS.gemShape, "teardrop");
      decision.setting = pickValid(parsed.setting, JEWEL_ENUMS.setting, "lotus_halo");
    } else if (stepIndex === 3) {
      decision.dropPreset = pickValid(parsed.dropPreset, JEWEL_ENUMS.dropPreset, "trio");
    } else if (stepIndex === 4) {
      decision.metalThemeId = pickValid(parsed.metalThemeId, JEWEL_ENUMS.metalTheme, "gold");
      decision.dualMetalCompare = Boolean(parsed.dualMetalCompare);
      decision.pairMode = pickValid(parsed.pairMode, JEWEL_ENUMS.pairMode, "symmetric");
    } else {
      decision.title = String(parsed.title || "星月海蓝 · 同心华饰").trim().slice(0, 18) || "星月海蓝 · 同心华饰";
      decision.to = String(parsed.to || ("致：" + ctx.userPersona.name)).trim().slice(0, 18);
      decision.msg = String(parsed.msg || "金风玉露一相逢，采星河清辉嵌于花托，愿岁岁生辉。").trim().slice(0, 88);
      decision.signatureSvg = sanitizeSketchSvg(parsed.signatureSvg || "", 236, 52);
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + JEWEL_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并打制一件专属古风花丝珠宝首饰" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "category": "合法7大品类ID",\n' +
      '  "sceneBgIdx": 0,\n' +
      '  "styleId": "合法14式花丝款式ID",\n' +
      '  "paletteId": "合法18组宝石色卡ID",\n' +
      '  "gemShape": "合法主石琢型ID",\n' +
      '  "setting": "合法镶嵌托座ID",\n' +
      '  "dropPreset": "keep|trio|extra_pearl|extra_teardrop",\n' +
      '  "metalThemeId": "合法6种金属材质ID",\n' +
      '  "dualMetalCompare": false,\n' +
      '  "pairMode": "symmetric|asymmetric|single",\n' +
      '  "title": "雅致首饰题名",\n' +
      '  "to": "致：' + ctx.userPersona.name + '",\n' +
      '  "msg": "兰闺妆匣寄语（20~65字）",\n' +
      '  "signatureSvg": "极简透明底手绘落款/印记 <svg viewBox=\'0 0 236 52\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "stepLines": ["第1步一饰多用台词", "第2步花丝主架台词", "第3步镶嵌主石台词", "第4步垂坠流苏台词", "第5步金银双生台词", "第6步拆解封匣台词"],\n' +
      '  "finalComment": "成品递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeJewelryPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一件你亲手打制的古风花丝珠宝《" + String((payload && payload.name) || "花丝华饰") + "》。\n" +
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

  var HISTORY_DB_NAME = "milvus_han_workshop_jewelry_idb";
  var HISTORY_STORE = "jewelries";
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
          g.fillStyle = "#F8F7FC";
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

  async function saveJewelryHistoryRecord(payload) {
    var db = await openHistoryDB();
    var thumb = await compressDataUrl((payload && (payload.posterDataUrl || payload.dataUrl)) || "", 620, 0.80);
    var rec = {
      id: (payload && payload.id) || ("jewel_" + Date.now() + "_" + Math.floor(Math.random() * 1000)),
      title: String((payload && (payload.title || payload.name)) || "琳琅花丝华饰").slice(0, 26),
      desc: String((payload && (payload.desc || payload.summaryText)) || "").slice(0, 240),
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

  async function listJewelryHistoryRecords() {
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

  async function deleteJewelryHistoryRecord(id) {
    if (!id) return { ok: false };
    var db = await openHistoryDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).delete(id);
      tx.oncomplete = function () { resolve({ ok: true }); };
      tx.onerror = function () { resolve({ ok: false }); };
    });
  }

  async function saveJewelryToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到随身行囊存储引擎" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 520, 0.80);
    var item = {
      id: "han_jewel_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: String((payload && (payload.name || payload.title)) || "琳琅花丝华饰").slice(0, 26),
      category: "东汉工坊",
      desc: String((payload && (payload.desc || payload.summaryText)) || "东汉工坊·琳琅金银手作花丝首饰").slice(0, 220),
      icon: "jewelry",
      image: thumb,
      from: "东汉工坊 · 琳琅金银",
      createdAt: Date.now()
    };
    try {
      await bp.addItems([item]);
      return { ok: true, message: "已将《" + item.name + "》收入随身行囊" };
    } catch (e) {
      return { ok: false, message: "收入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendJewelryToChat(payload) {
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
    var itemName = String((payload && (payload.name || payload.title)) || "琳琅花丝华饰").slice(0, 26);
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
      return { ok: true, message: "已将珠宝典藏图发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function JewelryWorkshopHostModal(props) {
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
        type: "WORKSHOP_JEWEL_HOST_SYNC",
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

        if (data.type === "WORKSHOP_JEWEL_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_JEWEL_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_JEWEL_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_JEWEL_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_JEWEL_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_JEWEL_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_JEWEL_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_JEWEL_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_JEWEL_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_JEWEL_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_JEWEL_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_JEWEL_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_JEWEL_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_JEWEL_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_JEWEL_SAVE_BACKPACK") {
          var bpRes = await saveJewelryToBackpack(p);
          win.postMessage({ type: "WORKSHOP_JEWEL_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_JEWEL_SEND_CHAT") {
          var chRes = await sendJewelryToChat(p);
          win.postMessage({ type: "WORKSHOP_JEWEL_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_JEWEL_SAVE_HISTORY") {
          var shRes = await saveJewelryHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_JEWEL_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_JEWEL_LIST_HISTORY") {
          var lhRes = await listJewelryHistoryRecords();
          win.postMessage({ type: "WORKSHOP_JEWEL_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_JEWEL_DELETE_HISTORY") {
          var dhRes = await deleteJewelryHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_JEWEL_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
          background: "#F8F7FC",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./珠宝工坊.html",
        title: "东汉工坊 · 琳琅金银",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#F8F7FC"
        }
      })
    );
  }

  // 热插拔入驻东汉工坊（动态追加 "jewelry" 工位，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("jewelry", {
      title: "琳琅金银",
      subtitle: "花丝珠宝 · 共创",
      icon: "jewelry",
      badge: "AI 共创",
      accent: "#B892DF",
      component: JewelryWorkshopHostModal
    });
  }

  global.HanWorkshopJewelryBridge = {
    version: "1.0.0",
    JEWEL_ENUMS: JEWEL_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeJewelryPlan: sanitizeJewelryPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveJewelryToBackpack: saveJewelryToBackpack,
    sendJewelryToChat: sendJewelryToChat,
    saveJewelryHistoryRecord: saveJewelryHistoryRecord,
    listJewelryHistoryRecords: listJewelryHistoryRecords,
    deleteJewelryHistoryRecord: deleteJewelryHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

