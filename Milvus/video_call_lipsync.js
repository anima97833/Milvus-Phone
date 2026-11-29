/* ============================================================================
 * 传讯视频通话 · 实时口型同步采样器 (NuoVideoCallLipSync)
 * ----------------------------------------------------------------------------
 * 1) 优先通过 WebAudio AnalyserNode 实时监听 TTS Audio 频谱，输出 { active, level, vowel, aa/ih/ou/ee/oh }
 * 2) 当 TTS 关闭、音频跨域或暂无活跃音轨但处于说话状态时，自动降级为带音节停顿的拟真双正弦口型
 * ============================================================================ */
(function (global) {
  "use strict";

  var audioNodeCache = typeof WeakMap === "function" ? new WeakMap() : null;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function buildVowelWeights(level, vowel) {
    var lv = clamp(level, 0, 1);
    var out = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    if (lv <= 0.01) return out;
    if (vowel === "ih") {
      out.ih = lv * 0.86;
      out.ee = lv * 0.25;
    } else if (vowel === "ou") {
      out.ou = lv * 0.88;
      out.oh = lv * 0.28;
    } else if (vowel === "ee") {
      out.ee = lv * 0.84;
      out.ih = lv * 0.24;
    } else if (vowel === "oh") {
      out.oh = lv * 0.86;
      out.aa = lv * 0.30;
    } else {
      out.aa = lv * 0.92;
      out.oh = lv * 0.22;
    }
    return out;
  }

  function createLipSyncFeed() {
    var attachedEl = null;
    var analyser = null;
    var freqData = null;
    var timeData = null;
    var speaking = false;
    var speakingStartMs = 0;
    var speakingEndMs = 0;
    var smoothedLevel = 0;
    var lastVowel = "aa";

    function attachAudioElement(audioEl) {
      if (!audioEl || audioEl === attachedEl) return Boolean(analyser);
      attachedEl = audioEl;
      analyser = null;
      freqData = null;
      timeData = null;
      try {
        if (audioNodeCache && audioNodeCache.has(audioEl)) {
          var cached = audioNodeCache.get(audioEl);
          analyser = cached.analyser;
          freqData = new Uint8Array(analyser.frequencyBinCount);
          timeData = new Uint8Array(analyser.fftSize);
          return true;
        }
        var AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return false;
        var ctx = new AudioCtx();
        var src = ctx.createMediaElementSource(audioEl);
        var an = ctx.createAnalyser();
        an.fftSize = 256;
        an.smoothingTimeConstant = 0.58;
        src.connect(an);
        an.connect(ctx.destination);
        analyser = an;
        freqData = new Uint8Array(an.frequencyBinCount);
        timeData = new Uint8Array(an.fftSize);
        if (audioNodeCache) audioNodeCache.set(audioEl, { ctx: ctx, analyser: an });
        return true;
      } catch (_) {
        analyser = null;
        return false;
      }
    }

    function tryDiscoverPlayingAudio() {
      if (attachedEl && !attachedEl.paused && !attachedEl.ended) return;
      try {
        var vse = global.VoiceStudioEngine;
        if (vse && vse._activeAudio && !vse._activeAudio.paused) {
          attachAudioElement(vse._activeAudio);
          return;
        }
        if (global.document && global.document.querySelectorAll) {
          var audios = global.document.querySelectorAll("audio");
          for (var i = 0; i < audios.length; i++) {
            var a = audios[i];
            if (a && !a.paused && !a.ended && a.currentTime > 0) {
              attachAudioElement(a);
              return;
            }
          }
        }
      } catch (_) {}
    }

    function sampleFromAnalyser() {
      if (!analyser || !freqData || !timeData) return null;
      if (attachedEl && (attachedEl.paused || attachedEl.ended)) return null;
      try {
        analyser.getByteTimeDomainData(timeData);
        var sumSq = 0;
        for (var i = 0; i < timeData.length; i++) {
          var centered = (timeData[i] - 128) / 128;
          sumSq += centered * centered;
        }
        var rms = Math.sqrt(sumSq / timeData.length);
        var rawLevel = clamp((rms - 0.015) * 4.6, 0, 1);
        if (rawLevel < 0.01) return null;

        analyser.getByteFrequencyData(freqData);
        var low = 0, mid = 0, high = 0;
        var n = freqData.length;
        for (var k = 1; k < n; k++) {
          var v = freqData[k];
          if (k < n * 0.18) low += v;
          else if (k < n * 0.52) mid += v;
          else high += v;
        }
        var vowel = "aa";
        if (high > mid * 1.15 && high > low) vowel = "ih";
        else if (low > mid * 1.25) vowel = "ou";
        else if (mid > low * 1.1 && high > low * 0.7) vowel = "ee";
        else if (low > high * 1.35) vowel = "oh";
        return { level: rawLevel, vowel: vowel };
      } catch (_) {
        return null;
      }
    }

    function sampleFallback(nowMs) {
      var t = (nowMs - speakingStartMs) * 0.001;
      // 模拟自然语流：每 ~2.1s 有短暂换气停顿
      var phrasePause = (Math.sin(t * 2.95) > -0.78) ? 1 : 0.14;
      var syll = Math.max(0, Math.sin(t * 13.4)) * 0.58 + Math.max(0, Math.sin(t * 8.3 + 0.7)) * 0.36;
      var lv = clamp(syll * phrasePause, 0, 0.92);
      var idx = Math.floor(t * 5.2) % 5;
      var vowels = ["aa", "oh", "ee", "ih", "ou"];
      return { level: lv, vowel: vowels[idx < 0 ? 0 : idx] };
    }

    return {
      attachAudioElement: attachAudioElement,
      setSpeaking: function (isSpeaking, textOrDurationMs) {
        var now = Date.now();
        speaking = Boolean(isSpeaking);
        if (speaking) {
          speakingStartMs = now;
          var estMs = typeof textOrDurationMs === "number"
            ? textOrDurationMs
            : clamp(String(textOrDurationMs || "").length * 165, 1600, 12000);
          speakingEndMs = now + estMs;
        } else {
          speakingEndMs = now;
        }
      },
      sample: function (nowMs) {
        var now = typeof nowMs === "number" ? nowMs : Date.now();
        if (speaking && now > speakingEndMs) {
          speaking = false;
        }
        if (speaking) tryDiscoverPlayingAudio();

        var live = sampleFromAnalyser();
        var active = Boolean(live || speaking);
        var raw = live || (speaking ? sampleFallback(now) : { level: 0, vowel: lastVowel });
        smoothedLevel = smoothedLevel + (raw.level - smoothedLevel) * (active ? 0.42 : 0.25);
        if (smoothedLevel < 0.012) smoothedLevel = 0;
        lastVowel = raw.vowel || "aa";

        var w = buildVowelWeights(smoothedLevel, lastVowel);
        return {
          active: active && smoothedLevel > 0.015,
          level: smoothedLevel,
          vowel: lastVowel,
          aa: w.aa,
          ih: w.ih,
          ou: w.ou,
          ee: w.ee,
          oh: w.oh
        };
      },
      destroy: function () {
        attachedEl = null;
        analyser = null;
        freqData = null;
        timeData = null;
        speaking = false;
      }
    };
  }

  global.NuoVideoCallLipSync = {
    version: "1.0.0",
    createLipSyncFeed: createLipSyncFeed
  };
})(typeof window !== "undefined" ? window : globalThis);

