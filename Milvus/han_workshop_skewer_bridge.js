/**
 * Milvus/han_workshop_skewer_bridge.js
 * 「东汉工坊 · 烤串工坊（烟火炙坊 · 烤串研究所）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("skewer", ...) 热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./烤串.html">，通过 postMessage 兼容 file:// 与 http://
 * 3. 七维上下文按需采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道烤串枚举（4 场景 / 6 签型与锡纸盘 / 26 食材 / 5 酱料 / 6 撒料火候 / 16 招牌图鉴）+ 手绘 SVG 清洗
 * 5. 独立历史库 milvus_han_workshop_skewer_idb（保存高清作品卡 + 透明底烤串本体抠图 spriteDataUrl + 结构化 skewerRecipe）+ 存入行囊 + 传讯画框转发
 * 6. 全程零 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000236";
  var PAGE_SRC = encodeURI("./烤串.html") + "?v=" + PAGE_VERSION;

  var SKEWER_ENUMS = {
    scene: ["celadon_wood", "warm_paper", "charcoal_grill", "bamboo_mat"],
    stick: ["handle_bamboo", "classic_bamboo", "dark_bamboo", "iron_skewer", "flat_paddle", "foil_tray"],
    ingredient: [
      "pork_belly", "lamb_chunk", "chicken_wing", "enoki_bacon", "scallion_meat", "beef_cube", "sausage_link", "foil_pork_brain",
      "golden_fishball", "whole_crab", "whole_grilled_fish", "foil_seafood_mix", "grilled_prawn", "squid_tentacle",
      "coiled_pepper", "sweet_potato", "shiitake_cap", "green_pepper_pc", "corn_cob", "lotus_root",
      "puffed_rice_cake", "golden_tofu_cube", "stuffed_stinky_tofu", "spiral_gluten",
      "pineapple_wedge", "marshmallow_roast"
    ],
    sauce: ["secret_bbq", "honey_glaze", "garlic_butter", "spicy_red", "sesame_paste"],
    preset: [
      "enc_01", "enc_02", "enc_03", "enc_04", "enc_05", "enc_06", "enc_07", "enc_08",
      "enc_09", "enc_10", "enc_11", "enc_12", "enc_13", "enc_14", "enc_15", "enc_16"
    ]
  };

  var SKEWER_ENUM_HINT_TEXT =
    "【烟火炙坊 · 烤串工坊 6 步完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 背景场景 sceneId：celadon_wood(青灰木案) / warm_paper(暖米手账) / charcoal_grill(炭火铁网) / bamboo_mat(竹编食盘)\n" +
    "- 签型/器皿 stickId：handle_bamboo(木柄竹签) / classic_bamboo(修长青竹签) / dark_bamboo(碳化老竹签) / iron_skewer(冷轧扁铁签) / flat_paddle(日式扁木签) / foil_tray(锡纸托盘，适合脑花/红薯/海鲜船)\n" +
    "- 食材 ingredientIds（数组 1~5 块，按从上到下串制顺序排列）：\n" +
    "  * 肉类：pork_belly(厚切五花肉) / lamb_chunk(脆骨羊肉块) / chicken_wing(黄金烤鸡翅) / enoki_bacon(金针菇培根卷) / scallion_meat(大葱烤肉段) / beef_cube(雪花牛肉粒) / sausage_link(脆皮开花肠) / foil_pork_brain(锡纸烤猪脑)\n" +
    "  * 海鲜：golden_fishball(黄金炸鱼丸) / whole_crab(香辣烤整蟹) / whole_grilled_fish(焦香烤全鱼) / foil_seafood_mix(锡纸海鲜船) / grilled_prawn(凤尾大明虾) / squid_tentacle(铁板鱿鱼须)\n" +
    "  * 蔬菌：coiled_pepper(盘卷虎皮青椒) / sweet_potato(爆瓤烤红薯) / shiitake_cap(十字花刀香菇) / green_pepper_pc(翠绿青椒片) / corn_cob(甜糯玉米段) / lotus_root(脆爽莲藕片)\n" +
    "  * 豆面：puffed_rice_cake(软糯白年糕) / golden_tofu_cube(黄金臭豆腐块) / stuffed_stinky_tofu(夹菜大臭豆腐) / spiral_gluten(螺旋烤面筋)\n" +
    "  * 创意：pineapple_wedge(焦糖烤菠萝) / marshmallow_roast(流心烤棉花糖)\n" +
    "- 刷酱 sauceId：secret_bbq(秘制红亮烧烤酱) / honey_glaze(广式琥珀蜜汁酱) / garlic_butter(金银蒜蓉黄油酱) / spicy_red(川味红油香辣酱) / sesame_paste(醇厚花生芝麻酱)\n" +
    "- 撒料与火候：sauceAmount(0.2~0.95)、roastLevel(0.35~0.75)、spices 对象 { cumin, chili, sesame, scallion, garlic, sweet }（各项 0~100 整数）";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与烤串手艺法则（非常重要）】\n" +
    "1. 请根据你的角色设定、世界书、记忆胶囊与近期传讯关系，判断你对收礼人的情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱、宠溺或格外珍视对方的角色：就算平日清冷、克制、毒舌或嘴硬，也会细心顾及对方能不能吃辣、爱不爱葱蒜，精心搭配荤素解腻（例如五花肉间插青椒与香菇，或选锡纸海鲜船/焦糖菠萝/黄金烤鸡翅），绝不敷衍！\n" +
    "   - 清冷/克制/雅致型：选青灰木案或竹编食盘 + 碳化老竹签/日式扁木签 + 脆爽莲藕/香菇/大明虾/大葱烤肉段 + 金银蒜蓉黄油酱或广式蜜汁，火候克制精准。\n" +
    "   - 热烈/豪爽/宠溺型：选炭火铁网 + 冷轧扁铁签/木柄竹签 + 脆骨羊肉/厚切五花/香辣整蟹/烤全鱼 + 秘制烧烤酱或川味红油，双倍孜然熟芝麻拉满烟火气。\n" +
    "   - 只有关系疏离或冷战敷衍时，才选单一素串简烤。\n" +
    "2. 避免单调空串：单块大件（锡纸脑花/海鲜船/红薯/烤全鱼/夹菜大臭豆腐/虎皮青椒）放 1 块即可；常规串块放 3~5 块荤素交错，视觉层次饱满。";

  var visionUnsupportedSession = false;

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function clampNum(v, lo, hi, fb) {
    var n = Number(v);
    if (!isFinite(n)) return fb;
    return Math.max(lo, Math.min(hi, n));
  }

  function normalizeIngredients(rawList, stickId) {
    var out = [];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length; i++) {
        var id = typeof rawList[i] === "string" ? rawList[i] : (rawList[i] && rawList[i].id);
        if (id && SKEWER_ENUMS.ingredient.indexOf(id) >= 0) {
          out.push(id);
          if (out.length >= 5) break;
        }
      }
    }
    if (out.length === 0) {
      if (stickId === "foil_tray") return ["foil_seafood_mix"];
      return ["pork_belly", "green_pepper_pc", "pork_belly", "shiitake_cap", "pork_belly"];
    }
    return out;
  }

  function normalizeSpices(raw) {
    var s = raw && typeof raw === "object" ? raw : {};
    return {
      cumin: Math.round(clampNum(s.cumin, 0, 100, 65)),
      chili: Math.round(clampNum(s.chili, 0, 100, 45)),
      sesame: Math.round(clampNum(s.sesame, 0, 100, 70)),
      scallion: Math.round(clampNum(s.scallion, 0, 100, 40)),
      garlic: Math.round(clampNum(s.garlic, 0, 100, 35)),
      sweet: Math.round(clampNum(s.sweet, 0, 100, 20))
    };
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
    var h = height || 66;
    if (!/xmlns\s*=/i.test(s)) {
      s = s.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    if (!/viewBox\s*=/i.test(s)) {
      s = s.replace(/<svg/i, '<svg viewBox="0 0 ' + w + " " + h + '"');
    }
    s = s.replace(/(<svg[^>]*?)\s+width\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/(<svg[^>]*?)\s+height\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/<svg/i, '<svg width="' + w + '" height="' + h + '"');
    return s;
  }

  // ==================== 1. 七维按需上下文采集器（严格读取记忆胶囊） ====================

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
      var pid =
        global.localStorage.getItem("couple_partner_id") ||
        global.localStorage.getItem("couple_space_partner_id") ||
        "";
      var rawPartner = global.localStorage.getItem("couple_space_partner");
      if (pid && String(pid) === String(charId)) {
        return "你们已在情侣空间结为亲密伴侣。";
      }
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

    // 严格读取「传讯 · 对话偏好设置 · 记忆胶囊」（CompanionMemoryEngine），绝不读取旧版长期记忆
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

    // 传讯近 15 条上下文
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

    var parts = [
      "你现在就是「" + c.name + "」，此刻正与「" + u.name + "」在东汉工坊「烟火炙坊 · 烤串研究所」一起挑签、串肉、刷酱、炭火烤串。",
      "【你的 6 维设定（最高优先级，严禁 OOC 或套话）】\n" + sixLines.join("\n"),
      "【与你共创的对象】姓名：" + u.name + (u.identity ? "；身份：" + u.identity : "") + (u.personality ? "；性格：" + u.personality : ""),
      ctx.coupleHint ? "【亲密关系】" + ctx.coupleHint : "",
      ctx.worldBookText ? "【开启的世界书】\n" + ctx.worldBookText : "",
      ctx.memoryCapsuleText ? "【记忆胶囊】\n" + ctx.memoryCapsuleText : "",
      ctx.recentChatText ? "【近期传讯往来】\n" + ctx.recentChatText : "",
      AFFECTION_CRAFT_GUIDELINE,
      "全局输出铁律：全程禁止任何 Emoji；严格只输出合法 JSON 对象，不附带 Markdown 代码块外多余解释。"
    ];
    return parts.filter(Boolean).join("\n\n");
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
    if (typeof global.sendToLLM !== "function") {
      throw new Error("主程序未配置 AI 接口");
    }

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
      SKEWER_ENUM_HINT_TEXT +
      "\n\n【接力共创：当前轮到你执行第 " + (stepIdx + 1) + " 步（0选签/1挑食材/2串制排布/3刷酱撒料/4炭火烤制）】\n" +
      "当前画布状态：" + String(p.visualSnapshotText || "尚未串制") + "\n" +
      (p.relayHistory ? "此前接力记录：" + String(p.relayHistory).slice(0, 400) + "\n" : "") +
      '请严格返回 JSON：{"sceneId":"合法场景","stickId":"合法签型","ingredientIds":["合法食材ID"],"sauceId":"合法酱料","sauceAmount":0.7,"roastLevel":0.55,"spices":{"cumin":70,"chili":50,"sesame":75,"scallion":40,"garlic":35,"sweet":20},"line":"20~55字你做这一步时的自然口吻台词"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, p.imageDataUrl, opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    var stickId = pickValid(parsed.stickId, SKEWER_ENUMS.stick, "handle_bamboo");
    return {
      stepIdx: stepIdx,
      sceneId: pickValid(parsed.sceneId, SKEWER_ENUMS.scene, "charcoal_grill"),
      stickId: stickId,
      ingredientIds: normalizeIngredients(parsed.ingredientIds, stickId),
      sauceId: pickValid(parsed.sauceId, SKEWER_ENUMS.sauce, "secret_bbq"),
      sauceAmount: clampNum(parsed.sauceAmount, 0.2, 0.95, 0.72),
      roastLevel: clampNum(parsed.roastLevel, 0.35, 0.78, 0.56),
      spices: normalizeSpices(parsed.spices),
      line: String(parsed.line || "火候正好，这一步交给我来打理。").trim().slice(0, 90)
    };
  }

  async function handleCharFullMake(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      SKEWER_ENUM_HINT_TEXT +
      "\n\n【模式：你亲手为「" + ctx.userPersona.name + "」定制一串招牌烤串】\n" +
      "请一次性规划 5 个制作步骤（0选签、1挑食材、2串制整理、3刷酱撒料、4炭火烤制与题词），并为每一步写出你当时的选料心意台词 stepLines（长度 5 数组），以及作品名 title、题词 msg、和一枚简洁矢量手绘落款 signatureSvg（340x66，细线条无背景）。\n" +
      '请严格返回 JSON：{"introNote":"开场白","sceneId":"合法场景","stickId":"合法签型","ingredientIds":["合法食材ID"],"sauceId":"合法酱料","sauceAmount":0.78,"roastLevel":0.58,"spices":{"cumin":80,"chili":60,"sesame":75,"scallion":50,"garlic":40,"sweet":25},"title":"烤串名","to":"致对方称呼","msg":"祝词","stepLines":["步1台词","步2台词","步3台词","步4台词","步5台词"],"signatureSvg":"<svg ...>...</svg>"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, "", opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    var stickId = pickValid(parsed.stickId, SKEWER_ENUMS.stick, "handle_bamboo");
    var steps = Array.isArray(parsed.stepLines) && parsed.stepLines.length >= 5
      ? parsed.stepLines.slice(0, 5).map(function (s) { return String(s || "").trim().slice(0, 90); })
      : [
        "先挑一支趁手的签子，炭火马上就起。",
        "挑几样合你胃口的鲜货，荤素搭着才不腻。",
        "把食材挨个穿紧实，受热才匀称。",
        "刷一层厚酱，再撒把熟芝麻与孜然。",
        "听这油脂滋滋作响，趁热尝第一口吧。"
      ];
    return {
      introNote: String(parsed.introNote || "炭火已旺，今晚由我来为你炙一串。").trim().slice(0, 90),
      sceneId: pickValid(parsed.sceneId, SKEWER_ENUMS.scene, "charcoal_grill"),
      stickId: stickId,
      ingredientIds: normalizeIngredients(parsed.ingredientIds, stickId),
      sauceId: pickValid(parsed.sauceId, SKEWER_ENUMS.sauce, "secret_bbq"),
      sauceAmount: clampNum(parsed.sauceAmount, 0.2, 0.95, 0.78),
      roastLevel: clampNum(parsed.roastLevel, 0.35, 0.78, 0.58),
      spices: normalizeSpices(parsed.spices),
      title: String(parsed.title || "炭火私房串").trim().slice(0, 20),
      to: String(parsed.to || ("致：" + ctx.userPersona.name)).trim().slice(0, 24),
      msg: String(parsed.msg || "夜风微凉，炭火正暖，趁热享用。").trim().slice(0, 60),
      stepLines: steps,
      signatureSvg: sanitizeSketchSvg(parsed.signatureSvg || "", 340, 66)
    };
  }

  async function handleCharTaste(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      "【试吃品评】「" + ctx.userPersona.name + "」刚刚亲手为你烤好了一串作品，递到你面前：\n" +
      "配方详情：" + String(p.visualSnapshotText || p.cakeDesc || "招牌烤串") + "\n" +
      "请结合具体食材、酱料、火候与你的真实性格给出活人感品评（严禁套话、严禁 Emoji）。\n" +
      '请严格返回 JSON：{"moodTag":"2~5字表情标签","review":"35~90字品评","quote":"12~30字点睛一句话"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, p.imageDataUrl, opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      moodTag: String(parsed.moodTag || "大快朵颐").trim().slice(0, 10),
      review: String(parsed.review || "火候拿捏得极稳，外焦里嫩，酱香与肉汁都锁在了里头。").trim().slice(0, 160),
      quote: String(parsed.quote || "手艺见长，再来一串也吃得下。").trim().slice(0, 60)
    };
  }

  async function handleUserFeedbackReply(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      "【试吃二次回应】你刚亲手烤了「" + String(p.cakeName || "烤串") + "」给「" + ctx.userPersona.name + "」，对方尝完后对你说：\n" +
      "「" + String(p.userFeedback || "很好吃！") + "」\n" +
      '请用你的真实说话风格简短回应（20~65字），严格返回 JSON：{"reply":"回应台词","moodTag":"2~5字心境"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, "", opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      reply: String(parsed.reply || "合你胃口便好，下回还想吃什么，提前说一声。").trim().slice(0, 120),
      moodTag: String(parsed.moodTag || "眉眼含笑").trim().slice(0, 10)
    };
  }

  // ==================== 3. 独立历史 IndexedDB + 行囊 + 传讯画框转发 ====================

  var SKEWER_DB_NAME = "milvus_han_workshop_skewer_idb";
  var SKEWER_DB_VER = 1;
  var SKEWER_STORE = "skewers";
  var _skewerDbPromise = null;

  function openSkewerHistoryDB() {
    if (_skewerDbPromise) return _skewerDbPromise;
    _skewerDbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(SKEWER_DB_NAME, SKEWER_DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(SKEWER_STORE)) {
          db.createObjectStore(SKEWER_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) { _skewerDbPromise = null; reject(ev.target.error); };
    });
    return _skewerDbPromise;
  }

  async function saveSkewerHistoryRecord(rec) {
    var r = rec || {};
    var clean = {
      id: String(r.id || ("skewer_" + Date.now())),
      cakeName: String(r.cakeName || r.title || "烟火烤串").trim().slice(0, 28),
      cakeDesc: String(r.cakeDesc || r.desc || "东汉工坊亲手研制的烤串").trim().slice(0, 240),
      plaqueText: String(r.plaqueText || "").trim().slice(0, 32),
      spriteDataUrl: String(r.spriteDataUrl || ""),
      skewerRecipe: (r.skewerRecipe && typeof r.skewerRecipe === "object") ? r.skewerRecipe : null,
      mode: String(r.mode || "user_make_char_eat"),
      charId: String(r.charId || ""),
      charName: String(r.charName || "自制"),
      posterDataUrl: String(r.posterDataUrl || ""),
      makingNotes: Array.isArray(r.makingNotes) ? r.makingNotes.slice(0, 8) : [],
      review: r.review || null,
      createdAt: Number(r.createdAt || Date.now())
    };
    try {
      var db = await openSkewerHistoryDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(SKEWER_STORE, "readwrite");
        tx.objectStore(SKEWER_STORE).put(clean);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true, id: clean.id };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function listSkewerHistoryRecords() {
    try {
      var db = await openSkewerHistoryDB();
      var all = await new Promise(function (resolve) {
        var tx = db.transaction(SKEWER_STORE, "readonly");
        var req = tx.objectStore(SKEWER_STORE).getAll();
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
      all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return all.slice(0, 36);
    } catch (_) {
      return [];
    }
  }

  async function deleteSkewerHistoryRecord(id) {
    if (!id) return { ok: false };
    try {
      var db = await openSkewerHistoryDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(SKEWER_STORE, "readwrite");
        tx.objectStore(SKEWER_STORE).delete(String(id));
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
          cvs.width = w;
          cvs.height = h;
          var c = cvs.getContext("2d");
          c.drawImage(img, 0, 0, w, h);
          resolve(cvs.toDataURL("image/jpeg", quality || 0.84));
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  async function saveSkewerToBackpack(payload) {
    var p = payload || {};
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, message: "未检测到行囊存储接口" };
    }
    var thumb = await compressDataUrl(p.posterDataUrl || "", 560, 0.82);
    var item = {
      id: "han_skewer_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: String(p.cakeName || "烟火烤串").trim().slice(0, 28),
      category: "东汉工坊",
      desc: String(p.cakeDesc || "烟火炙坊亲手研制的烤串作品").trim().slice(0, 180),
      icon: "skewer",
      image: thumb || p.spriteDataUrl || "",
      from: String(p.charName || "烤串工坊"),
      createdAt: Date.now()
    };
    try {
      await global.backpackStore.addItems([item]);
      return { ok: true, message: "已收入「我的背包 · 东汉工坊」" };
    } catch (e) {
      return { ok: false, message: "收入行囊失败：" + (e && e.message ? e.message : e) };
    }
  }

  async function sendSkewerToChat(payload) {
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

    // 严格保留原始 ID 类型，禁止强转字符串
    var targetId = targetChar && targetChar.id !== undefined ? targetChar.id : rawCharId;
    var targetName = (targetChar && (targetChar.name || targetChar.nickname)) || p.charName || "好友";

    var thumb = await compressDataUrl(p.posterDataUrl || "", 640, 0.84);
    var now = Date.now();
    var d = new Date(now);
    var timeStr = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    var userNote = String(p.forwardNote || "").trim().slice(0, 120);
    var itemTitle = String(p.cakeName || "烟火烤串");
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
        text: "【东汉工坊 · 烤串工坊】" + captionTitle
      };

    try {
      if (typeof chStore.saveMessage === "function") {
        await chStore.saveMessage(targetId, msgObj);
      } else if (typeof chStore.saveMessages === "function") {
        var prevRes = typeof chStore.getMessages === "function" ? await chStore.getMessages(targetId, 1, 200) : null;
        var prevList = (prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : [];
        await chStore.saveMessages(targetId, prevList.concat([msgObj]));
      }

      var previewText = "[烤串工坊] 《" + itemTitle + "》";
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

  function SkewerWorkshopHostModal(props) {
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
            edition: "skewer",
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

        if (data.type === "WORKSHOP_CAKE_CLOSE" || data.type === "WORKSHOP_SKEWER_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_CAKE_REQUEST_SYNC" || data.type === "WORKSHOP_SKEWER_REQUEST_SYNC") {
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
          var bpRes = await saveSkewerToBackpack(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SEND_CHAT") {
          var chRes = await sendSkewerToChat(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_SAVE_HISTORY") {
          var shRes = await saveSkewerHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_LIST_HISTORY") {
          var lhRes = await listSkewerHistoryRecords();
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_CAKE_DELETE_HISTORY") {
          var dhRes = await deleteSkewerHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_CAKE_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-skewer-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#231B18",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 烤串工坊（烟火炙坊）",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#231B18"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("skewer", {
        title: "烤串工坊",
        subtitle: "烟火炙坊 · 共创",
        icon: "skewer",
        status: "ready",
        component: SkewerWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopSkewerBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    SKEWER_ENUMS: SKEWER_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveSkewerHistoryRecord: saveSkewerHistoryRecord,
    listSkewerHistoryRecords: listSkewerHistoryRecords,
    deleteSkewerHistoryRecord: deleteSkewerHistoryRecord,
    saveSkewerToBackpack: saveSkewerToBackpack,
    sendSkewerToChat: sendSkewerToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);
