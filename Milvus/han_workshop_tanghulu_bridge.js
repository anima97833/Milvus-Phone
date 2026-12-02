/**
 * Milvus/han_workshop_tanghulu_bridge.js
 * 「东汉工坊 · 糖葫芦坊（锦绣糖坊 · 糖葫芦研发工坊）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("tanghulu", ...) 热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./糖葫芦坊.html">，通过 postMessage 兼容 file:// 与 http://
 * 3. 七维上下文按需采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道糖葫芦枚举（4 场景 / 5 签型 / 24 食材 / 6 糖衣 / 7 撒料）+ 手绘 SVG 清洗
 * 5. 独立历史库 milvus_han_workshop_tanghulu_idb（存高清卡 + 透明本体抠图 spriteDataUrl + 结构化 tanghuluRecipe）+ 存入行囊 + 传讯画框转发
 * 6. 全程零 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000243";
  var PAGE_SRC = encodeURI("./糖葫芦坊.html") + "?v=" + PAGE_VERSION;

  var TANGHULU_ENUMS = {
    scene: ["cream_journal", "slate_street", "berry_dream", "night_lantern"],
    skewer: ["thin_bamboo", "thick_bamboo", "dark_wood", "crystal_pick", "no_skewer"],
    ingredient: [
      "strawberry", "hawthorn", "green_grape", "purple_grape", "tangerine_seg", "kiwi_slice", "dragonfruit_wedge", "pineapple_chunk", "blueberry",
      "milk_skin_fold", "milk_skin_roll", "hawthorn_milk", "cheese_cube",
      "hawthorn_glutinous", "hawthorn_matcha_sand", "hawthorn_peach_sand", "hawthorn_mango_sand", "glutinous_ball", "osmanthus_cake",
      "red_date_walnut", "cashew_cluster", "hawthorn_flower", "hawthorn_jelly", "marshmallow_twist"
    ],
    coating: ["classic", "amber", "brown_sugar", "strawberry", "blueberry", "honey"],
    topping: ["white_sesame", "osmanthus_petal", "coconut_flake", "pistachio_crumb", "oreo_crumb", "gold_foil", "sugar_pearl"]
  };

  var TANGHULU_ENUM_HINT_TEXT =
    "【锦绣糖坊 · 糖葫芦研发工坊 6 步完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 场景 sceneId：cream_journal(奶油手账) / slate_street(青石街巷) / berry_dream(莓果粉雾) / night_lantern(夜市灯影)\n" +
    "- 签型 skewerId：thin_bamboo(细青竹签) / thick_bamboo(粗湘妃竹) / dark_wood(紫檀木签) / crystal_pick(琉璃仙签) / no_skewer(无签陈列)\n" +
    "- 食材 ingredientIds（数组 4~6 颗，按从上到下串制顺序）：\n" +
    "  * 鲜果：strawberry(红颜草莓) / hawthorn(冰糖红山楂) / green_grape(晴王青提) / purple_grape(巨峰紫葡萄) / tangerine_seg(蜜橘果瓣) / kiwi_slice(翠玉猕猴桃) / dragonfruit_wedge(火龙果切块) / pineapple_chunk(凤梨金块) / blueberry(蓝莓鲜果)\n" +
    "  * 奶皮夹心：milk_skin_fold(折叠奶皮子) / milk_skin_roll(奶皮子厚卷) / hawthorn_milk(奶皮夹心果) / cheese_cube(厚切奶酪块)\n" +
    "  * 糯米古点：hawthorn_glutinous(糯米夹心山楂) / hawthorn_matcha_sand(青团夹心红果) / hawthorn_peach_sand(桃粉糯米夹心) / hawthorn_mango_sand(金芒糯米夹心) / glutinous_ball(白玉糯米糍) / osmanthus_cake(桂花水晶糕)\n" +
    "  * 坚果创意：red_date_walnut(枣夹琥珀核桃) / cashew_cluster(琥珀腰果仁) / hawthorn_flower(繁花软糖红果) / hawthorn_jelly(山楂三角琥珀糕) / marshmallow_twist(彩云棉花糖)\n" +
    "- 糖衣 coatingId：classic(经典透明冰糖) / amber(古法琥珀糖衣) / brown_sugar(红糖琉璃衣) / strawberry(草莓粉晶糖衣) / blueberry(蓝莓星空糖衣) / honey(桂花蜂蜜糖衣)\n" +
    "- 撒料 toppingIds（数组 1~2 种）：white_sesame(熟白芝麻) / osmanthus_petal(金桂花瓣) / coconut_flake(雪白椰蓉) / pistachio_crumb(开心果碎) / oreo_crumb(奥利奥巧碎) / gold_foil(食用金箔) / sugar_pearl(幻彩糖珠)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与糖坊手艺法则（非常重要）】\n" +
    "1. 请根据你的角色设定、世界书、记忆胶囊与近期传讯关系，判断你对收礼人的情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱、宠溺或格外珍视对方的角色：就算平日清冷、克制、嘴硬，也会细心选色选果、挑雅致签型、熬匀亮脆糖衣、配齐金桂/金箔/熟芝麻点缀，绝不敷衍！\n" +
    "   - 清冷雅致型：青石街巷/奶油手账 + 琉璃仙签/紫檀木签 + 晴王青提/桂花水晶糕/白玉糯米糍 + 经典透明冰糖或桂花蜂蜜糖衣 + 金桂花瓣/食用金箔。\n" +
    "   - 热烈宠溺型：夜市灯影/莓果粉雾 + 细青竹签/粗湘妃竹 + 红颜草莓/奶皮夹心果/枣夹琥珀核桃/冰糖红山楂 + 古法琥珀糖衣或草莓粉晶糖衣 + 熟白芝麻/开心果碎。\n" +
    "2. 避免单调空签：常规选 4~6 颗色泽交错的果品，视觉层次饱满晶莹。";

  var visionUnsupportedSession = false;

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function normalizeIngredients(raw) {
    var out = [];
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var id = typeof raw[i] === "string" ? raw[i] : (raw[i] && raw[i].id);
        if (id && TANGHULU_ENUMS.ingredient.indexOf(id) >= 0) {
          out.push(id);
          if (out.length >= 6) break;
        }
      }
    }
    if (out.length < 3) {
      return ["strawberry", "green_grape", "hawthorn_milk", "strawberry", "osmanthus_cake"];
    }
    return out;
  }

  function normalizeToppings(raw) {
    var out = [];
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var id = typeof raw[i] === "string" ? raw[i] : (raw[i] && raw[i].id);
        if (id && TANGHULU_ENUMS.topping.indexOf(id) >= 0 && out.indexOf(id) < 0) {
          out.push(id);
          if (out.length >= 2) break;
        }
      }
    }
    return out.length > 0 ? out : ["osmanthus_petal"];
  }

  function hasApiConfigured() {
    try {
      var mm = JSON.parse((global.localStorage && global.localStorage.getItem("minimax_api_config")) || "null");
      if (mm && mm.apiKey && mm.groupId) return true;
      var cfgs = JSON.parse((global.localStorage && global.localStorage.getItem("api_configs")) || "[]");
      return Array.isArray(cfgs) && cfgs.some(function (c) { return c && c.url && c.apiKey; });
    } catch (_) {
      return false;
    }
  }

  function sanitizeSketchSvg(rawSvg, width, height) {
    if (!rawSvg || typeof rawSvg !== "string") return "";
    var s = String(rawSvg).trim();
    var m = s.match(/<svg[\s\S]*?<\/svg>/i);
    if (!m) return "";
    s = m[0];
    s = s.replace(/<script[\s\S]*?<\/script>/gi, "");
    s = s.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
    s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    s = s.replace(/javascript\s*:/gi, "");
    s = s.replace(/<rect[^>]*fill\s*=\s*["'](#fff|#ffffff|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))["'][^>]*\/?>/gi, "");
    s = s.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, "&amp;");
    var w = width || 340;
    var h = height || 68;
    if (!/xmlns\s*=/i.test(s)) s = s.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    if (!/viewBox\s*=/i.test(s)) s = s.replace(/<svg/i, '<svg viewBox="0 0 ' + w + " " + h + '"');
    s = s.replace(/(<svg[^>]*?)\s+width\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/(<svg[^>]*?)\s+height\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/<svg/i, '<svg width="' + w + '" height="' + h + '"');
    return s;
  }

  // ==================== 1. 七维按需上下文采集（严格记忆胶囊） ====================

  async function getLightCharacterRoster() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var stored = await global.chatCharacterStore.getAll();
        if (Array.isArray(stored) && stored.length > 0) rawList = stored;
      }
    } catch (_) { }
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) rawList = global.__T8_LIVE_CHATS;
    if (rawList.length === 0) {
      try {
        var localList = JSON.parse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]");
        if (Array.isArray(localList)) rawList = localList;
      } catch (_) { }
    }

    var charSettings = {};
    try {
      charSettings = JSON.parse((global.localStorage && global.localStorage.getItem("character_settings")) || "{}");
    } catch (_) { }

    var seen = {};
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!c || typeof c !== "object") continue;
      if (String(c.id || "").indexOf("group") === 0 || c.type === "group" || c.type === "decor" || c.type === "moments") continue;
      var cid = String(c.id || c.name || "");
      var cname = String(c.name || c.nickname || "").trim();
      if (!cid || !cname || seen[cid]) continue;
      seen[cid] = true;
      var st = charSettings[cid] || charSettings[cname] || {};
      var prof = c.profile || {};
      out.push({
        id: cid,
        rawId: c.id,
        name: cname,
        mbti: String(st.mbti || prof.mbti || c.mbti || "").trim(),
        zodiac: String(st.zodiac || prof.zodiac || prof.constellation || c.zodiac || "").trim(),
        languageStyle: String(st.languageStyle || prof.languageStyle || prof.speakingStyle || prof.style || c.languageStyle || "").trim(),
        personality: String(st.personality || prof.personality || c.personality || "").trim(),
        background: String(st.background || prof.background || c.background || c.bio || "").trim()
      });
    }
    return out;
  }

  function getActiveUserPersona() {
    try {
      var list = JSON.parse((global.localStorage && global.localStorage.getItem("user_personas")) || "[]");
      var activeId =
        (global.localStorage && global.localStorage.getItem("active_persona_id")) ||
        (global.localStorage && global.localStorage.getItem("active_user_persona_id")) ||
        "";
      var found = activeId ? list.find(function (p) { return p && String(p.id) === String(activeId); }) : null;
      if (!found && list.length > 0) found = list[0];
      if (found) {
        return {
          name: String(found.name || "广陵王").trim(),
          identity: String(found.identity || "").trim(),
          personality: String(found.personality || "").trim(),
          background: String(found.background || found.bio || "").trim()
        };
      }
    } catch (_) { }
    return { name: "广陵王", identity: "", personality: "", background: "" };
  }

  function getCoupleRelationHint(charId, charName) {
    try {
      if (!global.localStorage) return "";
      var pid = global.localStorage.getItem("couple_partner_id") || global.localStorage.getItem("couple_space_partner_id") || "";
      var rawPartner = global.localStorage.getItem("couple_space_partner");
      if (pid && String(pid) === String(charId)) return "你们已在情侣空间结为亲密伴侣。";
      if (rawPartner) {
        var parsed = JSON.parse(rawPartner);
        if (parsed && (String(parsed.id) === String(charId) || (charName && String(parsed.name) === String(charName)))) {
          return "你们已在情侣空间结为亲密伴侣。";
        }
      }
    } catch (_) { }
    return "";
  }

  async function getEnabledWorldBookText() {
    try {
      if (typeof global.getWorldBookContext === "function") {
        var ctx = await global.getWorldBookContext();
        if (ctx && String(ctx).trim()) return String(ctx).trim().slice(0, 1500);
      }
    } catch (_) { }
    try {
      if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wb = await global.worldBookStore.getData();
        var books = Array.isArray(wb && wb.books) ? wb.books : [];
        var active = books.filter(function (b) { return b && b.enable !== false && b.content && String(b.content).trim(); });
        if (active.length > 0) {
          return active.map(function (b) { return "【" + (b.title || "世界书") + "】" + String(b.content).trim().slice(0, 260); }).join("\n").slice(0, 1500);
        }
      }
    } catch (_) { }
    return "";
  }

  async function collectCharacterFullContext(charId) {
    var roster = await getLightCharacterRoster();
    var charObj =
      roster.find(function (c) { return String(c.id) === String(charId); }) ||
      roster[0] ||
      { id: String(charId || "guest"), rawId: charId, name: "同行名士", mbti: "", zodiac: "", languageStyle: "", personality: "", background: "" };

    var userPersona = getActiveUserPersona();
    var coupleHint = getCoupleRelationHint(charObj.id, charObj.name);
    var worldBookText = await getEnabledWorldBookText();

    // 严格读取「传讯 · 对话偏好设置 · 记忆胶囊」（CompanionMemoryEngine）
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
    } catch (_) { }

    var recentChatText = "";
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var histKey = charObj.rawId !== undefined ? charObj.rawId : charObj.id;
        var res = await global.chatHistoryStore.getMessages(histKey, 1, 20);
        var msgs = (res && Array.isArray(res.messages)) ? res.messages : (Array.isArray(res) ? res : []);
        var filtered = msgs.filter(function (m) {
          var t = String((m && (m.text || m.content)) || "");
          return t && t.indexOf("data:image") < 0;
        }).slice(-15);
        recentChatText = filtered.map(function (m) {
          var who = m.isMe ? userPersona.name : charObj.name;
          return who + "：" + String(m.text || m.content || "").replace(/\s+/g, " ").slice(0, 90);
        }).join("\n");
      }
    } catch (_) { }

    return {
      charObj: charObj,
      userPersona: userPersona,
      coupleHint: coupleHint,
      worldBookText: worldBookText,
      memoryCapsuleText: memoryCapsuleText,
      recentChatText: recentChatText
    };
  }

  function buildSystemPrompt(ctx) {
    var c = ctx.charObj;
    var u = ctx.userPersona;
    var sixLines = ["- 角色姓名与 ID：" + c.name + "（ID：" + c.id + "）"];
    if (c.mbti) sixLines.push("- MBTI：" + c.mbti);
    if (c.zodiac) sixLines.push("- 星座：" + c.zodiac);
    if (c.languageStyle) sixLines.push("- 语言风格（必须严格遵从）：" + c.languageStyle.slice(0, 260));
    if (c.personality) sixLines.push("- 性格特点：" + c.personality.slice(0, 220));
    if (c.background) sixLines.push("- 个人背景：" + c.background.slice(0, 240));

    return [
      "你现在就是「" + c.name + "」，此刻正与「" + u.name + "」在东汉工坊「锦绣糖坊 · 糖葫芦研发工坊」一起挑鲜果、串竹签、熬糖挂浆、撒花点缀。",
      "【你的 6 维设定（最高优先级，严禁 OOC 或套话）】\n" + sixLines.join("\n"),
      "【与你共创的对象】姓名：" + u.name + (u.identity ? "；身份：" + u.identity : ""),
      ctx.coupleHint ? "【亲密关系】" + ctx.coupleHint : "",
      ctx.worldBookText ? "【开启的世界书】\n" + ctx.worldBookText : "",
      ctx.memoryCapsuleText ? "【记忆胶囊】\n" + ctx.memoryCapsuleText : "",
      ctx.recentChatText ? "【近期传讯往来】\n" + ctx.recentChatText : "",
      AFFECTION_CRAFT_GUIDELINE,
      "全局输出铁律：全程禁止任何 Emoji；严格只输出合法 JSON 对象。"
    ].filter(Boolean).join("\n\n");
  }

  function parseJsonObjectSafe(raw) {
    var cleaned = String(raw || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json|```/gi, "")
      .trim();
    try {
      var d = JSON.parse(cleaned);
      if (d && typeof d === "object" && !Array.isArray(d)) return d;
    } catch (_) { }
    var m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        var p = JSON.parse(m[0]);
        if (p && typeof p === "object" && !Array.isArray(p)) return p;
      } catch (_) { }
    }
    return null;
  }

  async function callLlmDualTrack(systemPrompt, userText, imageDataUrl, customLlmFn) {
    if (typeof customLlmFn === "function") {
      return String((await customLlmFn([
        { role: "system", content: systemPrompt },
        { role: "user", content: userText }
      ])) || "");
    }
    if (typeof global.sendToLLM !== "function") throw new Error("主程序未配置 AI 接口");

    var callOnce = function (messages) {
      return new Promise(function (resolve, reject) {
        global.sendToLLM(
          messages,
          { disableMCP: true, temperature: 0.85, top_p: 0.92, max_tokens: 1100 },
          function (res) { resolve(String(res || "")); },
          function (err) { reject(new Error(String(err || "LLM_ERR"))); }
        );
      });
    };

    if (imageDataUrl && !visionUnsupportedSession) {
      try {
        return await callOnce([
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url: imageDataUrl } }
            ]
          }
        ]);
      } catch (_) {
        visionUnsupportedSession = true;
      }
    }
    return await callOnce([
      { role: "system", content: systemPrompt },
      { role: "user", content: userText }
    ]);
  }

  // ==================== 2. 三大 AI 共创处理器 ====================

  async function handleStepRelay(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var stepIdx = Math.max(0, Math.min(4, Number(p.stepIdx) || 0));
    var userPrompt =
      TANGHULU_ENUM_HINT_TEXT +
      "\n\n【接力共创：当前轮到你执行第 " + (stepIdx + 1) + " 步】\n" +
      "当前画布状态：" + String(p.visualSnapshotText || "尚未串制") + "\n" +
      '请严格返回 JSON：{"sceneId":"合法场景","skewerId":"合法签型","ingredientIds":["合法食材ID"],"coatingId":"合法糖衣","toppingIds":["合法撒料"],"line":"20~55字台词"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, p.imageDataUrl, opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      stepIdx: stepIdx,
      sceneId: pickValid(parsed.sceneId, TANGHULU_ENUMS.scene, "cream_journal"),
      skewerId: pickValid(parsed.skewerId, TANGHULU_ENUMS.skewer, "thin_bamboo"),
      ingredientIds: normalizeIngredients(parsed.ingredientIds),
      coatingId: pickValid(parsed.coatingId, TANGHULU_ENUMS.coating, "classic"),
      toppingIds: normalizeToppings(parsed.toppingIds),
      line: String(parsed.line || "这一签糖衣火候正好，交给我来点缀。").trim().slice(0, 90)
    };
  }

  async function handleCharFullMake(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      TANGHULU_ENUM_HINT_TEXT +
      "\n\n【模式：你亲手为「" + ctx.userPersona.name + "」定制一签冰糖葫芦】\n" +
      "请一次性规划 5 个制作步骤（0选签、1挑果、2穿签排布、3熬糖挂浆、4撒料点缀与题词），给出 stepLines（长度 5 数组）、title、to、msg 与简洁矢量落款 signatureSvg（340x68）。\n" +
      '请严格返回 JSON：{"introNote":"开场白","sceneId":"合法场景","skewerId":"合法签型","ingredientIds":["合法食材ID"],"coatingId":"合法糖衣","toppingIds":["合法撒料"],"title":"糖葫芦名","to":"致对方","msg":"赠言","stepLines":["步1","步2","步3","步4","步5"],"signatureSvg":"<svg ...>...</svg>"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, "", opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    var steps = Array.isArray(parsed.stepLines) && parsed.stepLines.length >= 5
      ? parsed.stepLines.slice(0, 5).map(function (s) { return String(s || "").trim().slice(0, 90); })
      : [
          "先挑一支趁手雅致的竹签。",
          "挑几颗饱满清甜的鲜果与夹心。",
          "错落穿成一签，色泽瞧着才喜人。",
          "滚一圈晶莹薄脆的冰糖浆。",
          "再撒些金桂与熟芝麻，趁脆尝尝吧。"
        ];
    return {
      introNote: String(parsed.introNote || "糖锅刚起泡，今晚由我来为你串一签。").trim().slice(0, 90),
      sceneId: pickValid(parsed.sceneId, TANGHULU_ENUMS.scene, "cream_journal"),
      skewerId: pickValid(parsed.skewerId, TANGHULU_ENUMS.skewer, "thin_bamboo"),
      ingredientIds: normalizeIngredients(parsed.ingredientIds),
      coatingId: pickValid(parsed.coatingId, TANGHULU_ENUMS.coating, "amber"),
      toppingIds: normalizeToppings(parsed.toppingIds),
      title: String(parsed.title || "锦绣冰糖串").trim().slice(0, 20),
      to: String(parsed.to || ("致：" + ctx.userPersona.name)).trim().slice(0, 24),
      msg: String(parsed.msg || "糖壳脆甜，岁岁安暖。").trim().slice(0, 60),
      stepLines: steps,
      signatureSvg: sanitizeSketchSvg(parsed.signatureSvg || "", 340, 68)
    };
  }

  async function handleCharTaste(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      "【试吃品评】「" + ctx.userPersona.name + "」亲手串了一签糖葫芦递给你：\n" +
      "配方详情：" + String(p.visualSnapshotText || p.cakeSummary || "冰糖葫芦") + "\n" +
      '请结合具体果品、糖衣与撒料用本人真实口吻品评，严格返回 JSON：{"reactionTag":"2~5字反应","comment":"35~90字品评","dialogue":"12~30字一句话"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, p.imageDataUrl, opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      charName: ctx.charObj.name,
      reactionTag: String(parsed.reactionTag || "脆甜合口").trim().slice(0, 10),
      comment: String(parsed.comment || "外层糖衣薄而透亮，咬开后酸甜果香正好中和了糖韵。").trim().slice(0, 160),
      dialogue: String(parsed.dialogue || "这签串得巧，甚合我意。").trim().slice(0, 60)
    };
  }

  async function handleUserFeedbackReply(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      "【二次回应】你刚串了「" + String(p.cakeName || "糖葫芦") + "」给「" + ctx.userPersona.name + "」，对方说：「" + String(p.userFeedback || "好吃") + "」\n" +
      '请用本人真实口吻简短回应（20~65字），严格返回 JSON：{"reply":"回应台词","moodTag":"2~5字心境"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, "", opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      reply: String(parsed.reply || "你喜欢这口脆甜便好，下回再熬新糖浆给你。").trim().slice(0, 120),
      moodTag: String(parsed.moodTag || "眉眼含笑").trim().slice(0, 10)
    };
  }

  // ==================== 3. 独立历史库 + 行囊 + 传讯画框转发 ====================

  var TH_DB_NAME = "milvus_han_workshop_tanghulu_idb";
  var TH_DB_VER = 1;
  var TH_STORE = "tanghulus";
  var _thDbPromise = null;

  function openTanghuluHistoryDB() {
    if (_thDbPromise) return _thDbPromise;
    _thDbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") { reject(new Error("不支持 IndexedDB")); return; }
      var req = indexedDB.open(TH_DB_NAME, TH_DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(TH_STORE)) {
          db.createObjectStore(TH_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) { _thDbPromise = null; reject(ev.target.error); };
    });
    return _thDbPromise;
  }

  async function saveTanghuluHistoryRecord(rec) {
    var r = rec || {};
    var clean = {
      id: String(r.id || ("tanghulu_" + Date.now())),
      cakeName: String(r.cakeName || r.title || "锦绣糖葫芦").trim().slice(0, 28),
      cakeDesc: String(r.cakeDesc || r.desc || "锦绣糖坊亲手研制的冰糖葫芦").trim().slice(0, 240),
      plaqueText: String(r.plaqueText || "").trim().slice(0, 32),
      spriteDataUrl: String(r.spriteDataUrl || ""),
      tanghuluRecipe: (r.tanghuluRecipe && typeof r.tanghuluRecipe === "object") ? r.tanghuluRecipe : null,
      mode: String(r.mode || "user_make_char_eat"),
      charId: String(r.charId || ""),
      charName: String(r.charName || "自制"),
      posterDataUrl: String(r.posterDataUrl || ""),
      makingNotes: Array.isArray(r.makingNotes) ? r.makingNotes.slice(0, 8) : [],
      review: r.review || null,
      createdAt: Number(r.createdAt || Date.now())
    };
    try {
      var db = await openTanghuluHistoryDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(TH_STORE, "readwrite");
        tx.objectStore(TH_STORE).put(clean);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true, id: clean.id };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function listTanghuluHistoryRecords() {
    try {
      var db = await openTanghuluHistoryDB();
      var all = await new Promise(function (resolve) {
        var tx = db.transaction(TH_STORE, "readonly");
        var req = tx.objectStore(TH_STORE).getAll();
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
      all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return all.slice(0, 36);
    } catch (_) {
      return [];
    }
  }

  async function deleteTanghuluHistoryRecord(id) {
    if (!id) return { ok: false };
    try {
      var db = await openTanghuluHistoryDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(TH_STORE, "readwrite");
        tx.objectStore(TH_STORE).delete(String(id));
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  function compressDataUrl(dataUrl, maxW, quality) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof Image === "undefined" || typeof document === "undefined") {
        resolve(dataUrl || "");
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var scale = img.width > maxW ? (maxW / img.width) : 1;
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var cvs = document.createElement("canvas");
          cvs.width = w; cvs.height = h;
          cvs.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(cvs.toDataURL("image/jpeg", quality || 0.84));
        } catch (_) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  async function saveTanghuluToBackpack(payload) {
    var p = payload || {};
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, message: "未检测到行囊存储接口" };
    }
    var thumb = await compressDataUrl(p.posterDataUrl || "", 560, 0.82);
    var item = {
      id: "han_tanghulu_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: String(p.cakeName || "锦绣糖葫芦").trim().slice(0, 28),
      category: "东汉工坊",
      desc: String(p.cakeDesc || "锦绣糖坊亲手研制的冰糖葫芦").trim().slice(0, 180),
      icon: "tanghulu",
      image: thumb || p.spriteDataUrl || "",
      from: String(p.charName || "糖葫芦坊"),
      createdAt: Date.now()
    };
    try {
      await global.backpackStore.addItems([item]);
      return { ok: true, message: "已收入「我的背包 · 东汉工坊」" };
    } catch (e) {
      return { ok: false, message: "收入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendTanghuluToChat(payload) {
    var p = payload || {};
    var chStore = global.chatHistoryStore;
    if (!chStore) return { ok: false, message: "未检测到传讯存储引擎" };

    var rawCharId = p.charId;
    var targetChar = null;
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var dbChars = await global.chatCharacterStore.getAll();
        if (Array.isArray(dbChars)) {
          targetChar = dbChars.find(function (c) {
            return c && (String(c.id) === String(rawCharId) || (p.charName && String(c.name) === String(p.charName)));
          }) || null;
        }
      }
    } catch (_) { }
    if (!targetChar) {
      try {
        var lsChars = JSON.parse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]");
        if (Array.isArray(lsChars)) {
          targetChar = lsChars.find(function (c) {
            return c && (String(c.id) === String(rawCharId) || (p.charName && String(c.name) === String(p.charName)));
          }) || null;
        }
      } catch (_) { }
    }

    var targetId = targetChar && targetChar.id !== undefined ? targetChar.id : rawCharId;
    var targetName = (targetChar && (targetChar.name || targetChar.nickname)) || p.charName || "好友";

    var thumb = await compressDataUrl(p.posterDataUrl || "", 640, 0.84);
    var now = Date.now();
    var d = new Date(now);
    var timeStr = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    var userNote = String(p.forwardNote || "").trim().slice(0, 120);
    var itemTitle = String(p.cakeName || "锦绣糖葫芦");
    var captionTitle = "《" + itemTitle + "》" + (userNote ? " · " + userNote : "") + "（东汉工坊手作纪念图）";

    var msgObj = thumb
      ? {
          id: now + Math.floor(Math.random() * 1000),
          type: "image",
          isEmoji: false,
          isMe: true,
          sender: "user",
          time: timeStr,
          timestamp: now,
          text: captionTitle,
          content: thumb
        }
      : {
          id: now + Math.floor(Math.random() * 1000),
          type: "text",
          isMe: true,
          sender: "user",
          time: timeStr,
          timestamp: now,
          text: "【东汉工坊 · 糖葫芦坊】" + captionTitle
        };

    try {
      if (typeof chStore.saveMessage === "function") {
        await chStore.saveMessage(targetId, msgObj);
      } else if (typeof chStore.saveMessages === "function") {
        var prevRes = typeof chStore.getMessages === "function" ? await chStore.getMessages(targetId, 1, 200) : null;
        var prevList = (prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : [];
        await chStore.saveMessages(targetId, prevList.concat([msgObj]));
      }
      var previewText = "[糖葫芦坊] 《" + itemTitle + "》";
      try {
        var listRaw = global.localStorage && global.localStorage.getItem("t8_chat_list");
        if (listRaw) {
          var list = JSON.parse(listRaw);
          if (Array.isArray(list)) {
            var next = list.map(function (c) {
              return c && String(c.id) === String(targetId)
                ? Object.assign({}, c, { lastMessage: previewText, lastTime: timeStr, time: timeStr, updatedAt: now })
                : c;
            });
            global.localStorage.setItem("t8_chat_list", JSON.stringify(next));
          }
        }
      } catch (_) { }
      try {
        if (targetChar && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
          targetChar.lastMessage = previewText;
          targetChar.lastTime = timeStr;
          targetChar.time = timeStr;
          targetChar.updatedAt = now;
          await global.chatCharacterStore.save(targetChar);
        }
      } catch (_) { }

      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { chatId: String(targetId) } }));
        global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: String(targetId) } }));
        global.dispatchEvent(new CustomEvent("reloadChats"));
        global.dispatchEvent(new CustomEvent("chatHistoryUpdated", { detail: { chatId: String(targetId) } }));
      }
      return { ok: true, message: "已成功赠予至「" + targetName + "」的传讯聊天" };
    } catch (e) {
      return { ok: false, message: "转发传讯失败：" + (e && e.message ? e.message : e) };
    }
  }

  // ==================== 4. 全屏 iframe 宿主容器与热插拔注册 ====================

  function setDesktopPetPaused(flag) {
    try {
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(Boolean(flag));
      }
    } catch (_) { }
  }

  function TanghuluWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var onClose = props && (props.onClose || props.onBack);
    var iframeRef = useRef(null);

    useEffect(function () {
      setDesktopPetPaused(true);
      return function () { setDesktopPetPaused(false); };
    }, []);

    async function pushLightSync() {
      var win = iframeRef.current && iframeRef.current.contentWindow;
      if (!win) return;
      var roster = await getLightCharacterRoster();
      var userP = getActiveUserPersona();
      win.postMessage(
        {
          type: "WORKSHOP_CAKE_HOST_SYNC",
          payload: {
            edition: "tanghulu",
            characters: roster.map(function (c) { return { id: c.id, name: c.name, mbti: c.mbti }; }),
            userName: userP.name,
            apiReady: hasApiConfigured()
          }
        },
        "*"
      );
    }

    useEffect(function () {
      var onMessage = async function (ev) {
        var data = ev && ev.data;
        if (!data || typeof data !== "object" || !data.type) return;
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (win && ev.source && ev.source !== win) return;

        if (data.type === "WORKSHOP_CAKE_CLOSE" || data.type === "WORKSHOP_TANGHULU_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_CAKE_REQUEST_SYNC" || data.type === "WORKSHOP_TANGHULU_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_CAKE_STEP_RELAY_REQUEST") {
          try {
            var res1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_CAKE_STEP_RELAY_RESPONSE", requestId: reqId, result: res1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_CAKE_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_FULL_MAKE_REQUEST") {
          try {
            var res2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_CAKE_FULL_MAKE_RESPONSE", requestId: reqId, result: res2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_CAKE_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_TASTE_REQUEST") {
          try {
            var res3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_CAKE_TASTE_RESPONSE", requestId: reqId, result: res3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_CAKE_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_FEEDBACK_REQUEST") {
          try {
            var res4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_CAKE_FEEDBACK_RESPONSE", requestId: reqId, result: res4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_CAKE_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_CAKE_SAVE_BACKPACK") {
          var bpRes = await saveTanghuluToBackpack(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SEND_CHAT") {
          var chRes = await sendTanghuluToChat(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SAVE_HISTORY") {
          var shRes = await saveTanghuluHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_LIST_HISTORY") {
          var lhRes = await listTanghuluHistoryRecords();
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_DELETE_HISTORY") {
          var dhRes = await deleteTanghuluHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-tanghulu-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#261E1D",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 糖葫芦坊（锦绣糖坊）",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#261E1D"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("tanghulu", {
        title: "糖葫芦坊",
        subtitle: "锦绣糖坊 · 共创",
        icon: "tanghulu",
        status: "ready",
        component: TanghuluWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopTanghuluBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    TANGHULU_ENUMS: TANGHULU_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveTanghuluHistoryRecord: saveTanghuluHistoryRecord,
    listTanghuluHistoryRecords: listTanghuluHistoryRecords,
    deleteTanghuluHistoryRecord: deleteTanghuluHistoryRecord,
    saveTanghuluToBackpack: saveTanghuluToBackpack,
    sendTanghuluToChat: sendTanghuluToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

