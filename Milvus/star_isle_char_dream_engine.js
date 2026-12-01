/* ============================================================================
 * 星屿 · 名士视角私人梦树与自主干预引擎 (Milvus/star_isle_char_dream_engine.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；完全零 Emoji；挂载 window.StarIsleCharDreamEngine
 * 核心能力：
 *  1) 完整采集目标名士 6 维配置（姓名+ID / MBTI / 星座 / 语言风格 / 性格特点 / 个人背景）
 *     + 设置中已开启的世界书条目 + 近期记忆胶囊 + 传讯近况 + 同框熟人名单
 *  2) bloomCharLifeTree：围绕该名士真实生活生成私人梦树（自身梦 + 周围人的梦），
 *     由模型结合其 6 维人设与发梦人关系自主决定「干预」或「旁观不干预」，干预回复严格贴合其说话风格
 *  3) runCharStyleIntervention：玩家在角色视角下主动让该名士出手干预某一颗梦核，
 *     严格参照该名士 6 维配置 + 开启的世界书 + 发梦人身份，以该名士本人说话口吻回复并推动梦境转折
 * ============================================================================ */
(function (global) {
  "use strict";

  var _charDreamBusy = false;

  var VALID_MOTIF_ICONS = [
    "hourglass", "mirror", "fish", "key", "umbrella", "moth",
    "bell", "river", "chess", "lantern", "moon_eye", "prism"
  ];

  var DEFAULT_COLORS = ["#818cf8", "#38bdf8", "#a78bfa", "#f59e0b", "#34d399"];

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function parseDreamsBatchSafe(raw) {
    var cleaned = String(raw || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json|```/gi, "")
      .trim();
    var full = safeJsonParse(cleaned, null);
    if (full && Array.isArray(full.dreams)) return full.dreams;
    if (Array.isArray(full)) return full;

    var mObj = cleaned.match(/\{[\s\S]*\}/);
    if (mObj) {
      var p2 = safeJsonParse(mObj[0], null);
      if (p2 && Array.isArray(p2.dreams)) return p2.dreams;
    }

    // 括号深度抢救解析：防末尾截断
    var items = [];
    var depth = 0;
    var inStr = false;
    var esc = false;
    var objStart = -1;
    var arrIdx = cleaned.indexOf("[");
    var startPos = arrIdx >= 0 ? arrIdx : 0;
    for (var i = startPos; i < cleaned.length; i++) {
      var ch = cleaned[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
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
          if (obj && (obj.content || obj.title)) items.push(obj);
          objStart = -1;
        }
      }
    }
    return items;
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

  function normalizeMotifs(rawMotifs) {
    var list = Array.isArray(rawMotifs) ? rawMotifs : [];
    var out = [];
    for (var i = 0; i < Math.min(3, list.length); i++) {
      var m = list[i] || {};
      var label = String(m.label || "").trim().slice(0, 10);
      if (!label) continue;
      out.push({
        icon: normalizeIcon(m.icon, i),
        label: label,
        meaning: String(m.meaning || "梦境微光").trim().slice(0, 26)
      });
    }
    if (out.length === 0) {
      out.push(
        { icon: "lantern", label: "夜灯微明", meaning: "深夜独处的思绪锚点" },
        { icon: "key", label: "旧日心结", meaning: "尚未放下的生活牵挂" },
        { icon: "river", label: "暗流余波", meaning: "身边人事的微妙涟漪" }
      );
    }
    return out;
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function callLlmWithRetry(messages, opts, parseFn) {
    var customFn = opts && typeof opts.customLlmFn === "function" ? opts.customLlmFn : null;
    var maxTokens = (opts && opts.maxTokens) || 2600;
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
        var parsed = parseFn(reply);
        if (parsed && ((Array.isArray(parsed) && parsed.length > 0) || (!Array.isArray(parsed) && typeof parsed === "object"))) {
          return parsed;
        }
        lastErr = new Error("模型返回格式无法解析或为空");
      } catch (err) {
        lastErr = err;
        var msg = String((err && err.message) || err || "");
        if (msg.indexOf("未配置大模型") !== -1) break;
      }
      if (attempt === 0) await delay(1200);
    }
    throw lastErr || new Error("名士梦树演算失败，请稍后重试");
  }

  /**
   * 精准读取用户在「设置 -> 世界书设置」中开启的世界书条目（优先命中与该名士相关的条目）
   */
  async function readEnabledWorldBookForChar(charName, maxChars) {
    var limit = maxChars || 1400;
    var relevant = [];
    var general = [];

    try {
      if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var data = await global.worldBookStore.getData();
        var entries = Array.isArray(data) ? data : (data && Array.isArray(data.entries) ? data.entries : []);
        for (var i = 0; i < entries.length; i++) {
          var e = entries[i];
          if (!e || e.enable === false || e.enabled === false) continue;
          var title = String(e.title || e.name || "").trim();
          var content = String(e.content || e.text || "").trim();
          if (!content) continue;
          var line = (title ? "【" + title + "】" : "") + content;
          if (charName && (line.indexOf(charName) !== -1 || (Array.isArray(e.keys) && e.keys.some(function (k) { return String(k).indexOf(charName) !== -1; })))) {
            relevant.push(line);
          } else {
            general.push(line);
          }
        }
        var picked = relevant.join("\n").slice(0, Math.floor(limit * 0.72));
        var rest = limit - picked.length;
        if (rest > 80 && general.length > 0) {
          picked = (picked ? picked + "\n" : "") + general.join("\n").slice(0, rest);
        }
        if (picked.trim()) return picked.trim();
      }
    } catch (_) {}

    try {
      if (typeof global.getWorldBookContext === "function") {
        var wb = await global.getWorldBookContext();
        if (wb && String(wb).trim()) return String(wb).trim().slice(0, limit);
      }
    } catch (_) {}

    try {
      if (global.StarIsleSeaAI && typeof global.StarIsleSeaAI.readEnabledWorldBook === "function") {
        var fallbackWb = await global.StarIsleSeaAI.readEnabledWorldBook(limit);
        if (fallbackWb) return fallbackWb;
      }
    } catch (_) {}

    return "";
  }

  /**
   * 格式化完整 6 维角色配置（姓名+ID / MBTI / 星座 / 语言风格 / 性格特点 / 个人背景）
   */
  function formatFullSixDimProfile(c) {
    var lines = [];
    lines.push("- 角色姓名：" + c.name + "（ID：" + String(c.charIdStr || c.charId || c.id || "") + "）");
    if (c.mbti) lines.push("- MBTI 性格类型：" + c.mbti);
    if (c.constellation) lines.push("- 星座：" + c.constellation);
    if (c.speakingStyle) lines.push("- 语言风格（干预与独白必须严格遵循）：" + String(c.speakingStyle).slice(0, 140));
    if (c.personality) lines.push("- 性格特点：" + String(c.personality).slice(0, 160));
    if (c.background) lines.push("- 个人背景与生活圈：" + String(c.background).slice(0, 260));
    return lines.join("\n");
  }

  /**
   * 完整采集名士私人梦树所需上下文
   */
  async function collectFullCharDreamContext(charId) {
    var sea = global.StarIsleSeaAI;
    if (!sea || typeof sea.syncIdentities !== "function") {
      throw new Error("StarIsleSeaAI 未加载");
    }
    var synced = await sea.syncIdentities();
    var chars = Array.isArray(synced.characters) ? synced.characters : [];
    var userPersona = synced.userPersona || { name: "主公" };
    var cleanId = String(charId || "").replace(/^char_/, "").trim();

    var targetChar = chars.find(function (c) {
      return String(c.charIdStr || "") === cleanId ||
        String(c.charId || "") === cleanId ||
        String(c.id || "") === String(charId || "") ||
        String(c.name || "") === cleanId;
    });
    if (!targetChar) throw new Error("未找到对应传讯名士配置");

    var cidStr = String(targetChar.charIdStr || targetChar.charId || cleanId);
    var worldBook = await readEnabledWorldBookForChar(targetChar.name, 1400);
    var capsules = "";
    if (typeof sea.readCompanionCapsules === "function") {
      try { capsules = String((await sea.readCompanionCapsules(cidStr, 900)) || ""); } catch (_) {}
    }
    var recentChat = "";
    if (typeof sea.readRecentChatTranscript === "function") {
      try { recentChat = String((await sea.readRecentChatTranscript(cidStr, targetChar.name, userPersona.name)) || "").slice(0, 500); } catch (_) {}
    }

    var otherChars = chars.filter(function (c) {
      return c && String(c.charIdStr || c.id) !== cidStr;
    }).slice(0, 8).map(function (c) {
      return c.name + (c.personality ? "（" + String(c.personality).slice(0, 22) + "）" : "");
    });

    return {
      targetChar: targetChar,
      cidStr: cidStr,
      scopeId: "char_" + cidStr,
      userPersona: userPersona,
      sixDimProfile: formatFullSixDimProfile(targetChar),
      worldBook: worldBook,
      capsules: capsules,
      recentChat: recentChat,
      otherCharsText: otherChars.join("、")
    };
  }

  /**
   * 1. 名士私人梦树凝梦（bloomCharLifeTree）
   * 围绕该名士的生活展开：2 颗他自己的梦 + 2~3 颗他周围人的梦（含发梦人与关系 + 自主决定是否干预）
   */
  async function bloomCharLifeTree(opts) {
    if (_charDreamBusy) throw new Error("名士私人梦树正在凝梦中，请稍候");
    _charDreamBusy = true;
    try {
      var charId = String((opts && opts.charId) || "").trim();
      if (!charId) throw new Error("缺少名士 ID");
      var count = Math.max(4, Math.min(5, Number((opts && opts.count) || 4)));
      var ctx = await collectFullCharDreamContext(charId);
      var tc = ctx.targetChar;

      var userSeedsPool = Array.isArray(opts && opts.userSeedsPool)
        ? opts.userSeedsPool.filter(function (s) { return s && s.content; })
        : [];
      var pickedSeed = (userSeedsPool.length > 0 && (Boolean(opts && opts.forceContagion) || Math.random() < 0.45))
        ? userSeedsPool[Math.floor(Math.random() * userSeedsPool.length)]
        : null;

      var slots = [
        "槽位 1（dreamType=\"char_self_dream\"，他自己的梦）：" + tc.name + " 自己的深层日常梦或旧日执念梦，posterName=\"" + tc.name + "\"，posterRelation=\"本人\"，didIntervene=false，附带严格贴合他说话风格的清晨自注 selfNote（20~50字）与 selfAttitude（留存|遗忘|反复梦到）。",
        "槽位 2（dreamType=\"char_self_dream\"，他自己的梦）：" + tc.name + " 的另一个私人生活切面梦（可带一点真实梦境的微错位或暗自疲惫/小小荒诞），posterName=\"" + tc.name + "\"，posterRelation=\"本人\"，didIntervene=false，附带 selfNote 与 selfAttitude。",
        "槽位 3（dreamType=\"circle_dream\"，他周围人的梦 · 自主已干预）：发梦人是 " + tc.name + " 真实生活圈中的某人（可从他的个人背景、开启的世界书或其他传讯熟人中挑选具体人物，写明 posterName 与 posterRelation）。" + tc.name + " 路过这颗梦核时【忍不住亲自出手干预了（didIntervene=true）】！必须写出干预动作 interventionAction、严格贴合 " + tc.name + " 说话风格的干预台词回复 charInterventionReply（25~70字）、梦境转折 dreamTwist（50~95字）以及发梦人醒后余韵 wakeRipple。",
        "槽位 4（dreamType=\"circle_dream\"，他周围人的梦 · 旁观未干预）：发梦人是 " + tc.name + " 生活圈里的另一位人物（如烦人的同僚、政敌、下属、市井熟人或其他名士，写明 posterName 与 posterRelation）。" + tc.name + " 扫了一眼这颗梦核，按他自己的性格【决定不干预、冷眼旁观（didIntervene=false）】！必须用严格贴合他说话风格的口吻写一句 observerNote（20~55字，说明他为何懒得管或默默走开）。"
      ];

      if (count >= 5) {
        if (pickedSeed) {
          slots.push(
            "槽位 5（dreamType=\"shared_dream\"，飘入的故人梦境种子）：不知何处飘来的一颗梦境种子落在了 " + tc.name + " 的树梢！原种子《" + (pickedSeed.title || "无题") + "》：" + String(pickedSeed.content).slice(0, 80) + "。posterName 写「不知名的故人」或隐晦称呼，posterRelation=\"偶飘入梦树的陌生气息\"，由 " + tc.name + " 按自身性格自主决定 didIntervene 是 true 还是 false，并写出对应反应（绝不肉麻恋爱脑）。"
          );
        } else {
          slots.push(
            "槽位 5（dreamType=\"circle_dream\"，他周围人的梦 · 自由决定是否干预）：再写一位他生活圈或世界书中的人物做的真实梦，由 " + tc.name + " 按自身性格自主决定 didIntervene（true 或 false），并输出对应干预回复或旁观独白。"
          );
        }
      }

      var sysPrompt = [
        "你是「星屿·梦树」的名士私人梦树记录官，此刻完全围绕「" + tc.name + "」的个人生活圈展开。",
        "【核心原则】",
        "1. 真实活人感：梦境必须像真人会做的梦（85% 鲜活可感的日常烟火/人际琐事/身份困境 + 15% 微妙梦境错位），严禁晦涩假大空的散文诗，禁止堆砌「红帷幕、蓝漆木匣、倒流河、宿命齿轮」等套话。",
        "2. 严格贴合 6 维人设与世界书：" + tc.name + " 的所有自注（selfNote）、旁观独白（observerNote）与干预台词（charInterventionReply），必须 100% 还原他的语言风格、MBTI、星座、性格特点与个人背景，绝不 OOC、绝不写成千人一面的温柔腔。",
        "3. 发梦人驱动反应：对于周围人的梦，必须依据发梦人（posterName）与 " + tc.name + " 的真实关系（posterRelation）决定态度——对部下、亲友、政敌、熟人各有分寸。",
        "4. 仅输出合法 JSON，不要 Markdown 代码块外的任何说明文字。"
      ].join("\n");

      var userPrompt = [
        "【当前梦树主人 · 完整 6 维配置】\n" + ctx.sixDimProfile,
        ctx.worldBook ? "【用户在设置中开启的世界书条目（务必参考其中的势力、地名与人物关系）】\n" + ctx.worldBook : "【世界书背景】东汉末年，广陵与洛阳风云暗涌。",
        ctx.capsules ? "【近期记忆胶囊】\n" + ctx.capsules : "",
        ctx.recentChat ? "【近期传讯氛围】\n" + ctx.recentChat : "",
        ctx.otherCharsText ? "【他认识的其他传讯名士（可用于周围人的梦，也可结合世界书/背景生成他身边的部下、家仆、政敌等）】" + ctx.otherCharsText : "",
        "【本次私人梦树槽位要求（共 " + slots.length + " 颗）】\n" + slots.join("\n"),
        '请严格返回 JSON：{"dreams":[{"slot":1,"dreamType":"char_self_dream|circle_dream|shared_dream","title":"4~10字梦名","posterName":"发梦人姓名","posterRelation":"与树主的关系","content":"80~145字真实梦境正文","selfNote":"仅char_self_dream填写，其余留空","selfAttitude":"留存|遗忘|反复梦到","didIntervene":false,"observerNote":"未干预时树主的本人风格独白","interventionAction":"仅didIntervene为true时填写树主做了什么干预动作","charInterventionReply":"仅didIntervene为true时填写严格符合树主说话风格的干预台词","dreamTwist":"仅didIntervene为true时填写原梦产生的变化","wakeRipple":"仅didIntervene为true时填写发梦人醒后余韵","moodColor":"#818cf8","motifs":[{"icon":"lantern","label":"意象","meaning":"简短释义"}]}]}'
      ].filter(Boolean).join("\n\n");

      var parsedList = await callLlmWithRetry(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt }
        ],
        { customLlmFn: opts && opts.customLlmFn, maxTokens: 2800 },
        parseDreamsBatchSafe
      );

      var now = Date.now();
      var validAtt = ["留存", "遗忘", "反复梦到"];
      var results = parsedList.slice(0, count).map(function (item, idx) {
        var dType = ["char_self_dream", "circle_dream", "shared_dream"].indexOf(item.dreamType) >= 0
          ? item.dreamType
          : (idx < 2 ? "char_self_dream" : "circle_dream");
        var isSelf = dType === "char_self_dream";
        var posterName = isSelf ? tc.name : String(item.posterName || "身边故人").trim().slice(0, 18);
        var posterRelation = isSelf ? "本人" : String(item.posterRelation || "身边之人").trim().slice(0, 22);
        var didIv = !isSelf && Boolean(item.didIntervene);

        var ivList = [];
        if (didIv && (item.charInterventionReply || item.dreamTwist || item.interventionAction)) {
          ivList.push({
            id: "civ_" + now + "_" + idx,
            actorName: tc.name,
            actorCharId: ctx.cidStr,
            isCharSelfAction: true,
            input: String(item.interventionAction || (tc.name + "顺手干预了这场梦")).trim(),
            charReply: String(item.charInterventionReply || "").trim(),
            dreamTwist: String(item.dreamTwist || "").trim(),
            wakeRipple: String(item.wakeRipple || "次日清晨醒来时，梦里那句声音似乎还留在耳畔。").trim(),
            time: now + idx
          });
        }

        return {
          id: "dc_" + now + "_" + idx + "_" + Math.floor(Math.random() * 1000),
          ownerScopeId: ctx.scopeId,
          type: "dream",
          dreamType: dType,
          title: String(item.title || "今夜梦痕").trim().slice(0, 20),
          author: posterName,
          posterName: posterName,
          posterRelation: posterRelation,
          authorCharId: isSelf ? ctx.cidStr : "",
          treeOwnerCharId: ctx.cidStr,
          treeOwnerName: tc.name,
          content: String(item.content || "").trim(),
          sharedUserFragment: (dType === "shared_dream" && pickedSeed) ? ("飘入的原梦种子：《" + (pickedSeed.title || "无题") + "》") : "",
          selfNote: isSelf ? String(item.selfNote || "醒来便散了，没什么好记挂的。").trim().slice(0, 80) : "",
          selfAttitude: isSelf ? (validAtt.indexOf(item.selfAttitude) >= 0 ? item.selfAttitude : validAtt[idx % validAtt.length]) : "",
          didIntervene: didIv,
          observerNote: !isSelf ? String(item.observerNote || (didIv ? "" : "扫了一眼便挪开视线，懒得插手。")).trim().slice(0, 90) : "",
          moodColor: /^#[0-9a-f]{6}$/i.test(String(item.moodColor || "")) ? item.moodColor : DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
          motifs: normalizeMotifs(item.motifs),
          interventions: ivList,
          parentIds: [],
          linkedFromUserSeed: dType === "shared_dream" && Boolean(pickedSeed),
          archived: false,
          createdAt: now + idx
        };
      }).filter(function (d) { return d.content.length >= 10; });

      if (!results.length) throw new Error("名士私人梦树凝梦为空，请重试");
      return results;
    } finally {
      _charDreamBusy = false;
    }
  }

  /**
   * 2. 名士口吻即时干预（runCharStyleIntervention）
   * 在角色视角下，让当前名士严格以自身说话风格干预树上的某一颗梦核
   */
  async function runCharStyleIntervention(opts) {
    if (_charDreamBusy) throw new Error("名士正在干预梦境，请稍候");
    _charDreamBusy = true;
    try {
      var charId = String((opts && opts.charId) || "").trim();
      var dream = opts && opts.dream;
      var userHint = String((opts && opts.interventionText) || "").trim();
      var giftTag = String((opts && opts.giftTag) || "").trim();
      if (!charId || !dream || !dream.content) {
        throw new Error("缺少名士身份或目标梦核");
      }

      var ctx = await collectFullCharDreamContext(charId);
      var tc = ctx.targetChar;
      var posterName = String(dream.posterName || dream.author || "梦中人").trim();
      var posterRelation = String(dream.posterRelation || (posterName === tc.name ? "本人" : "身边之人")).trim();

      var sysPrompt = [
        "你现在完全化身「" + tc.name + "」，正在以你自己的身份与说话风格，介入「" + posterName + "」（与你的关系：" + posterRelation + "）今晚的梦境。",
        "【最高铁律】",
        "1. 干预回复（charReply）必须 100% 还原 " + tc.name + " 的语言风格、口癖、MBTI、星座、性格特点与个人背景！严禁写成温柔客服腔或油腻套话。",
        "2. 结合开启的世界书设定与发梦人关系，写出真实、具体、有活人感的梦境干预转折与次日醒后余韵。",
        "3. 仅输出合法 JSON，不要多余解释。"
      ].join("\n");

      var userPrompt = [
        "【干预执行者 · 完整 6 维配置】\n" + ctx.sixDimProfile,
        ctx.worldBook ? "【开启的世界书条目】\n" + ctx.worldBook : "",
        ctx.capsules ? "【近期记忆胶囊】\n" + ctx.capsules : "",
        "【目标梦核】《" + (dream.title || "无题") + "》\n- 发梦人（发帖人）：" + posterName + "（与 " + tc.name + " 的关系：" + posterRelation + "）\n- 原梦正文：" + dream.content,
        userHint
          ? "【本次干预方向（请用 " + tc.name + " 自己的方式与口吻执行）】" + userHint + (giftTag ? "（顺手塞入物件：" + giftTag + "）" : "")
          : "【本次干预方向】未指定具体动作，请完全依据 " + tc.name + " 自己的脾气与两人关系，自由决定怎么插手这场梦" + (giftTag ? "（可顺手使用：" + giftTag + "）" : "") + "。",
        '严格返回 JSON：{"interventionAction":"12~30字描述名士做了什么动作","charReply":"30~85字严格符合该名士本人说话风格的干预回复/留话","dreamTwist":"70~130字原梦因这次干预产生的具体转折","wakeRipple":"55~110字发梦人次日清晨醒来后的反应与余韵","keepsake":{"name":"4~8字梦余信物","icon":"hourglass|mirror|fish|key|umbrella|moth|bell|river|chess|lantern|moon_eye|prism","description":"15~35字信物来历"}}'
      ].filter(Boolean).join("\n\n");

      var parsed = await callLlmWithRetry(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt }
        ],
        { customLlmFn: opts && opts.customLlmFn, maxTokens: 1500 },
        parseSingleObjectSafe
      );

      if (!parsed.charReply && !parsed.dreamTwist) {
        throw new Error("名士干预生成异常，请重试");
      }

      var ks = parsed.keepsake || {};
      return {
        id: "civ_" + Date.now(),
        actorName: tc.name,
        actorCharId: ctx.cidStr,
        isCharSelfAction: true,
        input: String(parsed.interventionAction || userHint || (tc.name + "亲自出手干预了这场梦")).trim(),
        charReply: String(parsed.charReply || "").trim(),
        dreamTwist: String(parsed.dreamTwist || "").trim(),
        wakeRipple: String(parsed.wakeRipple || (posterName + "清晨醒来时，总觉得梦里那道熟悉的声音像是真来过一般。")).trim(),
        keepsake: {
          name: String(ks.name || (giftTag ? "梦余" + giftTag : tc.name + "留下的微痕")).trim().slice(0, 16),
          icon: normalizeIcon(ks.icon, 2),
          description: String(ks.description || (tc.name + "介入梦境后凝结出的奇异信物。")).trim().slice(0, 80)
        },
        time: Date.now()
      };
    } finally {
      _charDreamBusy = false;
    }
  }

  global.StarIsleCharDreamEngine = {
    version: "1.0.0",
    collectFullCharDreamContext: collectFullCharDreamContext,
    bloomCharLifeTree: bloomCharLifeTree,
    runCharStyleIntervention: runCharStyleIntervention
  };
})(typeof window !== "undefined" ? window : globalThis);

