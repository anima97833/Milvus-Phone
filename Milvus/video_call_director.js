/* ============================================================================
 * 传讯视频通话 · AI 演出导演与弹簧自治引擎 (NuoVideoCallDirector)
 * ----------------------------------------------------------------------------
 * 参考 SullyOS avatarPerformance.ts + avatarAutonomy.ts 设计，零侵入 app.min.js：
 *  1) 支持解析模型主动输出的 [[AVATAR: emotion=...; gesture=...; face=...; camera=...]] 标签
 *  2) 当模型未输出标签时，零额外 API 费用自动按中文分句语义推导情绪/动作/镜头时间轴
 *  3) 内置阻尼弹簧物理自治：自然呼吸、16% 概率双眨眼、眼神微扫视、说话点头重音、情绪平滑衰减
 * ============================================================================ */
(function (global) {
  "use strict";

  var VALID_EMOTIONS = {
    neutral: 1, calm: 1, happy: 1, angry: 1, sad: 1, surprised: 1, relaxed: 1
  };
  var VALID_GESTURES = {
    idle: 1, wave: 1, cheer: 1, dance: 1, wink: 1, pout: 1, shy: 1,
    surprised: 1, talk: 1, nod: 1, shake: 1, sit: 1, tehe: 1
  };
  var VALID_CAMERAS = {
    medium: 1, close: 1, "push-in": 1, "pull-out": 1
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function stepSpring(state, target, stiffness, damping, dt) {
    var force = (target - state.val) * stiffness;
    state.vel = (state.vel + force * dt) * Math.exp(-damping * dt);
    state.val += state.vel * dt;
    return state.val;
  }

  function inferClauseDirection(clause, isFirstClause) {
    var s = String(clause || "").trim();
    var emotion = "neutral";
    var gesture = "talk";
    var faces = [];
    var camera = "medium";
    var intensity = 0.72;

    if (!s) {
      return { emotion: "neutral", gesture: "idle", faces: [], camera: "medium", intensity: 0.4 };
    }

    // 1) 情绪识别
    if (/哈哈|呵呵|开心|高兴|太好了|喜欢|真棒|厉害|不错|嘿嘿|笑|欣喜|欢迎|愉快|早安|晚安|想你|爱你/.test(s)) {
      emotion = "happy";
      intensity = 0.9;
      if (/哈哈|嘿嘿|笑死|开心/.test(s)) faces.push("smile-eyes");
    } else if (/生气|可恶|混账|岂有此理|别碰|烦死|哼|闭嘴|滚|讨厌|气死|放肆/.test(s)) {
      emotion = "angry";
      gesture = "pout";
      intensity = 0.92;
      if (/哼|讨厌|气/.test(s)) faces.push("pout");
    } else if (/难过|委屈|对不起|抱歉|叹气|可惜|伤心|哭|呜|孤单|失落|心疼|想念/.test(s)) {
      emotion = "sad";
      gesture = "shy";
      intensity = 0.88;
    } else if (/^什么$|^啊$|^诶$|什么[！!？?]|居然|竟然|不会吧|天哪|啊[！!？?]|真的吗|震惊|吓|哇|诶[？?]/.test(s)) {
      emotion = "surprised";
      gesture = "surprised";
      camera = "push-in";
      intensity = 0.94;
    } else if (/害羞|脸红|别看|讨厌啦|哼哼|不好意思|撒娇|贴贴|抱抱/.test(s)) {
      emotion = "relaxed";
      gesture = "shy";
      faces.push("smile-eyes");
      camera = "push-in";
      intensity = 0.85;
    } else if (/安心|放心|慢慢来|休息|喝茶|温柔|轻声|平静|嗯嗯|好的|没关系/.test(s)) {
      emotion = "relaxed";
      intensity = 0.78;
    }

    // 2) 动作与微表情识别
    if (/你好|嗨|哈喽|早安|晚上好|挥手|再见|拜拜|来啦|久等/.test(s)) {
      gesture = "wave";
      if (emotion === "neutral") emotion = "happy";
    } else if (/欢呼|干杯|庆祝|耶|万岁|赢了|成功/.test(s)) {
      gesture = "cheer";
      emotion = "happy";
      faces.push("grin");
    } else if (/跳舞|音乐|节拍|唱|摇摆/.test(s)) {
      gesture = "dance";
      emotion = "happy";
    } else if (/眨眼|wink|秘密|悄悄|偷笑|调皮|嘿嘿/.test(s)) {
      gesture = "wink";
      faces.push("wink");
      if (emotion === "neutral") emotion = "happy";
    } else if (/吐舌|卖萌|略略略|开玩笑/.test(s)) {
      gesture = "tehe";
      faces.push("tehe");
      if (emotion === "neutral") emotion = "happy";
    } else if (/点头|没错|确实|嗯[，,。！!]|对的|同意|明白|知道/.test(s)) {
      gesture = "nod";
    } else if (/摇头|不是|不行|没有|才不|否认|别这样/.test(s)) {
      gesture = "shake";
    } else if (/靠近|凑近|盯|看清楚|给你看|仔细看/.test(s)) {
      camera = "close";
    } else if (isFirstClause && s.length <= 10 && /[？?]$/.test(s)) {
      gesture = "talk";
      camera = "push-in";
    }

    // 去重 faces
    var uniqFaces = [];
    for (var i = 0; i < faces.length; i++) {
      if (uniqFaces.indexOf(faces[i]) < 0) uniqFaces.push(faces[i]);
    }

    return {
      emotion: emotion,
      gesture: gesture,
      faces: uniqFaces,
      camera: camera,
      intensity: intensity
    };
  }

  function parseDirectiveBlock(inner) {
    var out = { emotion: "neutral", gesture: "talk", faces: [], camera: "medium", intensity: 0.85 };
    var parts = String(inner || "").split(/[;,，]/);
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split(/[=:]/);
      if (kv.length < 2) continue;
      var k = kv[0].trim().toLowerCase();
      var v = kv.slice(1).join(":").trim().toLowerCase();
      if (k === "emotion" && VALID_EMOTIONS[v]) out.emotion = v === "calm" ? "neutral" : v;
      else if (k === "gesture" && VALID_GESTURES[v]) out.gesture = v;
      else if (k === "camera" && VALID_CAMERAS[v]) out.camera = v;
      else if (k === "face" || k === "faces") {
        v.split(/[+|/]/).forEach(function (f) {
          var ff = f.trim();
          if (ff && out.faces.indexOf(ff) < 0) out.faces.push(ff);
        });
      } else if (k === "intensity") {
        var n = parseFloat(v);
        if (isFinite(n)) out.intensity = clamp(n, 0.2, 1.0);
      }
    }
    return out;
  }

  /**
   * 从文本中提取演出时间轴（支持显式 [[AVATAR:...]] 标签，否则走零 API 中文分句推导）
   */
  function extractTimeline(rawText, actionHint) {
    var src = String(rawText || "");
    var tagRe = /\[\[AVATAR:\s*([^\]]+)\]\]/gi;
    var explicitCues = [];
    var match;
    while ((match = tagRe.exec(src)) !== null) {
      explicitCues.push({
        charIndex: match.index,
        direction: parseDirectiveBlock(match[1])
      });
    }
    var cleanText = src.replace(tagRe, "").replace(/\s{2,}/g, " ").trim();

    if (explicitCues.length > 0) {
      var totalLen = Math.max(1, src.length);
      var estDurationMs = clamp(cleanText.length * 165, 1800, 12000);
      return {
        cleanText: cleanText,
        estimatedDurationMs: estDurationMs,
        cues: explicitCues.map(function (c, idx) {
          return {
            atMs: idx === 0 ? 0 : Math.round((c.charIndex / totalLen) * estDurationMs),
            direction: c.direction
          };
        })
      };
    }

    // 零额外 API 费用：合并动作描写与台词进行中文分句语义推导
    var combined = (actionHint ? String(actionHint) + "。" : "") + cleanText;
    var clauses = combined
      .split(/[。！？!?；;\n]+/)
      .map(function (s) { return s.trim(); })
      .filter(Boolean);

    if (clauses.length === 0) {
      return {
        cleanText: cleanText,
        estimatedDurationMs: 2200,
        cues: [{ atMs: 0, direction: { emotion: "neutral", gesture: "idle", faces: [], camera: "medium", intensity: 0.5 } }]
      };
    }

    var cues = [];
    var cursorMs = 0;
    for (var i = 0; i < clauses.length; i++) {
      var cl = clauses[i];
      cues.push({
        atMs: cursorMs,
        direction: inferClauseDirection(cl, i === 0)
      });
      cursorMs += clamp(cl.length * 175, 1100, 3800);
    }

    return {
      cleanText: cleanText,
      estimatedDurationMs: clamp(cursorMs, 1800, 14000),
      cues: cues
    };
  }

  /**
   * 创建一个有状态的视频通话演出导演会话（每帧调用 step(nowMs, lipSample)）
   */
  function createDirectorSession(opts) {
    var options = opts || {};
    var startMs = Date.now();
    var lastMs = startMs;

    // 弹簧物理状态
    var spHeadX = { val: 0, vel: 0 };
    var spHeadY = { val: 0, vel: 0 };
    var spHeadZ = { val: 0, vel: 0 };
    var spBodyX = { val: 0, vel: 0 };
    var spBodyY = { val: 0, vel: 0 };
    var spBodyZ = { val: 0, vel: 0 };
    var spEyeX = { val: 0, vel: 0 };
    var spEyeY = { val: 0, vel: 0 };
    var spZoom = { val: 0, vel: 0 };

    // 自治微动作计时器
    var nextBlinkAt = startMs + 1800 + Math.random() * 2400;
    var blinkDurationMs = 155;
    var doubleBlinkPending = false;
    var nextGlanceAt = startMs + 2200 + Math.random() * 2600;
    var glanceTargetX = 0;
    var glanceTargetY = 0;
    var userLookX = 0;
    var userLookY = 0;

    // 演出时间轴状态
    var speaking = false;
    var timeline = null;
    var timelineStartMs = 0;
    var lastCueIdx = -1;
    var curEmotion = "neutral";
    var curEmotionWeight = 0;
    var emotionHoldUntilMs = 0;
    var curGesture = "idle";
    var gestureStartMs = startMs;
    var gestureUntilMs = startMs;
    var curFaces = [];
    var curCamera = "medium";

    function applyDirection(dir, nowMs) {
      if (!dir) return;
      if (dir.emotion) {
        curEmotion = dir.emotion;
        curEmotionWeight = clamp(dir.intensity || 0.85, 0.25, 1.0);
        emotionHoldUntilMs = nowMs + 4200;
      }
      if (dir.gesture) {
        curGesture = dir.gesture;
        gestureStartMs = nowMs;
        gestureUntilMs = nowMs + (dir.gesture === "sit" ? 18000 : 3800);
      }
      curFaces = Array.isArray(dir.faces) ? dir.faces.slice() : [];
      if (dir.camera) curCamera = dir.camera;
    }

    return {
      triggerText: function (rawText, actionHint, nowOverride) {
        var now = typeof nowOverride === "number" ? nowOverride : Date.now();
        timeline = extractTimeline(rawText, actionHint);
        timelineStartMs = now;
        lastCueIdx = -1;
        if (timeline.cues.length > 0) {
          applyDirection(timeline.cues[0].direction, now);
          lastCueIdx = 0;
        }
        return timeline;
      },
      setSpeaking: function (isSpeaking) {
        speaking = Boolean(isSpeaking);
      },
      setUserPresence: function (normX, normY) {
        userLookX = clamp(Number(normX) || 0, -1, 1);
        userLookY = clamp(Number(normY) || 0, -1, 1);
      },
      triggerManualGesture: function (gestureName, emotionName, durationMs) {
        var now = Date.now();
        applyDirection({
          emotion: emotionName || curEmotion || "happy",
          gesture: gestureName || "wave",
          faces: gestureName === "wink" ? ["wink"] : [],
          camera: gestureName === "wink" ? "push-in" : "medium",
          intensity: 0.92
        }, now);
        if (durationMs) gestureUntilMs = now + durationMs;
      },
      step: function (nowMs, lipSample) {
        var now = typeof nowMs === "number" ? nowMs : Date.now();
        var dt = clamp((now - lastMs) / 1000, 0.004, 0.06);
        lastMs = now;
        var tSec = (now - startMs) / 1000;

        // 1) 推进演出时间轴
        if (timeline && timeline.cues && timeline.cues.length > 1) {
          var elapsed = now - timelineStartMs;
          for (var i = lastCueIdx + 1; i < timeline.cues.length; i++) {
            if (elapsed >= timeline.cues[i].atMs) {
              applyDirection(timeline.cues[i].direction, now);
              lastCueIdx = i;
            }
          }
        }

        // 2) 情绪包络自然衰减
        if (now > emotionHoldUntilMs && curEmotionWeight > 0) {
          curEmotionWeight = Math.max(0, curEmotionWeight - dt * 0.35);
          if (curEmotionWeight <= 0.02) {
            curEmotion = "neutral";
            curFaces = [];
            curCamera = "medium";
          }
        }
        if (now > gestureUntilMs && curGesture !== "idle") {
          curGesture = speaking ? "talk" : "idle";
          gestureStartMs = now;
        }

        // 3) 自然眨眼（16% 概率双眨眼）
        var blink = 0;
        if (now >= nextBlinkAt) {
          var bdt = now - nextBlinkAt;
          if (bdt < blinkDurationMs) {
            blink = Math.pow(Math.sin((bdt / blinkDurationMs) * Math.PI), 0.78);
          } else if (doubleBlinkPending) {
            doubleBlinkPending = false;
            nextBlinkAt = now + 95;
          } else {
            doubleBlinkPending = Math.random() < 0.16;
            nextBlinkAt = now + 2300 + Math.random() * 2900;
          }
        }

        // 4) 眼神自治微扫视（说话时更专注盯镜头，待机时偶尔移开）
        if (now >= nextGlanceAt) {
          var focusRatio = speaking ? 0.25 : 0.65;
          glanceTargetX = (Math.random() - 0.5) * 0.55 * focusRatio;
          glanceTargetY = (Math.random() - 0.5) * 0.28 * focusRatio;
          nextGlanceAt = now + (speaking ? 1800 : 2600) + Math.random() * 2200;
        }

        // 5) 呼吸与说话重音
        var breath = Math.sin(tSec * 1.95) * 0.5 + 0.5;
        var lipLevel = (lipSample && lipSample.active) ? clamp(lipSample.level || 0, 0, 1) : 0;
        var speechAccent = (speaking || lipLevel > 0.08)
          ? (Math.sin(tSec * 6.4) * 0.045 + lipLevel * 0.085)
          : 0;

        // 6) 计算目标姿态并通过阻尼弹簧平滑过渡
        var tHeadX = Math.sin(tSec * 0.95) * 0.035 + speechAccent * 0.75 + userLookY * 0.12;
        var tHeadY = Math.sin(tSec * 0.62) * 0.065 + glanceTargetX * 0.35 + userLookX * 0.22;
        var tHeadZ = Math.sin(tSec * 0.51) * 0.045;
        var tBodyX = (breath - 0.5) * 0.035 + speechAccent * 0.28;
        var tBodyY = Math.sin(tSec * 0.43) * 0.04 + userLookX * 0.08;
        var tBodyZ = Math.sin(tSec * 0.57) * 0.03;

        if (curGesture === "nod") {
          tHeadX += Math.sin((now - gestureStartMs) * 0.011) * 0.16;
        } else if (curGesture === "shake") {
          tHeadY += Math.sin((now - gestureStartMs) * 0.012) * 0.22;
        } else if (curGesture === "shy") {
          tHeadX += 0.10;
          tHeadZ -= 0.11;
        } else if (curGesture === "surprised") {
          tHeadX -= 0.08;
          tBodyX -= 0.06;
        } else if (curGesture === "pout") {
          tHeadZ += 0.09;
          tHeadY -= 0.08;
        }

        var targetZoom = curCamera === "close" ? 0.38 : curCamera === "push-in" ? 0.24 : curCamera === "pull-out" ? -0.18 : 0;

        var headX = stepSpring(spHeadX, tHeadX, 26, 6.2, dt);
        var headY = stepSpring(spHeadY, tHeadY, 22, 5.8, dt);
        var headZ = stepSpring(spHeadZ, tHeadZ, 20, 5.5, dt);
        var bodyX = stepSpring(spBodyX, tBodyX, 14, 4.8, dt);
        var bodyY = stepSpring(spBodyY, tBodyY, 14, 4.8, dt);
        var bodyZ = stepSpring(spBodyZ, tBodyZ, 14, 4.8, dt);
        var eyeX = stepSpring(spEyeX, clamp(glanceTargetX + userLookX * 0.45, -1, 1), 42, 8.5, dt);
        var eyeY = stepSpring(spEyeY, clamp(glanceTargetY + userLookY * 0.35, -1, 1), 42, 8.5, dt);
        var cameraZoom = stepSpring(spZoom, targetZoom, 10, 4.2, dt);

        var activeLip = lipSample && lipSample.active
          ? lipSample
          : { active: false, level: 0, vowel: "aa", aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };

        return {
          tSec: tSec,
          speaking: Boolean(speaking || activeLip.active),
          emotion: curEmotion,
          emotionWeight: curEmotionWeight,
          gesture: curGesture,
          gestureElapsedSec: Math.max(0, (now - gestureStartMs) / 1000),
          faces: curFaces,
          camera: curCamera,
          headX: headX,
          headY: headY,
          headZ: headZ,
          bodyX: bodyX,
          bodyY: bodyY,
          bodyZ: bodyZ,
          eyeX: eyeX,
          eyeY: eyeY,
          blink: blink,
          breath: breath,
          speechAccent: speechAccent,
          cameraZoom: cameraZoom,
          lip: activeLip
        };
      }
    };
  }

  global.NuoVideoCallDirector = {
    version: "1.0.0",
    extractTimeline: extractTimeline,
    inferClauseDirection: inferClauseDirection,
    createDirectorSession: createDirectorSession
  };
})(typeof window !== "undefined" ? window : globalThis);
