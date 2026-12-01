/**
 * Milvus/han_workshop_fan_bridge.js
 * 东汉工坊 · 「清风月魄 · 中国传统扇艺工坊」宿主桥接引擎
 * - 零侵入热插拔注册至 window.HanWorkshopApp ("fan" 工位)，零改动 app.min.js
 * - 七维名士上下文采集（严格读取 CompanionMemoryEngine 记忆胶囊，禁止旧版长期记忆）
 * - 双轨视觉 LLM 调度（多模态优先，失败自动降级纯文本）
 * - 三大共创玩法（我制·TA品鉴 / 6步你一笔我一笔接力 / TA制·我逐阶赏扇）+ 手绘落款 SVG 清洗
 * - 独立往期扇谱 IndexedDB（milvus_han_workshop_fan_idb）+ 随身行囊 + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  var FAN_ENUMS = {
    fanType: [
      "folding", "circular", "sandalwood", "palm", "hushan", "bamboo_silk", "straw",
      "waist", "butterfly", "feather", "plantain", "parade", "ivory", "gong"
    ],
    ribMaterial: ["jade_bamboo", "sandalwood", "ivory", "lacquer_gold"],
    contourShape: ["plum", "circle", "oval", "sunflower", "teardrop", "hex"],
    surfaceMaterial: ["organdy", "silk", "xuan", "weave"],
    palette: [
      "moon_pastel", "star_periwinkle", "galaxy_pink", "orbit_sky",
      "twilight_lilac", "crescent_mint", "frost_rose", "dusk_firework", "aurora_violet"
    ],
    stamp: [
      "crescent_moon", "four_star", "ring_planet", "distant_mountain",
      "plum_blossom", "orchid_sprig", "bamboo_leaves", "lotus_pond",
      "flying_crane", "flutter_butterfly", "auspicious_cloud", "cinnabar_seal"
    ],
    tassel: ["none", "jade_tassel", "star_pearl", "knot_bell"],
    border: ["soft_blue", "gold_trim", "pearl_lace"]
  };

  var AFFECTION_CRAFT_GUIDELINE =
    "【工艺心意法则（解耦性格流派与用心精致度）】\n" +
    "1. 凡是珍视、偏爱、爱慕对方（或关系亲密）的名士，哪怕性格清冷、克制、毒舌傲娇，也会暗自为对方倾注十成心血，绝不可敷衍了事。\n" +
    "2. 性格只决定审美流派（清冷孤高选玉竹折扇/羽扇 + 远山修竹寒梅；温润风雅选梅瓣团扇/檀香扇 + 星月流云荷塘；华贵礼制选象牙扇/描金大漆 + 云鹤朱砂闲章），情感深度决定工艺精致度：扇面纹样须错落有致（2~4 枚），并悉心搭配扇铭、包边与流苏坠饰。\n" +
    "3. 唯有关系疏离或冷战时才可偏极简素面；正常亲近关系请充分调用扇型、骨架、月光色卡、丹青纹样、扇铭题字、包边与流苏全部工艺维度。";

  var FAN_ENUM_HINT_TEXT =
    "【合法枚举参数表（必须严格从中选择 ID）】\n" +
    "- 14 种扇型 fanTypeId：folding(折扇) | circular(团扇) | sandalwood(檀香扇) | palm(蒲扇) | hushan(户扇) | bamboo_silk(篾丝扇) | straw(麦秆扇) | waist(腰扇) | butterfly(比翼扇) | feather(羽扇) | plantain(芭蕉扇) | parade(障扇) | ivory(象牙扇) | gong(龚扇)\n" +
    "- 扇骨材质 ribMaterial：jade_bamboo(玉竹) | sandalwood(檀香) | ivory(象牙) | lacquer_gold(描金大漆)；ribCount 为 10~26 整数\n" +
    "- 团扇轮廓 contourShape：plum(梅瓣) | circle(正圆) | oval(鹅蛋) | sunflower(葵花) | teardrop(水滴) | hex(六角)\n" +
    "- 扇面材质 surfaceMaterial：organdy(蝉翼纱) | silk(素绢) | xuan(宣纸) | weave(细篾编纹)\n" +
    "- 9 组月光色卡 paletteId：moon_pastel(月光星露) | star_periwinkle(十字星芒) | galaxy_pink(星环粉紫) | orbit_sky(天体晴空) | twilight_lilac(暮星丁香) | crescent_mint(新月薄荷) | frost_rose(雾银粉晶) | dusk_firework(花火烟蓝) | aurora_violet(极光淡紫)\n" +
    "- 12 种丹青纹样 stampId：crescent_moon(星月流辉) | four_star(十字星芒) | ring_planet(星环轨迹) | distant_mountain(远山云岚) | plum_blossom(寒梅吐蕊) | orchid_sprig(幽兰清芬) | bamboo_leaves(修竹清影) | lotus_pond(荷塘清露) | flying_crane(云鹤凌霄) | flutter_butterfly(双蝶翩跹) | auspicious_cloud(流云如意) | cinnabar_seal(朱砂闲章)\n" +
    "- 扇坠流苏 tasselId：none(素雅无坠) | jade_tassel(冰玉双穗流苏) | star_pearl(星月珍珠垂坠) | knot_bell(盘长结小银铃)\n" +
    "- 扇缘包边 borderId：soft_blue(冰蓝素绢边) | gold_trim(描金云纹边) | pearl_lace(珠光花牙边)\n" +
    "- 画境 sceneIdx：0(浪漫星月) | 1(晴空浮云) | 2(暗夜星河)";

  var visionUnsupportedSession = false;

  function isValidHex(str) {
    return typeof str === "string" && /^#[0-9a-fA-F]{6}$/.test(str.trim());
  }

  function pickValid(val, list, fallback) {
    if (typeof val === "string" && list.indexOf(val.trim()) >= 0) return val.trim();
    return fallback;
  }

  function sanitizeStamps(rawList) {
    var out = [];
    var defaults = [
      { stampId: "crescent_moon", x: -42, y: -48, scale: 0.96, rot: -0.08, color: "#5D87D6" },
      { stampId: "distant_mountain", x: 18, y: 12, scale: 1.04, rot: 0, color: "#7B90D2" },
      { stampId: "cinnabar_seal", x: 96, y: -22, scale: 0.72, rot: 0.04, color: "#D66B8A" }
    ];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length; i++) {
        var s = rawList[i];
        var sid = typeof s === "string" ? s.trim() : (s && (s.stampId || s.id || s.type));
        if (!sid || FAN_ENUMS.stamp.indexOf(sid) < 0) continue;
        var defPos = defaults[out.length % defaults.length];
        var x = (s && isFinite(Number(s.x))) ? Math.max(-145, Math.min(145, Number(s.x))) : defPos.x;
        var y = (s && isFinite(Number(s.y))) ? Math.max(-120, Math.min(100, Number(s.y))) : defPos.y;
        var sc = (s && isFinite(Number(s.scale))) ? Math.max(0.55, Math.min(1.45, Number(s.scale))) : defPos.scale;
        var rot = (s && isFinite(Number(s.rot))) ? Math.max(-0.8, Math.min(0.8, Number(s.rot))) : defPos.rot;
        var col = (s && isValidHex(s.color)) ? s.color.trim() : defPos.color;
        out.push({ stampId: sid, x: x, y: y, scale: sc, rot: rot, color: col });
        if (out.length >= 4) break;
      }
    }
    return out.length > 0 ? out : defaults;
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

  function sanitizeFanPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 6; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }
    var ribCount = Math.round(Number(r.ribCount) || 16);
    if (!isFinite(ribCount) || ribCount < 10 || ribCount > 26) ribCount = 16;
    var sceneIdx = Math.round(Number(r.sceneIdx) || 0);
    if (!isFinite(sceneIdx) || sceneIdx < 0 || sceneIdx > 2) sceneIdx = 0;

    return {
      fanTypeId: pickValid(r.fanTypeId, FAN_ENUMS.fanType, "folding"),
      sceneIdx: sceneIdx,
      ribMaterial: pickValid(r.ribMaterial, FAN_ENUMS.ribMaterial, "jade_bamboo"),
      ribCount: ribCount,
      contourShape: pickValid(r.contourShape, FAN_ENUMS.contourShape, "plum"),
      paletteId: pickValid(r.paletteId, FAN_ENUMS.palette, "moon_pastel"),
      surfaceMaterial: pickValid(r.surfaceMaterial, FAN_ENUMS.surfaceMaterial, "organdy"),
      stamps: sanitizeStamps(r.stamps),
      inscribedText: String(r.inscribedText || "清风明月").trim().slice(0, 6) || "清风明月",
      tasselId: pickValid(r.tasselId, FAN_ENUMS.tassel, "jade_tassel"),
      borderId: pickValid(r.borderId, FAN_ENUMS.border, "gold_trim"),
      title: String(r.title || "月魄流云 · 清风雅扇").trim().slice(0, 18) || "月魄流云 · 清风雅扇",
      to: String(r.to || "致：清风知音").trim().slice(0, 18) || "致：清风知音",
      msg: String(r.msg || "裁作合欢扇，团团似明月。愿携一缕星河清风，长伴君侧。").trim().slice(0, 88),
      signatureSvg: sanitizeSketchSvg(r.signatureSvg || "", 236, 52),
      introNote: String(r.introNote || "这把雅扇，我为你细选了扇骨与蝉翼冰绡，一步步看我制成罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "雅扇已成，轻摇生风，愿它替我拂去尘暑、常伴左右。").trim().slice(0, 220),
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 清风月魄」与「" + ctx.userPersona.name + "」一同亲手制作中国传统雅扇。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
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

  async function callFanLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
      "「" + ctx.userPersona.name + "」刚刚亲手制作了一把传统雅扇送你品鉴。\n" +
      "【雅扇工艺快照】\n" + String((payload && payload.summaryText) || "一把清雅传统折扇") + "\n\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      '{\n' +
      '  "reactionTag": "2~4字神态/心境标签，如清风徐来、爱不释手、眉眼含笑",\n' +
      '  "comment": "结合具体扇型、扇骨材质、月光配色、丹青纹样、扇铭与流苏给出走心品评（55~115字）",\n' +
      '  "dialogue": "直接第一人称对「' + ctx.userPersona.name + '」说的一句话（20~55字）"\n' +
      '}';
    var raw = await callFanLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw);
    if (parsed && (parsed.comment || parsed.dialogue)) {
      return {
        charName: ctx.charObj.name,
        reactionTag: String(parsed.reactionTag || "细细赏扇").trim().slice(0, 10),
        comment: String(parsed.comment || "").trim().slice(0, 200),
        dialogue: String(parsed.dialogue || "").trim().slice(0, 140)
      };
    }
    var plain = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    return {
      charName: ctx.charObj.name,
      reactionTag: "清风徐来",
      comment: plain || "此扇清透雅致，执于掌中颇合我意。",
      dialogue: ""
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(5, Number(payload && payload.relayStep) || 0));
    var stepTitles = [
      "第1步·择扇型（返回 fanTypeId, sceneIdx 0~2）",
      "第2步·制骨架（返回 ribMaterial, ribCount 10~26, contourShape）",
      "第3步·染扇面（返回 paletteId, surfaceMaterial）",
      "第4步·绘丹青（返回 stamps 2~4枚数组, inscribedText 2~6字扇铭）",
      "第5步·缀流苏（返回 tasselId, borderId）",
      "第6步·展扇匣（返回 title, to, msg, signatureSvg, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + FAN_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一笔·我一笔」传统制扇接力共创。\n" +
      "当前雅扇进度：\n" + String((payload && payload.summaryText) || "刚起手择扇") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60字鲜活人设台词）与 `choiceText`（10~26字工艺选配摘要），以及本步骤对应字段。";

    var raw = await callFanLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = {
      relayStep: stepIndex,
      charName: ctx.charObj.name,
      line: String(parsed.line || "这一笔便交给我来落墨。").trim().slice(0, 120),
      choiceText: String(parsed.choiceText || "").trim().slice(0, 40)
    };

    if (stepIndex === 0) {
      decision.fanTypeId = pickValid(parsed.fanTypeId, FAN_ENUMS.fanType, "folding");
      var sIdx = Math.round(Number(parsed.sceneIdx) || 0);
      decision.sceneIdx = (isFinite(sIdx) && sIdx >= 0 && sIdx <= 2) ? sIdx : 0;
    } else if (stepIndex === 1) {
      decision.ribMaterial = pickValid(parsed.ribMaterial, FAN_ENUMS.ribMaterial, "jade_bamboo");
      var rc = Math.round(Number(parsed.ribCount) || 16);
      decision.ribCount = (isFinite(rc) && rc >= 10 && rc <= 26) ? rc : 16;
      decision.contourShape = pickValid(parsed.contourShape, FAN_ENUMS.contourShape, "plum");
    } else if (stepIndex === 2) {
      decision.paletteId = pickValid(parsed.paletteId, FAN_ENUMS.palette, "moon_pastel");
      decision.surfaceMaterial = pickValid(parsed.surfaceMaterial, FAN_ENUMS.surfaceMaterial, "organdy");
    } else if (stepIndex === 3) {
      decision.stamps = sanitizeStamps(parsed.stamps);
      decision.inscribedText = String(parsed.inscribedText || "清风明月").trim().slice(0, 6) || "清风明月";
    } else if (stepIndex === 4) {
      decision.tasselId = pickValid(parsed.tasselId, FAN_ENUMS.tassel, "jade_tassel");
      decision.borderId = pickValid(parsed.borderId, FAN_ENUMS.border, "gold_trim");
    } else {
      decision.title = String(parsed.title || "月魄流云 · 同心雅扇").trim().slice(0, 18) || "月魄流云 · 同心雅扇";
      decision.to = String(parsed.to || ("致：" + ctx.userPersona.name)).trim().slice(0, 18);
      decision.msg = String(parsed.msg || "愿携一缕清风月魄，长伴君侧。").trim().slice(0, 88);
      decision.signatureSvg = sanitizeSketchSvg(parsed.signatureSvg || "", 236, 52);
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + FAN_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并制作一把专属传统雅扇" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "fanTypeId": "合法14扇型ID",\n' +
      '  "sceneIdx": 0,\n' +
      '  "ribMaterial": "合法扇骨材质ID",\n' +
      '  "ribCount": 16,\n' +
      '  "contourShape": "合法团扇轮廓ID",\n' +
      '  "paletteId": "合法9组月光色卡ID",\n' +
      '  "surfaceMaterial": "organdy|silk|xuan|weave",\n' +
      '  "stamps": [{"stampId":"合法纹样ID","x":-45,"y":-40,"scale":0.95,"rot":-0.08,"color":"#5D87D6"},{"stampId":"合法纹样ID","x":25,"y":10,"scale":1.0,"rot":0,"color":"#7B90D2"},{"stampId":"cinnabar_seal","x":95,"y":-20,"scale":0.7,"rot":0,"color":"#D66B8A"}],\n' +
      '  "inscribedText": "2~6字扇铭",\n' +
      '  "tasselId": "合法流苏ID",\n' +
      '  "borderId": "合法包边ID",\n' +
      '  "title": "雅致扇名",\n' +
      '  "to": "致：' + ctx.userPersona.name + '",\n' +
      '  "msg": "赠扇题笺寄语（20~65字）",\n' +
      '  "signatureSvg": "极简透明底手绘落款/印记 <svg viewBox=\'0 0 236 52\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "stepLines": ["第1步择扇型台词", "第2步制骨架台词", "第3步染扇面台词", "第4步绘丹青台词", "第5步缀流苏台词", "第6步展扇匣台词"],\n' +
      '  "finalComment": "成品递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeFanPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一把你亲手制作的传统雅扇《" + String((payload && payload.name) || "雅扇") + "》。\n" +
      "对方赏玩轻摇后对你说：「" + String((payload && payload.feedback) || "我很喜欢") + "」\n" +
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

  var HISTORY_DB_NAME = "milvus_han_workshop_fan_idb";
  var HISTORY_STORE = "fans";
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
          g.fillStyle = "#F5F9FF";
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

  async function saveFanHistoryRecord(payload) {
    var db = await openHistoryDB();
    var thumb = await compressDataUrl((payload && (payload.posterDataUrl || payload.dataUrl)) || "", 620, 0.80);
    var rec = {
      id: (payload && payload.id) || ("fan_" + Date.now() + "_" + Math.floor(Math.random() * 1000)),
      title: String((payload && (payload.title || payload.name)) || "清风月魄雅扇").slice(0, 26),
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

  async function listFanHistoryRecords() {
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

  async function deleteFanHistoryRecord(id) {
    if (!id) return { ok: false };
    var db = await openHistoryDB();
    return new Promise(function (resolve) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).delete(id);
      tx.oncomplete = function () { resolve({ ok: true }); };
      tx.onerror = function () { resolve({ ok: false }); };
    });
  }

  async function saveFanToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到随身行囊存储引擎" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 520, 0.80);
    var item = {
      id: "han_fan_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: String((payload && (payload.name || payload.title)) || "清风月魄雅扇").slice(0, 26),
      category: "东汉工坊",
      desc: String((payload && (payload.desc || payload.summaryText)) || "东汉工坊·清风月魄手作传统雅扇").slice(0, 220),
      icon: "fan",
      image: thumb,
      from: "东汉工坊 · 清风月魄",
      createdAt: Date.now()
    };
    try {
      await bp.addItems([item]);
      return { ok: true, message: "已将《" + item.name + "》收入随身行囊" };
    } catch (e) {
      return { ok: false, message: "收入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendFanToChat(payload) {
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
    var itemName = String((payload && (payload.name || payload.title)) || "清风月魄雅扇").slice(0, 26);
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
      return { ok: true, message: "已将雅扇纪念图发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function FanWorkshopHostModal(props) {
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
        type: "WORKSHOP_FAN_HOST_SYNC",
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

        if (data.type === "WORKSHOP_FAN_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_FAN_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_FAN_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_FAN_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_FAN_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_FAN_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_FAN_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_FAN_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_FAN_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_FAN_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_FAN_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_FAN_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_FAN_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_FAN_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_FAN_SAVE_BACKPACK") {
          var bpRes = await saveFanToBackpack(p);
          win.postMessage({ type: "WORKSHOP_FAN_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_FAN_SEND_CHAT") {
          var chRes = await sendFanToChat(p);
          win.postMessage({ type: "WORKSHOP_FAN_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_FAN_SAVE_HISTORY") {
          var shRes = await saveFanHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_FAN_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_FAN_LIST_HISTORY") {
          var lhRes = await listFanHistoryRecords();
          win.postMessage({ type: "WORKSHOP_FAN_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_FAN_DELETE_HISTORY") {
          var dhRes = await deleteFanHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_FAN_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
          background: "#F5F9FF",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./扇子工坊.html",
        title: "东汉工坊 · 清风月魄",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#F5F9FF"
        }
      })
    );
  }

  // 热插拔入驻东汉工坊（动态追加 "fan" 工位，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("fan", {
      title: "清风月魄",
      subtitle: "传统扇艺 · 共创",
      icon: "fan",
      badge: "AI 共创",
      accent: "#5D87D6",
      component: FanWorkshopHostModal
    });
  }

  global.HanWorkshopFanBridge = {
    version: "1.0.0",
    FAN_ENUMS: FAN_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeFanPlan: sanitizeFanPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveFanToBackpack: saveFanToBackpack,
    sendFanToChat: sendFanToChat,
    saveFanHistoryRecord: saveFanHistoryRecord,
    listFanHistoryRecords: listFanHistoryRecords,
    deleteFanHistoryRecord: deleteFanHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

