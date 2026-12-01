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
    if (!s) return false;
    if (
      s.indexOf("data:image/") === 0 ||
      s.indexOf("http://") === 0 ||
      s.indexOf("https://") === 0 ||
      s.indexOf("blob:") === 0 ||
      s.indexOf("./") === 0 ||
      s.indexOf("/") === 0
    ) {
      return true;
    }
    // 兼容本地相对资源路径（如 assets/xxx.png、Milvus/xxx.webp）
    if (s.indexOf("/") !== -1 && /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(s)) {
      return true;
    }
    return false;
  }

  function normalizeDirectImageUrl(url) {
    var s = String(url || "").trim();
    if (!s) return "";
    if (
      s.indexOf("data:image/") === 0 ||
      s.indexOf("http://") === 0 ||
      s.indexOf("https://") === 0 ||
      s.indexOf("blob:") === 0 ||
      s.indexOf("./") === 0 ||
      s.indexOf("/") === 0
    ) {
      return s;
    }
    return "./" + s;
  }

  async function extractImageFromStoreVal(val) {
    if (!val) return "";
    if (typeof val === "string") {
      return isDirectImageUrl(val) ? normalizeDirectImageUrl(val) : "";
    }
    if (typeof val === "object") {
      var candidate = val.avatarData || val.data || val.value || val.url || "";
      if (typeof candidate === "string" && isDirectImageUrl(candidate)) {
        return normalizeDirectImageUrl(candidate);
      }
      if (candidate && typeof Blob !== "undefined" && candidate instanceof Blob) {
        val = candidate;
      }
    }
    if (typeof Blob !== "undefined" && val instanceof Blob) {
      return await new Promise(function (resolve) {
        var r = new FileReader();
        r.onload = function () { resolve(typeof r.result === "string" ? r.result : ""); };
        r.onerror = function () { resolve(""); };
        r.readAsDataURL(val);
      });
    }
    return "";
  }

  async function resolveAvatarForIframe(rawUrl) {
    if (rawUrl === undefined || rawUrl === null) return "";
    var s = String(rawUrl).trim();
    if (!s) return "";
    if (_avatarCache[s]) return _avatarCache[s];
    if (isDirectImageUrl(s)) {
      var direct = normalizeDirectImageUrl(s);
      _avatarCache[s] = direct;
      return direct;
    }

    var resolved = "";
    try {
      // 1) 身份配置库头像（idb:persona_avatar_xxx）优先走 personaAvatarStore
      if (s.indexOf("idb:persona_avatar_") === 0 && global.personaAvatarStore && typeof global.personaAvatarStore.get === "function") {
        var pVal = await global.personaAvatarStore.get(s);
        resolved = await extractImageFromStoreVal(pVal);
        if (resolved) { _avatarCache[s] = resolved; return resolved; }
      }

      // 2) 宿主全局 resolveAvatarUrl（与情侣空间同源）
      if (typeof global.resolveAvatarUrl === "function") {
        var gUrl = await global.resolveAvatarUrl(s, "");
        resolved = await extractImageFromStoreVal(gUrl);
        if (resolved) { _avatarCache[s] = resolved; return resolved; }
      }

      // 3) 宿主 IndexedDB avatarStore（支持去 idb: 前缀、原 key、数字 char.id key）
      var avStore = global.avatarStore || null;
      if (avStore && typeof avStore.get === "function") {
        var keyList = [];
        var stripped = s.indexOf("idb:") === 0 ? s.slice(4) : s;
        if (stripped) keyList.push(stripped);
        if (s !== stripped) keyList.push(s);
        var numKey = Number(stripped);
        if (Number.isFinite(numKey) && String(numKey) === stripped) keyList.push(numKey);

        for (var ki = 0; ki < keyList.length; ki++) {
          var rec = await avStore.get(keyList[ki]);
          resolved = await extractImageFromStoreVal(rec);
          if (resolved) { _avatarCache[s] = resolved; return resolved; }
        }
      }

      // 4) 兼容旧版 imageStore / dbManager
      if (s.indexOf("idb:") === 0) {
        var legacyKey = s.slice(4);
        var legacyVal = null;
        if (global.imageStore && typeof global.imageStore.get === "function") {
          legacyVal = await global.imageStore.get(legacyKey);
        }
        if (!legacyVal && global.dbManager && typeof global.dbManager.get === "function") {
          legacyVal = await global.dbManager.get(legacyKey);
        }
        resolved = await extractImageFromStoreVal(legacyVal);
        if (resolved) { _avatarCache[s] = resolved; return resolved; }
      }
    } catch (_) {}

    // 解析失败不缓存空串，避免竞态锁死空头像
    return "";
  }

  async function resolveUserPersonaAvatar(userObj) {
    if (!userObj) return "";
    var rawAv = userObj.avatar || "";
    var rawId = userObj.rawUserId || "";
    try {
      if (global.personaAvatarStore) {
        if (typeof global.personaAvatarStore.get === "function") {
          if (rawAv) {
            var v1 = await global.personaAvatarStore.get(rawAv);
            var r1 = await extractImageFromStoreVal(v1);
            if (r1) return r1;
          }
          if (rawId) {
            var v2 = await global.personaAvatarStore.get(rawId);
            var r2 = await extractImageFromStoreVal(v2);
            if (r2) return r2;
          }
        }
        if (typeof global.personaAvatarStore.resolveSync === "function") {
          var syncVal = global.personaAvatarStore.resolveSync(rawAv, rawId);
          var rSync = await extractImageFromStoreVal(syncVal);
          if (rSync) return rSync;
        }
      }
    } catch (_) {}
    if (rawAv) {
      var rFallback = await resolveAvatarForIframe(rawAv);
      if (rFallback) return rFallback;
    }
    return "";
  }

  async function readUserSettingsAvatarMap() {
    var result = { db: null, xiuyilou: null };
    try {
      if (typeof global.openDB !== "function") return result;
      var db = await global.openDB();
      if (!db || !db.objectStoreNames || !db.objectStoreNames.contains("user_settings")) return result;
      result.db = db;
      result.xiuyilou = await new Promise(function (resolve) {
        try {
          var tx = db.transaction("user_settings", "readonly");
          var req = tx.objectStore("user_settings").get("xiuyilou_avatars");
          req.onsuccess = function () { resolve((req.result && req.result.value) || null); };
          req.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    } catch (_) {}
    return result;
  }

  async function readRoleAvatarFromUserSettings(db, cidStr) {
    if (!db || !cidStr) return "";
    return await new Promise(function (resolve) {
      try {
        var tx = db.transaction("user_settings", "readonly");
        var req = tx.objectStore("user_settings").get("role_avatar_" + cidStr);
        req.onsuccess = function () { resolve((req.result && req.result.value) || ""); };
        req.onerror = function () { resolve(""); };
      } catch (_) { resolve(""); }
    });
  }

  async function resolveMessengerCharAvatar(c, pf, extra, cid, cidStr, name, settingsCtx, mansionCustomMap, charAvatarsMap) {
    // 1) 传讯单聊自定义头像 user_settings -> role_avatar_<charId>
    if (settingsCtx && settingsCtx.db && cidStr) {
      var customRoleAv = await readRoleAvatarFromUserSettings(settingsCtx.db, cidStr);
      if (customRoleAv) {
        var rRole = await resolveAvatarForIframe(customRoleAv);
        if (rRole) return rRole;
      }
    }
    // 2) 绣衣楼自定义头像 user_settings -> xiuyilou_avatars[name]
    if (settingsCtx && settingsCtx.xiuyilou && name && settingsCtx.xiuyilou[name]) {
      var rXyl = await resolveAvatarForIframe(settingsCtx.xiuyilou[name]);
      if (rXyl) return rXyl;
    }
    // 3) 府邸/观影自定义头像 localStorage -> t8_mansion_custom_avatars
    if (mansionCustomMap && cidStr) {
      var mArr = mansionCustomMap[cidStr] || mansionCustomMap[cid];
      if (Array.isArray(mArr) && mArr.length > 0 && mArr[0]) {
        var rMan = await resolveAvatarForIframe(mArr[0]);
        if (rMan) return rMan;
      }
    }
    // 4) 全候选字段 + character_settings + character_avatars + 直接用 char.id 查 avatarStore
    var candidates = [];
    if (extra && extra.avatar) candidates.push(extra.avatar);
    if (c.avatar) candidates.push(c.avatar);
    if (c.avatarUrl) candidates.push(c.avatarUrl);
    if (c.avatarData) candidates.push(c.avatarData);
    if (c.avatarKey) candidates.push(c.avatarKey);
    if (c.avatarId) candidates.push(c.avatarId);
    if (pf && pf.avatar) candidates.push(pf.avatar);
    if (pf && pf.avatarId) candidates.push(pf.avatarId);
    if (charAvatarsMap && name && charAvatarsMap[name]) candidates.push(charAvatarsMap[name]);
    if (cidStr) candidates.push(cidStr);

    for (var i = 0; i < candidates.length; i++) {
      var resolved = await resolveAvatarForIframe(candidates[i]);
      if (resolved) return resolved;
    }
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
    var mansionCustomMap = {};
    var charAvatarsMap = {};
    try {
      if (global.localStorage) {
        charSettings = safeJsonParse(global.localStorage.getItem("character_settings") || "{}", {});
        mansionCustomMap = safeJsonParse(global.localStorage.getItem("t8_mansion_custom_avatars") || "{}", {});
        charAvatarsMap = safeJsonParse(global.localStorage.getItem("character_avatars") || "{}", {});
      }
    } catch (_) {}
    var settingsCtx = await readUserSettingsAvatarMap();

    var seen = {};
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!c || typeof c !== "object" || c.isGroup || c.type === "group") continue;
      var cid = c.id;
      if (cid === undefined || cid === null || cid === "") continue;
      var cidStr = String(cid);
      // 过滤非角色的系统配置键（如 avatar / config / setting 等，杜绝出现“名士tar”等幽灵条目）
      if (/avatar|config|setting|cache|meta/i.test(cidStr)) continue;
      if (seen[cidStr]) continue;

      var pf = c.profile || {};
      var extra = charSettings[cidStr] || charSettings[cid] || {};
      var name = String(c.name || pf.name || extra.name || "").trim();
      if (!name) continue;
      seen[cidStr] = true;
      var resolvedAv = await resolveMessengerCharAvatar(c, pf, extra, cid, cidStr, name, settingsCtx, mansionCustomMap, charAvatarsMap);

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
        speakingStyle: String(
          pf.style || pf.speakingStyle || pf.languageStyle || pf.tone ||
          c.style || c.speakingStyle || c.languageStyle || c.tone ||
          extra.style || extra.speakingStyle || extra.languageStyle || ""
        ),
        personality: String(pf.personality || c.personality || extra.personality || ""),
        background: String(pf.background || pf.description || c.background || c.description || extra.background || ""),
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
    user.avatar = await resolveUserPersonaAvatar(user);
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

  /**
   * 单次 API 调用一口气生成整波 5~7 只漂流瓶（传讯名士活人感瓶 + 贴合世界书的东汉/世界观 NPC 瓶）
   * 仅消耗 1 次 LLM 请求，杜绝多次并发与出戏泛化语料！
   */
  async function generateSeaWaveBatch(opts) {
    if (_genBusy) throw new Error("星潮正在凝聚中，请稍候");
    _genBusy = true;
    try {
      var o = opts || {};
      var totalCount = Math.max(5, Math.min(7, Number(o.count) || (5 + Math.floor(Math.random() * 3))));
      var viewerCharId = o.viewerCharId ? String(o.viewerCharId).replace(/^char_/, "") : "";
      var excludeStr = viewerCharId || (o.excludeCharId ? String(o.excludeCharId).replace(/^char_/, "") : "");
      var user = readActiveUserPersonaSync();
      var allChars = await readAllMessengerCharacters();
      var viewerChar = viewerCharId
        ? allChars.find(function (c) { return c.charIdStr === viewerCharId; }) || null
        : null;
      var charPool = excludeStr
        ? allChars.filter(function (c) { return c.charIdStr !== excludeStr; })
        : allChars;

      // 挑选 2~3 位不同传讯名士（若名士总数不足则全选），其余名额由贴合世界书的 NPC 补齐至 5~7 只
      var wantCharCount = Math.min(charPool.length, totalCount >= 6 ? 3 : 2);
      var shuffledChars = charPool.slice().sort(function () { return Math.random() - 0.5; });
      var chosenChars = shuffledChars.slice(0, wantCharCount);
      var npcCount = Math.max(1, totalCount - chosenChars.length);

      var worldBook = await readEnabledWorldBook(1500);
      var charBlocks = [];
      for (var i = 0; i < chosenChars.length; i++) {
        var ch = chosenChars[i];
        var slice = pickLifeSlice();
        var caps = await readCompanionCapsules(ch.charIdStr, 460);
        var recent = await readRecentChatTranscript(ch.charId, ch.name, user.name);
        charBlocks.push(
          "【名士 #" + (i + 1) + "】charId=\"" + ch.charIdStr + "\" | 姓名：" + ch.name + "\n" +
          buildCharProfileLines(ch) +
          (caps ? "\n- 伴侣记忆胶囊：\n" + caps : "") +
          (recent ? "\n- 近期与" + user.name + "传讯：\n" + recent.slice(-460) : "") +
          "\n- " + slice.guide
        );
      }

      var sysPrompt = "";
      if (viewerChar) {
        // 名士视角专属：围绕世界书 + 当前扮演名士的 6 维自身配置生成海域漂流瓶，并附带该名士对每只瓶子的真实处置态度！
        sysPrompt =
          "你是「星屿」星海生成器。当前视角是【" + viewerChar.name + "】独自在星海边打捞漂流瓶。\n" +
          "【当前打捞者（" + viewerChar.name + "）的 6 维角色配置】\n" + buildCharProfileLines(viewerChar) + "\n" +
          (worldBook ? "\n【当前开启的世界书】\n" + worldBook + "\n" : "\n【默认世界观】东汉末年（洛阳、广陵、江东、建业、绣衣楼与乱世市井）。\n") +
          "\n请**一次性**生成共 " + totalCount + " 只漂流瓶，内容必须高度贴合世界书以及【" + viewerChar.name + "】所处圈子、身份、经历或会引起TA触动/吐槽/共鸣的人与事：\n" +
          (chosenChars.length > 0
            ? "1) 其中 " + chosenChars.length + " 只来自传讯里的其他名士：\n" + charBlocks.join("\n\n") + "\n\n"
            : "") +
          "2) 其余 " + npcCount + " 只来自符合世界书的东汉/世界观 NPC（如与" + viewerChar.name + "背景相关的同僚、百姓、故人、密探、书生、船夫等，严禁现代科幻或蓝玫瑰等出戏语料）。\n" +
          "3) **关键要求**：针对每一只漂流瓶，都要严格按照【" + viewerChar.name + "】的 MBTI、星座、语言风格与性格特点，给出TA看到这只瓶子后的**真实态度与处置方式**（比如：提笔回复、随手扔回海里、默默收进袖中、冷笑销毁、借酒浇愁等，务必多样化且极富活人感！）。\n\n" +
          "【输出格式】仅输出严格 JSON（不要 markdown 代码块，不要多余解释）：\n" +
          '{"bottles":[{"authorType":"char|npc","charId":"若为其他名士填对应charId否则空串","authorName":"名士真名或世界观NPC身份","mood":"cyan|violet|gold|rose","style":"glass|star|scroll","content":"35~100字第一人称漂流瓶内容","viewerAction":"4~8字处置动作如：提笔回复/随手扔回海里/默默珍藏/冷笑烧毁/叹气放走","viewerThought":"20~65字，用' + viewerChar.name + '的真实口吻写下看到此瓶时的内心吐槽、神态或想法","viewerReply":"仅当viewerAction为回复类时写20~55字回信，否则留空串"}]}';
      } else {
        sysPrompt =
          "你是「星屿」星海漂流瓶生成器。请**一次性**生成共 " + totalCount + " 只活人感极强的漂流瓶，严格分为两部分：\n" +
          (chosenChars.length > 0
            ? "1) **" + chosenChars.length + " 只传讯名士漂流瓶**（严格对应下方每位名士，100% 贴合其性格、口癖、背景与指定选题，允许写他们自己的私事与苦恼，不要全围绕用户）：\n" + charBlocks.join("\n\n") + "\n\n"
            : "") +
          "2) **" + npcCount + " 只世界观 NPC 漂流瓶**：必须 100% 贴合下方【开启的世界书】时代背景与风土人情（若世界书为东汉末年/代号鸢，则应为洛阳书生、广陵绣衣密探、江东船夫、江南茶娘、太学学子、边塞戍卒、市井货郎等活生生的东汉人士的真实日常、吐槽、私事或心愿；严禁出现现代科幻、蓝玫瑰、星际漫游等出戏内容！）。\n" +
          (worldBook ? "\n【当前开启的世界书】\n" + worldBook + "\n" : "\n【默认世界观】东汉末年（洛阳、广陵、江东、建业、绣衣楼、市井风物与乱世日常）。\n") +
          "\n【输出格式】仅输出严格 JSON（不要 markdown 代码块，不要多余解释）：\n" +
          '{"bottles":[{"authorType":"char|npc","charId":"若为名士填对应charId否则空串","authorName":"名士真名或符合世界观的NPC雅号/身份","mood":"cyan|violet|gold|rose","style":"glass|star|scroll","content":"35~105字第一人称活人感随笔，不要加【】前缀或旁白"}]}';
      }

      var rawReply = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: "请一次性生成这 " + totalCount + " 只漂流瓶的 JSON。" }
      ], o);

      var parsed = parseJsonBlock(rawReply);
      var arr = parsed && Array.isArray(parsed.bottles) ? parsed.bottles : (Array.isArray(parsed) ? parsed : []);
      if (arr.length === 0) throw new Error("批量漂流瓶返回为空");

      var validMoods = { cyan: 1, violet: 1, gold: 1, rose: 1 };
      var validStyles = { glass: 1, star: 1, scroll: 1 };
      var now = Date.now();
      var ownerScopeId = viewerChar ? viewerChar.id : "__milvus_user__";
      var out = [];

      for (var k = 0; k < arr.length; k++) {
        var it = arr[k];
        if (!it || !String(it.content || "").trim()) continue;
        var text = String(it.content).replace(/^【[^】]+】\s*/, "").trim().slice(0, 150);
        if (!text) continue;

        var matchedChar = null;
        if (it.authorType === "char" || it.charId) {
          var cidClean = String(it.charId || "").replace(/^char_/, "");
          matchedChar = chosenChars.find(function (c) {
            return (cidClean && c.charIdStr === cidClean) || (it.authorName && c.name === String(it.authorName).trim());
          }) || null;
        }

        var isChar = Boolean(matchedChar);
        var mood = validMoods[it.mood] ? it.mood : (["cyan", "violet", "gold", "rose"][k % 4]);
        var style = validStyles[it.style] ? it.style : (["glass", "star", "scroll"][k % 3]);

        var viewerReaction = null;
        var initEchoes = [];
        if (viewerChar && (it.viewerAction || it.viewerThought)) {
          var vReply = String(it.viewerReply || "").trim();
          viewerReaction = {
            viewerId: viewerChar.id,
            viewerName: viewerChar.name,
            action: String(it.viewerAction || "驻足一瞥").trim().slice(0, 14),
            thought: String(it.viewerThought || "").trim().slice(0, 110),
            reply: vReply.slice(0, 100)
          };
          if (vReply) {
            initEchoes.push({
              author: viewerChar.name,
              authorId: viewerChar.id,
              authorType: "char",
              text: vReply,
              time: now - k * 500
            });
          }
        }

        out.push({
          id: (isChar ? "b_char_" + matchedChar.charIdStr : "b_npc") + "_" + now + "_" + k,
          ownerScopeId: ownerScopeId,
          authorId: isChar ? matchedChar.id : ("p_npc_" + now + "_" + k),
          authorName: isChar ? matchedChar.name : (String(it.authorName || "广陵过客").trim().slice(0, 14)),
          authorAvatar: isChar ? matchedChar.avatar : "",
          authorType: isChar ? "char" : "npc",
          charId: isChar ? matchedChar.charIdStr : "",
          style: style,
          mood: mood,
          content: text,
          viewerReaction: viewerReaction,
          image: "",
          inSea: true,
          rethrowCount: 0,
          starred: false,
          echoes: initEchoes,
          createdAt: now - k * 1000
        });
      }

      if (out.length === 0) throw new Error("未能解析有效漂流瓶");
      return out;
    } finally {
      _genBusy = false;
    }
  }

  /**
   * 名士视角「投瓶」：单次 API 调用生成该名士近期投出的 5~7 封漂流瓶（随机部分有路人/他名士回声，部分石沉大海）
   * 若此前用户海域已刷出过该名士的瓶子，会作为已有背景避重并只补足剩余数量。
   */
  async function generateCharThrownBottlesBatch(charId, opts) {
    if (_genBusy) throw new Error("星潮正在凝聚中，请稍候");
    _genBusy = true;
    try {
      var o = opts || {};
      var cidStr = String(charId || "").replace(/^char_/, "");
      var ctx = await collectCharSeaContext(cidStr);
      var allChars = await readAllMessengerCharacters();
      var otherChars = allChars.filter(function (c) { return c.charIdStr !== cidStr; });
      var otherNames = otherChars.map(function (c) { return c.name; }).slice(0, 8);
      var count = Math.max(1, Math.min(7, Number(o.count) || (5 + Math.floor(Math.random() * 3))));
      var existingSnippets = Array.isArray(o.existingContents) ? o.existingContents.slice(0, 6) : [];

      var sysPrompt =
        "你是「星屿」星海记录官。现在请你以【" + ctx.char.name + "】的第一人称视角，**一次性**补写TA近期陆续投进星海的 " + count + " 封漂流瓶。\n" +
        "【" + ctx.char.name + "的 6 维角色配置】\n" + buildCharProfileLines(ctx.char) +
        (ctx.worldBook ? "\n\n【当前开启的世界书】\n" + ctx.worldBook : "\n\n【默认世界观】东汉末年（洛阳、广陵、江东、建业、绣衣楼与乱世市井）。") +
        (ctx.capsules ? "\n\n【伴侣记忆胶囊（近期重要回忆，可偶有呼应但绝不要每封都围绕用户）】\n" + ctx.capsules : "") +
        (ctx.recentChat ? "\n\n【近期与" + ctx.user.name + "传讯上下文】\n" + ctx.recentChat.slice(-520) : "") +
        (existingSnippets.length > 0 ? "\n\n【TA 近期已经投过的瓶子（严禁重复相同主题与措辞）】\n- " + existingSnippets.join("\n- ") : "") +
        "\n\n【创作要求】\n" +
        "1. 这 " + count + " 封瓶子跨越最近数日，题材要丰富有活人感：大部分写TA自己的私事、烦恼、微小日常吐槽或匿名心愿，仅少数 1~2 封可含蓄流露对近况/牵挂的余韵。\n" +
        "2. **真实随机回声**：这 " + count + " 封中，大约一半随机收到 1 条回声（回复者可以是符合世界书的东汉路人，偶尔也可以是传讯里的其他名士" + (otherNames.length ? "如：" + otherNames.join("、") : "") + "），另一半保持无人回复（echoes 为空数组 `[]`），体现漂流瓶落海后的真实随机性。\n" +
        "3. 严禁出现现代科幻、蓝玫瑰等出戏内容。\n\n" +
        "【输出格式】仅输出严格 JSON（不要 markdown 代码块，不要多余解释）：\n" +
        '{"bottles":[{"mood":"cyan|violet|gold|rose","style":"glass|star|scroll","daysAgo":0,"content":"35~105字第一人称随笔","echoes":[{"author":"回复者名字或东汉NPC身份","authorType":"char|npc","text":"20~60字回声"}]}]}';

      var rawReply = await callLlm([
        { role: "system", content: sysPrompt },
        { role: "user", content: "请一次性生成【" + ctx.char.name + "】近期投出的 " + count + " 封漂流瓶 JSON。" }
      ], o);

      var parsed = parseJsonBlock(rawReply);
      var arr = parsed && Array.isArray(parsed.bottles) ? parsed.bottles : (Array.isArray(parsed) ? parsed : []);
      if (arr.length === 0) throw new Error("名士近期投瓶返回为空");

      var validMoods = { cyan: 1, violet: 1, gold: 1, rose: 1 };
      var validStyles = { glass: 1, star: 1, scroll: 1 };
      var now = Date.now();
      var out = [];

      for (var k = 0; k < arr.length; k++) {
        var it = arr[k];
        if (!it || !String(it.content || "").trim()) continue;
        var text = String(it.content).replace(/^【[^】]+】\s*/, "").trim().slice(0, 150);
        if (!text) continue;
        var daysAgo = Math.max(0, Math.min(14, Number(it.daysAgo) || k));
        var createdAt = now - daysAgo * 86400000 - k * 3600000;

        var echoes = [];
        if (Array.isArray(it.echoes)) {
          for (var j = 0; j < it.echoes.length; j++) {
            var ec = it.echoes[j];
            if (!ec || !String(ec.text || "").trim()) continue;
            var ecAuthor = String(ec.author || "广陵过客").trim().slice(0, 16);
            var matchedOther = otherChars.find(function (c) { return c.name === ecAuthor; });
            echoes.push({
              author: matchedOther ? matchedOther.name : ecAuthor,
              authorId: matchedOther ? matchedOther.id : ("p_npc_ec_" + k + "_" + j),
              authorType: matchedOther ? "char" : "npc",
              text: String(ec.text).trim().slice(0, 110),
              time: createdAt + 7200000
            });
          }
        }

        out.push({
          id: "b_cthrow_" + ctx.char.charIdStr + "_" + now + "_" + k,
          ownerScopeId: ctx.char.id,
          authorId: ctx.char.id,
          authorName: ctx.char.name,
          authorAvatar: ctx.char.avatar,
          authorType: "char",
          charId: ctx.char.charIdStr,
          isCharThrownLog: true,
          style: validStyles[it.style] ? it.style : (["glass", "star", "scroll"][k % 3]),
          mood: validMoods[it.mood] ? it.mood : (["cyan", "violet", "gold", "rose"][k % 4]),
          content: text,
          image: "",
          inSea: true,
          rethrowCount: 0,
          starred: false,
          echoes: echoes,
          createdAt: createdAt
        });
      }

      if (out.length === 0) throw new Error("未能解析有效的名士投瓶");
      return out;
    } finally {
      _genBusy = false;
    }
  }

  global.StarIsleSeaAI = {
    version: "1.2.1",
    LIFE_SLICES: LIFE_SLICES,
    syncIdentities: syncIdentities,
    collectCharSeaContext: collectCharSeaContext,
    readEnabledWorldBook: readEnabledWorldBook,
    readWorldBookSummary: readEnabledWorldBook,
    readCompanionCapsules: readCompanionCapsules,
    readCapsulesForChar: async function (charIdStr, maxChars) {
      var txt = await readCompanionCapsules(String(charIdStr || "").replace(/^char_/, ""), maxChars || 1000);
      return txt ? [{ summary: txt }] : [];
    },
    readRecentChatTranscript: readRecentChatTranscript,
    readRecentChatLines: readRecentChatTranscript,
    pickLifeSlice: pickLifeSlice,
    generateCharBottle: generateCharBottle,
    generateSeaWaveBatch: generateSeaWaveBatch,
    generateCharThrownBottlesBatch: generateCharThrownBottlesBatch,
    generateCharEcho: generateCharEcho
  };
})(typeof window !== "undefined" ? window : globalThis);

