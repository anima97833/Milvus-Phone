/* ============================================================================
 * 星屿 · 梦树 潜意识织梦与因果共鸣 AI 引擎 (Milvus/star_isle_dream_ai.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；严格复用 StarIsleSeaAI 的身份/世界书/记忆胶囊
 * Phase 1 能力：
 *   1) bloomDreamWave：单次 API 批量在电路梦树凝结 4~5 颗潜意识梦核
 *      （2~3 颗传讯名士潜意识梦 + 1 颗稀有「共梦」+ 1 颗东汉十三州潜流怪谈梦）
 *   2) interveneDream：解梦星盘「清醒梦轻干预」——往梦里塞入一物/轻推走向，
 *      单次 API 产出【梦境转折】+【名士清晨醒后现实切片】+【梦境奇物】
 *   3) saveDreamToBackpack：严格调用 window.backpackStore.addItems([item])
 * ============================================================================ */
(function (global) {
  "use strict";

  var DREAM_MOTIF_ICONS = [
    "hourglass", "mirror", "fish", "key", "umbrella", "moth",
    "bell", "river", "chess", "lantern", "moon_eye", "prism"
  ];

  var DREAM_MOOD_COLORS = {
    char_dream: ["#a78bfa", "#f59e0b", "#c084fc", "#fb923c"],
    shared_dream: ["#fde68a"],
    world_omen: ["#2dd4bf", "#38bdf8"]
  };

  var DREAM_QUADRANTS = [
    {
      id: "surreal_absurd",
      weight: 32,
      guide: "【梦境象限：荒诞超现实】极具电影画面感的逻辑错位（如账本变成游走咬人的铜钱鱼、青铜鸟学人报时、城楼倒挂在江底），带一点大卫·林奇或黑泽明式的奇诡诗意。"
    },
    {
      id: "duty_obsession",
      weight: 28,
      guide: "【梦境象限：现实执念变形】把名士白日压抑的政务、战事、算计、家族或生存焦虑，变形为具体的东汉器物困境（永远算不平的算筹、走不到尽头的回廊、打不开的漆匣），绝不空喊口号。"
    },
    {
      id: "memory_fragment",
      weight: 22,
      guide: "【梦境象限：旧事记忆残片】某个早年或近期的记忆片段被梦境重新剪辑，天气、气味、声响极其真切，带一点说不清道不明的怅惘或留白。"
    },
    {
      id: "quiet_release",
      weight: 18,
      guide: "【梦境象限：日常微小松弛】平日端着架子或紧绷的人，在梦里难得松懈下来的奇特日常（在空无一人的集市吃热饼、被一群猫占领书案、太阳雨下听屋檐滴水）。"
    }
  ];

  var _dreamBusy = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickQuadrant() {
    var total = 0;
    for (var i = 0; i < DREAM_QUADRANTS.length; i++) total += DREAM_QUADRANTS[i].weight;
    var r = Math.random() * total;
    var acc = 0;
    for (var j = 0; j < DREAM_QUADRANTS.length; j++) {
      acc += DREAM_QUADRANTS[j].weight;
      if (r <= acc) return DREAM_QUADRANTS[j];
    }
    return DREAM_QUADRANTS[0];
  }

  function normalizeMotifIcon(rawIcon, fallbackIdx) {
    var key = String(rawIcon || "").trim().toLowerCase();
    if (DREAM_MOTIF_ICONS.indexOf(key) >= 0) return key;
    return DREAM_MOTIF_ICONS[(fallbackIdx || 0) % DREAM_MOTIF_ICONS.length];
  }

  function normalizeColor(rawColor, dreamType, idx) {
    var c = String(rawColor || "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
    var palette = DREAM_MOOD_COLORS[dreamType] || DREAM_MOOD_COLORS.char_dream;
    return palette[(idx || 0) % palette.length];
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
        {
          disableMCP: true,
          temperature: 0.9,
          top_p: 0.94,
          max_tokens: (opts && opts.maxTokens) || 2600
        },
        function (reply) { resolve(String(reply || "")); },
        function (err) { reject(new Error(String(err || "LLM 调用失败"))); }
      );
    });
  }

  /**
   * 容错抢救解析：即使批量梦核 JSON 末尾被 max_tokens 截断，也能逐对象抢救出前面完整闭合的梦核
   */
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
          var parsed = safeJsonParse(cleaned.slice(objStart, i + 1), null);
          if (parsed && (parsed.content || parsed.title)) items.push(parsed);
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

  function normalizeMotifs(rawMotifs) {
    var list = Array.isArray(rawMotifs) ? rawMotifs : [];
    var out = [];
    for (var i = 0; i < Math.min(3, list.length); i++) {
      var m = list[i] || {};
      var label = String(m.label || "").trim().slice(0, 10);
      var meaning = String(m.meaning || "").trim().slice(0, 26);
      if (!label) continue;
      out.push({
        icon: normalizeMotifIcon(m.icon, i),
        label: label,
        meaning: meaning || "潜意识隐喻"
      });
    }
    if (out.length === 0) {
      out.push(
        { icon: "hourglass", label: "停滞铜漏", meaning: "尚未落定的悬念" },
        { icon: "mirror", label: "雾面铜镜", meaning: "未说出口的另一面" },
        { icon: "lantern", label: "孤灯残影", meaning: "夜色中的微弱锚点" }
      );
    }
    return out;
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function formatCharBrief(c, capsules) {
    var parts = ["姓名:" + c.name];
    if (c.mbti) parts.push("MBTI:" + c.mbti);
    if (c.zodiac) parts.push("星座:" + c.zodiac);
    if (c.speakingStyle) parts.push("语言风格:" + String(c.speakingStyle).slice(0, 48));
    if (c.personality) parts.push("性格:" + String(c.personality).slice(0, 60));
    if (c.background) parts.push("背景:" + String(c.background).slice(0, 70));
    if (capsules && capsules.length) {
      var capTxt = capsules.slice(0, 2).map(function (x) {
        return String(x.summary || x.content || x.title || "").slice(0, 48);
      }).filter(Boolean).join("；");
      if (capTxt) parts.push("近期记忆胶囊:" + capTxt);
    }
    return parts.join(" | ");
  }

  /**
   * 1. 凝梦（Night Bloom）：单次 API 在电路梦树凝结 4~5 颗潜意识梦核
   */
  async function bloomDreamWave(opts) {
    if (_dreamBusy) throw new Error("梦树回路正在凝梦中，请稍候");
    _dreamBusy = true;
    try {
      var sea = global.StarIsleSeaAI;
      if (!sea) throw new Error("StarIsleSeaAI 未加载");
      var count = Math.max(4, Math.min(5, Number((opts && opts.count) || 5)));
      var synced = await sea.syncIdentities();
      var userPersona = synced.userPersona || { name: "殿下", profileText: "" };
      var chars = Array.isArray(synced.characters) ? synced.characters.filter(function (c) {
        return c && c.name && String(c.name).trim();
      }) : [];
      var wbSummary = typeof sea.readWorldBookSummary === "function"
        ? await sea.readWorldBookSummary(600)
        : "";

      var shuffledChars = shuffle(chars);
      var pickedChars = shuffledChars.slice(0, Math.min(3, shuffledChars.length));
      var sharedChar = shuffledChars.length > 0 ? shuffledChars[shuffledChars.length - 1] : null;

      var charSpecs = [];
      for (var i = 0; i < pickedChars.length; i++) {
        var c = pickedChars[i];
        var caps = typeof sea.readCapsulesForChar === "function"
          ? await sea.readCapsulesForChar(c.rawId || c.id)
          : [];
        charSpecs.push({ charObj: c, brief: formatCharBrief(c, caps), quad: pickQuadrant() });
      }
      var sharedBrief = "";
      if (sharedChar) {
        var sCaps = typeof sea.readCapsulesForChar === "function"
          ? await sea.readCapsulesForChar(sharedChar.rawId || sharedChar.id)
          : [];
        sharedBrief = formatCharBrief(sharedChar, sCaps);
      }

      var userSeeds = Array.isArray(opts && opts.userSeeds) ? opts.userSeeds.slice(0, 3) : [];
      var seedHint = userSeeds.length
        ? "【用户近期种在梦树上的心愿/梦境种子（可让其中 1 颗梦核隐晦受到其意象传染）】\n" +
          userSeeds.map(function (s, idx) {
            return (idx + 1) + ". 《" + (s.title || "无题") + "》：" + String(s.content || "").slice(0, 70);
          }).join("\n")
        : "";

      // 构建 4~5 个槽位分配
      var slotsDesc = [];
      var slotPlan = [];
      var idxSlot = 1;
      for (var k = 0; k < charSpecs.length && idxSlot <= count - 2; k++) {
        slotsDesc.push(
          "槽位" + idxSlot + "（dreamType=\"char_dream\"，名士潜意识梦）：梦主=" + charSpecs[k].charObj.name +
          "（" + charSpecs[k].brief + "）。" + charSpecs[k].quad.guide
        );
        slotPlan.push({ dreamType: "char_dream", charObj: charSpecs[k].charObj });
        idxSlot++;
      }
      if (sharedChar && idxSlot <= count - 1) {
        slotsDesc.push(
          "槽位" + idxSlot + "（dreamType=\"shared_dream\"，稀有共梦）：梦主=" + sharedChar.name +
          " 与用户「" + userPersona.name + "」撞梦！两人在同一超现实梦境场景擦肩而过，记住不同细节。名士档案：" + sharedBrief +
          "。必须额外填写 sharedUserFragment（30~55字，描述用户在同一个梦里看到的不同细节）。"
        );
        slotPlan.push({ dreamType: "shared_dream", charObj: sharedChar });
        idxSlot++;
      }
      while (idxSlot <= count) {
        slotsDesc.push(
          "槽位" + idxSlot + "（dreamType=\"world_omen\"，十三州潜流怪谈梦）：非恋爱向！来自东汉末年广陵/洛阳/江东某地的集体潜意识预兆或民俗异梦（如黑泽明《梦》或志怪笔记风味），author 填一个有东汉韵味的地点或匿名目击者（如「广陵夜巡更夫」「洛阳旧书肆」）。"
        );
        slotPlan.push({ dreamType: "world_omen", charObj: null });
        idxSlot++;
      }

      var sysPrompt = [
        "你是「星屿·梦树」的真实梦境记录者，擅长写出极度贴近真人在深夜里会做的梦：90% 鲜活可感的日常烟火细节（对话、声音、食物香气、手头烦心事或真实脾气）叠加 10% 荒诞却无人戳破的微妙错位。",
        "严格遵守：",
        "1. 绝不写晦涩假大空的抽象散文诗！禁止无故堆砌「红帷幕、蓝漆木匣、停滞铜漏、雾面铜镜、倒流河、宿命齿轮」等陈词滥调，也绝不写肉麻恋爱脑或廉价鸡汤。",
        "2. 每颗梦核 80~145 字，要有具体的生活场景、角色鲜明口吻或微表情、以及一个让人会心一笑或心头一动的梦境转折/细节，读起来真实、有趣、有活人呼吸感。",
        "3. 每颗梦核拆解 3 枚解梦意象符码 motifs，icon 必须严格从以下 12 个英文键中选：hourglass, mirror, fish, key, umbrella, moth, bell, river, chess, lantern, moon_eye, prism。",
        "4. 仅输出合法 JSON，不要任何解释、不要 Markdown 代码块外的文字。"
      ].join("\n");

      var userPrompt = [
        "【世界书背景】" + (wbSummary || "东汉末年，广陵与洛阳风云暗涌，绣衣楼与各方势力交错。"),
        "【用户身份】" + userPersona.name + (userPersona.profileText ? "（" + String(userPersona.profileText).slice(0, 120) + "）" : ""),
        seedHint,
        "【本次凝梦槽位要求（共 " + slotPlan.length + " 颗）】",
        slotsDesc.join("\n"),
        "请严格按以下 JSON 格式返回：",
        '{"dreams":[{"slot":1,"dreamType":"char_dream|shared_dream|world_omen","title":"4~8字电影感梦名","author":"梦主名或地点","content":"70~135字梦境正文","sharedUserFragment":"仅shared_dream填写，其余留空串","moodColor":"#a78bfa","motifs":[{"icon":"fish","label":"2~5字意象","meaning":"6~14字潜意识释义"}]}]}'
      ].filter(Boolean).join("\n\n");

      var raw = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 2600 });

      var parsedList = parseDreamsBatchSafe(raw);
      if (!parsedList.length) {
        throw new Error("模型返回的梦核格式无法解析，请重试一次");
      }

      var now = Date.now();
      var results = parsedList.slice(0, count).map(function (item, idx) {
        var plan = slotPlan[idx] || { dreamType: "world_omen", charObj: null };
        var dType = ["char_dream", "shared_dream", "world_omen"].indexOf(item.dreamType) >= 0
          ? item.dreamType
          : plan.dreamType;
        var matchedChar = plan.charObj;
        if (!matchedChar && dType !== "world_omen" && item.author) {
          matchedChar = chars.find(function (c) { return c.name === item.author; }) || null;
        }
        return {
          id: "d_" + now + "_" + idx + "_" + Math.floor(Math.random() * 1000),
          ownerScopeId: "__milvus_user__",
          type: "dream",
          dreamType: dType,
          title: String(item.title || "无名潜意识切片").trim().slice(0, 18),
          author: matchedChar ? matchedChar.name : String(item.author || "十三州潜流").trim().slice(0, 18),
          authorCharId: matchedChar ? String(matchedChar.rawId || matchedChar.id || "") : "",
          content: String(item.content || "").trim(),
          sharedUserFragment: dType === "shared_dream" ? String(item.sharedUserFragment || "").trim() : "",
          moodColor: normalizeColor(item.moodColor, dType, idx),
          motifs: normalizeMotifs(item.motifs),
          interventions: [],
          parentIds: [],
          linkedFromUserSeed: false,
          archived: false,
          createdAt: now + idx
        };
      }).filter(function (d) { return d.content.length >= 10; });

      if (!results.length) throw new Error("本次凝梦未解析到有效梦核，请再试一次");
      return results;
    } finally {
      _dreamBusy = false;
    }
  }

  /**
   * 2. 清醒梦轻干预（Lucid Dream Light Intervention）
   * 用户在解梦星盘背面往梦里塞入一物/轻推走向 -> 单次 API 返回梦境转折 + 名士清晨醒后现实切片 + 梦境奇物
   */
  async function interveneDream(opts) {
    if (_dreamBusy) throw new Error("梦境回路正在演算中，请稍候");
    _dreamBusy = true;
    try {
      var dream = opts && opts.dream;
      if (!dream || !dream.content) throw new Error("缺少目标梦核");
      var interventionText = String((opts && opts.interventionText) || "").trim();
      var giftTag = String((opts && opts.giftTag) || "").trim();
      if (!interventionText && !giftTag) throw new Error("请先输入或选择要递入梦中的一物");

      var sea = global.StarIsleSeaAI;
      var synced = sea ? await sea.syncIdentities() : { userPersona: { name: "殿下" }, characters: [] };
      var userPersona = synced.userPersona || { name: "殿下" };
      var targetChar = null;
      if (dream.authorCharId && Array.isArray(synced.characters)) {
        targetChar = synced.characters.find(function (c) {
          return String(c.rawId || c.id) === String(dream.authorCharId);
        }) || null;
      }
      if (!targetChar && dream.author && Array.isArray(synced.characters)) {
        targetChar = synced.characters.find(function (c) { return c.name === dream.author; }) || null;
      }
      var charBrief = "";
      if (targetChar) {
        var caps = (sea && typeof sea.readCapsulesForChar === "function")
          ? await sea.readCapsulesForChar(targetChar.rawId || targetChar.id)
          : [];
        charBrief = formatCharBrief(targetChar, caps);
      }

      var actionDesc = [giftTag ? "递入东汉信物【" + giftTag + "】" : "", interventionText].filter(Boolean).join("；");

      var sysPrompt = [
        "你是「星屿·梦树」的清醒梦因果导演。",
        "用户作为隐秘的织梦者，悄悄向梦主的梦境里塞入了一个意象/物件，轻轻拨动了梦的走向。",
        "要求：",
        "1. dreamTwist（90~150字）：梦境里发生了既荒诞又温柔松弛的意想不到转折，极具画面感与今敏/黑泽明式梦境逻辑。",
        "2. wakeRipple（70~130字）：【清晨醒后现实切片】梦主醒来后并不知道是用户改了他的梦，揉着眉心纳闷这个怪梦，并在现实中顺手做了一个微小、极其有活人感的举动（绝不肉麻表白）。",
        "3. keepsake：从这场干预中凝结出 1 件可收藏的「梦境奇物」，icon 必须从 hourglass, mirror, fish, key, umbrella, moth, bell, river, chess, lantern, moon_eye, prism 中选。",
        "4. 仅输出合法 JSON，不要额外说明。"
      ].join("\n");

      var userPrompt = [
        "【原梦核】《" + (dream.title || "无题") + "》 · 梦主：" + (dream.author || "未知"),
        charBrief ? "【梦主档案】" + charBrief : "",
        "【原梦内容】" + dream.content,
        "【织梦者（" + userPersona.name + "）的干预动作】" + actionDesc,
        '请严格返回 JSON：{"dreamTwist":"梦境转折正文","wakeRipple":"清晨醒后现实切片","keepsake":{"name":"4~8字奇物名","icon":"umbrella","description":"15~32字奇物来历与质感描述"}}'
      ].filter(Boolean).join("\n\n");

      var raw = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 1200 });

      var parsed = parseSingleObjectSafe(raw);
      if (!parsed || !parsed.dreamTwist) {
        throw new Error("清醒梦干预演算返回异常，请重试");
      }

      var ks = parsed.keepsake || {};
      return {
        id: "iv_" + Date.now(),
        input: actionDesc,
        dreamTwist: String(parsed.dreamTwist || "").trim(),
        wakeRipple: String(parsed.wakeRipple || "清晨醒来时窗外微亮，梦里的余韵仍留在指尖片刻，随即散入晨风。").trim(),
        keepsake: {
          name: String(ks.name || (giftTag ? "梦余" + giftTag : "潜意识残影")).trim().slice(0, 16),
          icon: normalizeMotifIcon(ks.icon, 4),
          description: String(ks.description || "自梦树清醒梦干预中凝结出的奇异信物。").trim().slice(0, 80)
        },
        time: Date.now()
      };
    } finally {
      _dreamBusy = false;
    }
  }

  var DIRECTOR_STYLES = {
    lynch: {
      id: "lynch",
      name: "红帷幕 · 林奇式",
      tag: "LYNCHIAN RED ROOM",
      guide: "【大卫·林奇美学】绯红丝绒回廊、低频嗡鸣、似曾相识的怪诞熟人、打不开的蓝漆木匣、倒着响起的更鼓，逻辑断裂但悬疑与情绪张力极强。"
    },
    kurosawa: {
      id: "kurosawa",
      name: "太阳雨 · 黑泽明式",
      tag: "KUROSAWA DREAMS",
      guide: "【黑泽明《梦》美学】高饱和朱红/明黄/墨绿视觉、大雾桃林、严禁窥视的狐狸仪仗、漫长隧道里的旧日回声，庄严而凄美的东汉民俗怪谈。"
    },
    paprika: {
      id: "paprika",
      name: "百鬼游行 · 红辣椒式",
      tag: "PAPRIKA MATCH-CUT",
      guide: "【今敏《红辣椒》美学】脑波入侵式无缝跳剪（Match Cut）、东汉器物成精狂欢游行（算盘/玉玺/青铜鸟/竹简）、镜面与画卷穿梭，光怪陆离又节奏凌厉。"
    },
    inception: {
      id: "inception",
      name: "纸醉迷宫 · 盗梦式",
      tag: "INCEPTION LABYRINTH",
      guide: "【《盗梦空间》美学】无限折叠的楼阁回廊、重力翻转、铜漏滴答倒计时、潜意识守卫的审视与制造坠落（The Kick）惊醒。"
    }
  };

  var DEFAULT_TOTEMS = [
    { id: "totem_top", name: "不倒青铜陀螺", icon: "prism", effectHint: "在潜意识排异时旋转，稳定度 +25 并照出虚实缝隙" },
    { id: "totem_slip", name: "无字青玉简", icon: "key", effectHint: "贴在眉心唤醒自我锚点，稳定度 +25" },
    { id: "totem_bell", name: "微温子夜铜铃", icon: "bell", effectHint: "轻摇一声稳住脑波频率，稳定度 +25" }
  ];

  /**
   * 3. 深度入梦 · 脑波三幕剧场推进器（Act 1 -> Act 2 -> Act 3 / 排异提前惊醒）
   * 仅传压缩摘要 + 当前数值 + 玩家动作/跨梦道具/图腾，控制单幕响应 220~340 字
   */
  async function runDreamDiveStep(opts) {
    if (_dreamBusy) throw new Error("脑波同步通道正在演算本幕，请稍候");
    _dreamBusy = true;
    try {
      var dream = opts && opts.dream;
      if (!dream || !dream.content) throw new Error("缺少目标梦核");
      var session = (opts && opts.session) || {};
      var styleKey = DIRECTOR_STYLES[session.directorStyle] ? session.directorStyle : "lynch";
      var styleObj = DIRECTOR_STYLES[styleKey];
      var nextAct = Math.max(1, Math.min(3, Number(session.act || 0) + 1));
      var curStability = typeof session.stability === "number" ? session.stability : 75;
      var curRecognition = ["stranger", "deja_vu", "recognized"].indexOf(session.recognition) >= 0
        ? session.recognition
        : (["stranger", "deja_vu", "recognized"][Math.floor(Math.random() * 3)]);
      var playerAction = String((opts && opts.playerAction) || "").trim();
      var usedItem = (opts && opts.usedItem) || null;
      var useTotem = Boolean(opts && opts.useTotem);

      if (useTotem) {
        curStability = Math.min(100, curStability + 25);
      }

      var sea = global.StarIsleSeaAI;
      var synced = sea ? await sea.syncIdentities() : { userPersona: { name: "殿下" }, characters: [] };
      var userPersona = synced.userPersona || { name: "殿下" };
      var targetChar = null;
      if (dream.authorCharId && Array.isArray(synced.characters)) {
        targetChar = synced.characters.find(function (c) {
          return String(c.rawId || c.id) === String(dream.authorCharId);
        }) || null;
      }
      if (!targetChar && dream.author && Array.isArray(synced.characters)) {
        targetChar = synced.characters.find(function (c) { return c.name === dream.author; }) || null;
      }
      var charBrief = "";
      if (targetChar) {
        var caps = (sea && typeof sea.readCapsulesForChar === "function")
          ? await sea.readCapsulesForChar(targetChar.rawId || targetChar.id)
          : [];
        charBrief = formatCharBrief(targetChar, caps);
      }

      var priorLog = Array.isArray(session.actsLog) ? session.actsLog : [];
      var priorSummary = priorLog.map(function (a) {
        return "第" + a.act + "幕：" + String(a.summary || a.narration || "").slice(0, 85) +
          (a.playerAction ? "（玩家行动：" + String(a.playerAction).slice(0, 40) + "）" : "");
      }).join("\n");

      var actDirectives = {
        1: "【第一幕 · 脑波切入（Match Cut）】像《红辣椒》一样以电影跳剪滑入梦境现场，建立诡谲奇丽的感官氛围。严格遵循当前认知度（stranger=完全把玩家当陌生路人/书童/怪客；deja_vu=觉得玩家眉眼声音极熟却死活想不起名字；recognized=在荒诞梦里一眼认出玩家并拉着一起行动）。结尾给出 3 个截然不同的下一步行动选项。",
        2: "【第二幕 · 逻辑坍塌与并肩行动（The Shift）】响应玩家上一幕的行动或扔出的道具，制造一次电影级空间折叠或超现实异变！你与梦主在异象中共同行动。若稳定度较低，潜意识里的路人/器物开始投来诡异凝视。结尾给出 3 个通往梦核核心的决断选项。",
        3: "【第三幕 · 梦核抉择与抽离（The Kick）】抵达梦境最深处的梦核（蓝漆木匣/倒流河尽头/游行花车顶端），完成高潮收束与坠落/铃声惊醒！必须同步输出：endingType（只能从「圆满落幕」「惊悸坠落」「偷天换日」「共梦迷失」四选一）、filmTitle（4~10字Cult电影片名）、wakeRipple（70~130字名士清晨醒来后的现实切片，有活人感、不肉麻）、lootItem（从本场梦境掉落的 1 件可带入下一次梦境使用的跨梦奇物）。"
      };

      var itemPrompt = usedItem
        ? "【玩家从梦境行囊甩出跨梦奇物】「" + usedItem.name + "」（来历：" + (usedItem.originChar || "未知梦境") + " · " + (usedItem.effectHint || usedItem.description || "") + "）。务必遵循《红辣椒》梦境逻辑自洽法则：让这件异梦奇物立刻在当前场景触发荒诞又惊艳的连锁异变！"
        : "";
      var totemPrompt = useTotem
        ? "【玩家启动了随身图腾】稳住了即将坍塌的梦境（稳定度已 +25），并在空间裂缝里窥见了一丝梦主深藏的潜意识真相。"
        : "";

      var sysPrompt = [
        "你是「星屿·梦树」的 DC-Mini 脑波三幕剧场导演，专精东汉末年 × Cult 电影（大卫·林奇 / 黑泽明《梦》 / 今敏《红辣椒》 / 《盗梦空间》）互动叙事。",
        styleObj.guide,
        "严格要求：",
        "1. narration 控制在 200~330 字，电影分镜感强，节奏凌厉，多用声音、光影、材质与角色微表情，绝不写俗套网文恋爱脑。",
        "2. stabilityDelta 为 -25 到 +15 的整数（强行拆穿/极端违和扣分，顺势造梦稳住或小幅加分）。",
        "3. recognition 可按互动自然维持或跃迁（stranger / deja_vu / recognized）。",
        "4. 仅输出合法 JSON，不要任何解释文字。"
      ].join("\n");

      var userPrompt = [
        "【目标梦核】《" + (dream.title || "无题") + "》 · 梦主：" + (dream.author || "未知"),
        charBrief ? "【梦主档案】" + charBrief : "",
        "【原梦底本】" + dream.content,
        "【潜入者（玩家）】" + userPersona.name,
        "【当前状态】第 " + nextAct + " / 3 幕 | 梦境稳定度：" + curStability + "/100 | 当前认知度：" + curRecognition,
        priorSummary ? "【前幕压缩摘要】\n" + priorSummary : "",
        playerAction ? "【玩家本幕行动/台词】" + playerAction : "【玩家动作】刚通过脑波切入梦境现场",
        itemPrompt,
        totemPrompt,
        actDirectives[nextAct],
        nextAct < 3
          ? '请严格返回 JSON：{"sceneTitle":"4~8字本幕小标题","narration":"200~330字电影感正文","summary":"≤60字本幕摘要","stabilityDelta":-5,"recognition":"stranger|deja_vu|recognized","choices":["选项1（顺势造梦）","选项2（逆转或拆穿）","选项3（与梦主私密互动）"]}'
          : '请严格返回 JSON：{"sceneTitle":"4~8字终幕小标题","narration":"220~340字高潮收束与惊醒正文","summary":"≤60字终幕摘要","stabilityDelta":0,"recognition":"stranger|deja_vu|recognized","endingType":"圆满落幕|惊悸坠落|偷天换日|共梦迷失","filmTitle":"4~10字Cult电影片名","wakeRipple":"70~130字名士清晨醒后现实切片","lootItem":{"name":"4~8字奇物名","icon":"hourglass|mirror|fish|key|umbrella|moth|bell|river|chess|lantern|moon_eye|prism","effectHint":"14~28字在他人梦中掷出时的荒诞特效描述"}}'
      ].filter(Boolean).join("\n\n");

      var raw = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 1500 });

      var parsed = parseSingleObjectSafe(raw);
      if (!parsed || !parsed.narration) {
        throw new Error("脑波剧场本幕演算异常，请重试");
      }

      var delta = Math.max(-30, Math.min(20, Number(parsed.stabilityDelta) || 0));
      var newStability = Math.max(0, Math.min(100, curStability + delta));
      var newRecognition = ["stranger", "deja_vu", "recognized"].indexOf(parsed.recognition) >= 0
        ? parsed.recognition
        : curRecognition;
      var forcedCollapse = newStability <= 0 || (nextAct >= 3 && newStability <= 20 && !parsed.endingType);
      var finished = nextAct >= 3 || forcedCollapse;

      var validEndings = ["圆满落幕", "惊悸坠落", "偷天换日", "共梦迷失"];
      var endingType = forcedCollapse
        ? "惊悸坠落"
        : (validEndings.indexOf(parsed.endingType) >= 0 ? parsed.endingType : "圆满落幕");

      var lootRaw = parsed.lootItem || null;
      var lootItem = finished ? {
        id: "pocket_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        name: String((lootRaw && lootRaw.name) || ("梦余·" + (dream.title || "蓝漆木匣"))).trim().slice(0, 14),
        icon: normalizeMotifIcon(lootRaw && lootRaw.icon, nextAct + 2),
        originDream: dream.title || "未名梦",
        originChar: dream.author || "十三州潜流",
        effectHint: String((lootRaw && lootRaw.effectHint) || "掷入他人梦境时，可引动一次超现实的意象错位").trim().slice(0, 64),
        savedToBackpack: false,
        createdAt: Date.now()
      } : null;

      var choices = Array.isArray(parsed.choices)
        ? parsed.choices.map(function (x) { return String(x || "").trim(); }).filter(Boolean).slice(0, 3)
        : [];
      if (!finished && choices.length === 0) {
        choices = [
          "顺着眼前的异象继续向深处走去",
          "轻声试探对方是否还记得广陵的旧事",
          "伸手触碰场景中最格格不入的那件器物"
        ];
      }

      return {
        act: nextAct,
        directorStyle: styleKey,
        sceneTitle: String(parsed.sceneTitle || ("第 " + nextAct + " 幕")).trim().slice(0, 16),
        narration: String(parsed.narration || "").trim(),
        summary: String(parsed.summary || String(parsed.narration || "").slice(0, 60)).trim(),
        stability: newStability,
        stabilityDelta: delta,
        alarm: newStability <= 20,
        recognition: newRecognition,
        choices: finished ? [] : choices,
        finished: finished,
        endingType: finished ? endingType : "",
        filmTitle: finished ? String(parsed.filmTitle || (dream.title + " · 胶片录")).trim().slice(0, 18) : "",
        wakeRipple: finished ? String(parsed.wakeRipple || "清晨醒来时窗纸微白，梦里的诡异余韵仍贴在指尖，久久未散。").trim() : "",
        lootItem: lootItem
      };
    } finally {
      _dreamBusy = false;
    }
  }

  /**
   * 4. 双梦嫁接（Dream Grafting）：单次 API 碰撞两颗梦核，合成金色异梦结晶 + 稀有跨梦奇物
   */
  async function fuseTwoDreams(opts) {
    if (_dreamBusy) throw new Error("梦树回路正在嫁接中，请稍候");
    _dreamBusy = true;
    try {
      var dreamA = opts && opts.dreamA;
      var dreamB = opts && opts.dreamB;
      if (!dreamA || !dreamB || !dreamA.content || !dreamB.content) {
        throw new Error("请选择两颗完整的梦核进行嫁接");
      }
      var sysPrompt = [
        "你是「星屿·梦树」的潜意识回路嫁接师，擅长将两段毫不相干的梦境意象以大卫·林奇 / 今敏《红辣椒》式的超现实剪辑融合成一颗全新的【金色异梦结晶】。",
        "严格要求：",
        "1. content 控制在 90~155 字，必须同时融合两颗原梦的核心器物与情绪，碰撞出意想不到、诡谲又迷人的新梦境，绝不写廉价鸡汤或恋爱脑。",
        "2. 拆解 3 枚新意象符码 motifs（icon 严格从 hourglass, mirror, fish, key, umbrella, moth, bell, river, chess, lantern, moon_eye, prism 中选）。",
        "3. 产出 1 件稀有跨梦奇物 lootItem，供玩家带入下一次三幕入梦使用。",
        "4. 仅输出合法 JSON。"
      ].join("\n");

      var userPrompt = [
        "【梦核 A】《" + (dreamA.title || "无题A") + "》 · 梦主：" + (dreamA.author || "未知") + "\n" + dreamA.content,
        "【梦核 B】《" + (dreamB.title || "无题B") + "》 · 梦主：" + (dreamB.author || "未知") + "\n" + dreamB.content,
        '请严格返回 JSON：{"title":"4~9字金色异梦名","content":"90~155字融合后的超现实梦境正文","motifs":[{"icon":"prism","label":"2~5字意象","meaning":"6~14字释义"}],"lootItem":{"name":"4~8字稀有奇物名","icon":"prism","effectHint":"14~28字在他人梦中掷出时的荒诞特效描述"}}'
      ].join("\n\n");

      var raw = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 1300 });

      var parsed = parseSingleObjectSafe(raw);
      if (!parsed || !parsed.content) {
        throw new Error("双梦嫁接返回异常，请重试");
      }

      var now = Date.now();
      var authorLabel = [dreamA.author, dreamB.author].filter(Boolean).filter(function (v, i, a) {
        return a.indexOf(v) === i;
      }).join(" × ") || "双梦共振";
      var lootRaw = parsed.lootItem || {};
      var fusedDream = {
        id: "df_" + now + "_" + Math.floor(Math.random() * 1000),
        ownerScopeId: (opts && opts.ownerScopeId) || "__milvus_user__",
        type: "dream",
        dreamType: "fused_dream",
        title: String(parsed.title || "金色异梦结晶").trim().slice(0, 18),
        author: authorLabel.slice(0, 22),
        authorCharId: dreamA.authorCharId || dreamB.authorCharId || "",
        content: String(parsed.content || "").trim(),
        sharedUserFragment: "",
        moodColor: "#facc15",
        motifs: normalizeMotifs(parsed.motifs),
        interventions: [],
        parentIds: [dreamA.id, dreamB.id],
        linkedFromUserSeed: false,
        archived: false,
        createdAt: now
      };
      var lootItem = {
        id: "pocket_fuse_" + now + "_" + Math.floor(Math.random() * 1000),
        name: String(lootRaw.name || ("异梦·" + fusedDream.title.slice(0, 6))).trim().slice(0, 14),
        icon: normalizeMotifIcon(lootRaw.icon, 11),
        originDream: fusedDream.title,
        originChar: authorLabel,
        effectHint: String(lootRaw.effectHint || "掷入他人梦境时，将两重空间意象强行叠印在一起").trim().slice(0, 64),
        savedToBackpack: false,
        createdAt: now
      };
      return { dream: fusedDream, lootItem: lootItem };
    } finally {
      _dreamBusy = false;
    }
  }

  /**
   * 5. 名士私人潜意识树（Character Perspective）：
   * 单次 API 生成该名士近期 4~5 个私密梦境 + 醒后自注 + 态度，45% 概率混入 1 颗用户种下的梦核联动传染
   */
  async function bloomCharPrivateTree(opts) {
    if (_dreamBusy) throw new Error("名士潜意识回路正在凝梦中，请稍候");
    _dreamBusy = true;
    try {
      var charId = String((opts && opts.charId) || "").trim();
      if (!charId) throw new Error("缺少名士 ID");
      var sea = global.StarIsleSeaAI;
      if (!sea) throw new Error("StarIsleSeaAI 未加载");
      var count = Math.max(4, Math.min(5, Number((opts && opts.count) || 4)));

      var synced = await sea.syncIdentities();
      var chars = Array.isArray(synced.characters) ? synced.characters : [];
      var targetChar = chars.find(function (c) {
        return String(c.id) === charId || String(c.rawId) === charId || ("char_" + String(c.rawId)) === charId;
      });
      if (!targetChar) throw new Error("未找到对应传讯名士配置");

      var caps = typeof sea.readCapsulesForChar === "function"
        ? await sea.readCapsulesForChar(targetChar.rawId || targetChar.id)
        : [];
      var wbSummary = typeof sea.readWorldBookSummary === "function"
        ? await sea.readWorldBookSummary(500)
        : "";
      var charBrief = formatCharBrief(targetChar, caps);

      var userSeedsPool = Array.isArray(opts && opts.userSeedsPool) ? opts.userSeedsPool.filter(function (s) {
        return s && s.content;
      }) : [];
      var forceContagion = Boolean(opts && opts.forceContagion);
      var shouldContagion = userSeedsPool.length > 0 && (forceContagion || Math.random() < 0.45);
      var pickedSeed = shouldContagion
        ? userSeedsPool[Math.floor(Math.random() * userSeedsPool.length)]
        : null;

      var slotGuides = [];
      for (var i = 1; i <= count; i++) {
        if (i === count && pickedSeed) {
          slotGuides.push(
            "槽位" + i + "（跨视角潜意识传染，linkedFromUserSeed=true）：不知何处飘来的一颗陌生梦境种子闯入了" +
            targetChar.name + "今晚的睡眠！原种子《" + (pickedSeed.title || "无题") + "》：" +
            String(pickedSeed.content).slice(0, 80) +
            "。请描写这个陌生念头在他梦里发生了怎样的变形，以及他醒来后的困惑自注（不要直接点破是谁种的）。"
          );
        } else {
          slotGuides.push("槽位" + i + "：" + pickQuadrant().guide);
        }
      }

      var sysPrompt = [
        "你是「星屿·梦树」的名士私人潜意识档案记录者。",
        "你要以 " + targetChar.name + " 的第一/第三人称私密梦境视角，记录他近期做的 " + count + " 个绝不会轻易向人提起的潜意识梦境。",
        "严格要求：",
        "1. 紧扣他的 6 维性格、语言风格、背景与记忆胶囊，展现真实活人感（疲惫、执念、怪诞脑洞、旧日微光），严禁肉麻恋爱脑。",
        "2. 每颗梦核必须附带 selfNote（18~45字，符合他说话口吻的清晨醒后自言自语/批注，如“荒唐，烧掉”“倒是有点意思”）与 selfAttitude（只能是「留存」「遗忘」「反复梦到」之一）。",
        "3. 每颗梦核拆解 3 枚 motifs（icon 从 hourglass, mirror, fish, key, umbrella, moth, bell, river, chess, lantern, moon_eye, prism 中选）。",
        "4. 仅输出合法 JSON。"
      ].join("\n");

      var userPrompt = [
        "【世界书背景】" + (wbSummary || "东汉末年广陵与洛阳风云暗涌"),
        "【名士完整档案】" + charBrief,
        "【本次私人梦境槽位（共 " + count + " 颗）】\n" + slotGuides.join("\n"),
        '请严格返回 JSON：{"dreams":[{"slot":1,"title":"4~8字梦名","content":"70~130字私密梦境正文","selfNote":"18~45字醒后自注","selfAttitude":"留存|遗忘|反复梦到","linkedFromUserSeed":false,"moodColor":"#a78bfa","motifs":[{"icon":"mirror","label":"意象","meaning":"潜意识释义"}]}]}'
      ].join("\n\n");

      var raw = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt }
      ], { customLlmFn: opts && opts.customLlmFn, maxTokens: 2500 });

      var parsedList = parseDreamsBatchSafe(raw);
      if (!parsedList.length) throw new Error("名士私人梦境解析失败，请重试");

      var now = Date.now();
      var scopeId = charId.indexOf("char_") === 0 ? charId : ("char_" + String(targetChar.rawId || charId));
      var validAtt = ["留存", "遗忘", "反复梦到"];
      return parsedList.slice(0, count).map(function (item, idx) {
        var isLinked = Boolean(pickedSeed && (item.linkedFromUserSeed || idx === count - 1));
        return {
          id: "dc_" + now + "_" + idx + "_" + Math.floor(Math.random() * 1000),
          ownerScopeId: scopeId,
          type: "dream",
          dreamType: isLinked ? "shared_dream" : "char_dream",
          title: String(item.title || "私人潜意识残片").trim().slice(0, 18),
          author: targetChar.name,
          authorCharId: String(targetChar.rawId || targetChar.id || ""),
          content: String(item.content || "").trim(),
          sharedUserFragment: isLinked && pickedSeed ? ("闯入的原梦种子：《" + (pickedSeed.title || "无题") + "》") : "",
          selfNote: String(item.selfNote || "醒来已记不清细节，只余一点微凉。").trim().slice(0, 70),
          selfAttitude: validAtt.indexOf(item.selfAttitude) >= 0 ? item.selfAttitude : validAtt[idx % validAtt.length],
          moodColor: normalizeColor(item.moodColor, isLinked ? "shared_dream" : "char_dream", idx),
          motifs: normalizeMotifs(item.motifs),
          interventions: [],
          parentIds: [],
          linkedFromUserSeed: isLinked,
          archived: false,
          createdAt: now + idx
        };
      }).filter(function (d) { return d.content.length >= 10; });
    } finally {
      _dreamBusy = false;
    }
  }

  /**
   * 6. 收藏梦境奇物/手账至小手机背包（严格使用 backpackStore.addItems）
   */
  async function saveDreamToBackpack(payload) {
    var store = global.backpackStore;
    if (!store || typeof store.addItems !== "function") {
      throw new Error("小手机背包模块（backpackStore.addItems）未就绪");
    }
    var dream = (payload && payload.dream) || {};
    var iv = (payload && payload.intervention) || null;
    var ks = (iv && iv.keepsake) || (payload && payload.lootItem) || null;
    var itemName = (ks && ks.name) || ("梦境残影·" + (dream.title || "未名梦"));
    var descParts = [];
    if (ks && (ks.description || ks.effectHint)) descParts.push(ks.description || ks.effectHint);
    if (dream.author || (ks && ks.originChar)) descParts.push("梦主：" + (dream.author || ks.originChar));
    if (iv && iv.wakeRipple) descParts.push("醒后余韵：" + String(iv.wakeRipple).slice(0, 60));

    var item = {
      id: "dream_item_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: itemName,
      category: "梦境奇物",
      icon: "✦",
      description: descParts.join("｜") || String(dream.content || "").slice(0, 80),
      source: "星屿·梦树",
      quantity: 1,
      timestamp: Date.now()
    };
    await store.addItems([item]);
    return item;
  }

  global.StarIsleDreamAI = {
    DREAM_MOTIF_ICONS: DREAM_MOTIF_ICONS,
    DIRECTOR_STYLES: DIRECTOR_STYLES,
    DEFAULT_TOTEMS: DEFAULT_TOTEMS,
    parseDreamsBatchSafe: parseDreamsBatchSafe,
    bloomDreamWave: bloomDreamWave,
    interveneDream: interveneDream,
    runDreamDiveStep: runDreamDiveStep,
    fuseTwoDreams: fuseTwoDreams,
    bloomCharPrivateTree: bloomCharPrivateTree,
    saveDreamToBackpack: saveDreamToBackpack
  };
})(window);

