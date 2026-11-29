/* ============================================================================
 * 星屿 · 邮局 Gorker 式匿名慢信与书信 AI 引擎 (Milvus/star_isle_post_ai.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；严格复用 StarIsleSeaAI 的 5 维上下文与记忆胶囊
 *  1) generateAnonymousInboxWave：单次 API 一口气查收 5 封完全匿名慢信
 *     （3~4 封传讯名士匿名化名 + 1~2 封与用户/世界书关联的人物），严格活人感、防恋爱脑
 *  2) generateReplyLetter：定向/匿名长信深度回信（继承历史往来书信脉络）
 *  3) generateCharMailboxBatch：名士视角单次 API 翻阅 3~4 封独立私房书信
 *  4) saveLetterToBackpack：严格调用 window.backpackStore.addItems([item])
 * ============================================================================ */
(function (global) {
  "use strict";

  var STAMP_CATALOG = [
    { id: "guangling_tide", name: "广陵潮声", region: "广陵渡驿", accent: "#38bdf8" },
    { id: "luoyang_peony", name: "洛阳魏紫", region: "洛阳南市驿", accent: "#fb7185" },
    { id: "vermilion_post", name: "朱雀飞驿", region: "绣衣暗驿", accent: "#dc2626" },
    { id: "bamboo_slip", name: "青简遗墨", region: "太学竹轩", accent: "#34d399" },
    { id: "crescent_blade", name: "残月金戈", region: "北境烽燧", accent: "#f59e0b" },
    { id: "jiangdong_boat", name: "江东轻舟", region: "吴郡水驿", accent: "#60a5fa" },
    { id: "osmanthus_branch", name: "金桂折枝", region: "建业茶巷", accent: "#eab308" },
    { id: "lantern_night", name: "长夜孤灯", region: "子夜邮亭", accent: "#a78bfa" },
    { id: "jade_pendant", name: "双鲤玉佩", region: "南渡渡口", accent: "#2dd4bf" },
    { id: "ink_crane", name: "松烟归鹤", region: "终南山驿", accent: "#94a3b8" },
    { id: "plum_snow", name: "寒梅映雪", region: "青州雪驿", accent: "#f472b6" },
    { id: "star_compass", name: "星轨司南", region: "星屿总驿", accent: "#818cf8" }
  ];

  var LETTER_QUADRANTS = [
    {
      id: "independent_life",
      weight: 40,
      guide: "【书信选题：独立人生与当下困局】可以通篇不提收信人！写你自己眼下的烦心事、公务/账务/行军/人际压力、失眠夜色或对世局的冷眼感慨，把收信人当成远方能说真话的匿名笔友。"
    },
    {
      id: "scenery_daily",
      weight: 25,
      guide: "【书信选题：风物见闻与微小日常】写身处之地的时令天气、茶酒点心、街巷趣闻或路上偶遇的猫狗小事，用你最地道的个人语言风格娓娓道来，有活人烟火气。"
    },
    {
      id: "restrained_echo",
      weight: 20,
      guide: "【书信选题：记忆胶囊/近况的克制余韵】结合你们近期传讯或记忆胶囊里的某件小事，用极其含蓄、不点破彼此身份的笔法轻描淡写地带过一句（绝不肉麻表白，留白让对方细品）。"
    },
    {
      id: "quiet_softness",
      weight: 15,
      guide: "【书信选题：嘴硬背后的短暂松懈】写一件平日碍于身份体面绝不会当面说出口的旧日往事、微小软弱或朴素心愿，真挚克制。"
    }
  ];

  var FALLBACK_ALIASES = [
    "子夜听雨人", "广陵过客", "南市烹茶客", "江边借宿人",
    "灯下理卷人", "西风寄信客", "城楼看月人", "渡口候船客"
  ];

  var _postBusy = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickQuadrant() {
    var total = 0;
    for (var i = 0; i < LETTER_QUADRANTS.length; i++) total += LETTER_QUADRANTS[i].weight;
    var r = Math.random() * total;
    var acc = 0;
    for (var j = 0; j < LETTER_QUADRANTS.length; j++) {
      acc += LETTER_QUADRANTS[j].weight;
      if (r <= acc) return LETTER_QUADRANTS[j];
    }
    return LETTER_QUADRANTS[0];
  }

  function pickStamp(stampIdOpt, idx) {
    if (stampIdOpt) {
      var hit = STAMP_CATALOG.find(function (s) { return s.id === stampIdOpt; });
      if (hit) return hit;
    }
    return STAMP_CATALOG[(idx || 0) % STAMP_CATALOG.length];
  }

  function callLlm(messages, opts) {
    return new Promise(function (resolve, reject) {
      if (opts && typeof opts.customLlmFn === "function") {
        Promise.resolve(opts.customLlmFn(messages)).then(resolve, reject);
        return;
      }
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("未配置大模型 API（window.sendToLLM 未就绪）"));
        return;
      }
      global.sendToLLM(
        messages,
        { disableMCP: true, temperature: 0.88, top_p: 0.93, max_tokens: (opts && opts.maxTokens) || 2600 },
        function (reply) { resolve(String(reply || "")); },
        function (err) { reject(new Error(String(err || "LLM 调用失败"))); }
      );
    });
  }

  /**
   * 容错抢救解析：即使 5 封长信 JSON 末尾因 max_tokens 被截断，也能逐条抢救出前面已闭合的完整信件
   */
  function parseLettersBatchSafe(raw) {
    var cleaned = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```json|```/gi, "").trim();
    var full = safeJsonParse(cleaned, null);
    if (full && Array.isArray(full.letters)) return full.letters;
    if (Array.isArray(full)) return full;

    var mObj = cleaned.match(/\{[\s\S]*\}/);
    if (mObj) {
      var p2 = safeJsonParse(mObj[0], null);
      if (p2 && Array.isArray(p2.letters)) return p2.letters;
    }

    // 逐对象括号深度扫描抢救
    var arrStart = cleaned.indexOf("[");
    if (arrStart < 0) return [];
    var items = [];
    var depth = 0, inStr = false, esc = false, objStart = -1;
    for (var i = arrStart + 1; i < cleaned.length; i++) {
      var ch = cleaned[i];
      if (inStr) {
        if (esc) { esc = false; }
        else if (ch === "\\") { esc = true; }
        else if (ch === '"') { inStr = false; }
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === "{") {
        if (depth === 0) objStart = i;
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0 && objStart >= 0) {
          var obj = safeJsonParse(cleaned.slice(objStart, i + 1), null);
          if (obj && obj.content) items.push(obj);
          objStart = -1;
        }
      }
    }
    return items;
  }

  function sanitizeAnonymousAlias(rawAlias, realName, idx) {
    var alias = String(rawAlias || "").trim().slice(0, 14);
    if (!alias || (realName && alias.indexOf(realName) >= 0)) {
      return FALLBACK_ALIASES[idx % FALLBACK_ALIASES.length];
    }
    return alias;
  }

  function sanitizeAnonymousContent(content, realName) {
    var txt = String(content || "").trim();
    if (realName && realName.length >= 2) {
      // 防止末尾落款意外写出真名
      var tailRe = new RegExp("([——\\-\\s]+)" + realName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$");
      txt = txt.replace(tailRe, "$1匿名故人");
    }
    return txt;
  }

  function buildCharProfileLines(c) {
    var lines = ["- 角色姓名（仅作扮演依据，匿名信中严禁泄露真名）：" + c.name];
    if (c.mbti) lines.push("- MBTI：" + c.mbti);
    if (c.constellation) lines.push("- 星座：" + c.constellation);
    if (c.speakingStyle) lines.push("- 语言风格：" + c.speakingStyle);
    if (c.personality) lines.push("- 性格特点：" + c.personality);
    if (c.background) lines.push("- 个人背景：" + String(c.background).slice(0, 420));
    return lines.join("\n");
  }

  /**
   * 1) 本尊视角：单次 API 一口气查收 5 封完全匿名慢信（3~4 封传讯名士 + 1~2 封世界书关联人物）
   */
  async function generateAnonymousInboxWave(opts) {
    if (_postBusy) throw new Error("邮驿正在分拣信件，请稍候");
    _postBusy = true;
    try {
      var o = opts || {};
      var sea = global.StarIsleSeaAI;
      if (!sea) throw new Error("未加载 StarIsleSeaAI 模块");

      var synced = await sea.syncIdentities();
      var user = synced.userPersona;
      var allChars = synced.characters || [];
      var totalCount = Math.max(3, Math.min(5, Number(o.count) || 5));

      // 名士占比大：优先选 3~4 位传讯名士，其余 1~2 封为与用户/世界书关联的人物
      var wantCharCount = allChars.length > 0 ? Math.min(allChars.length, totalCount >= 5 ? (allChars.length >= 4 ? 4 : 3) : 2) : 0;
      var chosenChars = allChars.slice().sort(function () { return Math.random() - 0.5; }).slice(0, wantCharCount);
      var worldNpcCount = Math.max(1, totalCount - chosenChars.length);

      var charBlocks = [];
      var worldBook = "";
      for (var i = 0; i < chosenChars.length; i++) {
        var ch = chosenChars[i];
        var ctx = await sea.collectCharSeaContext(ch.charIdStr);
        if (!worldBook && ctx.worldBook) worldBook = ctx.worldBook;
        var quad = pickQuadrant();
        charBlocks.push(
          "【匿名名士 #" + (i + 1) + "】secretCharId=\"" + ch.charIdStr + "\"\n" +
          buildCharProfileLines(ctx.char) +
          (ctx.capsules ? "\n- 伴侣记忆胶囊：\n" + ctx.capsules.slice(0, 420) : "") +
          (ctx.recentChat ? "\n- 近期与" + user.name + "传讯：\n" + ctx.recentChat.slice(-360) : "") +
          "\n- " + quad.guide
        );
      }

      var motifList = "wave|flower|bird|moon|mountain|lantern|boat|bamboo|sword|tea|cloud|fan|scroll|plum|star|koi";
      var sysPrompt =
        "你是「星屿邮局」的慢信编撰官。请**一次性**生成共 " + totalCount + " 封发给【" + user.name + "】的**完全匿名慢信**：\n" +
        (user.identity || user.background ? "【收信人（" + user.name + "）公开身份】" + (user.identity || "") + " " + String(user.background || "").slice(0, 180) + "\n" : "") +
        (worldBook ? "【当前开启的世界书】\n" + worldBook.slice(0, 1200) + "\n" : "【默认世界观】东汉末年（洛阳、广陵、江东、建业、绣衣楼与乱世市井）。\n") +
        "\n【分配构成】\n" +
        (chosenChars.length > 0
          ? "1) **" + chosenChars.length + " 封来自传讯名士（必须完全匿名！）**：\n" + charBlocks.join("\n\n") + "\n\n"
          : "") +
        "2) **" + worldNpcCount + " 封来自与收信人有关联的世界书人物**：在不脱离世界书的前提下自由发挥（如旧邻、同窗、驿卒、茶楼掌柜、曾受收信人关照的百姓或同僚），同样完全匿名，活人感十足。\n\n" +
        "【铁律（必须严格遵守）】\n" +
        "- **绝对匿名**：`aliasName` 必须由写信人自拟一个有性格的雅号/代号（如“三更拨算盘的人”“江东听潮客”），**严禁在 aliasName 和正文中出现名士真名**！让收信人靠口癖、邮戳、随信小物与细节去猜。\n" +
        "- **书信质感 + 活人感**：每封正文 170~290 字，分 2~3 自然段，有简短抬头与雅致落款；拒绝“哈哈哈”“嗯嗯”微信口吻，拒绝油腻恋爱脑，多写自己真实生活、世事吐槽与含蓄情绪。\n" +
        "- **无限限定邮票**：请为每封信**现场新创一枚独一无二的 4 字雅致邮票名** `stampName`（如“秋雨打蕉”“广陵夜市”“青瓷冰裂”“寒灯独酌”等，绝不重复！）、选一个纹样 `stampMotif`（从 `" + motifList + "` 选一）、一个雅致色值 `stampColor`（如 `#e11d48/#38bdf8/#f59e0b/#34d399/#a78bfa/#fb7185/#2dd4bf`）、发信驿站 `postmark` 与随信小物 `keepsake`（6~18字）。\n\n" +
        "【输出格式】仅输出严格 JSON（不要 markdown 代码块，不要任何解释）：\n" +
        '{"letters":[{"sourceType":"char|world_npc","secretCharId":"名士填对应secretCharId，否则空串","aliasName":"自拟匿名代号","paper":"paper-star|paper-abyss|paper-gold","stampName":"4字原创限定邮票名","stampMotif":"纹样ID","stampColor":"#色值","postmark":"发信驿站名","keepsake":"随信附寄小物","content":"170~290字书信正文"}]}';

      var rawReply = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: "请一次性生成这 " + totalCount + " 封完全匿名的慢信 JSON。" }
      ], o);

      var arr = parseLettersBatchSafe(rawReply);
      if (arr.length === 0) throw new Error("未能解析匿名来信，请稍后重试");

      var validPapers = { "paper-star": 1, "paper-abyss": 1, "paper-gold": 1 };
      var now = Date.now();
      var out = [];

      for (var k = 0; k < arr.length; k++) {
        var it = arr[k];
        if (!it || !String(it.content || "").trim()) continue;
        var matchedChar = null;
        if (it.sourceType === "char" || it.secretCharId) {
          var cidClean = String(it.secretCharId || "").replace(/^char_/, "");
          matchedChar = chosenChars.find(function (c) { return c.charIdStr === cidClean; }) || null;
        }
        var isChar = Boolean(matchedChar);
        var aliasName = sanitizeAnonymousAlias(it.aliasName, isChar ? matchedChar.name : "", k);
        var content = sanitizeAnonymousContent(it.content, isChar ? matchedChar.name : "");
        var stamp = pickStamp(it.stampId, k);
        var customStampName = String(it.stampName || stamp.name).trim().slice(0, 8);
        var customStampMotif = String(it.stampMotif || "star").trim().toLowerCase();
        var customStampColor = /^#[0-9a-f]{3,8}$/i.test(String(it.stampColor || "").trim()) ? String(it.stampColor).trim() : stamp.accent;
        var bespokeStampId = "custom_" + customStampName + "_" + customStampMotif;
        var threadKey = isChar ? ("anon_char_" + matchedChar.charIdStr) : ("anon_npc_" + aliasName);

        out.push({
          id: "l_anon_" + now + "_" + k,
          ownerScopeId: "__milvus_user__",
          threadKey: threadKey,
          fromId: isChar ? matchedChar.id : ("p_wnpc_" + now + "_" + k),
          fromName: aliasName,
          aliasName: aliasName,
          isAnonymous: true,
          revealed: false,
          secretAuthorType: isChar ? "char" : "world_npc",
          secretCharId: isChar ? matchedChar.charIdStr : "",
          secretRealName: isChar ? matchedChar.name : aliasName,
          toId: "__milvus_user__",
          toName: user.name,
          paper: validPapers[it.paper] ? it.paper : (["paper-star", "paper-abyss", "paper-gold"][k % 3]),
          stampId: it.stampName ? bespokeStampId : stamp.id,
          stampName: customStampName,
          stampMotif: customStampMotif,
          stampColor: customStampColor,
          postmark: String(it.postmark || stamp.region).trim().slice(0, 14),
          keepsake: String(it.keepsake || "一缕淡淡的松烟墨香").trim().slice(0, 28),
          waxSealed: true,
          content: content,
          image: "",
          starred: false,
          read: false,
          deliverAt: now - (arr.length - k) * 1000,
          createdAt: now - (arr.length - k) * 60000
        });
      }

      if (out.length === 0) throw new Error("匿名来信内容为空");
      return out;
    } finally {
      _postBusy = false;
    }
  }

  /**
   * 2) 定向或匿名回信：单次 API 结合历史往来信件脉络 + 5 维上下文生成名士/世界书人物长信回信
   */
  async function generateReplyLetter(charIdOpt, userLetter, threadHistory, opts) {
    var o = opts || {};
    var sea = global.StarIsleSeaAI;
    if (!sea) throw new Error("未加载 StarIsleSeaAI 模块");

    var cidClean = String(charIdOpt || "").replace(/^char_/, "");
    var isAnonymousReply = Boolean(o.keepAnonymous);
    var aliasHint = String(o.aliasName || "").trim();
    var histText = (Array.isArray(threadHistory) ? threadHistory : [])
      .slice(-4)
      .map(function (h) {
        return "[" + (h.fromName || "寄信人") + " -> " + (h.toName || "收信人") + "]：" + String(h.content || "").slice(0, 180);
      })
      .join("\n");

    var ctx = null;
    try {
      if (cidClean) ctx = await sea.collectCharSeaContext(cidClean);
    } catch (_) {
      ctx = null;
    }

    var user = ctx ? ctx.user : (await sea.syncIdentities()).userPersona;
    var stampIds = STAMP_CATALOG.map(function (s) { return s.id; }).join("|");
    var speakerLabel = ctx ? ctx.char.name : (aliasHint || "远方笔友");

    var sysPrompt =
      "你正在「星屿邮局」中给【" + user.name + "】回一封郑重而有活人感的书信。\n" +
      (ctx
        ? "【你的 6 维角色配置】\n" + buildCharProfileLines(ctx.char) +
          (ctx.worldBook ? "\n\n【世界书】\n" + ctx.worldBook.slice(0, 1000) : "") +
          (ctx.capsules ? "\n\n【伴侣记忆胶囊】\n" + ctx.capsules.slice(0, 600) : "") +
          (ctx.recentChat ? "\n\n【近期传讯】\n" + ctx.recentChat.slice(-420) : "")
        : "【你的身份】你是与收信人通信的东汉世界观匿名笔友「" + speakerLabel + "」，保持古风活人感与独立性格。") +
      (histText ? "\n\n【此前往来书信脉络】\n" + histText : "") +
      "\n\n【回信要求】\n" +
      "1. 紧扣收信人刚寄来的信件内容认真回应，同时自然分享一点你自己的近况或想法（180~340字，分 2~3 自然段，书信体，严禁恋爱脑油腻模板）。\n" +
      (isAnonymousReply
        ? "2. **继续保持匿名**：不要在正文和落款里直接暴露真名，沿用化名「" + (aliasHint || "故人") + "」。\n"
        : "2. 正常落款，口吻 100% 贴合角色性格。\n") +
      "3. 仅输出严格 JSON（不要 markdown 代码块）：\n" +
      '{"stampId":"' + stampIds + '选一","postmark":"发信驿站","keepsake":"随信附寄小物(6~18字)","content":"回信正文"}';

    var rawReply = await callLlm([
      { role: "system", content: sysPrompt },
      { role: "user", content: "【" + user.name + "刚寄给你的信】\n" + String((userLetter && userLetter.content) || "") }
    ], { customLlmFn: o.customLlmFn, maxTokens: 1200 });

    var parsedArr = parseLettersBatchSafe("[" + rawReply + "]");
    var parsed = parsedArr[0] || safeJsonParse(String(rawReply || "").replace(/```json|```/gi, "").trim(), null);
    var content = parsed && parsed.content
      ? String(parsed.content).trim()
      : String(rawReply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    if (!content) throw new Error("回信生成为空");
    if (isAnonymousReply && ctx) content = sanitizeAnonymousContent(content, ctx.char.name);

    var stamp = pickStamp(parsed && parsed.stampId, Math.floor(Math.random() * STAMP_CATALOG.length));
    return {
      fromId: ctx ? ctx.char.id : (o.fromId || "p_wnpc_reply"),
      fromName: isAnonymousReply ? (aliasHint || "匿名笔友") : speakerLabel,
      aliasName: isAnonymousReply ? (aliasHint || "匿名笔友") : "",
      isAnonymous: isAnonymousReply,
      revealed: !isAnonymousReply,
      secretAuthorType: ctx ? "char" : "world_npc",
      secretCharId: ctx ? ctx.char.charIdStr : "",
      secretRealName: speakerLabel,
      stampId: stamp.id,
      stampName: stamp.name,
      postmark: String((parsed && parsed.postmark) || stamp.region).trim().slice(0, 14),
      keepsake: String((parsed && parsed.keepsake) || "折得整整齐齐的宣纸边角").trim().slice(0, 28),
      waxSealed: true,
      content: content
    };
  }

  /**
   * 3) 名士视角私房信匣：单次 API 生成 3~4 封该名士与世界书故人/其他名士的往来书信
   */
  async function generateCharMailboxBatch(viewerCharId, opts) {
    if (_postBusy) throw new Error("邮驿正在整理私房信匣，请稍候");
    _postBusy = true;
    try {
      var o = opts || {};
      var sea = global.StarIsleSeaAI;
      if (!sea) throw new Error("未加载 StarIsleSeaAI 模块");
      var cidStr = String(viewerCharId || "").replace(/^char_/, "");
      var ctx = await sea.collectCharSeaContext(cidStr);
      var synced = await sea.syncIdentities();
      var others = (synced.characters || []).filter(function (c) { return c.charIdStr !== cidStr; }).map(function (c) { return c.name; }).slice(0, 6);
      var count = Math.max(3, Math.min(4, Number(o.count) || 3));
      var stampIds = STAMP_CATALOG.map(function (s) { return s.id; }).join("|");

      var sysPrompt =
        "你是「星屿邮局」档案官。现在请**一次性**生成【" + ctx.char.name + "】私房信匣里近期保存的 " + count + " 封真实书信（可以是别人寄给TA的，也可以是TA寄给别人的，收发双方为世界书中的故人、同僚、亲友或传讯中的其他名士" + (others.length ? "如：" + others.join("、") : "") + "）。\n" +
        "【" + ctx.char.name + "的 6 维角色配置】\n" + buildCharProfileLines(ctx.char) +
        (ctx.worldBook ? "\n\n【世界书】\n" + ctx.worldBook.slice(0, 1200) : "") +
        "\n\n【要求】每封 160~260 字，展现【" + ctx.char.name + "】独立鲜活的社交圈与世事羁绊，并附带一句TA在信笺角落写的简短眉批 `marginNote`（12~40字）。\n" +
        "仅输出严格 JSON（不要 markdown 代码块）：\n" +
        '{"letters":[{"direction":"in|out","partnerName":"对方姓名或身份","paper":"paper-star|paper-abyss|paper-gold","stampId":"' + stampIds + '选一","postmark":"驿站名","keepsake":"随信小物","marginNote":"名士眉批","content":"书信正文"}]}';

      var rawReply = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: "请生成这 " + count + " 封私房书信 JSON。" }
      ], o);

      var arr = parseLettersBatchSafe(rawReply);
      if (arr.length === 0) throw new Error("私房信匣返回为空");
      var now = Date.now();
      var validPapers = { "paper-star": 1, "paper-abyss": 1, "paper-gold": 1 };
      return arr.map(function (it, k) {
        var isIn = it.direction !== "out";
        var partner = String(it.partnerName || "洛阳故人").trim().slice(0, 14);
        var stamp = pickStamp(it.stampId, k);
        return {
          id: "l_cbox_" + cidStr + "_" + now + "_" + k,
          ownerScopeId: ctx.char.id,
          threadKey: "cbox_" + cidStr + "_" + partner,
          fromId: isIn ? ("p_partner_" + partner) : ctx.char.id,
          fromName: isIn ? partner : ctx.char.name,
          toId: isIn ? ctx.char.id : ("p_partner_" + partner),
          toName: isIn ? ctx.char.name : partner,
          isAnonymous: false,
          revealed: true,
          paper: validPapers[it.paper] ? it.paper : (["paper-star", "paper-abyss", "paper-gold"][k % 3]),
          stampId: stamp.id,
          stampName: stamp.name,
          postmark: String(it.postmark || stamp.region).trim().slice(0, 14),
          keepsake: String(it.keepsake || "一截褪色丝带").trim().slice(0, 28),
          marginNote: String(it.marginNote || "").trim().slice(0, 60),
          waxSealed: isIn,
          content: String(it.content || "").trim(),
          image: "",
          starred: false,
          read: !isIn,
          deliverAt: now - (k + 1) * 3600000,
          createdAt: now - (k + 1) * 86400000
        };
      });
    } finally {
      _postBusy = false;
    }
  }

  /**
   * 4) 存入小手机行囊（严格使用 backpackStore.addItems([item])）
   */
  async function saveLetterToBackpack(letter) {
    if (!letter || !letter.content) throw new Error("无效的信件");
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      throw new Error("未检测到行囊存储模块（backpackStore）");
    }
    var fromLabel = letter.revealed && letter.secretRealName ? letter.secretRealName : (letter.fromName || "匿名笔友");
    var item = {
      id: "star_letter_" + (letter.id || Date.now()),
      name: "《星屿慢信 · " + fromLabel + "》",
      category: "星屿邮局",
      desc: (letter.keepsake ? "【随信小物】" + letter.keepsake + " · " : "") + String(letter.content).slice(0, 120),
      icon: "✉️",
      image: letter.image || "",
      from: fromLabel,
      createdAt: Date.now()
    };
    await global.backpackStore.addItems([item]);
    return item;
  }

  global.StarIslePostAI = {
    version: "1.0.0",
    STAMP_CATALOG: STAMP_CATALOG,
    parseLettersBatchSafe: parseLettersBatchSafe,
    generateAnonymousInboxWave: generateAnonymousInboxWave,
    generateReplyLetter: generateReplyLetter,
    generateCharMailboxBatch: generateCharMailboxBatch,
    saveLetterToBackpack: saveLetterToBackpack
  };
})(typeof window !== "undefined" ? window : globalThis);

