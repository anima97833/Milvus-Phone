/**
 * Milvus/chat_preview_sync_engine.js (v1.0)
 * 传讯列表预览「唯一真相源（Single Source of Truth）」同步引擎
 * 职责：
 *  1. 统一预览格式化器 formatMessagePreview(lastMsg, chat)：覆盖全消息类型，自动剥离 <心声> 等内部标签，支持群聊发送者前缀
 *  2. 非侵入式包裹 window.chatHistoryStore（deleteMessages / saveMessages / saveMessage）：
 *     - 自动跳过平行分支（__branch_），绝不污染主列表
 *     - 清空记录时记录 1.8s 防回弹锁，同步清空 chatCharacterStore 与 t8_chat_list，并派发 milvus-chat-preview-synced
 *     - 新增/编辑/删除消息后，自动以真实末尾消息同步至列表持久化并派发事件
 *  3. 非侵入式防回弹护盾包裹 window.chatCharacterStore（save / saveAll）：
 *     - 防止 React useEffect([chats]) 在清空瞬间将旧快照重新写回 IndexedDB
 *  4. 启动/返回全量对账 reconcileChatList(chats)：
 *     - 并发查询每个会话在 chatHistoryStore 的真实最后 1 条消息，差异即刻纠偏并落盘
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_CHAT_PREVIEW_SYNC_ENGINE_LOADED__) return;
  global.__MILVUS_CHAT_PREVIEW_SYNC_ENGINE_LOADED__ = true;

  const CLEAR_LOCK_MS = 1800;
  const CHAT_LIST_LS_KEY = "t8_chat_list";
  const _clearedAtMap = new Map(); // String(charId) -> timestamp
  let _hooksInstalled = false;

  // ==========================================
  // 1. 工具函数：分支判断、ID 归一化、时间格式化
  // ==========================================
  function isBranchStorageId(storageId) {
    return String(storageId || "").includes("__branch_");
  }

  function normId(id) {
    if (id === undefined || id === null) return "";
    return String(id).trim();
  }

  function isRecentlyCleared(charId) {
    const key = normId(charId);
    if (!key) return false;
    const ts = _clearedAtMap.get(key);
    if (!ts) return false;
    if (Date.now() - ts <= CLEAR_LOCK_MS) return true;
    _clearedAtMap.delete(key);
    return false;
  }

  function markCleared(charId) {
    const key = normId(charId);
    if (key) _clearedAtMap.set(key, Date.now());
  }

  function clearClearedLock(charId) {
    const key = normId(charId);
    if (key) _clearedAtMap.delete(key);
  }

  function formatTimestampToHHMM(rawTs, fallbackTimeStr) {
    if (typeof fallbackTimeStr === "string" && /^\d{1,2}:\d{2}/.test(fallbackTimeStr.trim())) {
      return fallbackTimeStr.trim().slice(0, 5);
    }
    let ts = Number(rawTs);
    if (!Number.isFinite(ts) || ts <= 0) {
      if (typeof rawTs === "string") {
        const parsed = Date.parse(rawTs);
        if (Number.isFinite(parsed)) ts = parsed;
      }
    }
    if (!Number.isFinite(ts) || ts <= 0) return "";
    try {
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return "";
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      return `${hh}:${mm}`;
    } catch (e) {
      return "";
    }
  }

  function emitPreviewSynced(detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-chat-preview-synced", { detail }));
      }
    } catch (e) {}
  }

  // ==========================================
  // 2. 统一消息预览格式化器
  // ==========================================
  function cleanTextForPreview(raw) {
    let s = String(raw || "");
    // 剥离 <心声>...</心声> / <inner>...</inner> / <thought>...</thought> 等内部思考块
    s = s
      .replace(/<心声[^>]*>[\s\S]*?<\/\s*心声\s*>/gi, "")
      .replace(/<(?:inner|thought|think|os|内心)[^>]*>[\s\S]*?<\/\s*(?:inner|thought|think|os|内心)\s*>/gi, "")
      .replace(/<\/?\s*[语語]音[^>]*>/gi, "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (s.length > 40) s = s.slice(0, 40) + "…";
    return s;
  }

  function isValidDisplayMessage(m) {
    if (!m || typeof m !== "object") return false;
    if (m.hidden === true || m.isHidden === true || m._internal === true) return false;
    return true;
  }

  function pickLastVisibleMessage(msgs) {
    if (!Array.isArray(msgs) || msgs.length === 0) return null;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (isValidDisplayMessage(msgs[i])) return msgs[i];
    }
    return msgs[msgs.length - 1] || null;
  }

  function formatMessagePreview(lastMsg, chat) {
    if (!lastMsg || typeof lastMsg !== "object") {
      return { msg: "", time: "" };
    }

    const time = formatTimestampToHHMM(
      lastMsg.timestamp || lastMsg._orderTs || lastMsg.createdAt || lastMsg.id,
      lastMsg.time
    );

    const type = String(lastMsg.type || "text").toLowerCase();
    let body = "";

    if (lastMsg.recalled || type === "recalled" || type === "recall") {
      body = lastMsg.isMe ? "你撤回了一条消息" : "对方撤回了一条消息";
    } else if (type === "voice") {
      body = "[语音消息]";
    } else if (type === "sticker" || type === "meme" || type === "emoji") {
      body = "[表情包]";
    } else if (type === "image" || type === "photo") {
      const isSticker =
        Boolean(lastMsg.isSticker || lastMsg.stickerId || lastMsg.isMeme) ||
        /表情包/.test(String(lastMsg.text || lastMsg.alt || ""));
      body = isSticker ? "[表情包]" : "[图片]";
    } else if (type === "red_packet" || type === "redpacket") {
      body = "[红包]";
    } else if (type === "transfer" || type === "payment") {
      body = "[转账]";
    } else if (type === "gift_card" || type === "gift") {
      body = "[心意礼物]";
    } else if (type === "construct_card" || type === "status_card" || type === "workshop_card") {
      body = "[状态卡片]";
    } else if (
      type === "voice_call_record" ||
      type === "video_call_record" ||
      type === "call_record" ||
      type === "call"
    ) {
      body = "[通话记录]";
    } else if (type === "share" || type === "share_card" || type === "link") {
      body = "[分享卡片]";
    } else if (type === "location") {
      body = "[位置]";
    } else if (type === "system" || type === "notice" || type === "divider") {
      body = cleanTextForPreview(lastMsg.text || lastMsg.content || "");
      return { msg: body, time };
    } else {
      const rawText =
        typeof lastMsg.text === "string" && lastMsg.text.trim()
          ? lastMsg.text
          : typeof lastMsg.content === "string"
            ? lastMsg.content
            : "";
      body = cleanTextForPreview(rawText);
      if (!body && rawText) body = "[消息]";
    }

    // 群聊非本人消息增加发送者前缀
    const isGroup = Boolean(chat && (chat.isGroup || chat.type === "group"));
    if (isGroup && !lastMsg.isMe && body) {
      const sender = String(lastMsg.senderName || lastMsg.sender || lastMsg.authorName || "").trim();
      if (sender && !body.startsWith(`${sender}:`) && !body.startsWith(`${sender}：`)) {
        body = `${sender}: ${body}`;
      }
    }

    return { msg: body, time };
  }

  // ==========================================
  // 3. 同步写入 chatCharacterStore 与 localStorage("t8_chat_list")
  // ==========================================
  function updateLocalStorageChatList(charId, preview, cleared) {
    try {
      if (!global.localStorage) return;
      const raw = global.localStorage.getItem(CHAT_LIST_LS_KEY);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      const targetKey = normId(charId);
      let touched = false;
      const next = list.map((item) => {
        if (!item || normId(item.id) !== targetKey) return item;
        const nextMsg = cleared ? "" : preview.msg;
        const nextTime = cleared ? "" : (preview.time || item.time || "");
        if (item.msg === nextMsg && item.time === nextTime) return item;
        touched = true;
        return { ...item, msg: nextMsg, time: nextTime };
      });
      if (touched) {
        global.localStorage.setItem(CHAT_LIST_LS_KEY, JSON.stringify(next));
      }
    } catch (e) {}
  }

  async function findCharacterRecord(charId) {
    const store = global.chatCharacterStore;
    if (!store) return null;
    try {
      if (typeof store.get === "function") {
        const direct = await store.get(charId);
        if (direct) return direct;
        const numId = Number(charId);
        if (Number.isFinite(numId) && String(numId) === String(charId)) {
          const byNum = await store.get(numId);
          if (byNum) return byNum;
        }
        const byStr = await store.get(String(charId));
        if (byStr) return byStr;
      }
      if (typeof store.getAll === "function") {
        const all = await store.getAll();
        if (Array.isArray(all)) {
          const key = normId(charId);
          return all.find((c) => c && normId(c.id) === key) || null;
        }
      }
    } catch (e) {}
    return null;
  }

  async function syncPreviewForChar(charId, lastMsg, opts) {
    const o = opts || {};
    if (!charId && charId !== 0) return null;
    if (isBranchStorageId(charId)) return null;

    const cleared = Boolean(o.cleared || !lastMsg);
    const record = await findCharacterRecord(charId);
    const preview = cleared ? { msg: "", time: "" } : formatMessagePreview(lastMsg, record);

    const payload = {
      chatId: record ? record.id : charId,
      msg: preview.msg,
      time: preview.time,
      cleared,
      timestamp: Date.now()
    };

    // 1. 持久化写入 chatCharacterStore（直接走原始 save 避免递归）
    const store = global.chatCharacterStore;
    if (record && store) {
      const nextTime = cleared ? "" : (preview.time || record.time || "");
      if (record.msg !== preview.msg || record.time !== nextTime) {
        const updated = { ...record, msg: preview.msg, time: nextTime };
        try {
          const rawSave = store.__rawSave || store.save;
          if (typeof rawSave === "function") {
            await rawSave.call(store, updated);
          }
        } catch (e) {}
      }
    }

    // 2. 同步更新 localStorage("t8_chat_list") 缓存
    updateLocalStorageChatList(payload.chatId, preview, cleared);

    // 3. 广播同步事件供 React 列表即时刷新
    emitPreviewSynced(payload);
    return payload;
  }

  // ==========================================
  // 4. 安全查询某会话真实最后 1 条消息
  // ==========================================
  async function getRecentMessagesSafe(charId) {
    const hStore = global.chatHistoryStore;
    if (!hStore || typeof hStore.getRecentMessages !== "function") return [];

    const tryFetch = async (id) => {
      try {
        const res = await hStore.getRecentMessages(id, 3);
        return Array.isArray(res) ? res : [];
      } catch (e) {
        return [];
      }
    };

    let list = await tryFetch(charId);
    if (list.length > 0) return list;

    // 兼容数字 ID 与字符串 ID 混存
    if (typeof charId === "string" && /^\d+$/.test(charId)) {
      list = await tryFetch(Number(charId));
      if (list.length > 0) return list;
    } else if (typeof charId === "number") {
      list = await tryFetch(String(charId));
      if (list.length > 0) return list;
    }
    return [];
  }

  // ==========================================
  // 5. 全量列表启动 / 退出聊天页对账
  // ==========================================
  async function reconcileChatList(chats) {
    if (!Array.isArray(chats) || chats.length === 0) {
      return { chats: Array.isArray(chats) ? chats : [], changed: false };
    }
    const hStore = global.chatHistoryStore;
    if (!hStore || typeof hStore.getRecentMessages !== "function") {
      return { chats, changed: false };
    }

    let changed = false;
    const changedRecords = [];

    const nextChats = await Promise.all(
      chats.map(async (chat) => {
        if (!chat || chat.id === undefined || chat.id === null) return chat;
        if (isBranchStorageId(chat.id)) return chat;

        // 若该会话刚刚执行清空且仍在防回弹锁内，强制保持空预览
        if (isRecentlyCleared(chat.id)) {
          if (chat.msg || chat.time) {
            changed = true;
            const clearedChat = { ...chat, msg: "", time: "" };
            changedRecords.push(clearedChat);
            return clearedChat;
          }
          return chat;
        }

        const recent = await getRecentMessagesSafe(chat.id);
        const lastMsg = pickLastVisibleMessage(recent);

        if (!lastMsg) {
          // 历史库中已空（0 条）而列表还残留旧文案 → 立即清零
          if (chat.msg && String(chat.msg).trim() !== "") {
            changed = true;
            const fixed = { ...chat, msg: "", time: "" };
            changedRecords.push(fixed);
            return fixed;
          }
          return chat;
        }

        const formatted = formatMessagePreview(lastMsg, chat);
        const nextMsg = formatted.msg;
        const nextTime = formatted.time || chat.time || "";

        if (chat.msg !== nextMsg || (formatted.time && chat.time !== nextTime)) {
          changed = true;
          const fixed = { ...chat, msg: nextMsg, time: nextTime };
          changedRecords.push(fixed);
          return fixed;
        }
        return chat;
      })
    );

    if (changed) {
      const cStore = global.chatCharacterStore;
      if (cStore && changedRecords.length > 0) {
        const rawSave = cStore.__rawSave || cStore.save;
        if (typeof rawSave === "function") {
          for (const rec of changedRecords) {
            try {
              await rawSave.call(cStore, rec);
            } catch (e) {}
          }
        }
      }
      try {
        if (global.localStorage && global.localStorage.getItem(CHAT_LIST_LS_KEY)) {
          global.localStorage.setItem(CHAT_LIST_LS_KEY, JSON.stringify(nextChats));
        }
      } catch (e) {}
    }

    return { chats: nextChats, changed };
  }

  // ==========================================
  // 6. 非侵入式包裹 chatHistoryStore & chatCharacterStore
  // ==========================================
  function sanitizeCharBeforeSave(charObj) {
    if (!charObj || typeof charObj !== "object") return charObj;
    if (isRecentlyCleared(charObj.id) && (charObj.msg || charObj.time)) {
      return { ...charObj, msg: "", time: "" };
    }
    return charObj;
  }

  function installHooks() {
    if (_hooksInstalled) return true;

    const hStore = global.chatHistoryStore;
    const cStore = global.chatCharacterStore;
    if (!hStore) return false;

    // 1. 包裹 chatHistoryStore.deleteMessages
    if (typeof hStore.deleteMessages === "function" && !hStore.__previewSyncWrappedDelete) {
      const origDelete = hStore.deleteMessages.bind(hStore);
      hStore.__previewSyncWrappedDelete = true;
      hStore.deleteMessages = async function (characterId) {
        const res = await origDelete(characterId);
        if (!isBranchStorageId(characterId)) {
          markCleared(characterId);
          // 异步同步空预览，不阻塞原删除返回
          syncPreviewForChar(characterId, null, { cleared: true }).catch(() => {});
        }
        return res;
      };
    }

    // 2. 包裹 chatHistoryStore.saveMessages
    if (typeof hStore.saveMessages === "function" && !hStore.__previewSyncWrappedSaveMessages) {
      const origSaveMessages = hStore.saveMessages.bind(hStore);
      hStore.__previewSyncWrappedSaveMessages = true;
      hStore.saveMessages = async function (characterId, messages) {
        const res = await origSaveMessages(characterId, messages);
        if (!isBranchStorageId(characterId)) {
          const lastMsg = pickLastVisibleMessage(messages);
          if (!lastMsg) {
            markCleared(characterId);
            syncPreviewForChar(characterId, null, { cleared: true }).catch(() => {});
          } else {
            clearClearedLock(characterId);
            syncPreviewForChar(characterId, lastMsg, { cleared: false }).catch(() => {});
          }
        }
        return res;
      };
    }

    // 3. 包裹 chatHistoryStore.saveMessage
    if (typeof hStore.saveMessage === "function" && !hStore.__previewSyncWrappedSaveMessage) {
      const origSaveMessage = hStore.saveMessage.bind(hStore);
      hStore.__previewSyncWrappedSaveMessage = true;
      hStore.saveMessage = async function (characterId, message) {
        const res = await origSaveMessage(characterId, message);
        if (!isBranchStorageId(characterId)) {
          clearClearedLock(characterId);
          // 查询真实最后 1 条（防止编辑历史中间消息覆盖了最后一条预览）
          getRecentMessagesSafe(characterId)
            .then((recent) => {
              const lastMsg = pickLastVisibleMessage(recent) || message;
              return syncPreviewForChar(characterId, lastMsg, { cleared: !lastMsg });
            })
            .catch(() => {});
        }
        return res;
      };
    }

    // 4. 包裹 chatCharacterStore.save / saveAll 防止清空瞬间 React 旧状态回弹
    if (cStore && typeof cStore.save === "function" && !cStore.__previewSyncWrappedSave) {
      const origSave = cStore.save.bind(cStore);
      cStore.__rawSave = origSave;
      cStore.__previewSyncWrappedSave = true;
      cStore.save = async function (character) {
        return origSave(sanitizeCharBeforeSave(character));
      };
    }
    if (cStore && typeof cStore.saveAll === "function" && !cStore.__previewSyncWrappedSaveAll) {
      const origSaveAll = cStore.saveAll.bind(cStore);
      cStore.__rawSaveAll = origSaveAll;
      cStore.__previewSyncWrappedSaveAll = true;
      cStore.saveAll = async function (characters) {
        const sanitized = Array.isArray(characters)
          ? characters.map(sanitizeCharBeforeSave)
          : characters;
        return origSaveAll(sanitized);
      };
    }

    _hooksInstalled = true;
    return true;
  }

  // 脚本加载时自动尝试挂钩（若 db.js 在后加载，DOMContentLoaded 时再补挂一次）
  installHooks();
  if (typeof global.addEventListener === "function") {
    global.addEventListener("DOMContentLoaded", () => installHooks());
  }

  const api = {
    version: "1.0.0",
    CLEAR_LOCK_MS,
    isBranchStorageId,
    isRecentlyCleared,
    markCleared,
    clearClearedLock,
    formatMessagePreview,
    pickLastVisibleMessage,
    syncPreviewForChar,
    reconcileChatList,
    installHooks
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.ChatPreviewSyncEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis);

