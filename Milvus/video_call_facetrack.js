/* ============================================================================
 * 传讯视频通话 · 我方自拍小窗 MediaPipe 实时面捕引擎 (NuoVideoCallFaceTrack)
 * ----------------------------------------------------------------------------
 * 特性：
 *  1) 懒加载 @mediapipe/tasks-vision (FaceLandmarker)，未点击开启面捕前 0 网络/内存开销
 *  2) 推理与渲染解耦：默认 15fps (66ms) 节流推理，低功耗模式 10fps (100ms)，渲染层平滑插值
 *  3) 提取 52 个 ARKit Blendshapes + 4x4 头部姿态矩阵，直接映射为统一的 CallAvatarFrame
 *  4) 挂断或关闭时完整释放 FaceLandmarker WASM 实例并熄灭摄像头红点
 * ============================================================================ */
(function (global) {
  "use strict";

  var MP_ESM_URLS = [
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs",
    "https://unpkg.com/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs"
  ];
  var MP_WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
  var MP_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
  var MP_POSE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

  var visionModPromise = null;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smooth(prev, next, alpha) {
    return prev + (next - prev) * alpha;
  }

  function dynamicImport(url) {
    return (new Function("u", "return import(u)"))(url);
  }

  async function ensureMediaPipeVision() {
    if (visionModPromise) return visionModPromise;
    visionModPromise = (async function () {
      var lastErr = null;
      for (var i = 0; i < MP_ESM_URLS.length; i++) {
        try {
          var mod = await dynamicImport(MP_ESM_URLS[i]);
          if (mod && mod.FilesetResolver && mod.FaceLandmarker) {
            return mod;
          }
        } catch (err) {
          lastErr = err;
        }
      }
      visionModPromise = null;
      throw lastErr || new Error("无法加载 MediaPipe 面捕组件，请检查网络或使用 HTTPS 访问");
    })();
    return visionModPromise;
  }

  /**
   * 从 MediaPipe 4x4 变换矩阵（列主序或行主序 float[16]）提取头部欧拉角 (pitch, yaw, roll)
   * 返回弧度，已针对自拍镜像做自然方向校正
   */
  function matrixToHeadEuler(mat) {
    if (!mat || mat.length < 12) return { pitch: 0, yaw: 0, roll: 0 };
    // MediaPipe facialTransformationMatrixes 为列主序 4x4 矩阵
    var m00 = mat[0], m01 = mat[4], m02 = mat[8];
    var m10 = mat[1], m11 = mat[5], m12 = mat[9];
    var m20 = mat[2], m21 = mat[6], m22 = mat[10];

    var sy = Math.sqrt(m00 * m00 + m10 * m10);
    var pitch, yaw, roll;
    if (sy > 1e-5) {
      pitch = Math.atan2(m21, m22);
      yaw = Math.atan2(-m20, sy);
      roll = Math.atan2(m10, m00);
    } else {
      pitch = Math.atan2(-m12, m11);
      yaw = Math.atan2(-m20, sy);
      roll = 0;
    }

    // 限幅防异常跳变，并按镜像习惯取反 yaw/roll
    return {
      pitch: clamp(pitch, -0.58, 0.58),
      yaw: clamp(-yaw, -0.72, 0.72),
      roll: clamp(-roll, -0.52, 0.52)
    };
  }

  /**
   * 将 ARKit 52 通道 Blendshapes + 头部矩阵转换为统一 CallAvatarFrame
   */
  function blendshapesToCallFrame(categories, matrix16, prevState) {
    var map = {};
    if (Array.isArray(categories)) {
      for (var i = 0; i < categories.length; i++) {
        var c = categories[i];
        if (c && c.categoryName) map[c.categoryName] = Number(c.score) || 0;
      }
    }

    var euler = matrixToHeadEuler(matrix16);
    var prev = prevState || {
      headX: 0, headY: 0, headZ: 0,
      eyeX: 0, eyeY: 0,
      blinkL: 0, blinkR: 0,
      jaw: 0, smile: 0, pucker: 0, frown: 0, browUp: 0
    };

    // 自拍镜像：左右眼互换以符合照镜子直觉
    var rawBlinkL = clamp((map.eyeBlinkRight || 0) * 1.25, 0, 1);
    var rawBlinkR = clamp((map.eyeBlinkLeft || 0) * 1.25, 0, 1);
    var rawJaw = clamp(((map.jawOpen || 0) - 0.04) * 1.45, 0, 1);
    var rawSmile = clamp(((map.mouthSmileLeft || 0) + (map.mouthSmileRight || 0)) * 0.65, 0, 1);
    var rawPucker = clamp(Math.max(map.mouthPucker || 0, map.mouthFunnel || 0) * 1.2, 0, 1);
    var rawFrown = clamp(((map.browDownLeft || 0) + (map.browDownRight || 0)) * 0.65, 0, 1);
    var rawBrowUp = clamp((map.browInnerUp || 0) * 1.35, 0, 1);

    var lookX = clamp(((map.eyeLookOutLeft || 0) + (map.eyeLookInRight || 0)) - ((map.eyeLookInLeft || 0) + (map.eyeLookOutRight || 0)), -1, 1);
    var lookY = clamp(((map.eyeLookUpLeft || 0) + (map.eyeLookUpRight || 0)) - ((map.eyeLookDownLeft || 0) + (map.eyeLookDownRight || 0)), -1, 1);

    // 二阶平滑过滤抖动
    var st = {
      headX: smooth(prev.headX, euler.pitch, 0.34),
      headY: smooth(prev.headY, euler.yaw, 0.34),
      headZ: smooth(prev.headZ, euler.roll, 0.34),
      eyeX: smooth(prev.eyeX, lookX * 0.85, 0.45),
      eyeY: smooth(prev.eyeY, lookY * 0.75, 0.45),
      blinkL: smooth(prev.blinkL, rawBlinkL, 0.55),
      blinkR: smooth(prev.blinkR, rawBlinkR, 0.55),
      jaw: smooth(prev.jaw, rawJaw, 0.52),
      smile: smooth(prev.smile, rawSmile, 0.35),
      pucker: smooth(prev.pucker, rawPucker, 0.42),
      frown: smooth(prev.frown, rawFrown, 0.35),
      browUp: smooth(prev.browUp, rawBrowUp, 0.38)
    };

    // 根据脸部肌肉自动判定主导情绪
    var emotion = "neutral";
    var emotionWeight = 0;
    if (st.smile > 0.36) {
      emotion = "happy";
      emotionWeight = clamp(st.smile * 1.15, 0.3, 1);
    } else if (st.browUp > 0.48 && st.jaw > 0.25) {
      emotion = "surprised";
      emotionWeight = clamp(Math.max(st.browUp, st.jaw), 0.35, 1);
    } else if (st.frown > 0.45) {
      emotion = "angry";
      emotionWeight = clamp(st.frown * 1.1, 0.35, 1);
    }

    var faces = [];
    if (st.blinkR > 0.65 && st.blinkL < 0.28) faces.push("wink");
    if (st.pucker > 0.52 && st.jaw < 0.22) faces.push("pout");

    var aa = clamp(st.jaw * (1 - st.pucker * 0.55), 0, 1);
    var ou = clamp(st.pucker * 0.92, 0, 1);
    var ih = clamp(st.smile * 0.65 * (1 - st.jaw * 0.5), 0, 1);
    var oh = clamp(st.jaw * st.pucker * 1.2, 0, 1);
    var ee = clamp(st.smile * st.jaw * 0.75, 0, 1);
    var mouthLevel = clamp(Math.max(aa, ou * 0.7, oh), 0, 1);

    return {
      state: st,
      frame: {
        tSec: Date.now() * 0.001,
        isFaceTrack: true,
        speaking: mouthLevel > 0.14,
        emotion: emotion,
        emotionWeight: emotionWeight,
        gesture: "idle",
        gestureElapsedSec: 0,
        faces: faces,
        camera: "medium",
        headX: st.headX,
        headY: st.headY,
        headZ: st.headZ,
        headPitch: clamp(st.headX / 0.45, -1, 1),
        headYaw: clamp(st.headY / 0.55, -1, 1),
        headRoll: clamp(st.headZ / 0.42, -1, 1),
        bodyX: st.headX * 0.24,
        bodyY: st.headY * 0.28,
        bodyZ: st.headZ * 0.22,
        eyeX: st.eyeX,
        eyeY: st.eyeY,
        blink: Math.min(st.blinkL, st.blinkR),
        blinkLeft: st.blinkL,
        blinkRight: st.blinkR,
        breath: 0.5,
        speechAccent: 0,
        cameraZoom: 0,
        lip: {
          active: mouthLevel > 0.04 || ih > 0.15,
          level: mouthLevel,
          vowel: ou > aa ? "ou" : ih > aa ? "ih" : "aa",
          aa: aa,
          ih: ih,
          ou: ou,
          ee: ee,
          oh: oh
        }
      }
    };
  }

  function checkEnvironmentSupport() {
    if (typeof global.isSecureContext !== "undefined" && !global.isSecureContext) {
      return {
        ok: false,
        reason: "面捕摄像头需要在 HTTPS 或 localhost 安全环境下运行（当前为本地文件或非安全连接）。名士侧的 3D 演出与语音口型不受影响！"
      };
    }
    if (!global.navigator || !global.navigator.mediaDevices || typeof global.navigator.mediaDevices.getUserMedia !== "function") {
      return {
        ok: false,
        reason: "当前浏览器不支持摄像头访问（getUserMedia）"
      };
    }
    return { ok: true, reason: "" };
  }

  /**
   * 从 MediaPipe PoseLandmarker 33 关键点提取上肢双臂抬升、屈肘与双肩倾斜（按自拍镜像对齐）
   * 11:左肩 12:右肩 13:左肘 14:右肘 15:左腕 16:右腕
   */
  function poseLandmarksToUpperBody(landmarks, prevUpper) {
    var prev = prevUpper || {
      active: false,
      screenLeftLift: 0.12,
      screenRightLift: 0.12,
      screenLeftElbow: 0.12,
      screenRightElbow: 0.12,
      shoulderTilt: 0
    };
    if (!Array.isArray(landmarks) || landmarks.length < 17) return prev;

    function calcArm(s, e, w) {
      if (!s || !e || (typeof s.visibility === "number" && s.visibility < 0.35) || (typeof e.visibility === "number" && e.visibility < 0.35)) {
        return null;
      }
      var seX = e.x - s.x;
      var seY = e.y - s.y;
      var seLen = Math.hypot(seX, seY);
      if (seLen < 0.02) return null;
      // 0 = 垂直下垂，~1.57 = 水平平举，~2.35 = 高举过头
      var lift = clamp(Math.atan2(Math.abs(seX), seY), 0, 2.35);
      var elbow = 0.15;
      if (w && (typeof w.visibility !== "number" || w.visibility >= 0.3)) {
        var ewX = w.x - e.x;
        var ewY = w.y - e.y;
        var ewLen = Math.hypot(ewX, ewY);
        if (ewLen > 0.02) {
          var dot = clamp((seX * ewX + seY * ewY) / (seLen * ewLen), -1, 1);
          elbow = clamp(Math.acos(dot), 0, 1.55);
        }
      }
      return { lift: lift, elbow: elbow };
    }

    // 自拍镜像视角：用户物理左手(11-13-15) -> 画面左侧；用户物理右手(12-14-16) -> 画面右侧
    var leftArm = calcArm(landmarks[11], landmarks[13], landmarks[15]);
    var rightArm = calcArm(landmarks[12], landmarks[14], landmarks[16]);
    var ls = landmarks[11], rs = landmarks[12];
    var rawTilt = 0;
    if (ls && rs && Math.abs(ls.x - rs.x) > 0.04) {
      rawTilt = clamp(Math.atan2(ls.y - rs.y, ls.x - rs.x), -0.35, 0.35);
    }

    var hasAny = Boolean(leftArm || rightArm);
    return {
      active: hasAny,
      screenLeftLift: smooth(prev.screenLeftLift, leftArm ? leftArm.lift : 0.12, 0.36),
      screenRightLift: smooth(prev.screenRightLift, rightArm ? rightArm.lift : 0.12, 0.36),
      screenLeftElbow: smooth(prev.screenLeftElbow, leftArm ? leftArm.elbow : 0.12, 0.36),
      screenRightElbow: smooth(prev.screenRightElbow, rightArm ? rightArm.elbow : 0.12, 0.36),
      shoulderTilt: smooth(prev.shoulderTilt, rawTilt, 0.28)
    };
  }

  /**
   * 创建一个独立的面捕 + 上肢捕捉会话实例
   */
  function createFaceTrackerSession(opts) {
    var options = opts || {};
    var intervalMs = options.lowPower ? 100 : 66; // 默认 15fps，低功耗 10fps
    var landmarker = null;
    var poseLandmarker = null;
    var hiddenVideo = null;
    var ownedStream = null;
    var sourceVideo = null;
    var timerId = null;
    var running = false;
    var smoothState = null;
    var smoothUpper = null;
    var latestFrame = null;
    var lastVideoTime = -1;
    var tickCount = 0;

    async function start(externalVideoOrStream) {
      if (running) return true;
      var env = checkEnvironmentSupport();
      if (!env.ok) throw new Error(env.reason);

      if (typeof options.onStatus === "function") options.onStatus("正在加载 MediaPipe 面捕+上肢引擎…");
      var visionMod = await ensureMediaPipeVision();
      var fileset = await visionMod.FilesetResolver.forVisionTasks(MP_WASM_ROOT);

      try {
        landmarker = await visionMod.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MP_MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        });
      } catch (_) {
        // GPU 不可用时自动降级到 CPU 推理
        landmarker = await visionMod.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MP_MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        });
      }

      // 后台异步加载 PoseLandmarker Lite（不阻塞面捕启动，加载失败自动静默降级为纯面捕）
      if (visionMod.PoseLandmarker) {
        visionMod.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MP_POSE_MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numPoses: 1
        }).catch(function () {
          return visionMod.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MP_POSE_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1
          });
        }).then(function (pl) {
          if (running) {
            poseLandmarker = pl;
            if (typeof options.onStatus === "function") options.onStatus("面捕 + 上肢捕捉中");
          } else if (pl) {
            try { pl.close(); } catch (_) {}
          }
        }).catch(function () {});
      }

      // 优先复用传入的 <video> 或 MediaStream，否则自行申请 320x240 低功耗前置摄像头流
      if (externalVideoOrStream && externalVideoOrStream.tagName === "VIDEO") {
        sourceVideo = externalVideoOrStream;
      } else {
        var stream = externalVideoOrStream;
        if (!stream) {
          if (typeof options.onStatus === "function") options.onStatus("正在开启前置摄像头…");
          stream = await global.navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 24, max: 30 } },
            audio: false
          });
          ownedStream = stream;
        }
        hiddenVideo = global.document.createElement("video");
        hiddenVideo.playsInline = true;
        hiddenVideo.muted = true;
        hiddenVideo.autoplay = true;
        hiddenVideo.srcObject = stream;
        await hiddenVideo.play().catch(function () {});
        sourceVideo = hiddenVideo;
      }

      running = true;
      if (typeof options.onStatus === "function") options.onStatus("实时面捕运行中");

      timerId = setInterval(function () {
        if (!running || !landmarker || !sourceVideo) return;
        if (sourceVideo.readyState < 2) return;
        if (sourceVideo.currentTime === lastVideoTime) return;
        lastVideoTime = sourceVideo.currentTime;
        tickCount++;
        try {
          var tsNow = performance.now();
          // 每隔 2 帧跑一次上肢姿态推理 (~7.5fps)，省电且流畅
          if (poseLandmarker && (tickCount % 2 === 1)) {
            try {
              var poseRes = poseLandmarker.detectForVideo(sourceVideo, tsNow);
              var lms = poseRes && poseRes.landmarks && poseRes.landmarks[0];
              if (lms && lms.length >= 17) {
                smoothUpper = poseLandmarksToUpperBody(lms, smoothUpper);
              }
            } catch (_) {}
          }

          var res = landmarker.detectForVideo(sourceVideo, tsNow);
          var cats = res && res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories;
          var mat = res && res.facialTransformationMatrixes && res.facialTransformationMatrixes[0] && res.facialTransformationMatrixes[0].data;
          if (cats && cats.length > 0) {
            var mapped = blendshapesToCallFrame(cats, mat, smoothState);
            smoothState = mapped.state;
            if (smoothUpper && smoothUpper.active) {
              mapped.frame.upperBody = smoothUpper;
            }
            latestFrame = mapped.frame;
            if (typeof options.onFrame === "function") options.onFrame(latestFrame);
          }
        } catch (_) {}
      }, intervalMs);

      return true;
    }

    function stop() {
      running = false;
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
      if (ownedStream) {
        try {
          ownedStream.getTracks().forEach(function (t) { t.stop(); });
        } catch (_) {}
        ownedStream = null;
      }
      if (hiddenVideo) {
        try { hiddenVideo.pause(); hiddenVideo.srcObject = null; } catch (_) {}
        hiddenVideo = null;
      }
      sourceVideo = null;
      if (landmarker) {
        try { landmarker.close(); } catch (_) {}
        landmarker = null;
      }
      if (poseLandmarker) {
        try { poseLandmarker.close(); } catch (_) {}
        poseLandmarker = null;
      }
      smoothState = null;
      smoothUpper = null;
      latestFrame = null;
      lastVideoTime = -1;
      tickCount = 0;
    }

    return {
      start: start,
      stop: stop,
      isRunning: function () { return running; },
      getLatestFrame: function () { return latestFrame; }
    };
  }

  global.NuoVideoCallFaceTrack = {
    version: "1.1.0",
    checkEnvironmentSupport: checkEnvironmentSupport,
    matrixToHeadEuler: matrixToHeadEuler,
    blendshapesToCallFrame: blendshapesToCallFrame,
    poseLandmarksToUpperBody: poseLandmarksToUpperBody,
    createFaceTrackerSession: createFaceTrackerSession
  };
})(typeof window !== "undefined" ? window : globalThis);

