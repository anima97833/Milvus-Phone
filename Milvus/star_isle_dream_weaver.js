/* ============================================================================
 * 星屿 · 自由织梦与无上限多幕剧场核心引擎 (Milvus/star_isle_dream_weaver.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；完全零 Emoji；独立模块化挂载 window.StarIsleDreamWeaver
 * 核心能力：
 *  1) 去晦涩、去模板化的 6 大真实感梦境基调（烟火微错位 / 旧忆重演 / 离谱轻喜剧 / 心防松动 / 暗流悬疑 / 自由脑洞）
 *  2) 自由织梦与潜意识念头植入（weaveAndPlantDream）：选名士、定场景、选身份、埋念头、实时追踪植入度
 *  3) 无上限多幕剧场推进器（advanceFreeDreamStep）：打破 3 幕封顶 + 滚动记忆压缩防 Token 膨胀
 *  4) 6 件规则改写型梦境道具（定格沙漏 OS 透视 / 半盏真话酿 / 换景折扇 / 逆转怀表 / 荒诞骰子 / 定梦青铜陀螺）
 *  5) 玩家自主收束唤醒（finishFreeDream）：输出植入判定、清晨现实切片与带真实机制词条的跨梦奇物
 * ============================================================================ */
(function (global) {
  "use strict";

  var _weaverBusy = false;

  var DREAM_TONES = {
    vivid_daily: {
      id: "vivid_daily",
      name: "烟火微错位",
      tag: "VIVID REALISM",
      desc: "90% 极度真实的生活烟火气 + 10% 微妙不戳破的梦境错位",
      guide: "【梦境基调：烟火微错位】像真人在深夜里会做的梦：90% 是极度真实可感的烟火细节（热茶水汽、纸张油墨、雨点敲瓦、人声嘈杂、角色的日常习惯与真实吐槽），但夹杂 10% 荒诞却没人戳破的梦境错位（例如推开账房门外面是海边、账本上的字会悄悄换位置、大晴天人人都撑着伞）。对话自然鲜活，严禁故作深沉。"
    },
    memory_replay: {
      id: "memory_replay",
      name: "旧忆重演",
      tag: "MEMORY REPLAY",
      desc: "重返某个具体旧日片段，改写当时未说出口的话或选择",
      guide: "【梦境基调：旧忆重演】把角色拉回一段有血有肉的过往具体场景（一场旧雨、一次旧宴、某个深夜的灯下），人物神态和语气贴合当时的心境，但因为玩家闯入而产生微妙偏差，让旧日遗憾或未说出口的话迎来改写机会。"
    },
    absurd_comedy: {
      id: "absurd_comedy",
      name: "离谱轻喜剧",
      tag: "ABSURD COMEDY",
      desc: "一本正经地胡说八道，正经名士撞上离谱梦境反差拉满",
      guide: "【梦境基调：离谱轻喜剧】模拟真实人类做梦时最常出现的荒唐情景（如严肃名士被迫在夜市摆摊算账、全员一本正经地配合荒谬规矩、动物或器物开口提要求）。人物性格与口吻依然保持 100% 贴人设，靠「正经人认真应对荒唐事」制造极强反差喜感。"
    },
    heart_probe: {
      id: "heart_probe",
      name: "心防松动",
      tag: "QUIET CONFESSION",
      desc: "深夜独处、雨夜共伞或微醺低防御情境，更适合套话与细腻拉扯",
      guide: "【梦境基调：心防松动】安静、私密、低防御的真实夜色场景。角色在梦里卸下三分平日的武装与体面，语气比清醒时松弛或诚实些许，但依然保留本人的克制、傲娇或嘴硬，绝不写廉价肉麻情话，重在真实的情绪暗涌与试探拉扯。"
    },
    mystery_thrill: {
      id: "mystery_thrill",
      name: "暗流悬疑",
      tag: "NOIR MYSTERY",
      desc: "找不到出口的回廊、多出来的密信、真假难辨的熟人，强剧情推理",
      guide: "【梦境基调：暗流悬疑】强剧情驱动的真实感悬疑梦（例如多出一封落款是自己的密信、府中所有人都坚称今天是昨天、某扇门后传来熟悉的声音）。每幕推进真实线索与悬念，不要用空洞玄学词汇敷衍。"
    },
    custom_au: {
      id: "custom_au",
      name: "自由脑洞",
      tag: "FREE SANDBOX",
      desc: "完全遵从你编造的任意世界观（现代/校园/公路/奇幻皆可）",
      guide: "【梦境基调：自由脑洞】100% 尊重用户设定的场景与世界观（无论是现代便利店、雨夜高铁、奇幻冒险还是东汉架空），让名士带着原本的性格、习惯和说话方式自然融入这套设定，产生鲜活的化学反应。"
    }
  };

  var PLAYER_ROLES = {
    self: { id: "self", label: "本尊现身", desc: "以你原本的样子直接出现在梦里" },
    disguise: { id: "disguise", label: "换身伪装", desc: "伪装成路人、掌柜、小厮或任意自定义身份" },
    voice: { id: "voice", label: "画外之声", desc: "不露面，以耳畔低语、纸条或风声介入梦境" }
  };

  var CHAOS_RULES = [
    "从这一刻起，梦里任何人说的反话或客套话都会立刻变成真的（例如说「我不饿」肚子立刻响成雷，说「我没事」茶杯当场炸开）。",
    "梦境的重力突然消失一半，桌上的文书、茶盏和披风全都慢悠悠飘到半空，两人得一边抓东西一边说话。",
    "梦主身边最常用的一件器物（如账本/折扇/佩剑/茶盏）突然长出脾气，开始用吐槽口吻揭穿主人的小心思。",
    "天上突然下起莫名其妙的雨（例如桂花糖雨或漫天飘落的空白纸条），每张纸条上都写着梦主今天心里闪过的一个碎念。",
    "梦里所有路人突然把梦主认成了完全不相干的身份（例如当红戏子或欠账食客），众人围上来一本正经地起哄。",
    "时间流速变得忽快忽慢，窗外三息之间从正午跳到深冬飘雪，屋里的炭盆却越烧越旺。"
  ];

  var DREAM_TOOLKIT = [
    {
      id: "tool_freeze",
      name: "定格沙漏",
      shortTag: "OS透视",
      maxUses: 2,
      stabilityDelta: -4,
      desc: "暂停时间 1 幕，偷看梦主此刻藏在心底未说出口的真实内心独白，且不被对方察觉"
    },
    {
      id: "tool_truth",
      name: "半盏真话酿",
      shortTag: "真话2幕",
      maxUses: 1,
      stabilityDelta: -8,
      desc: "接下来 2 幕梦主心防松动，对你的追问必须吐露一句平日嘴硬绝不承认的大实话"
    },
    {
      id: "tool_scene",
      name: "换景折扇",
      shortTag: "强行换景",
      maxUses: 2,
      stabilityDelta: -10,
      needsInput: true,
      inputPlaceholder: "输入你想瞬间切换的新场景（如：下雪的夜市、海边木屋）",
      desc: "无视当前逻辑，瞬间把整座梦境切换到你指定的新场景，看对方措手不及地适应"
    },
    {
      id: "tool_rewind",
      name: "逆转怀表",
      shortTag: "时间倒带",
      maxUses: 1,
      stabilityDelta: -12,
      desc: "真正回退上一幕结果并重演该节点，梦主会产生强烈既视感并隐约起疑"
    },
    {
      id: "tool_chaos",
      name: "荒诞骰子",
      shortTag: "乐子异变",
      maxUses: 2,
      stabilityDelta: -6,
      desc: "随机掷出一条离谱梦境规则，打破沉闷僵局，看正经名士如何手忙脚乱应对"
    },
    {
      id: "tool_anchor",
      name: "定梦青铜陀螺",
      shortTag: "稳梦+30",
      maxUses: 2,
      stabilityDelta: 30,
      desc: "瞬间稳住即将崩塌的梦境（稳定度 +30），并照出梦主潜意识里的一条隐藏细节"
    }
  ];

  var MECHANIC_TAGS = {
    truth_boost: { label: "破防吐真", hint: "让梦主在本幕不自觉吐露一句真话" },
    inception_boost: { label: "念头助推", hint: "大幅拉高潜意识念头的自然接受度（植入度 +15）" },
    stabilize: { label: "稳固梦界", hint: "稳住动荡的梦境边界（稳定度 +20）" },
    scene_twist: { label: "场景异变", hint: "令眼前空间发生一次意料之外的妙趣转折" },
    reveal_os: { label: "心声显影", hint: "触发一次梦主真实内心独白（innerThought）显影" }
  };

  var VALID_MOTIF_ICONS = [
    "hourglass", "mirror", "fish", "key", "umbrella", "moth",
    "bell", "river", "chess", "lantern", "moon_eye", "prism"
  ];

  var ANTI_CLICHE_RULES = [
    "【最高写作铁律 · 去晦涩与活人感】",
    "1. 严禁无故堆砌陈词滥调意象：禁止滥用「红帷幕、蓝漆木匣、停滞铜漏、雾面铜镜、倒流河、宿命齿轮、灵魂共振、眼底闪过一丝不易察觉的深情」等假大空套话。",
    "2. 像真实人类会做的梦一样写故事：有具体可触碰的动作、温度、食物/雨雾气味、生活琐碎与微妙错位，绝不写成云里雾里的抽象散文诗。",
    "3. 必须让角色大量开口说话！每幕正文 240~380 字，角色真实对白占比不少于 35%，严格贴合该名士的性格、口癖、身份与近期记忆胶囊，绝不 OOC、绝不写油腻霸总或肉麻恋爱脑。",
    "4. 仅输出严格合法的 JSON 对象，不要 Markdown 代码块、不要任何多余说明文字。"
  ].join("\n");

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function parseSingleObjectSafe(raw) {
    var cleaned = String(raw || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json|```/gi, "")
      .trim();
    var direct = safeJsonParse(cleaned, null);
    if (direct && typeof direct === "object" && !Array.isArray(direct)) return direct;
    var m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      var parsed = safeJsonParse(m[0], null);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    }
    return null;
  }

  function normalizeIcon(ic, idx) {
    var s = String(ic || "").trim().toLowerCase();
    if (VALID_MOTIF_ICONS.indexOf(s) >= 0) return s;
    return VALID_MOTIF_ICONS[(idx || 0) % VALID_MOTIF_ICONS.length];
  }

  function normalizeMechanicTag(tag) {
    var s = String(tag || "").trim().toLowerCase();
    if (MECHANIC_TAGS[s]) return s;
    var keys = Object.keys(MECHANIC_TAGS);
    return keys[Math.floor(Math.random() * keys.length)];
  }

  function getToolById(toolId) {
    for (var i = 0; i < DREAM_TOOLKIT.length; i++) {
      if (DREAM_TOOLKIT[i].id === toolId) return DREAM_TOOLKIT[i];
    }
    return null;
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function callLlmWithRetry(messages, opts) {
    var customFn = opts && typeof opts.customLlmFn === "function" ? opts.customLlmFn : null;
    var maxTokens = (opts && opts.maxTokens) || 1800;
    var lastErr = null;

    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        var reply = "";
        if (customFn) {
          reply = String((await customFn(messages)) || "");
        } else {
          if (typeof global.sendToLLM !== "function") {
            throw new Error("未配置大模型 API（window.sendToLLM 未就绪）");
          }
          reply = await new Promise(function (resolve, reject) {
            global.sendToLLM(
              messages,
              { disableMCP: true, temperature: 0.88, top_p: 0.93, max_tokens: maxTokens },
              function (res) { resolve(String(res || "")); },
              function (err) { reject(new Error(String(err || "LLM 调用失败"))); }
            );
          });
        }
        var parsed = parseSingleObjectSafe(reply);
        if (parsed && typeof parsed === "object") {
          return parsed;
        }
        lastErr = new Error("模型返回格式无法解析或为空");
      } catch (err) {
        lastErr = err;
        var msg = String((err && err.message) || err || "");
        if (msg.indexOf("未配置大模型") !== -1) break;
      }
      if (attempt === 0) {
        await delay(1200);
      }
    }
    throw lastErr || new Error("织梦演算失败，请稍后重试");
  }

  async function loadTargetContext(charIdOrName) {
    var sea = global.StarIsleSeaAI;
    var synced = (sea && typeof sea.syncIdentities === "function")
      ? await sea.syncIdentities()
      : { userPersona: { name: "主公" }, characters: [] };
    var userPersona = synced.userPersona || { name: "主公" };
    var chars = Array.isArray(synced.characters) ? synced.characters : [];
    var target = null;
    var key = String(charIdOrName || "").trim();
    if (key) {
      target = chars.find(function (c) {
        return String(c.charIdStr || "") === key ||
          String(c.charId || "") === key ||
          String(c.id || "") === key ||
          String(c.name || "") === key;
      }) || null;
    }
    var charBrief = "";
    var charSystemBlock = "";
    var recentChat = "";
    if (target) {
      var cidKey = String(target.charIdStr || target.charId || target.id || "").replace(/^char_/, "");
      var sixLines = [
        "- 角色姓名与ID：" + target.name + "（ID：" + cidKey + "）"
      ];
      if (target.mbti) sixLines.push("- MBTI 性格类型：" + target.mbti);
      if (target.constellation) sixLines.push("- 星座：" + target.constellation);
      if (target.speakingStyle) sixLines.push("- 语言风格与说话口吻（极度重要，梦中所有台词与内心OS必须100%严格遵从）：" + String(target.speakingStyle).slice(0, 300));
      if (target.personality) sixLines.push("- 性格特点：" + String(target.personality).slice(0, 260));
      if (target.background) sixLines.push("- 个人背景：" + String(target.background).slice(0, 360));

      charSystemBlock = [
        "【目标名士完整 6 维配置（最高优先级，所有梦中台词、称呼、口癖、情绪反应必须严格贴合此人设，绝不可写成通用古风腔或换了个人）】",
        sixLines.join("\n")
      ].join("\n");

      var capParts = [];
      if (sea && typeof sea.readCapsulesForChar === "function") {
        try {
          var caps = await sea.readCapsulesForChar(cidKey);
          if (Array.isArray(caps) && caps.length > 0) {
            var capTxt = caps.slice(0, 3).map(function (x) {
              return String(x.summary || x.content || x.title || "").slice(0, 140);
            }).filter(Boolean).join("；");
            if (capTxt) capParts.push("近期记忆胶囊：" + capTxt);
          }
        } catch (_) {}
      }
      if (sea && typeof sea.readRecentChatTranscript === "function") {
        try {
          recentChat = String((await sea.readRecentChatTranscript(cidKey, target.name, userPersona.name)) || "").slice(0, 620);
        } catch (_) {}
      }
      charBrief = sixLines.join("\n") + (capParts.length ? "\n- " + capParts.join("\n- ") : "");
    }
    var wbSummary = (sea && typeof sea.readWorldBookSummary === "function")
      ? String((await sea.readWorldBookSummary(900)) || "")
      : "";
    return {
      userPersona: userPersona,
      targetChar: target,
      charBrief: charBrief,
      charSystemBlock: charSystemBlock,
      recentChat: recentChat,
      wbSummary: wbSummary
    };
  }

  /**
   * 滚动记忆压缩：超过 3 幕时，将旧幕（除最近 2 幕外）折叠进 storyMemory（<= 350 字）
   */
  function buildRollingMemory(session) {
    var log = Array.isArray(session.actsLog) ? session.actsLog.filter(function (a) { return a && !a.rewound; }) : [];
    var existingMem = String(session.storyMemory || "").trim();
    if (log.length <= 2) {
      return {
        storyMemory: existingMem,
        recentText: log.map(function (a) {
          return "【第" + a.act + "幕 · " + (a.sceneTitle || "") + "】" +
            (a.playerAction ? "\n玩家行动：" + a.playerAction : "") +
            "\n剧情：" + String(a.narration || "").slice(0, 340);
        }).join("\n\n")
      };
    }

    var older = log.slice(0, log.length - 2);
    var recent = log.slice(log.length - 2);
    var olderLines = older.map(function (a) {
      return "第" + a.act + "幕(" + (a.sceneTitle || "") + ")：" + String(a.summary || a.narration || "").slice(0, 62);
    });
    var mergedMem = olderLines.join(" -> ");
    if (mergedMem.length > 350) {
      mergedMem = "…" + mergedMem.slice(mergedMem.length - 348);
    }

    var recentText = recent.map(function (a) {
      return "【第" + a.act + "幕 · " + (a.sceneTitle || "") + "】" +
        (a.playerAction ? "\n玩家行动：" + a.playerAction : "") +
        (a.usedToolName ? "（使用道具：" + a.usedToolName + "）" : "") +
        "\n剧情：" + String(a.narration || "").slice(0, 340);
    }).join("\n\n");

    return {
      storyMemory: mergedMem,
      recentText: recentText
    };
  }

  function createEmptyToolUsage() {
    var u = {};
    for (var i = 0; i < DREAM_TOOLKIT.length; i++) u[DREAM_TOOLKIT[i].id] = 0;
    return u;
  }

  /**
   * 1. 自由织梦并植入（weaveAndPlantDream）
   * 用户指定名士、梦境基调、场景剧本、入梦身份与潜意识植入念头 -> 生成专属梦核 + 第 1 幕开场
   */
  async function weaveAndPlantDream(opts) {
    if (_weaverBusy) throw new Error("织梦回路正在运转中，请稍候");
    _weaverBusy = true;
    try {
      var targetCharId = String((opts && opts.targetCharId) || "").trim();
      var targetCharName = String((opts && opts.targetCharName) || "").trim();
      var toneKey = DREAM_TONES[opts && opts.tone] ? opts.tone : "vivid_daily";
      var toneObj = DREAM_TONES[toneKey];
      var premise = String((opts && opts.premise) || "").trim();
      var playerRole = PLAYER_ROLES[opts && opts.playerRole] ? opts.playerRole : "self";
      var disguiseLabel = String((opts && opts.disguiseLabel) || "").trim();
      var inceptionSeed = String((opts && opts.inceptionSeed) || "").trim();

      var ctx = await loadTargetContext(targetCharId || targetCharName);
      var targetName = (ctx.targetChar && ctx.targetChar.name) || targetCharName || "梦中故人";
      var targetIdStr = (ctx.targetChar && String(ctx.targetChar.charIdStr || ctx.targetChar.charId || "")) || targetCharId;

      var roleDesc = playerRole === "self"
        ? "玩家「" + ctx.userPersona.name + "」以本尊样貌直接出现在梦里"
        : playerRole === "disguise"
          ? "玩家「" + ctx.userPersona.name + "」换身伪装成了「" + (disguiseLabel || "一位眼熟的陌生过客") + "」，对方起初并未一眼认出"
          : "玩家「" + ctx.userPersona.name + "」不露面，以「画外之声 / 梦中字条 / 耳畔低语」的形式介入对方梦境";

      var initRecog = playerRole === "self" ? "recognized" : (playerRole === "disguise" ? "deja_vu" : "stranger");
      var sceneLabel = premise ? premise.slice(0, 26) : (targetName + "的今夜梦境");

      var sysPrompt = [
        "你是「星屿·织梦工坊」的互动梦境导演，正在为玩家把一段定制梦境悄悄编织并植入目标名士的今晚睡眠中。",
        ctx.charSystemBlock || "",
        toneObj.guide,
        ANTI_CLICHE_RULES
      ].filter(Boolean).join("\n\n");

      var userPrompt = [
        ctx.wbSummary ? "【世界书背景】" + ctx.wbSummary : "",
        "【目标梦主】" + targetName + (ctx.charBrief ? "（" + ctx.charBrief + "）" : ""),
        ctx.recentChat ? "【近期传讯氛围参考】\n" + ctx.recentChat : "",
        "【玩家身份与入梦方式】" + roleDesc,
        premise ? "【玩家编造的梦境场景与开场剧本（务必忠实还原并自然展开）】\n" + premise : "【开场要求】请结合目标名士的近况与性格，为其编织一个真实、有生活呼吸感又带一丝梦境错位的开场场景。",
        inceptionSeed
          ? "【玩家想悄悄植入的潜意识念头（不要在第 1 幕直接说破，让角色先处在尚未察觉的自然状态，留出给玩家慢慢引导的空间）】" + inceptionSeed
          : "",
        "请生成这颗定制梦核的标题、开场第 1 幕正文（240~360字，包含角色自然开口说出的真实台词）以及 3 个差异化行动选项。",
        '严格返回 JSON：{"dreamTitle":"4~10字有画面感的梦境标题","currentScene":"4~14字当前具体场景名","sceneTitle":"4~8字第一幕小标题","narration":"240~360字第一幕正文（含真实对白与细节）","summary":"<=60字本幕摘要","moodColor":"#a78bfa","recognition":"stranger|deja_vu|recognized","inceptionProgress":10,"choices":["选项1（顺势互动）","选项2（搞事或出人意料）","选项3（试探或推进念头）"]}'
      ].filter(Boolean).join("\n\n");

      var parsed = await callLlmWithRetry([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 1600 });

      if (!parsed.narration) {
        throw new Error("织梦开场生成异常，请重试");
      }

      var now = Date.now();
      var finalRecog = ["stranger", "deja_vu", "recognized"].indexOf(parsed.recognition) >= 0 ? parsed.recognition : initRecog;
      var choices = Array.isArray(parsed.choices)
        ? parsed.choices.map(function (x) { return String(x || "").trim(); }).filter(Boolean).slice(0, 3)
        : [];
      if (choices.length === 0) {
        choices = [
          "顺着眼前的话茬自然接下去",
          "故意做一件打破梦境常理的小动作",
          "试探性地抛出一个对方平时会回避的问题"
        ];
      }

      var act1 = {
        act: 1,
        sceneTitle: String(parsed.sceneTitle || "入梦初景").trim().slice(0, 16),
        narration: String(parsed.narration || "").trim(),
        innerThought: "",
        summary: String(parsed.summary || String(parsed.narration || "").slice(0, 58)).trim(),
        playerAction: premise ? "织梦植入：" + premise.slice(0, 40) : "悄悄潜入今夜梦境",
        usedToolId: "",
        usedToolName: "",
        choices: choices
      };

      var session = {
        version: 2,
        mode: "weave",
        tone: toneKey,
        weaverConfig: {
          targetCharId: targetIdStr,
          targetCharName: targetName,
          premise: premise,
          playerRole: playerRole,
          disguiseLabel: disguiseLabel,
          inceptionSeed: inceptionSeed
        },
        act: 1,
        stability: 82,
        recognition: finalRecog,
        inceptionProgress: inceptionSeed ? Math.max(5, Math.min(25, Number(parsed.inceptionProgress) || 12)) : 0,
        currentScene: String(parsed.currentScene || sceneLabel).trim().slice(0, 22),
        activeEffects: {
          truthTurns: 0,
          timeFrozen: false,
          chaosRule: ""
        },
        toolUsage: createEmptyToolUsage(),
        storyMemory: "",
        actsLog: [act1],
        status: "active",
        inceptionOutcome: "",
        endingType: "",
        filmTitle: "",
        wakeRipple: "",
        lootItem: null
      };

      var dreamObj = {
        id: "dw_" + now + "_" + Math.floor(Math.random() * 1000),
        ownerScopeId: "__milvus_user__",
        type: "dream",
        dreamType: "woven_dream",
        title: String(parsed.dreamTitle || (targetName + "的定制之梦")).trim().slice(0, 20),
        author: targetName,
        authorCharId: targetIdStr,
        content: premise || String(parsed.summary || parsed.narration).slice(0, 120),
        moodColor: /^#[0-9a-f]{6}$/i.test(String(parsed.moodColor || "")) ? parsed.moodColor : "#818cf8",
        motifs: [
          { icon: "lantern", label: toneObj.name, meaning: "自由织梦基调" },
          { icon: "key", label: PLAYER_ROLES[playerRole].label, meaning: "织梦者入梦身份" },
          { icon: "prism", label: inceptionSeed ? "潜意识念头" : "自由漫游", meaning: inceptionSeed ? inceptionSeed.slice(0, 18) : "无上限多幕推演" }
        ],
        interventions: [],
        parentIds: [],
        archived: false,
        diveSession: session,
        createdAt: now
      };

      return {
        dream: dreamObj,
        session: session,
        step: act1
      };
    } finally {
      _weaverBusy = false;
    }
  }

  /**
   * 引擎层硬状态机：在调 LLM 前先真实改写道具状态
   */
  function applyToolMechanicsBeforeStep(session, toolId, toolInput, pocketItem) {
    var directives = [];
    var stabilityShift = 0;
    var inceptionShift = 0;
    var usedToolName = "";
    var rewoundFromAct = 0;

    // 先衰减上一幕遗留状态
    var nextEffects = {
      truthTurns: Math.max(0, Number((session.activeEffects && session.activeEffects.truthTurns) || 0)),
      timeFrozen: false,
      chaosRule: ""
    };
    var usage = Object.assign(createEmptyToolUsage(), session.toolUsage || {});
    var nextRecognition = session.recognition || "deja_vu";
    var nextScene = session.currentScene || "";

    // 1) 内置规则改写道具
    if (toolId) {
      var tool = getToolById(toolId);
      if (tool) {
        if ((usage[toolId] || 0) >= tool.maxUses) {
          throw new Error("「" + tool.name + "」在本场梦境的使用次数已用完");
        }
        usage[toolId] = (usage[toolId] || 0) + 1;
        usedToolName = tool.name;
        stabilityShift += tool.stabilityDelta;

        if (toolId === "tool_freeze") {
          nextEffects.timeFrozen = true;
          directives.push("【最高优先级道具生效：定格沙漏（时间静止）】本幕整个梦境时间瞬间冻结！梦主保持原姿势一动不动，完全察觉不到玩家的行动。玩家可自由走近查看对方衣袖/案头物件或暗中布置；你【必须】在 JSON 的 innerThought 字段输出 45~90 字「梦主此刻被定格在脑海里的真实内心独白 OS」（最真实、嘴硬背后藏不住的想法）。");
        } else if (toolId === "tool_truth") {
          nextEffects.truthTurns = 2;
          directives.push("【最高优先级道具生效：半盏真话酿（2 幕真话状态开启）】梦主喝下或闻到这缕酒香后防线大松！本幕中梦主面对玩家的话语【必须】脱口而出至少一句平日绝不肯承认的大实话，说完自己还会微微一怔或别扭掩饰。");
        } else if (toolId === "tool_scene") {
          var targetScene = String(toolInput || "").trim() || "飘着细雪的深夜灯市";
          nextScene = targetScene;
          directives.push("【最高优先级道具生效：换景折扇（强行换景）】随着折扇一挥，四周墙壁与天色像画卷般撕开，整座梦境瞬间切换为「" + targetScene + "」！梦主会先愣住半拍，随后顺着梦境的自洽本能，在这个全新场景里继续与你交锋或同行。");
        } else if (toolId === "tool_rewind") {
          var activeActs = (session.actsLog || []).filter(function (a) { return a && !a.rewound; });
          if (activeActs.length > 0) {
            var lastActObj = activeActs[activeActs.length - 1];
            lastActObj.rewound = true;
            rewoundFromAct = lastActObj.act;
          }
          if (nextRecognition === "stranger") nextRecognition = "deja_vu";
          else if (nextRecognition === "deja_vu") nextRecognition = "recognized";
          directives.push("【最高优先级道具生效：逆转怀表（时间倒带重演）】时间硬生生倒退回上一刻！刚才发生的结果被抹去重来，但梦主眉心微蹙，产生了极强的「既视感」（隐约脱口而出：刚才是不是发生过一模一样的事？）。请按玩家本次的新行动走出截然不同的新分支！");
        } else if (toolId === "tool_chaos") {
          var rule = CHAOS_RULES[Math.floor(Math.random() * CHAOS_RULES.length)];
          nextEffects.chaosRule = rule;
          directives.push("【最高优先级道具生效：荒诞骰子（梦境失控喜剧规则）】立刻在当前场景触发以下荒诞规则：" + rule + " 请写出正经名士一本正经应对这个离谱变故的生动反应与对白！");
        } else if (toolId === "tool_anchor") {
          directives.push("【最高优先级道具生效：定梦青铜陀螺（稳梦 + 线索显影）】旋转的陀螺稳住了晃动的梦境边界，同时照出了梦主潜意识里此刻最在意的一件隐藏物件或秘密线索，自然呈现在场景中。");
        }
      }
    }

    // 2) 若上一幕开启的真话酿仍有剩余幕数
    if (nextEffects.truthTurns > 0 && toolId !== "tool_truth") {
      directives.push("【持续状态生效：真话酿余韵（剩 " + nextEffects.truthTurns + " 幕）】梦主依然处于低防备真话状态，对玩家的试探难以撒谎，容易漏出真心话。");
    }

    // 3) 跨梦行囊奇物（带真实机制词条）
    if (pocketItem && pocketItem.name) {
      usedToolName = usedToolName ? (usedToolName + " + " + pocketItem.name) : pocketItem.name;
      var mTag = pocketItem.mechanicTag || "";
      if (mTag === "inception_boost") inceptionShift += 15;
      else if (mTag === "stabilize") stabilityShift += 20;
      else if (mTag === "reveal_os") nextEffects.timeFrozen = true;
      directives.push(
        "【跨梦奇物触发】玩家从梦境行囊抛出了「" + pocketItem.name + "」（来源：" + (pocketItem.originChar || "异梦") + "；特性：" + (pocketItem.effectHint || pocketItem.description || "引发梦境异变") + "）。请让这件奇物立刻在现场引发真实可感的连锁反应，不要一笔带过！" +
        (mTag === "reveal_os" ? "同时必须在 innerThought 字段输出梦主的真实内心独白！" : "")
      );
    }

    return {
      directives: directives,
      stabilityShift: stabilityShift,
      inceptionShift: inceptionShift,
      usedToolName: usedToolName,
      nextEffects: nextEffects,
      nextUsage: usage,
      nextRecognition: nextRecognition,
      nextScene: nextScene,
      rewoundFromAct: rewoundFromAct
    };
  }

  /**
   * 2. 无上限多幕推演（advanceFreeDreamStep）
   * 支持任意第 N 幕继续游玩（不再锁死 3 幕），兼容旧梦核自动升级为 v2 会话
   */
  async function advanceFreeDreamStep(opts) {
    if (_weaverBusy) throw new Error("脑波剧场正在推演本幕，请稍候");
    _weaverBusy = true;
    try {
      var dream = opts && opts.dream;
      if (!dream) throw new Error("缺少目标梦核");
      var rawSession = (opts && opts.session) || {};
      var session = JSON.parse(JSON.stringify(rawSession));

      // 自动升级旧版会话或初始化全新潜入会话
      session.version = 2;
      session.mode = session.mode || (dream.dreamType === "woven_dream" ? "weave" : "dive");
      session.tone = DREAM_TONES[session.tone] ? session.tone : "vivid_daily";
      session.actsLog = Array.isArray(session.actsLog) ? session.actsLog : [];
      session.stability = typeof session.stability === "number" ? session.stability : 80;
      session.recognition = ["stranger", "deja_vu", "recognized"].indexOf(session.recognition) >= 0 ? session.recognition : "deja_vu";
      session.inceptionProgress = typeof session.inceptionProgress === "number" ? session.inceptionProgress : 0;
      session.currentScene = session.currentScene || dream.title || "梦境现场";
      session.activeEffects = session.activeEffects || { truthTurns: 0, timeFrozen: false, chaosRule: "" };
      session.toolUsage = Object.assign(createEmptyToolUsage(), session.toolUsage || {});

      var playerAction = String((opts && opts.playerAction) || "").trim();
      var toolId = String((opts && opts.toolId) || "").trim();
      var toolInput = String((opts && opts.toolInput) || "").trim();
      var pocketItem = (opts && opts.usedItem) || null;

      var mech = applyToolMechanicsBeforeStep(session, toolId, toolInput, pocketItem);
      session.toolUsage = mech.nextUsage;
      session.recognition = mech.nextRecognition;
      session.currentScene = mech.nextScene;
      session.activeEffects = mech.nextEffects;
      var preStability = Math.max(0, Math.min(100, session.stability + mech.stabilityShift));

      var activeCount = session.actsLog.filter(function (a) { return a && !a.rewound; }).length;
      var nextAct = activeCount + 1;
      var toneObj = DREAM_TONES[session.tone] || DREAM_TONES.vivid_daily;

      var targetKey = (session.weaverConfig && (session.weaverConfig.targetCharId || session.weaverConfig.targetCharName)) || dream.authorCharId || dream.author || "";
      var ctx = await loadTargetContext(targetKey);
      var rolling = buildRollingMemory(session);
      session.storyMemory = rolling.storyMemory;

      var inceptionSeed = (session.weaverConfig && session.weaverConfig.inceptionSeed) || "";
      var sysPrompt = [
        "你是「星屿·梦树」无上限互动梦境剧场导演。本次梦境没有三幕限制，请随着玩家的动作、台词与道具自由推进鲜活剧情，不要擅自强行惊醒结束。",
        ctx.charSystemBlock || "",
        toneObj.guide,
        ANTI_CLICHE_RULES
      ].filter(Boolean).join("\n\n");

      var userPrompt = [
        "【梦核标题】《" + (dream.title || "今夜之梦") + "》 · 梦主：" + ((ctx.targetChar && ctx.targetChar.name) || dream.author || "故人"),
        ctx.charBrief ? "【梦主档案】\n" + ctx.charBrief : "",
        ctx.recentChat ? "【近期真实传讯语感示范（模仿其称呼、断句与口吻）】\n" + ctx.recentChat : "",
        "【原梦底本】" + String(dream.content || "").slice(0, 260),
        "【潜入者（玩家）】" + ctx.userPersona.name + (session.weaverConfig && session.weaverConfig.playerRole === "disguise" ? "（伪装身份：" + (session.weaverConfig.disguiseLabel || "陌生过客") + "）" : (session.weaverConfig && session.weaverConfig.playerRole === "voice" ? "（画外之声，未露面）" : "")),
        "【当前状态】第 " + nextAct + " 幕 | 当前场景：" + session.currentScene + " | 稳定度：" + preStability + "/100 | 认知度：" + session.recognition + (inceptionSeed ? " | 潜意识念头「" + inceptionSeed + "」当前植入度：" + session.inceptionProgress + "%" : ""),
        rolling.storyMemory ? "【前情滚动压缩摘要】" + rolling.storyMemory : "",
        rolling.recentText ? "【最近剧情现场】\n" + rolling.recentText : "",
        playerAction ? "【玩家本幕行动 / 台词】" + playerAction : "【玩家动作】刚滑入梦境现场，打量四周与梦主",
        mech.directives.length > 0 ? mech.directives.join("\n") : "",
        "【输出要求】正文 240~380 字，必须有角色活灵活现的真实对白与动作反应；给出 3 个各有乐趣的下一步选项（顺势互动 / 搞事或出人意料 / 试探心意）；stabilityDelta 为 -18~+12 整数" + (inceptionSeed ? "；inceptionDelta 为 -10~+25 整数（引导自然加分，生硬说教或惹对方起疑扣分）" : "") + "。",
        '严格返回 JSON：{"sceneTitle":"4~8字本幕小标题","currentScene":"4~14字当前场景名","narration":"240~380字本幕正文","innerThought":"仅定格沙漏或心声显影时填45~90字梦主内心OS，否则留空串","summary":"<=60字本幕摘要","stabilityDelta":0,"inceptionDelta":0,"recognition":"stranger|deja_vu|recognized","choices":["选项1","选项2","选项3"]}'
      ].filter(Boolean).join("\n\n");

      var parsed = await callLlmWithRetry([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 1700 });

      if (!parsed.narration) {
        throw new Error("本幕剧情演算异常，请重试");
      }

      var sDelta = Math.max(-20, Math.min(15, Number(parsed.stabilityDelta) || 0));
      var newStability = Math.max(0, Math.min(100, preStability + sDelta));
      var iDelta = inceptionSeed ? Math.max(-15, Math.min(28, Number(parsed.inceptionDelta) || 0)) : 0;
      var newInception = inceptionSeed ? Math.max(0, Math.min(100, session.inceptionProgress + mech.inceptionShift + iDelta)) : 0;
      var newRecog = ["stranger", "deja_vu", "recognized"].indexOf(parsed.recognition) >= 0 ? parsed.recognition : session.recognition;

      // 消耗 1 幕真话酿剩余回合
      if (session.activeEffects.truthTurns > 0) {
        session.activeEffects.truthTurns = Math.max(0, session.activeEffects.truthTurns - 1);
      }

      var innerThought = String(parsed.innerThought || "").trim();
      if (session.activeEffects.timeFrozen && !innerThought) {
        innerThought = "（被定格的思绪里掠过一丝未说出口的动摇——这个人怎么偏偏在此刻出现，倒让人不知该如何藏住刚才那点念头。）";
      }

      var choices = Array.isArray(parsed.choices)
        ? parsed.choices.map(function (x) { return String(x || "").trim(); }).filter(Boolean).slice(0, 3)
        : [];
      if (choices.length === 0) {
        choices = [
          "顺着对方的反应继续追问细节",
          "换个意想不到的方式打破眼下气氛",
          "趁机把想说的话悄悄递过去"
        ];
      }

      var stepObj = {
        act: nextAct,
        sceneTitle: String(parsed.sceneTitle || ("第 " + nextAct + " 幕")).trim().slice(0, 16),
        currentScene: String(parsed.currentScene || session.currentScene).trim().slice(0, 22),
        narration: String(parsed.narration || "").trim(),
        innerThought: innerThought,
        summary: String(parsed.summary || String(parsed.narration || "").slice(0, 58)).trim(),
        playerAction: playerAction || (mech.usedToolName ? ("使用「" + mech.usedToolName + "」") : "切入梦境现场"),
        usedToolId: toolId,
        usedToolName: mech.usedToolName,
        rewoundFromAct: mech.rewoundFromAct,
        chaosRule: session.activeEffects.chaosRule || "",
        choices: choices
      };

      session.act = nextAct;
      session.stability = newStability;
      session.inceptionProgress = newInception;
      session.recognition = newRecog;
      session.currentScene = stepObj.currentScene;
      session.actsLog.push(stepObj);

      // 若稳定度跌至 0，自动转入终幕惊醒结算
      if (newStability <= 0) {
        var finishRes = await finishFreeDream({
          dream: dream,
          session: session,
          reason: "collapsed",
          customLlmFn: opts && opts.customLlmFn
        });
        return finishRes;
      }

      return {
        session: session,
        step: stepObj,
        finished: false,
        alarm: newStability <= 20
      };
    } finally {
      _weaverBusy = false;
    }
  }

  /**
   * 3. 玩家自主收束唤醒（finishFreeDream / The Kick）
   * 在任意幕数由玩家主动触发，或在稳定度归零时自动触发
   */
  async function finishFreeDream(opts) {
    var alreadyBusy = _weaverBusy;
    if (!alreadyBusy) _weaverBusy = true;
    try {
      var dream = opts && opts.dream;
      if (!dream) throw new Error("缺少目标梦核");
      var session = JSON.parse(JSON.stringify((opts && opts.session) || {}));
      var reason = String((opts && opts.reason) || "user_kick");
      var wakeAction = String((opts && opts.wakeAction) || "").trim();
      var toneObj = DREAM_TONES[session.tone] || DREAM_TONES.vivid_daily;

      var targetKey = (session.weaverConfig && (session.weaverConfig.targetCharId || session.weaverConfig.targetCharName)) || dream.authorCharId || dream.author || "";
      var ctx = await loadTargetContext(targetKey);
      var rolling = buildRollingMemory(session);
      var inceptionSeed = (session.weaverConfig && session.weaverConfig.inceptionSeed) || "";
      var prog = Number(session.inceptionProgress || 0);

      var expectedOutcome = reason === "collapsed"
        ? "collapsed"
        : (inceptionSeed
          ? (prog >= 75 ? "implanted" : (prog >= 40 ? "echoed" : "seen_through"))
          : "implanted");

      var sysPrompt = [
        "你是「星屿·梦树」终幕收束导演。玩家已主动触发「收束唤醒（The Kick）」或梦境迎来自然尾声。",
        ctx.charSystemBlock || "",
        toneObj.guide,
        ANTI_CLICHE_RULES
      ].filter(Boolean).join("\n\n");

      var userPrompt = [
        "【梦核标题】《" + (dream.title || "今夜之梦") + "》 · 梦主：" + ((ctx.targetChar && ctx.targetChar.name) || dream.author || "故人"),
        ctx.charBrief ? "【梦主档案】" + ctx.charBrief : "",
        "【潜入者】" + ctx.userPersona.name + " | 共经历了 " + (session.act || 1) + " 幕 | 最终认知度：" + (session.recognition || "deja_vu"),
        inceptionSeed ? "【玩家植入的潜意识念头】「" + inceptionSeed + "」| 最终植入度：" + prog + "%（建议判定：" + expectedOutcome + "）" : "",
        rolling.storyMemory ? "【前情摘要】" + rolling.storyMemory : "",
        rolling.recentText ? "【最后几幕现场】\n" + rolling.recentText : "",
        wakeAction ? "【玩家告别/唤醒动作】" + wakeAction : (reason === "collapsed" ? "【唤醒方式】梦境稳定度耗尽，剧烈晃动中猛然惊醒" : "【唤醒方式】玩家主动制造一声清脆坠落或告别，让这场梦体面而有余韵地收尾"),
        "请生成：终幕收尾正文（240~340字，含最后一句有余韵的对白）、次日清晨醒来后的现实切片（80~140字，活人感极强，体现念头植入后的微妙影响）以及 1 件带真实机制词条的跨梦奇物。",
        '严格返回 JSON：{"sceneTitle":"4~8字终幕小标题","narration":"240~340字终幕收束与惊醒正文","summary":"<=60字终幕摘要","endingType":"圆满落幕|惊悸坠落|偷天换日|共梦迷失","inceptionOutcome":"implanted|echoed|seen_through|collapsed","filmTitle":"4~10字梦境档案片名","wakeRipple":"80~140字名士次日清晨醒来后的真实反应切片","lootItem":{"name":"4~8字奇物名","icon":"hourglass|mirror|fish|key|umbrella|moth|bell|river|chess|lantern|moon_eye|prism","mechanicTag":"truth_boost|inception_boost|stabilize|scene_twist|reveal_os","effectHint":"14~32字带入他人梦境时的真实效果描述"}}'
      ].filter(Boolean).join("\n\n");

      var parsed = await callLlmWithRetry([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 1700 });

      var nextAct = (session.actsLog ? session.actsLog.filter(function (a) { return a && !a.rewound; }).length : 0) + 1;
      var validEndings = ["圆满落幕", "惊悸坠落", "偷天换日", "共梦迷失"];
      var endingType = reason === "collapsed"
        ? "惊悸坠落"
        : (validEndings.indexOf(parsed.endingType) >= 0 ? parsed.endingType : "圆满落幕");
      var validOutcomes = ["implanted", "echoed", "seen_through", "collapsed"];
      var inceptionOutcome = validOutcomes.indexOf(parsed.inceptionOutcome) >= 0 ? parsed.inceptionOutcome : expectedOutcome;

      var lootRaw = parsed.lootItem || {};
      var mTag = normalizeMechanicTag(lootRaw.mechanicTag);
      var lootItem = {
        id: "pocket_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        name: String(lootRaw.name || ("梦余·" + (dream.title || "微光信物"))).trim().slice(0, 14),
        icon: normalizeIcon(lootRaw.icon, nextAct),
        mechanicTag: mTag,
        mechanicLabel: MECHANIC_TAGS[mTag].label,
        originDream: dream.title || "今夜之梦",
        originChar: (ctx.targetChar && ctx.targetChar.name) || dream.author || "十三州潜流",
        effectHint: String(lootRaw.effectHint || MECHANIC_TAGS[mTag].hint).trim().slice(0, 64),
        savedToBackpack: false,
        createdAt: Date.now()
      };

      var finalStep = {
        act: nextAct,
        sceneTitle: String(parsed.sceneTitle || "梦醒时分").trim().slice(0, 16),
        currentScene: session.currentScene || "",
        narration: String(parsed.narration || "一声轻响落下，梦境的边角如水雾散去，你从对方的梦里抽身而出。").trim(),
        innerThought: "",
        summary: String(parsed.summary || "梦境收束，各自醒来。").trim(),
        playerAction: wakeAction || (reason === "collapsed" ? "梦境崩塌惊醒" : "收束唤醒（The Kick）"),
        usedToolId: "",
        usedToolName: "",
        choices: []
      };

      session.act = nextAct;
      session.status = "finished";
      session.endingType = endingType;
      session.inceptionOutcome = inceptionOutcome;
      session.filmTitle = String(parsed.filmTitle || dream.title || "今夜未央").trim().slice(0, 16);
      session.wakeRipple = String(parsed.wakeRipple || "次日清晨推开窗，梦里的细节散了大半，心里却莫名留着一点挥之不去的念头。").trim();
      session.lootItem = lootItem;
      session.actsLog = Array.isArray(session.actsLog) ? session.actsLog : [];
      session.actsLog.push(finalStep);

      return {
        session: session,
        step: finalStep,
        finished: true,
        endingType: endingType,
        inceptionOutcome: inceptionOutcome,
        filmTitle: session.filmTitle,
        wakeRipple: session.wakeRipple,
        lootItem: lootItem
      };
    } finally {
      if (!alreadyBusy) _weaverBusy = false;
    }
  }

  global.StarIsleDreamWeaver = {
    version: "2.0.0",
    DREAM_TONES: DREAM_TONES,
    PLAYER_ROLES: PLAYER_ROLES,
    DREAM_TOOLKIT: DREAM_TOOLKIT,
    MECHANIC_TAGS: MECHANIC_TAGS,
    weaveAndPlantDream: weaveAndPlantDream,
    advanceFreeDreamStep: advanceFreeDreamStep,
    finishFreeDream: finishFreeDream,
    buildRollingMemory: buildRollingMemory
  };
})(typeof window !== "undefined" ? window : globalThis);

