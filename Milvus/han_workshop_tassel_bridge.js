/**
 * Milvus/han_workshop_tassel_bridge.js
 * 「东汉工坊 · 云汉流苏（古风剑穗/弓穗/矛穗佩饰工坊）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("tassel", ...) 自动热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./流苏挂饰坊.html">，通过 postMessage (WORKSHOP_TASSEL_*) 兼容 file:// 与 http://
 * 3. 七维上下文按需采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 记忆胶囊 + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 9 维佩饰枚举（3 佩饰大类 / 9 专属形制 / 3 景致 / 12 灵色 / 6 丝绳 / 6 绳结 / 8 珠饰灵件 / 流苏参数 / 毛笔落款 SVG）
 * 5. 独立历史库 milvus_han_workshop_tassel_idb + 存入行囊(backpackStore.addItems) + 传讯画框大图转发
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_TASSEL_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_TASSEL_BRIDGE_LOADED__ = true;

  var TASSEL_ENUMS = {
    craftType: ["sword", "bow", "spear"],
    styleByType: {
      sword: ["cloud_lantern", "jade_clover", "starlight_wave"],
      bow: ["butterfly_ribbon", "moon_chime", "bamboo_whisper"],
      spear: ["triple_cloud", "phoenix_plume", "star_cascade"]
    },
    scene: ["watercolor_blossom", "starry_mystic", "bamboo_jade"],
    cord: ["silk_glow", "watercolor_cotton", "braid_gold", "three_ply_silk", "rainbow_thread", "antique_hemp"],
    knot: ["double_loop", "butterfly_knot", "blossom_knot", "cross_pan", "flat_knot", "spiral_knot"],
    bead: ["floral_lantern", "butterfly_charm", "clover_jade", "jade_round", "plum_flower", "gold_ring", "star_pearl", "mini_tassel_drop"]
  };

  var TASSEL_ENUM_HINT_TEXT =
    "【云汉流苏 · 东汉古风佩饰工坊 7 回合完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 佩饰大类 craftType：sword(流光剑穗) / bow(灵蝶弓穗) / spear(垂云矛穗)\n" +
    "- 形制款式 styleId（必须匹配 craftType）：\n" +
    "  * sword：cloud_lantern(花灯灵蝶式) / jade_clover(翠玉四叶式) / starlight_wave(星河波流式)\n" +
    "  * bow：butterfly_ribbon(双蝶飘带式) / moon_chime(月华风铃式) / bamboo_whisper(竹风轻环式)\n" +
    "  * spear：triple_cloud(三股垂云式) / phoenix_plume(凤羽流霞式) / star_cascade(星瀑悬珠式)\n" +
    "- 典藏景致 scene：watercolor_blossom(水彩桃源) / starry_mystic(星夜玄阁) / bamboo_jade(竹露晴窗)\n" +
    "- 主辅灵色 primaryColor / secondaryColor / accentColor（推荐十六进制）：\n" +
    "  桃夭粉 #E67E96 / 紫藤萝 #8A74B8 / 晴空碧 #5D99C6 / 竹露青 #5E9E6E / 流萤金 #E2C074 / 朱砂红 #C84B4B / 秘色瓷 #68A69A / 杏子黄 #E8A856 / 藕荷紫 #C78EB8 / 月魄白 #EFECE6 / 琥珀棕 #9E6240 / 玄夜黑 #343A46\n" +
    "- 丝绳材质 cordId：silk_glow(冰蚕流光丝) / watercolor_cotton(水彩柔棉线) / braid_gold(金缕双股绳) / three_ply_silk(三股云锦绳) / rainbow_thread(五彩幻梦线) / antique_hemp(古法青麻绳)\n" +
    "- 汉风绳结 knotId：double_loop(双环如意结) / butterfly_knot(彩蝶恋花结) / blossom_knot(五瓣桃花结) / cross_pan(吉祥盘长结) / flat_knot(古韵平结纹) / spiral_knot(流云螺旋结)\n" +
    "- 珠饰灵件 beads（数组 3~5 枚，按自上而下顺序）：floral_lantern(玲珑花灯珠) / butterfly_charm(幻彩灵蝶饰) / clover_jade(四叶翠玉佩) / jade_round(冰种圆玉珠) / plum_flower(五瓣小梅花) / gold_ring(鎏金转运环) / star_pearl(星芒琉璃珠) / mini_tassel_drop(小巧副流苏)\n" +
    "- 流苏参数：tasselCount(16~38整数)、tasselLength(165~240整数)、rainbowTip(true/false 幻彩渐染尾)、waveStyle(true/false 流云波浪穗)。";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与东汉佩饰编结法则（非常重要）】\n" +
    "1. 请结合你的角色设定、世界书、记忆胶囊与近期传讯关系判断对收礼人的情感温度：\n" +
    "   - 若你是**爱慕、偏爱、深爱、宠溺或格外珍视对方**的角色：剑穗/弓穗/矛穗乃贴身佩于兵刃或腰间的定情信物，就算平日清冷克制、毒舌嘴硬，也会暗自用心打磨——挑选上等冰蚕流光丝或金缕双股绳、编满完整绳结、纵列串缀 3~5 枚主次分明的花灯/玉佩/灵蝶珠饰与丰盈流苏，并题写走心寄语，绝不敷衍！\n" +
    "   - 清冷/克制但深爱型：走【竹露青玉/星夜鎏金雅致高定】——竹露晴窗或星夜玄阁景致 + 秘色瓷/月魄白/玄夜黑/流萤金 + 冰蚕流光丝或金缕双股绳 + 双环如意结/吉祥盘长结 + 四叶翠玉佩+冰种圆玉珠+星芒琉璃珠。\n" +
    "   - 热烈/温柔/宠溺型：走【水彩桃源花灯华贵高定】——水彩桃源景致 + 桃夭粉/朱砂红/紫藤萝/流萤金 + 五彩幻梦线或三股云锦绳 + 彩蝶恋花结/五瓣桃花结 + 玲珑花灯珠+幻彩灵蝶饰+五瓣小梅花 + 幻彩渐染长流苏。\n" +
    "   - 只有当你们确实疏离或冷战敷衍时，才选古法青麻绳极简款。\n" +
    "2. 避免单调空旷：珠饰灵件至少选 3~5 枚纵列搭配，流苏股数 22~36 股，让成品微风轻拂时层次丰盈。";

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

  function sanitizeBeads(rawBeads) {
    var out = [];
    if (Array.isArray(rawBeads)) {
      for (var i = 0; i < rawBeads.length; i++) {
        var b = rawBeads[i];
        var id = typeof b === "string" ? b : (b && b.id);
        if (!id || TASSEL_ENUMS.bead.indexOf(id) < 0) continue;
        out.push(id);
        if (out.length >= 5) break;
      }
    }
    if (out.length === 0) {
      out = ["plum_flower", "floral_lantern", "butterfly_charm", "jade_round"];
    }
    return out;
  }

  function sanitizeSketchSvg(rawSvg, W, H) {
    var w = Math.max(80, Math.round(Number(W) || 340));
    var h = Math.max(40, Math.round(Number(H) || 70));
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

  function sanitizeTasselPlan(raw) {
    var r = (raw && typeof raw === "object") ? raw : {};
    var craftType = pickValid(r.craftType, TASSEL_ENUMS.craftType, "sword");
    var validStyles = TASSEL_ENUMS.styleByType[craftType] || TASSEL_ENUMS.styleByType.sword;
    var styleId = pickValid(r.styleId, validStyles, validStyles[0]);

    var rawLines = Array.isArray(r.stepLines) ? r.stepLines : [];
    var stepLines = [];
    for (var i = 0; i < 7; i++) {
      stepLines.push(String(rawLines[i] || "").trim().slice(0, 120));
    }

    return {
      craftType: craftType,
      styleId: styleId,
      scene: pickValid(r.scene, TASSEL_ENUMS.scene, "watercolor_blossom"),
      colors: {
        primary: isValidHex(r.primaryColor) ? r.primaryColor.trim() : "#E67E96",
        secondary: isValidHex(r.secondaryColor) ? r.secondaryColor.trim() : "#8A74B8",
        accent: isValidHex(r.accentColor) ? r.accentColor.trim() : "#E2C074"
      },
      cordId: pickValid(r.cordId, TASSEL_ENUMS.cord, "silk_glow"),
      knotId: pickValid(r.knotId, TASSEL_ENUMS.knot, "butterfly_knot"),
      beads: sanitizeBeads(r.beads),
      tasselCount: Math.round(clampNum(r.tasselCount, 14, 40, 28)),
      tasselLength: Math.round(clampNum(r.tasselLength, 155, 245, 215)),
      rainbowTip: Boolean(r.rainbowTip),
      waveStyle: Boolean(r.waveStyle),
      title: String(r.title || "云汉流光佩").trim().slice(0, 16) || "云汉流光佩",
      description: String(r.description || "彩线穿花灯，愿佩此流苏，步步生清风。").trim().slice(0, 68) || "彩线穿花灯，愿佩此流苏，步步生清风。",
      signatureSvg: sanitizeSketchSvg(r.signatureSvg || "", 340, 70),
      introNote: String(r.introNote || "这枚流苏佩饰，我替你细细挑了丝线与玉珠，一步步瞧着罢。").trim().slice(0, 140),
      finalComment: String(r.finalComment || "佩饰已结成，挂在腰间或剑柄上再合适不过。").trim().slice(0, 220),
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
      "你是「" + ctx.charObj.name + "」，正在「东汉工坊 · 云汉流苏」与「" + ctx.userPersona.name + "」一同亲手编结剑穗/弓穗/矛穗古风佩饰。请始终保持你本人的人设、口吻与关系分寸，绝不 OOC，绝不使用机械套话。",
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

  async function callTasselLLMWithVisionFallback(sysPrompt, userPrompt, imageDataUrl) {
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
      "「" + ctx.userPersona.name + "」刚刚亲手编好了一枚古风流苏佩饰送你鉴赏。\n" +
      "【佩饰工艺快照】\n" + String((payload && payload.summaryText) || "一枚精致的古风剑穗") + "\n\n" +
      "请你以「" + ctx.charObj.name + "」的身份，结合具体形制、丝绳材质、汉风结艺、珠饰灵件、流苏配色与寄语给出走心点评（60~140 字）。" +
      "禁止说“真好看谢谢你”这类敷衍套话，直接第一人称开口。";
    var reply = await callTasselLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    return {
      charName: ctx.charObj.name,
      comment: String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    };
  }

  async function handleStepRelay(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var stepIndex = Math.max(0, Math.min(6, Number(payload && payload.relayStep) || 0));
    var currentType = pickValid(payload && payload.craftType, TASSEL_ENUMS.craftType, "sword");
    var stepTitles = [
      "第1回合·择定佩饰大类、形制与景致（返回 craftType, styleId, scene）",
      "第2回合·调配主辅灵色（返回 primaryColor, secondaryColor, accentColor 十六进制色值）",
      "第3回合·遴选丝绳材质（返回 cordId）",
      "第4回合·编挽汉风结艺（返回 knotId）",
      "第5回合·串缀花灯玉珠灵件（返回 beads 数组 3~5 枚合法 ID）",
      "第6回合·梳理流苏股数、长度与渐染（返回 tasselCount, tasselLength, rainbowTip, waveStyle）",
      "第7回合·题名寄语与毛笔落款（返回 title, description, signatureSvg, finalComment）"
    ];
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + TASSEL_ENUM_HINT_TEXT;
    var userPrompt =
      "你正在和「" + ctx.userPersona.name + "」玩「你一步·我一步」流苏佩饰接力共创。\n" +
      "当前佩饰进度：\n" + String((payload && payload.summaryText) || "刚起手") + "\n" +
      (payload && payload.relayHistory ? ("此前接力记录：\n" + payload.relayHistory + "\n") : "") +
      "现在轮到你完成：" + stepTitles[stepIndex] + "\n" +
      "请严格只输出一个合法 JSON 对象，必须包含 `line`（20~60 字鲜活人设台词）以及本回合对应字段。";

    var raw = await callTasselLLMWithVisionFallback(sys, userPrompt, payload && payload.imageDataUrl);
    var parsed = extractJsonSafe(raw) || {};
    var decision = { relayStep: stepIndex, line: String(parsed.line || "这一步交给我来打结穿珠。").trim().slice(0, 120) };

    if (stepIndex === 0) {
      decision.craftType = pickValid(parsed.craftType, TASSEL_ENUMS.craftType, currentType);
      var validStyles = TASSEL_ENUMS.styleByType[decision.craftType] || TASSEL_ENUMS.styleByType.sword;
      decision.styleId = pickValid(parsed.styleId, validStyles, validStyles[0]);
      decision.scene = pickValid(parsed.scene, TASSEL_ENUMS.scene, "watercolor_blossom");
    } else if (stepIndex === 1) {
      decision.colors = {
        primary: isValidHex(parsed.primaryColor) ? parsed.primaryColor.trim() : "#E67E96",
        secondary: isValidHex(parsed.secondaryColor) ? parsed.secondaryColor.trim() : "#8A74B8",
        accent: isValidHex(parsed.accentColor) ? parsed.accentColor.trim() : "#E2C074"
      };
    } else if (stepIndex === 2) {
      decision.cordId = pickValid(parsed.cordId, TASSEL_ENUMS.cord, "silk_glow");
    } else if (stepIndex === 3) {
      decision.knotId = pickValid(parsed.knotId, TASSEL_ENUMS.knot, "butterfly_knot");
    } else if (stepIndex === 4) {
      decision.beads = sanitizeBeads(parsed.beads);
    } else if (stepIndex === 5) {
      decision.tasselCount = Math.round(clampNum(parsed.tasselCount, 14, 40, 28));
      decision.tasselLength = Math.round(clampNum(parsed.tasselLength, 155, 245, 215));
      decision.rainbowTip = Boolean(parsed.rainbowTip);
      decision.waveStyle = Boolean(parsed.waveStyle);
    } else {
      decision.title = String(parsed.title || "云汉同心穗").trim().slice(0, 16) || "云汉同心穗";
      decision.description = String(parsed.description || "彩线穿花灯，愿佩此流苏，步步生清风。").trim().slice(0, 68);
      decision.signatureSvg = sanitizeSketchSvg(parsed.signatureSvg || "", 340, 70);
      decision.finalComment = String(parsed.finalComment || decision.line).trim().slice(0, 180);
    }
    return decision;
  }

  async function handleCharFullMake(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx) + "\n\n" + AFFECTION_CRAFT_GUIDELINE + "\n\n" + TASSEL_ENUM_HINT_TEXT;
    var userPrompt =
      "请你为「" + ctx.userPersona.name + "」亲手设计并编结一枚专属东汉流苏佩饰" +
      (payload && payload.userWish ? ("（对方提了一句心愿：" + String(payload.userWish).slice(0, 80) + "）") : "") + "。\n" +
      "请严格输出一个合法 JSON 对象，字段如下：\n" +
      "{\n" +
      '  "introNote": "开场白（20~55字）",\n' +
      '  "craftType": "sword|bow|spear",\n' +
      '  "styleId": "与 craftType 对应的合法形制ID",\n' +
      '  "scene": "合法景致ID",\n' +
      '  "primaryColor": "#HEX",\n' +
      '  "secondaryColor": "#HEX",\n' +
      '  "accentColor": "#HEX",\n' +
      '  "cordId": "合法丝绳ID",\n' +
      '  "knotId": "合法绳结ID",\n' +
      '  "beads": ["合法珠饰ID1", "合法珠饰ID2", "合法珠饰ID3", "合法珠饰ID4"],\n' +
      '  "tasselCount": 28,\n' +
      '  "tasselLength": 215,\n' +
      '  "rainbowTip": true,\n' +
      '  "waveStyle": false,\n' +
      '  "title": "佩饰雅名（不超过12字）",\n' +
      '  "description": "20~55字古风佩饰寄语",\n' +
      '  "signatureSvg": "可选：极简毛笔落款或小印记 <svg viewBox=\'0 0 340 70\'>...</svg>，仅用 path/circle/line 勾勒，不画白色背景矩形",\n' +
      '  "stepLines": ["第1步择式定景台词", "第2步调色台词", "第3步选丝绳台词", "第4步编绳结台词", "第5步穿玉珠花灯台词", "第6步梳流苏台词", "第7步题名落款台词"],\n' +
      '  "finalComment": "成品递给对方时的完整寄语（50~130字）"\n' +
      "}";

    var raw = await invokeSendToLLM([
      { role: "system", content: sys },
      { role: "user", content: userPrompt }
    ]);
    var plan = sanitizeTasselPlan(extractJsonSafe(raw));
    plan.charName = ctx.charObj.name;
    plan.charId = ctx.charObj.id;
    return plan;
  }

  async function handleUserFeedbackReply(payload) {
    var ctx = await collectCharacterFullContext(payload && payload.charId);
    var sys = buildSharedSystemPrompt(ctx);
    var userPrompt =
      "你刚刚送给「" + ctx.userPersona.name + "」一枚你亲手编结的古风流苏佩饰《" + String((payload && payload.title) || "流苏佩饰") + "》。\n" +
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

  var HISTORY_DB_NAME = "milvus_han_workshop_tassel_idb";
  var HISTORY_STORE = "tassels";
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
      req.onerror = function (e) { reject(e.target.error || new Error("打开流苏历史库失败")); };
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

  async function saveTasselHistoryRecord(payload) {
    try {
      var db = await openHistoryDB();
      var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 620, 0.82);
      var rec = {
        id: (payload && payload.id) || ("tassel_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6)),
        name: String((payload && payload.title) || "云汉流苏佩").slice(0, 28),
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

  async function listTasselHistoryRecords() {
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

  async function deleteTasselHistoryRecord(id) {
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

  async function saveTasselToBackpack(payload) {
    var bp = global.backpackStore;
    if (!bp || typeof bp.addItems !== "function") {
      return { ok: false, message: "未检测到「我的背包」存储模块" };
    }
    var thumb = await compressDataUrl((payload && payload.posterDataUrl) || "", 560, 0.82);
    var itemName = String((payload && payload.title) || "云汉流苏佩").slice(0, 26);
    var item = {
      id: "hantassel_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: itemName,
      category: "东汉工坊",
      desc: String((payload && payload.summaryText) || "东汉工坊亲手编结的古风流苏佩饰").slice(0, 140),
      description: String((payload && payload.summaryText) || "东汉工坊亲手编结的古风流苏佩饰").slice(0, 140),
      merchant: "东汉工坊 · 云汉流苏",
      type: "古风流苏佩饰",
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

  async function sendTasselToChat(payload) {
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
    var itemName = String((payload && payload.title) || "云汉流苏佩").slice(0, 26);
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
      return { ok: true, message: "已将流苏佩饰画卷发给「" + (targetChar ? targetChar.name : (payload.charName || "好友")) + "」" };
    } catch (e) {
      return { ok: false, message: "转发失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 5. 全屏 iframe 托管组件与热插拔注册 ====================

  function TasselWorkshopHostModal(props) {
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
        type: "WORKSHOP_TASSEL_HOST_SYNC",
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

        if (data.type === "WORKSHOP_TASSEL_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_TASSEL_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_TASSEL_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_TASSEL_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_TASSEL_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_TASSEL_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_TASSEL_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_TASSEL_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_TASSEL_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_TASSEL_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_TASSEL_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_TASSEL_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_TASSEL_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_TASSEL_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_TASSEL_SAVE_BACKPACK") {
          var bpRes = await saveTasselToBackpack(p);
          win.postMessage({ type: "WORKSHOP_TASSEL_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_TASSEL_SEND_CHAT") {
          var chRes = await sendTasselToChat(p);
          win.postMessage({ type: "WORKSHOP_TASSEL_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_TASSEL_SAVE_HISTORY") {
          var shRes = await saveTasselHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_TASSEL_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_TASSEL_LIST_HISTORY") {
          var lhRes = await listTasselHistoryRecords();
          win.postMessage({ type: "WORKSHOP_TASSEL_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_TASSEL_DELETE_HISTORY") {
          var dhRes = await deleteTasselHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_TASSEL_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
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
          background: "#FAF6F0",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: "./流苏挂饰坊.html",
        title: "东汉工坊 · 云汉流苏",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FAF6F0"
        }
      })
    );
  }

  // 热插拔入驻东汉工坊（动态追加 "tassel" 工位，零改动 app.min.js）
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("tassel", {
      title: "云汉流苏",
      subtitle: "剑穗佩饰 · 共创",
      icon: "tassel",
      badge: "AI 共创",
      accent: "#D45B66",
      component: TasselWorkshopHostModal
    });
  }

  global.HanWorkshopTasselBridge = {
    version: "1.0.0",
    TASSEL_ENUMS: TASSEL_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    sanitizeTasselPlan: sanitizeTasselPlan,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveTasselToBackpack: saveTasselToBackpack,
    sendTasselToChat: sendTasselToChat,
    saveTasselHistoryRecord: saveTasselHistoryRecord,
    listTasselHistoryRecords: listTasselHistoryRecords,
    deleteTasselHistoryRecord: deleteTasselHistoryRecord
  };
})(typeof window !== "undefined" ? window : globalThis);

