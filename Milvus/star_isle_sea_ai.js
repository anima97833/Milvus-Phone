/* ============================================================================
 * 星屿 · 星海身份联动与名士活人感漂流瓶 AI 引擎 (Milvus/star_isle_sea_ai.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；严格读取「伴侣记忆胶囊」而非旧版长期记忆
 *  1) 同步当前「身份配置库」本尊身份 + 全部传讯名士（自动解析 idb: 头像防 iframe 裂图）
 *  2) 五维上下文采集：名士 6 维配置 + 开启的世界书 + 传讯近 15 条上下文 + 记忆胶囊 + 本尊身份
 *  3) 活人感「生活切片轮盘」：35% 个人私事/苦恼 + 25% 微小日常吐槽 + 25% 近期聊天余韵 + 15% 匿名心愿
 *  4) 支持按需生成名士漂流瓶（generateCharBottle）与回复重投后的二次回声（generateCharEcho）
 * ============================================================================ */
(function (global) {
  "use strict";

  var LIFE_SLICES = [
    {
      id: "self_trouble",
      weight: 35,
      label: "个人私事与独处苦恼",
      guide: "【本次选题：个人私事 / 独处苦恼】完全不要提及用户！写你此刻自己的处境、手头烦心事、失眠、旧日执念、一时迷茫或想不通的小烦恼，像夜深人静随手写给大海的树洞。"
    },
    {
      id: "daily",
      weight: 25,
      label: "微小日常与随手吐槽",
      guide: "【本次选题：微小日常 / 随手吐槽】不要刻意围绕用户！写眼前一件具体的生活小事（天气、茶凉了、偶遇小动物、奇葩见闻、突然想吃的东西或琐碎吐槽），用你最鲜明的个人口吻随手一记。"
    },
    {
      id: "user_echo",
      weight: 25,
      label: "近期聊天的隐约余韵",
      guide: "【本次选题：近期聊天/记忆胶囊的含蓄余波】结合你们最近的聊天或记忆胶囊里的近况，用含蓄、克制、不点名（或轻描淡写）的方式抒发一点余韵或牵挂；绝不要写成肉麻情书或直接发微信的口吻，要像背地里丢进海里的自言自语。"
    },
    {
      id: "secret_wish",
      weight: 15,
      label: "藏在心底的心愿或软弱",
      guide: "【本次选题：匿名树洞心愿 / 嘴硬背后的软弱】写一件平日人前不会轻易说出口的小小祈愿、自嘲或短暂松懈，真挚自然，有活人呼吸感。"
    }
  ];

  var _genBusy = false;
  var _avatarCache = {};

  function safeJsonParse(raw, fallback) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function isDirectImageUrl(url) {
    if (!url || typeof url !== "string") return false;
    var s = url.trim();
    return s.indexOf("data:image/") === 0 || s.indexOf("http://") === 0 || s.indexOf("https://") === 0 || s.indexOf("./") === 0;
  }

  async function resolveAvatarForIframe(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return "";
    var s = rawUrl.trim();
    if (!s) return "";
    if (_avatarCache[s] !== undefined) return _avatarCache[s];
    if (isDirectImageUrl(s)) {
      _avatarCache[s] = s;
      return s;
    }
    try {
      if (s.indexOf("idb:") === 0) {
        var key = s.slice(4);
        var val = null;
        if (global.imageStore && typeof global.imageStore.get === "function") {
          val = await global.imageStore.get(key);
        }
        if (!val && global.dbManager && typeof global.dbManager.get === "function") {
          val = await global.dbManager.get(key);
        }
        if (val && typeof val === "string" && isDirectImageUrl(val)) {
          _avatarCache[s] = val;
          return val;
        }
        if (val && typeof Blob !== "undefined" && val instanceof Blob) {
          var dataUrl = await new Promise(function (resolve) {
            var r = new FileReader();
            r.onload = function () { resolve(typeof r.result === "string" ? r.result : ""); };
            r.onerror = function () { resolve(""); };
            r.readAsDataURL(val);
          });
          _avatarCache[s] = dataUrl;
          return dataUrl;
        }
      }
    } catch (_) {}
    _avatarCache[s] = "";
    return "";
  }

  function readActiveUserPersonaSync() {
    var personas = [];
    var activeId = "";
    try {
      if (global.localStorage) {
        personas = safeJsonParse(global.localStorage.getItem("user_personas") || "[]", []);
        activeId = global.localStorage.getItem("active_persona_id") || global.localStorage.getItem("active_user_persona_id") || "";
      }
    } catch (_) {}
    var active = Array.isArray(personas)
      ? (personas.find(function (u) { return u && String(u.id) === String(activeId); }) || personas[0])
      : null;
    if (!active) {
      return {
        id: "__milvus_user__",
        name: "主公",
        avatar: "",
        color: "#6366f1",
        bio: "来自小手机身份配置库的本尊视角",
        identity: "",
        personality: "",
        background: "",
        isHostUser: true
      };
    }
    return {
      id: "__milvus_user__",
      rawUserId: active.id || "",
      name: String(active.name || active.nickname || "主公").trim(),
      avatar: active.avatar || "",
      color: "#6366f1",
      bio: String(active.identity || active.bio || active.description || "当前本尊身份").slice(0, 60),
      identity: String(active.identity || ""),
      personality: String(active.personality || ""),
      background: String(active.background || active.description || ""),
      isHostUser: true
    };
  }

  async function readAllMessengerCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var fromDb = await global.chatCharacterStore.getAll();
        if (Array.isArray(fromDb) && fromDb.length > 0) rawList = fromDb;
      }
    } catch (_) {}
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) {
      rawList = global.__T8_LIVE_CHATS;
    }
    if (rawList.length === 0 && global.localStorage) {
      rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
    }

    var charSettings = {};
    try {
      if (global.localStorage) {
        charSettings = safeJsonParse(global.localStorage.getItem("character_settings") || "{}", {});
      }
    } catch (_) {}

    var seen = {};
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!c || c.isGroup || c.type === "group") continue;
      var cid = c.id;
      if (cid === undefined || cid === null || cid === "") continue;
      var cidStr = String(cid);
      if (seen[cidStr]) continue;
      seen[cidStr] = true;

      var pf = c.profile || {};
      var extra = charSettings[cidStr] || {};
      var name = String(c.name || pf.name || extra.name || ("名士" + cidStr.slice(-3))).trim();
      var rawAv = extra.avatar || c.avatar || pf.avatar || "";
      var resolvedAv = await resolveAvatarForIframe(rawAv);

      out.push({
        id: "char_" + cidStr,
        charId: cid,
        charIdStr: cidStr,
        name: name,
        avatar: resolvedAv,
        color: "#8b5cf6",
        bio: String(pf.mbti || c.mbti || extra.mbti || pf.personality || c.personality || "传讯名士").slice(0, 48),
        mbti: String(pf.mbti || c.mbti || extra.mbti || ""),
        constellation: String(pf.constellation || c.constellation || extra.constellation || ""),
        speakingStyle: String(pf.style || pf.speakingStyle || c.style || c.speakingStyle || extra.style || ""),
        personality: String(pf.personality || c.personality || extra.personality || ""),
        background: String(pf.background || pf.description || c.background || extra.background || ""),
        isHostChar: true
      });
    }
    return out;
  }

  /**
   * 同步小手机「本尊身份 + 传讯名士列表」给星屿 iframe
   */
  async function syncIdentities() {
    var user = readActiveUserPersonaSync();
    user.avatar = await resolveAvatarForIframe(user.avatar);
    var characters = await readAllMessengerCharacters();
    return {
      userPersona: user,
      characters: characters,
      syncedAt: Date.now()
    };
  }

  async function readEnabledWorldBook(maxChars) {
    var limit = maxChars || 1200;
    try {
      if (typeof global.getWorldBookContext === "function") {
        var wb = await global.getWorldBookContext();
        if (wb && String(wb).trim()) return String(wb).trim().slice(0, limit);
      }
    } catch (_) {}
    try {
      if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var data = await global.worldBookStore.getData();
        var entries = Array.isArray(data) ? data : (data && Array.isArray(data.entries) ? data.entries : []);
        var lines = [];
        for (var i = 0; i < entries.length; i++) {
          var e = entries[i];
          if (!e || e.enable === false || e.enabled === false) continue;
          var txt = String(e.content || e.text || "").trim();
          if (txt) lines.push((e.title || e.name ? "【" + (e.title || e.name) + "】" : "") + txt);
        }
        return lines.join("\n").slice(0, limit);
      }
    } catch (_) {}
    return "";
  }

  async function readCompanionCapsules(charIdStr, maxChars) {
    var limit = maxChars || 1200;
    var cme = global.CompanionMemoryEngine;
    if (!cme || typeof cme.getCapsules !== "function") return "";
    try {
      var caps = (await cme.getCapsules(String(charIdStr))) || [];
      var pinned = caps.filter(function (c) { return c && c.pinned; });
      var normal = caps.filter(function (c) { return c && !c.pinned; }).slice(-5);
      var picked = pinned.concat(normal);
      var parts = picked
        .map(function (c) {
          var txt = String(c.summary || c.text || c.content || "").trim();
          return txt ? (c.pinned ? "📌 " + txt : "- " + txt) : "";
        })
        .filter(Boolean);

      var joined = parts.join("\n");
      if (joined.length < limit * 0.75 && typeof cme.dbGetAllByChar === "function" && cme.STORE_SUMMARIES) {
        var sums = (await cme.dbGetAllByChar(cme.STORE_SUMMARIES, String(charIdStr))) || [];
        var activeSums = sums.filter(function (s) { return s && !s.archived && s.text; }).slice(-2);
        activeSums.forEach(function (s) {
          parts.push("[" + (s.day || "近日") + "] " + String(s.text).trim());
        });
        joined = parts.join("\n");
      }
      return joined.slice(0, limit);
    } catch (_) {
      return "";
    }
  }

  async function readRecentChatTranscript(charId, charName, userName) {
    var raw = [];
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.loadRawHistoryForChar === "function") {
        raw = (await global.CompanionMemoryEngine.loadRawHistoryForChar(charId)) || [];
      } else if (global.chatHistoryStore && typeof global.chatHistoryStore.getAllMessages === "function") {
        var res = await global.chatHistoryStore.getAllMessages(charId);
        raw = Array.isArray(res) ? res : (res && Array.isArray(res.messages) ? res.messages : []);
      }
    } catch (_) {}
    return raw
      .filter(function (m) {
        if (!m) return false;
        var t = typeof m.content === "string" ? m.content : typeof m.text === "string" ? m.text : "";
        return t.trim() && t.indexOf("data:image") !== 0 && m.type !== "system";
      })
      .slice(-14)
      .map(function (m) {
        var isMe = typeof m.isMe === "boolean" ? m.isMe : (m.role === "user");
        var t = (typeof m.content === "string" ? m.content : String(m.text || "")).replace(/\s+/g, " ").trim().slice(0, 140);
        return (isMe ? userName : charName) + "：" + t;
      })
      .join("\n");
  }

  /**
   * 采集名士 5 维完整上下文（严格走记忆胶囊，禁读旧版长期记忆）
   */
  async function collectCharSeaContext(charId) {
    var user = readActiveUserPersonaSync();
    var chars = await readAllMessengerCharacters();
    var cidStr = String(charId || "").replace(/^char_/, "");
    var target = chars.find(function (c) { return c.charIdStr === cidStr; });
    if (!target) throw new Error("未找到对应传讯名士");

    var results = await Promise.all([
      readEnabledWorldBook(1200),
      readCompanionCapsules(cidStr, 1200),
      readRecentChatTranscript(target.charId, target.name, user.name)
    ]);

    return {
      user: user,
      char: target,
      worldBook: results[0],
      capsules: results[1],
      recentChat: results[2]
    };
  }

  function pickLifeSlice(preferredId) {
    if (preferredId) {
      var hit = LIFE_SLICES.find(function (s) { return s.id === preferredId; });
      if (hit) return hit;
    }
    var total = 0;
    for (var i = 0; i < LIFE_SLICES.length; i++) total += LIFE_SLICES[i].weight;
    var r = Math.random() * total;
    var acc = 0;
    for (var j = 0; j < LIFE_SLICES.length; j++) {
      acc += LIFE_SLICES[j].weight;
      if (r <= acc) return LIFE_SLICES[j];
    }
    return LIFE_SLICES[0];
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
        { disableMCP: true, temperature: 0.9, top_p: 0.94 },
        function (reply) { resolve(String(reply || "")); },
        function (err) { reject(new Error(String(err || "LLM 调用失败"))); }
      );
    });
  }

  function parseJsonBlock(raw) {
    var cleaned = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    var m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) return null;
    return safeJsonParse(m[0], null);
  }

  function buildCharProfileLines(c) {
    var lines = ["- 角色姓名：" + c.name + "（ID：" + c.charIdStr + "）"];
    if (c.mbti) lines.push("- MBTI 性格类型：" + c.mbti);
    if (c.constellation) lines.push("- 星座：" + c.constellation);
    if (c.speakingStyle) lines.push("- 语言风格：" + c.speakingStyle);
    if (c.personality) lines.push("- 性格特点：" + c.personality);
    if (c.background) lines.push("- 个人背景：" + c.background.slice(0, 520));
    return lines.join("\n");
  }

  /**
   * 为指定（或随机）传讯名士生成 1 只活人感漂流瓶
   */
  async function generateCharBottle(charIdOpt, opts) {
    if (_genBusy) throw new Error("星潮正在凝聚中，请稍候");
    _genBusy = true;
    try {
      var chars = await readAllMessengerCharacters();
      if (chars.length === 0) throw new Error("传讯列表里还没有名士");
      var excludeStr = opts && opts.excludeCharId ? String(opts.excludeCharId).replace(/^char_/, "") : "";
      var pool = excludeStr ? chars.filter(function (c) { return c.charIdStr !== excludeStr; }) : chars;
      if (pool.length === 0) pool = chars;

      var chosen = charIdOpt
        ? pool.find(function (c) { return c.charIdStr === String(charIdOpt).replace(/^char_/, ""); }) || pool[0]
        : pool[Math.floor(Math.random() * pool.length)];

      var ctx = await collectCharSeaContext(chosen.charIdStr);
      var slice = pickLifeSlice(opts && opts.sliceId);

      var sysPrompt =
        "你现在完全沉浸扮演【" + ctx.char.name + "】，此刻正独自站在「星屿」的夜海边，写一张纸条装进漂流瓶抛入星海。\n" +
        "必须 100% 贴合以下角色设定，像一个有自己独立人生、喜怒哀乐与小烦恼的活人，严禁 OOC 或写成机械客服/肉麻模板。\n\n" +
        "【你的 6 维角色配置】\n" + buildCharProfileLines(ctx.char) +
        (ctx.worldBook ? "\n\n【世界书背景】\n" + ctx.worldBook : "") +
        (ctx.capsules ? "\n\n【伴侣记忆胶囊（近期重要回忆）】\n" + ctx.capsules : "") +
        (ctx.recentChat ? "\n\n【近期与" + ctx.user.name + "的传讯上下文】\n" + ctx.recentChat : "") +
        "\n\n" + slice.guide +
        "\n\n【输出格式】仅输出严格 JSON（不要 markdown 代码块，不要解释）：\n" +
        '{"mood":"cyan|violet|gold|rose","style":"glass|star|scroll","content":"40~115字第一人称随笔，有鲜活细节与情绪","topicTag":"' + slice.id + '"}';

      var rawReply = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: "写一只此刻你想丢进星海的漂流瓶。" }
      ], opts);

      var parsed = parseJsonBlock(rawReply);
      var content = parsed && parsed.content ? String(parsed.content).trim() : String(rawReply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim().slice(0, 140);
      if (!content) throw new Error("名士漂流瓶内容为空");

      var validMoods = { cyan: 1, violet: 1, gold: 1, rose: 1 };
      var validStyles = { glass: 1, star: 1, scroll: 1 };
      var mood = parsed && validMoods[parsed.mood] ? parsed.mood : (slice.id === "secret_wish" ? "gold" : slice.id === "user_echo" ? "violet" : slice.id === "self_trouble" ? "rose" : "cyan");
      var style = parsed && validStyles[parsed.style] ? parsed.style : (["glass", "star", "scroll"][Math.floor(Math.random() * 3)]);

      return {
        id: "b_char_" + ctx.char.charIdStr + "_" + Date.now(),
        authorId: ctx.char.id,
        authorName: ctx.char.name,
        authorAvatar: ctx.char.avatar,
        authorType: "char",
        charId: ctx.char.charIdStr,
        topicTag: (parsed && parsed.topicTag) || slice.id,
        topicLabel: slice.label,
        style: style,
        mood: mood,
        content: content,
        image: "",
        inSea: true,
        rethrowCount: 0,
        starred: false,
        echoes: [],
        createdAt: Date.now()
      };
    } finally {
      _genBusy = false;
    }
  }

  /**
   * 当用户回复名士的漂流瓶并重新投入海域后，生成名士的二次回声
   */
  async function generateCharEcho(charId, bottle, replyText, opts) {
    var ctx = await collectCharSeaContext(charId);
    var sysPrompt =
      "你正在扮演【" + ctx.char.name + "】。此前你往「星屿」海里丢了一只漂流瓶，现在它被人打捞回复后又重新漂回了你手边。\n" +
      "【你的 6 维角色配置】\n" + buildCharProfileLines(ctx.char) +
      (ctx.capsules ? "\n\n【伴侣记忆胶囊】\n" + ctx.capsules : "") +
      "\n\n请以【" + ctx.char.name + "】的口吻，针对对方的留言写一句简短自然的回声（20~75字），像在瓶中纸条背面随手回写的一行字，不要旁白、不要 JSON、不要引号。";

    var ask =
      "【你当初投出的漂流瓶】\n" + String((bottle && bottle.content) || "") +
      "\n\n【对方（" + ((opts && opts.replierName) || ctx.user.name) + "）留下的回声】\n" + String(replyText || "");

    var reply = await callLlm([
      { role: "system", content: sysPrompt },
      { role: "user", content: ask }
    ], opts);

    var clean = String(reply || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^["「『]|["」』]$/g, "").trim().slice(0, 120);
    if (!clean) throw new Error("名士回声为空");
    return {
      id: "e_char_" + Date.now(),
      authorId: ctx.char.id,
      authorName: ctx.char.name,
      authorType: "char",
      content: clean,
      createdAt: Date.now()
    };
  }

  global.StarIsleSeaAI = {
    version: "1.0.0",
    LIFE_SLICES: LIFE_SLICES,
    syncIdentities: syncIdentities,
    collectCharSeaContext: collectCharSeaContext,
    pickLifeSlice: pickLifeSlice,
    generateCharBottle: generateCharBottle,
    generateCharEcho: generateCharEcho
  };
})(typeof window !== "undefined" ? window : globalThis);

