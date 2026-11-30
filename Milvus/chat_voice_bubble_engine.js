/**
 * Milvus/chat_voice_bubble_engine.js (v1.0)
 * 传讯「微信级真语音条」独立引擎
 * 职责：
 *  1. 真实发声播放管线：
 *     - 用户录音条（data:audio / blob: / http(s)）直接 Audio 回放真实人声
 *     - AI 名士语音条优先走 window.VoiceStudioEngine.playTextForCharacter（自动支持 MiniMax/Fish/ElevenLabs/克隆API 与 BuiltinVoiceBridge 动森/系统内置音色）
 *     - 若未配置外部音色且 BuiltinVoiceBridge 未接管，无缝回退浏览器 Web Speech（zh-CN）
 *     - 全局互斥单播：点击播放中气泡即刻停止，点击新气泡自动切停旧音频
 *     - iOS Safari 同步手势栈预热 primeVoiceAudio
 *  2. 微信级气泡交互（零 Emoji，纯简约矢量 SVG）：
 *     - 弹性宽度（按时长 2s–60s 动态伸缩）
 *     - 三弧矢量声波播放律动 + 合成加载微旋环 + 未听朱红小圆点
 *     - 独立「转文字 / 收起文字」微胶囊，原地展开淡宣纸识别卡片，绝不覆盖语音条本体
 *  3. 透明可控的 AI 语音触发策略：
 *     - 4 档频率：off（关闭）/ natural（自然偶尔，默认）/ frequent（经常发语音）/ voice_first（语音优先）
 *     - 「用户发语音呼应」规则：用户本轮发语音条时，引导名士优先以 <语音>...</语音> 回应
 *     - 提供设置行组件 renderVoiceTierRow() 与输入栏快捷切语音图标 renderQuickVoiceButton()
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_CHAT_VOICE_BUBBLE_ENGINE_LOADED__) return;
  global.__MILVUS_CHAT_VOICE_BUBBLE_ENGINE_LOADED__ = true;

  const TIER_STORAGE_KEY = "chat_voice_bubble_tier_v1";
  const LISTENED_STORAGE_KEY = "chat_voice_bubble_listened_v1";
  const VALID_TIERS = ["off", "natural", "frequent", "voice_first"];
  const TIER_META = [
    { id: "off", label: "关闭", desc: "名士仅以文字回复，不主动发送语音条" },
    { id: "natural", label: "自然偶尔", desc: "默认推荐：情绪浓烈、深夜寒暄或呼应你的语音时发送" },
    { id: "frequent", label: "经常发语音", desc: "日常对话中较高频率穿插语音条，更有陪伴感" },
    { id: "voice_first", label: "语音优先", desc: "几乎每轮回复都以语音条为主，像微信语音聊天" }
  ];

  // ==========================================
  // 1. 样式注入（声波动画 + 加载旋环，零外部依赖）
  // ==========================================
  function injectStylesOnce() {
    if (typeof document === "undefined") return;
    if (document.getElementById("milvus-voice-bubble-styles")) return;
    const style = document.createElement("style");
    style.id = "milvus-voice-bubble-styles";
    style.textContent = [
      "@keyframes mvVoiceWave1 { 0%, 100% { opacity: 0.25; } 33% { opacity: 1; } 66% { opacity: 1; } }",
      "@keyframes mvVoiceWave2 { 0%, 33% { opacity: 0.2; } 66% { opacity: 1; } 100% { opacity: 0.2; } }",
      "@keyframes mvVoiceWave3 { 0%, 60% { opacity: 0.15; } 85% { opacity: 1; } 100% { opacity: 0.15; } }",
      "@keyframes mvVoiceSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }",
      ".mv-voice-playing .mv-wave-arc-1 { animation: mvVoiceWave1 1.05s infinite ease-in-out; }",
      ".mv-voice-playing .mv-wave-arc-2 { animation: mvVoiceWave2 1.05s infinite ease-in-out; }",
      ".mv-voice-playing .mv-wave-arc-3 { animation: mvVoiceWave3 1.05s infinite ease-in-out; }",
      ".mv-voice-spin { animation: mvVoiceSpin 0.9s linear infinite; transform-origin: center; }"
    ].join("\n");
    (document.head || document.documentElement).appendChild(style);
  }

  // ==========================================
  // 2. 持久化状态：触发档位 & 已听记录
  // ==========================================
  function getVoiceTier() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(TIER_STORAGE_KEY);
      if (raw && VALID_TIERS.includes(raw)) return raw;
    } catch (e) {}
    return "natural";
  }

  function setVoiceTier(tier) {
    const next = VALID_TIERS.includes(tier) ? tier : "natural";
    try {
      if (global.localStorage) global.localStorage.setItem(TIER_STORAGE_KEY, next);
    } catch (e) {}
    emitEvent("milvus-voice-tier-changed", { tier: next });
    return next;
  }

  let _listenedSet = null;
  function loadListenedSet() {
    if (_listenedSet) return _listenedSet;
    _listenedSet = new Set();
    try {
      const raw = global.localStorage && global.localStorage.getItem(LISTENED_STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.slice(-300).forEach((k) => _listenedSet.add(String(k)));
        }
      }
    } catch (e) {}
    return _listenedSet;
  }

  function markListened(msgKey) {
    if (!msgKey) return;
    const set = loadListenedSet();
    const k = String(msgKey);
    if (set.has(k)) return;
    set.add(k);
    try {
      if (global.localStorage) {
        const arr = Array.from(set).slice(-300);
        global.localStorage.setItem(LISTENED_STORAGE_KEY, JSON.stringify(arr));
      }
    } catch (e) {}
  }

  function isListened(msgKey) {
    if (!msgKey) return true;
    return loadListenedSet().has(String(msgKey));
  }

  // ==========================================
  // 3. 文本清洗与时长估算工具
  // ==========================================
  function isPlayableAudioUrl(val) {
    return /^(data:audio\/|blob:|https?:\/\/)/i.test(String(val || "").trim());
  }

  function getVoiceTranscript(msg) {
    if (!msg) return "";
    const textCandidate = typeof msg.text === "string" ? msg.text.trim() : "";
    if (textCandidate) return stripVoiceTags(textCandidate);
    const contentCandidate = typeof msg.content === "string" ? msg.content.trim() : "";
    if (contentCandidate && !isPlayableAudioUrl(contentCandidate)) {
      return stripVoiceTags(contentCandidate);
    }
    return "";
  }

  function stripVoiceTags(raw) {
    let s = String(raw || "");
    if (
      global.VoiceStudioEngine &&
      typeof global.VoiceStudioEngine.stripVoiceMarkupForDisplay === "function"
    ) {
      try {
        s = global.VoiceStudioEngine.stripVoiceMarkupForDisplay(s);
      } catch (e) {}
    }
    return s
      .replace(/<\/?\s*[语語]音[^>]*>/gi, "")
      .replace(/^\[[语語]音\s*[:：]\s*([\s\S]*?)\]$/i, "$1")
      .replace(/^\s*[语語]音\s*[:：]\s*/i, "")
      .trim();
  }

  function estimateDurationSeconds(msg) {
    const rawDur = Number(msg && msg.duration);
    if (Number.isFinite(rawDur) && rawDur >= 1) {
      return Math.max(1, Math.min(60, Math.round(rawDur)));
    }
    const transcript = getVoiceTranscript(msg);
    if (transcript) {
      return Math.max(2, Math.min(60, Math.round(transcript.length / 3.5)));
    }
    return 3;
  }

  function makeBubbleKey(msg, chatData) {
    const cid = (chatData && chatData.id) || (msg && msg.characterId) || "chat";
    const mid = (msg && msg.id) || (msg && msg.timestamp) || "0";
    return `vb_${cid}_${mid}`;
  }

  // ==========================================
  // 4. 全局互斥单播播放状态机
  // ==========================================
  let _playState = { status: "idle", key: "", error: "" };
  let _localAudioEl = null;
  let _speechUtterance = null;
  const _listeners = new Set();

  function emitEvent(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (e) {}
  }

  function setPlayState(next) {
    _playState = { ..._playState, ...next };
    _listeners.forEach((fn) => {
      try {
        fn({ ..._playState });
      } catch (e) {}
    });
    emitEvent("milvus-voice-bubble-state", { ..._playState });
  }

  function subscribe(fn) {
    if (typeof fn !== "function") return () => {};
    _listeners.add(fn);
    return () => _listeners.delete(fn);
  }

  function getPlayState() {
    return { ..._playState };
  }

  // 同步监听 VoiceStudioEngine 状态变更（保持与外部 TTS / BuiltinVoiceBridge 一致）
  if (typeof global.addEventListener === "function") {
    global.addEventListener("milvus-voice-state", function (ev) {
      const detail = ev && ev.detail;
      if (!detail || !detail.key) {
        if (_playState.key && _playState.key.startsWith("vb_") && !_localAudioEl && !_speechUtterance) {
          setPlayState({ status: "idle", key: "", error: "" });
        }
        return;
      }
      if (String(detail.key).startsWith("vb_")) {
        setPlayState({
          status: detail.status || "idle",
          key: detail.status === "idle" ? "" : String(detail.key),
          error: detail.error || ""
        });
      } else if (detail.status === "playing" || detail.status === "loading") {
        // 外部播放了另一条普通消息语音，自动停止当前语音条
        stopLocalAudioOnly();
        if (_playState.status !== "idle") {
          setPlayState({ status: "idle", key: "", error: "" });
        }
      }
    });
  }

  function stopLocalAudioOnly() {
    if (_localAudioEl) {
      try {
        _localAudioEl.onended = null;
        _localAudioEl.onerror = null;
        _localAudioEl.pause();
        _localAudioEl.removeAttribute("src");
      } catch (e) {}
      _localAudioEl = null;
    }
    if (_speechUtterance) {
      _speechUtterance = null;
      try {
        if (global.speechSynthesis) global.speechSynthesis.cancel();
      } catch (e) {}
    }
  }

  function stopAllVoicePlayback() {
    stopLocalAudioOnly();
    try {
      if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.stopPlayback === "function") {
        global.VoiceStudioEngine.stopPlayback();
      }
    } catch (e) {}
    try {
      if (global.BuiltinVoiceBridge && typeof global.BuiltinVoiceBridge.stop === "function") {
        global.BuiltinVoiceBridge.stop();
      }
    } catch (e) {}
    setPlayState({ status: "idle", key: "", error: "" });
  }

  function pickZhSpeechVoice() {
    try {
      if (!global.speechSynthesis || typeof global.speechSynthesis.getVoices !== "function") {
        return null;
      }
      const voices = global.speechSynthesis.getVoices() || [];
      if (!voices.length) return null;
      const zh = voices.filter((v) => /zh|cmn|chinese/i.test(String(v.lang || "")));
      if (!zh.length) return null;
      return (
        zh.find((v) => /zh[-_]?cn/i.test(v.lang) && /natural|neural|online|xiaoxiao|yunxi|tingting|mei-jia/i.test(v.name)) ||
        zh.find((v) => /zh[-_]?cn/i.test(v.lang)) ||
        zh[0]
      );
    } catch (e) {
      return null;
    }
  }

  function playWithBrowserSpeech(text, key) {
    return new Promise((resolve, reject) => {
      if (!global.speechSynthesis || typeof global.SpeechSynthesisUtterance !== "function") {
        reject(new Error("当前浏览器不支持内置语音朗读，请在设置中配置语音 API"));
        return;
      }
      try {
        global.speechSynthesis.cancel();
      } catch (e) {}
      const utter = new global.SpeechSynthesisUtterance(text);
      utter.lang = "zh-CN";
      utter.rate = 1.0;
      const zhVoice = pickZhSpeechVoice();
      if (zhVoice) utter.voice = zhVoice;
      _speechUtterance = utter;
      setPlayState({ status: "playing", key, error: "" });

      utter.onend = () => {
        if (_speechUtterance === utter) {
          _speechUtterance = null;
          if (_playState.key === key) setPlayState({ status: "idle", key: "", error: "" });
        }
        resolve({ provider: "browser_speech" });
      };
      utter.onerror = (ev) => {
        if (_speechUtterance === utter) {
          _speechUtterance = null;
          const errMsg = (ev && ev.error && ev.error !== "interrupted" && ev.error !== "canceled")
            ? `浏览器语音播报失败 (${ev.error})`
            : "";
          if (_playState.key === key) {
            setPlayState({ status: errMsg ? "error" : "idle", key: errMsg ? key : "", error: errMsg });
          }
        }
        resolve({ provider: "browser_speech", interrupted: true });
      };
      global.speechSynthesis.speak(utter);
    });
  }

  async function playVoiceBubble(msg, chatData) {
    if (!msg) return { ok: false, reason: "empty_msg" };
    const key = makeBubbleKey(msg, chatData);

    // 1. iOS Safari 同步手势栈预热（必须在 await 之前调用）
    try {
      if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.primeVoiceAudio === "function") {
        global.VoiceStudioEngine.primeVoiceAudio();
      }
    } catch (e) {}

    // 2. 点击正在播放/加载中的同一条语音 → 立刻停止
    if (_playState.key === key && (_playState.status === "playing" || _playState.status === "loading")) {
      stopAllVoicePlayback();
      return { ok: true, stopped: true };
    }

    // 3. 切停其他正在播的语音
    stopAllVoicePlayback();
    markListened(key);

    // 4. 情况 A：用户（或消息本身）携带真实可播音频源（data:audio / blob / http）
    const rawContent = String(msg.content || "").trim();
    if (isPlayableAudioUrl(rawContent)) {
      if (typeof global.Audio !== "function") {
        setPlayState({ status: "error", key, error: "当前环境不支持音频回放" });
        return { ok: false, reason: "no_audio" };
      }
      try {
        const audio = new global.Audio(rawContent);
        _localAudioEl = audio;
        setPlayState({ status: "playing", key, error: "" });
        audio.onended = () => {
          if (_localAudioEl === audio) {
            _localAudioEl = null;
            if (_playState.key === key) setPlayState({ status: "idle", key: "", error: "" });
          }
        };
        audio.onerror = () => {
          if (_localAudioEl === audio) {
            _localAudioEl = null;
            setPlayState({ status: "error", key, error: "录音音频无法播放，可点击转文字查看" });
          }
        };
        await audio.play();
        return { ok: true, provider: "recorded_audio" };
      } catch (err) {
        _localAudioEl = null;
        const errText = (err && err.name === "NotAllowedError")
          ? "浏览器拦截了播放，请再次轻点语音条"
          : ((err && err.message) || "录音回放失败");
        setPlayState({ status: "error", key, error: errText });
        return { ok: false, error: errText };
      }
    }

    // 5. 情况 B：AI 名士语音条（或纯文本语音条）→ 提取可读台词
    const transcript = getVoiceTranscript(msg);
    if (!transcript) {
      setPlayState({ status: "error", key, error: "该语音条暂无可朗读内容" });
      return { ok: false, reason: "empty_text" };
    }

    const charId =
      (msg.senderId !== undefined && msg.senderId !== null && msg.senderId !== "")
        ? msg.senderId
        : (chatData && chatData.id) || msg.characterId || "";

    // 5.1 优先调用 VoiceStudioEngine（内部自动路由：已配置云端 API → MiniMax/Fish/ElevenLabs；或已开启内置语音 → BuiltinVoiceBridge）
    const vse = global.VoiceStudioEngine;
    if (vse && typeof vse.playTextForCharacter === "function") {
      const hasCloudOrBuiltin =
        (typeof vse.hasVoiceForCharacter === "function" && vse.hasVoiceForCharacter(charId)) ||
        (typeof vse.shouldUseBuiltinForCharacter === "function" && vse.shouldUseBuiltinForCharacter(charId));

      if (hasCloudOrBuiltin) {
        setPlayState({ status: "loading", key, error: "" });
        try {
          await vse.playTextForCharacter(transcript, charId, { msgKey: key });
          return { ok: true, provider: "voice_studio" };
        } catch (err) {
          // 若外部云端合成失败（例如额度/网络异常），优雅回退到浏览器内置朗读，避免完全哑巴
          console.warn("[ChatVoiceBubbleEngine] VoiceStudioEngine 播放失败，尝试回退浏览器语音:", err);
        }
      }
    }

    // 5.2 回退浏览器 Web Speech 内置语音
    try {
      await playWithBrowserSpeech(transcript, key);
      return { ok: true, provider: "browser_speech" };
    } catch (err) {
      const msgErr = (err && err.message) || "暂未配置语音引擎，可点击「转文字」查看内容";
      setPlayState({ status: "error", key, error: msgErr });
      return { ok: false, error: msgErr };
    }
  }

  // ==========================================
  // 5. AI 触发频率 Prompt 构造器（供 chat_autonomy_p0_engine.js 注入）
  // ==========================================
  function isVoiceConfiguredForChar(charId) {
    try {
      const vse = global.VoiceStudioEngine;
      if (!vse) return false;
      if (typeof vse.hasVoiceForCharacter === "function" && vse.hasVoiceForCharacter(charId)) return true;
      if (typeof vse.shouldUseBuiltinForCharacter === "function" && vse.shouldUseBuiltinForCharacter(charId)) return true;
    } catch (e) {}
    return false;
  }

  function buildVoicePromptInstruction(opts) {
    const o = opts || {};
    const tier = VALID_TIERS.includes(o.tier) ? o.tier : getVoiceTier();
    const userJustSentVoice = Boolean(o.userJustSentVoice);

    if (tier === "off") {
      return "";
    }

    const lines = [];
    if (userJustSentVoice) {
      lines.push(
        "【语音条呼应规则】对方刚刚发来了一条语音消息。请自然优先使用 1 条 <语音>...</语音> 语音条回应（里面只写你想亲口说出的台词，不要写旁白或动作描写），必要时再补充 1 条短文字。"
      );
    }

    if (tier === "voice_first") {
      lines.push(
        "【语音条发送策略 · 语音优先】你现在更习惯像微信发语音一样直接开口说话。本轮请优先把主要回复内容放入 <语音>台词内容</语音> 中发送（每轮 1~2 条，每条 8~45 字，口语自然、带呼吸感，不要在标签内写括号动作描写）。"
      );
    } else if (tier === "frequent") {
      lines.push(
        "【语音条发送策略 · 经常发语音】你比较喜欢在聊天中穿插发送语音条。当你想表达关心、吐槽、叮嘱、撒娇、感叹或话稍长时，可以自然使用 <语音>台词内容</语音> 发送 1 条语音条（标签内只写出口成章的口语台词，每轮最多 2 条）。"
      );
    } else {
      // natural（默认）
      lines.push(
        "【语音条发送策略 · 自然偶尔】平时以文字为主；仅在情绪浓烈、深夜轻声叮嘱、突然想亲口说一句、或对方发来语音时，才偶尔使用 <语音>台词内容</语音> 发送 1 条语音条（标签内只写口语台词，勿滥用，每轮最多 1~2 条）。"
      );
    }

    return lines.join("\n");
  }

  // ==========================================
  // 6. 极简矢量 SVG 图标（零 Emoji）
  // ==========================================
  function createWaveSvg(React, isMe, isPlaying, color) {
    const h = React.createElement;
    // isMe 时声波朝左，对方时声波朝右（1:1 复刻微信语音条方向）
    const transform = isMe ? "scale(-1, 1)" : undefined;
    return h(
      "svg",
      {
        width: "18",
        height: "18",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth: "2.1",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: {
          flexShrink: 0,
          transform,
          display: "block"
        }
      },
      h("path", {
        className: "mv-wave-arc-1",
        d: "M7.5 10.2a2.6 2.6 0 0 1 0 3.6"
      }),
      h("path", {
        className: "mv-wave-arc-2",
        d: "M11.2 7.4a6.4 6.4 0 0 1 0 9.2"
      }),
      h("path", {
        className: "mv-wave-arc-3",
        d: "M15 4.6a10.4 10.4 0 0 1 0 14.8"
      })
    );
  }

  function createSpinnerSvg(React, color) {
    const h = React.createElement;
    return h(
      "svg",
      {
        width: "16",
        height: "16",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth: "2.2",
        strokeLinecap: "round",
        className: "mv-voice-spin",
        style: { flexShrink: 0, display: "block" }
      },
      h("circle", { cx: "12", cy: "12", r: "8.5", strokeOpacity: "0.25" }),
      h("path", { d: "M12 3.5a8.5 8.5 0 0 1 8.5 8.5" })
    );
  }

  function createTranscriptSvg(React, color) {
    const h = React.createElement;
    return h(
      "svg",
      {
        width: "11",
        height: "11",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth: "2",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0, display: "block" }
      },
      h("line", { x1: "4", y1: "7", x2: "20", y2: "7" }),
      h("line", { x1: "4", y1: "12", x2: "16", y2: "12" }),
      h("line", { x1: "4", y1: "17", x2: "12", y2: "17" })
    );
  }

  function createMicSvg(React, color, size) {
    const h = React.createElement;
    const s = size || 18;
    return h(
      "svg",
      {
        width: String(s),
        height: String(s),
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.9",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "block" }
      },
      h("rect", { x: "9", y: "3", width: "6", height: "11", rx: "3" }),
      h("path", { d: "M5 11a7 7 0 0 0 14 0" }),
      h("line", { x1: "12", y1: "18", x2: "12", y2: "21" }),
      h("line", { x1: "9", y1: "21", x2: "15", y2: "21" })
    );
  }

  // ==========================================
  // 7. React 语音条组件（微信级气泡 + 独立转文字）
  // ==========================================
  function VoiceBubbleComponent(props) {
    const React = global.React;
    if (!React) return null;
    const h = React.createElement;
    const msg = props.msg || {};
    const chatData = props.chatData || null;
    const isMe = Boolean(msg.isMe);
    const key = makeBubbleKey(msg, chatData);
    const duration = estimateDurationSeconds(msg);
    const transcript = getVoiceTranscript(msg);
    const hasAudioBlob = isPlayableAudioUrl(msg.content);

    const [playState, setLocalPlayState] = React.useState(getPlayState);
    const [showTranscript, setShowTranscript] = React.useState(Boolean(msg.showText));
    const [listened, setListened] = React.useState(() => isMe || isListened(key));

    React.useEffect(() => {
      injectStylesOnce();
      return subscribe((st) => setLocalPlayState(st));
    }, []);

    const isThisKey = playState.key === key;
    const isPlaying = isThisKey && playState.status === "playing";
    const isLoading = isThisKey && playState.status === "loading";
    const errorMsg = isThisKey && playState.status === "error" ? playState.error : "";

    // 按时长弹性伸缩宽度（88px ~ 218px）
    const widthPx = Math.round(Math.max(88, Math.min(218, 76 + duration * 6.5)));
    const bubbleBg = isMe ? "#e8afaf" : "#f4f1ea";
    const bubbleText = isMe ? "#fffdf9" : "#3a322c";
    const bubbleBorder = isMe ? "1px solid rgba(205, 134, 134, 0.35)" : "1px solid rgba(168, 152, 132, 0.25)";

    const handleBubbleClick = (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      setListened(true);
      playVoiceBubble(msg, chatData);
    };

    const handleToggleTranscript = (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      setShowTranscript((prev) => !prev);
    };

    return h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          alignItems: isMe ? "flex-end" : "flex-start",
          gap: "5px",
          maxWidth: "100%"
        }
      },
      // 第一行：语音条本体 + 未听小红点
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            gap: "6px",
            flexDirection: isMe ? "row-reverse" : "row"
          }
        },
        h(
          "div",
          {
            role: "button",
            tabIndex: 0,
            title: isPlaying ? "点击停止播放" : "点击播放语音",
            className: isPlaying ? "mv-voice-playing" : "",
            onClick: handleBubbleClick,
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexDirection: isMe ? "row-reverse" : "row",
              gap: "8px",
              padding: "9px 13px",
              width: `${widthPx}px`,
              minHeight: "38px",
              backgroundColor: bubbleBg,
              color: bubbleText,
              border: bubbleBorder,
              borderRadius: isMe ? "16px 6px 16px 16px" : "6px 16px 16px 16px",
              boxShadow: isPlaying
                ? "0 2px 10px rgba(180, 110, 100, 0.22)"
                : "0 1px 3px rgba(60, 48, 38, 0.06)",
              cursor: "pointer",
              userSelect: "none",
              transition: "box-shadow 0.2s ease, transform 0.12s ease"
            }
          },
          isLoading
            ? createSpinnerSvg(React, bubbleText)
            : createWaveSvg(React, isMe, isPlaying, bubbleText),
          h(
            "span",
            {
              style: {
                fontSize: "13px",
                fontWeight: 500,
                letterSpacing: "0.2px",
                color: bubbleText,
                opacity: 0.92
              }
            },
            isLoading ? "合成中" : `${duration}″`
          )
        ),
        // 未听朱红小圆点（仅 AI 语音条首次未听时展示）
        !isMe && !listened
          ? h("span", {
              title: "未听语音",
              style: {
                width: "7px",
                height: "7px",
                borderRadius: "50%",
                backgroundColor: "#c84b3e",
                flexShrink: 0,
                boxShadow: "0 0 0 2px rgba(200, 75, 62, 0.14)"
              }
            })
          : null
      ),
      // 第二行：独立「转文字」微胶囊按钮（仅当存在可展示文本或为可回放录音时展示）
      (transcript || hasAudioBlob)
        ? h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: "6px"
              }
            },
            transcript
              ? h(
                  "button",
                  {
                    type: "button",
                    onClick: handleToggleTranscript,
                    style: {
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "2px 8px",
                      fontSize: "11px",
                      lineHeight: "16px",
                      color: "#7a6d61",
                      backgroundColor: "rgba(244, 240, 232, 0.88)",
                      border: "1px solid rgba(170, 154, 134, 0.32)",
                      borderRadius: "10px",
                      cursor: "pointer",
                      outline: "none"
                    }
                  },
                  createTranscriptSvg(React, "#7a6d61"),
                  showTranscript ? "收起文字" : "转文字"
                )
              : null
          )
        : null,
      // 第三行：淡宣纸转写文字卡片（绝不替换上方语音条）
      showTranscript && transcript
        ? h(
            "div",
            {
              onClick: (e) => e && e.stopPropagation && e.stopPropagation(),
              style: {
                maxWidth: "248px",
                padding: "8px 11px",
                fontSize: "13px",
                lineHeight: "1.55",
                color: "#3e352e",
                backgroundColor: "#faf7f0",
                border: "1px solid rgba(176, 160, 138, 0.32)",
                borderRadius: "10px",
                boxShadow: "0 1px 4px rgba(55, 44, 34, 0.05)",
                wordBreak: "break-word",
                whiteSpace: "pre-wrap"
              }
            },
            transcript
          )
        : null,
      // 错误温和提示
      errorMsg
        ? h(
            "div",
            {
              style: {
                fontSize: "11px",
                color: "#b45348",
                padding: "2px 4px",
                maxWidth: "230px"
              }
            },
            errorMsg
          )
        : null
    );
  }

  function renderVoiceBubble(msg, chatData, extraProps) {
    const React = global.React;
    if (!React) return null;
    return React.createElement(VoiceBubbleComponent, {
      key: `voice_bubble_${(msg && msg.id) || "0"}`,
      msg,
      chatData,
      ...(extraProps || {})
    });
  }

  // ==========================================
  // 8. 语音条频率设置行组件 & 输入栏快捷切语音按钮
  // ==========================================
  function VoiceTierRowComponent() {
    const React = global.React;
    if (!React) return null;
    const h = React.createElement;
    const [tier, setTierState] = React.useState(getVoiceTier);

    React.useEffect(() => {
      const handler = (ev) => {
        if (ev && ev.detail && ev.detail.tier) setTierState(ev.detail.tier);
      };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("milvus-voice-tier-changed", handler);
        return () => global.removeEventListener("milvus-voice-tier-changed", handler);
      }
      return undefined;
    }, []);

    const activeMeta = TIER_META.find((t) => t.id === tier) || TIER_META[1];

    return h(
      "div",
      {
        style: {
          padding: "10px 12px",
          borderRadius: "12px",
          backgroundColor: "#faf7f2",
          border: "1px solid rgba(176, 158, 136, 0.28)",
          marginTop: "8px"
        }
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "8px"
          }
        },
        h(
          "span",
          { style: { fontSize: "13px", fontWeight: 600, color: "#3d332c" } },
          "名士语音条频率"
        ),
        h(
          "span",
          { style: { fontSize: "11px", color: "#8c7b6b" } },
          activeMeta.label
        )
      ),
      h(
        "div",
        {
          style: {
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: "6px"
          }
        },
        TIER_META.map((item) => {
          const active = item.id === tier;
          return h(
            "button",
            {
              key: item.id,
              type: "button",
              onClick: () => setTierState(setVoiceTier(item.id)),
              style: {
                padding: "6px 4px",
                fontSize: "11px",
                fontWeight: active ? 600 : 400,
                borderRadius: "8px",
                border: active ? "1px solid #c27870" : "1px solid rgba(168, 152, 134, 0.3)",
                backgroundColor: active ? "#f5e3df" : "#ffffff",
                color: active ? "#96443b" : "#5e534a",
                cursor: "pointer"
              }
            },
            item.label
          );
        })
      ),
      h(
        "div",
        {
          style: {
            marginTop: "6px",
            fontSize: "11px",
            lineHeight: "1.45",
            color: "#857668"
          }
        },
        activeMeta.desc
      )
    );
  }

  function renderVoiceTierRow() {
    const React = global.React;
    if (!React) return null;
    return React.createElement(VoiceTierRowComponent, null);
  }

  function renderQuickVoiceButton(onClick, extraStyle) {
    const React = global.React;
    if (!React) return null;
    return React.createElement(
      "button",
      {
        type: "button",
        title: "发送语音条",
        "aria-label": "发送语音条",
        onClick: (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          try {
            if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.primeVoiceAudio === "function") {
              global.VoiceStudioEngine.primeVoiceAudio();
            }
          } catch (err) {}
          if (typeof onClick === "function") onClick(e);
        },
        style: {
          width: "34px",
          height: "34px",
          borderRadius: "50%",
          border: "1px solid rgba(168, 150, 132, 0.32)",
          backgroundColor: "rgba(255, 253, 248, 0.9)",
          color: "#6b5d52",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          flexShrink: 0,
          padding: 0,
          ...(extraStyle || {})
        }
      },
      createMicSvg(React, "#6b5d52", 16)
    );
  }

  const api = {
    version: "1.0.0",
    TIER_META,
    getVoiceTier,
    setVoiceTier,
    isVoiceConfiguredForChar,
    buildVoicePromptInstruction,
    estimateDurationSeconds,
    getVoiceTranscript,
    isPlayableAudioUrl,
    playVoiceBubble,
    stopAllVoicePlayback,
    getPlayState,
    subscribe,
    renderVoiceBubble,
    renderVoiceTierRow,
    renderQuickVoiceButton,
    VoiceBubbleComponent,
    VoiceTierRowComponent
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.ChatVoiceBubbleEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis);

