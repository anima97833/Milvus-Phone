/* ============================================================================
 * 广陵联播 · 全桌宠主播统一适配引擎 (Milvus/guangling_news_anchor_adapter.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；零新增 localStorage；零 Emoji
 * 核心机制：离屏透明舞台挂载（棉花娃娃 / Live2D / 3D VRM·GLB / Spine / 序列帧）
 *          -> 双速节流（说话 30fps / 静止 15fps）拷贝至 THREE.CanvasTexture
 *          -> 贴回 3D 演播室 charMesh（100% 真实 3D 播报台遮挡）
 * ============================================================================ */
(function (global) {
  "use strict";

  if (global.__MILVUS_GUANGLING_NEWS_ANCHOR_ADAPTER_LOADED__) return;
  global.__MILVUS_GUANGLING_NEWS_ANCHOR_ADAPTER_LOADED__ = true;

  var activePauseRefs = 0;

  function acquireDesktopPetPause() {
    activePauseRefs++;
    try {
      if (
        activePauseRefs === 1 &&
        global.HomeDollPetEngine &&
        typeof global.HomeDollPetEngine.setExternalPause === "function"
      ) {
        global.HomeDollPetEngine.setExternalPause(true);
      }
    } catch (_) {}
  }

  function releaseDesktopPetPause() {
    activePauseRefs = Math.max(0, activePauseRefs - 1);
    try {
      if (
        activePauseRefs === 0 &&
        global.HomeDollPetEngine &&
        typeof global.HomeDollPetEngine.setExternalPause === "function"
      ) {
        global.HomeDollPetEngine.setExternalPause(false);
      }
    } catch (_) {}
  }

  function getPetTypeBadge(pet) {
    if (!pet) return "桌宠";
    if (pet.type === "cotton") return "棉花娃娃";
    if (pet.type === "live2d") return "Live2D";
    if (pet.type === "glb") {
      return (pet.meta && pet.meta.isVrm) || (pet.files && pet.files.isVrm) ? "3D VRM" : "3D GLB";
    }
    if (pet.type === "spine") return "Spine";
    if (pet.type === "frames") {
      return pet.meta && pet.meta.isClicker ? "敲击桌宠" : "序列帧";
    }
    return String(pet.type || "桌宠");
  }

  function getDefaultTransformForPetType(type) {
    switch (String(type || "")) {
      case "cotton":
        return { anchorScale: 1.04, anchorOffsetX: 0, anchorOffsetY: -0.02 };
      case "live2d":
        return { anchorScale: 1.22, anchorOffsetX: 0, anchorOffsetY: -0.14 };
      case "glb":
        return { anchorScale: 1.0, anchorOffsetX: 0, anchorOffsetY: 0.06 };
      case "spine":
        return { anchorScale: 1.15, anchorOffsetX: 0, anchorOffsetY: -0.08 };
      case "frames":
        return { anchorScale: 1.0, anchorOffsetX: 0, anchorOffsetY: 0.0 };
      default:
        return { anchorScale: 1.05, anchorOffsetX: 0, anchorOffsetY: -0.04 };
    }
  }

  /**
   * 3D VRM / Live2D 内部半身主播景别参数（结合导播台用户的缩放与偏移实时响应）
   */
  function getInternalCameraFraming(type, userTf) {
    var sc = Number(userTf && userTf.scale) || 1.0;
    var ox = Number(userTf && userTf.offsetX) || 0;
    var oy = Number(userTf && userTf.offsetY) || 0;
    if (type === "glb") {
      // pet_adapter_glb.js: targetCamY = 0.12 - offsetY * 1.15, targetCamZ = 3.35 / scale
      // 默认 scale=1.18, offsetY=-0.04 -> 清晰露出头+五官+双肩，且滑块直接驱动 3D 摄像机推拉与升降
      return {
        scale: Math.max(0.65, Math.min(3.2, 1.18 * sc)),
        offsetX: ox * 0.6,
        offsetY: -0.04 + oy * 0.55
      };
    }
    if (type === "live2d") {
      return { scale: 1.15, offsetX: 0, offsetY: -0.06 };
    }
    return { scale: 1.02, offsetX: 0, offsetY: 0.0 };
  }

  /**
   * 栏目与播报台词语义情绪推断（驱动棉花娃娃 / Live2D / VRM 实时表情切换）
   */
  function inferMoodFromLine(lineText) {
    var t = String(lineText || "");
    if (!t) return "relaxed";
    if (/震惊|突发|居然|告急|惊现|紧急|快讯|爆出|竟然/.test(t)) return "surprised";
    if (/严查|违纪|警告|怒斥|通报批评|罚俸|严肃|禁止/.test(t)) return "angry";
    if (/遗憾|思念|泪目|叹息|离别|怅惘|旧日|落泪/.test(t)) return "sad";
    if (/小报|吃瓜|朋友圈|趣闻|桂花糕|狸花猫|搞笑|喜讯|大笑|开心|好物|愿望|甜蜜|恭喜/.test(t)) return "happy";
    return "relaxed";
  }

  function extractPreviewUrl(pet) {
    if (!pet) return "";
    if (typeof pet.thumbnail === "string" && pet.thumbnail) return pet.thumbnail;
    if (typeof pet.preview === "string" && pet.preview) return pet.preview;
    if (typeof pet.previewUrl === "string" && pet.previewUrl) return pet.previewUrl;
    if (pet.meta && typeof pet.meta.thumbnail === "string" && pet.meta.thumbnail) return pet.meta.thumbnail;
    if (pet.files && typeof pet.files.thumbnail === "string" && pet.files.thumbnail) return pet.files.thumbnail;
    if (pet.files && Array.isArray(pet.files.frames) && typeof pet.files.frames[0] === "string") {
      return pet.files.frames[0];
    }
    return "";
  }

  var TYPE_PRIORITY = { cotton: 0, live2d: 1, glb: 2, spine: 3, frames: 4 };

  async function listAvailablePets() {
    var store = global.HomeDollPetStore;
    if (!store || typeof store.listAllPets !== "function") return [];
    try {
      var rawList = await store.listAllPets();
      if (!Array.isArray(rawList)) return [];
      return rawList
        .filter(function (p) { return p && p.id && p.type; })
        .map(function (p) {
          return {
            id: String(p.id),
            name: String(p.name || "未命名桌宠").trim(),
            type: String(p.type),
            typeBadge: getPetTypeBadge(p),
            previewUrl: extractPreviewUrl(p)
          };
        })
        .sort(function (a, b) {
          var pa = TYPE_PRIORITY[a.type] !== undefined ? TYPE_PRIORITY[a.type] : 9;
          var pb = TYPE_PRIORITY[b.type] !== undefined ? TYPE_PRIORITY[b.type] : 9;
          return pa - pb;
        });
    } catch (_) {
      return [];
    }
  }

  function createStudioAnchorSession(opts) {
    var petId = String((opts && opts.petId) || "").trim();
    var THREE = (opts && opts.THREE) || global.THREE;
    var onTextureReady = opts && opts.onTextureReady;
    var onError = opts && opts.onError;

    var disposed = false;
    var rafId = 0;
    var adapter = null;
    var offscreenEl = null;
    var blitCanvas = null;
    var blitCtx = null;
    var canvasTex = null;
    var lastCopyMs = 0;
    var lastClipSent = "idle";
    var isTalking = false;
    var syllableLevel = 0;
    var mood = "relaxed";
    var pauseAcquired = false;
    var activePetType = "";
    var fallbackImg = null;
    var hasSeenLivePixel = false;
    var userTransform = {
      scale: Number(opts && opts.initialScale) || 1.0,
      offsetX: Number(opts && opts.initialOffsetX) || 0,
      offsetY: Number(opts && opts.initialOffsetY) || 0
    };

    var isMobile = typeof global.innerWidth === "number" && global.innerWidth <= 680;
    var W = isMobile ? 384 : 480;
    var H = isMobile ? 480 : 600;

    function buildCallFrame(nowSec) {
      // 平滑衰减音节口型包络
      if (isTalking) {
        var osc = 0.28 + Math.abs(Math.sin(nowSec * 14.5)) * 0.52;
        syllableLevel = Math.max(osc, syllableLevel * 0.86);
      } else {
        syllableLevel = syllableLevel * 0.72;
        if (syllableLevel < 0.02) syllableLevel = 0;
      }

      var blinkCycle = nowSec % 3.4;
      var blinkVal = blinkCycle > 3.22 ? Math.sin(((blinkCycle - 3.22) / 0.18) * Math.PI) : 0;
      var headYaw = isTalking ? Math.sin(nowSec * 1.9) * 0.09 : Math.sin(nowSec * 0.7) * 0.04;
      var headPitch = isTalking ? Math.sin(nowSec * 3.4) * 0.06 + syllableLevel * 0.04 : Math.sin(nowSec * 1.1) * 0.025;
      var headRoll = isTalking ? Math.sin(nowSec * 1.3) * 0.045 : 0;

      var aa = Math.min(1, syllableLevel * 1.15);
      var ih = Math.min(1, syllableLevel * 0.48 * Math.abs(Math.cos(nowSec * 11)));
      var ou = Math.min(1, syllableLevel * 0.38 * Math.abs(Math.sin(nowSec * 8.5)));

      return {
        speaking: isTalking,
        emotion: mood,
        emotionWeight: mood === "relaxed" ? (isTalking ? 0.35 : 0.2) : 0.72,
        gesture: isTalking && syllableLevel > 0.72 ? "nod" : "idle",
        blink: blinkVal,
        headYaw: headYaw,
        headPitch: headPitch,
        headRoll: headRoll,
        framing: getInternalCameraFraming(activePetType, userTransform),
        lip: {
          active: isTalking || syllableLevel > 0.05,
          level: syllableLevel,
          vowel: aa > ih ? "aa" : "ih",
          aa: aa,
          ih: ih,
          ou: ou,
          ee: ih * 0.5,
          oh: ou * 0.6
        }
      };
    }

    function isBlitBlankSample() {
      if (!blitCtx || typeof blitCtx.getImageData !== "function") return false;
      try {
        var stepX = Math.max(1, Math.floor(W / 5));
        var stepY = Math.max(1, Math.floor(H / 5));
        for (var gx = 1; gx <= 4; gx++) {
          for (var gy = 1; gy <= 4; gy++) {
            var px = blitCtx.getImageData(gx * stepX, gy * stepY, 1, 1).data;
            if (px && px[3] > 8) return false;
          }
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    function drawFallbackPreview() {
      if (!fallbackImg || !fallbackImg.complete || !fallbackImg.naturalWidth || !blitCtx || !canvasTex) return;
      blitCtx.clearRect(0, 0, W, H);
      var sw = fallbackImg.naturalWidth;
      var sh = fallbackImg.naturalHeight;
      var bounce = isTalking ? syllableLevel * 8 : 0;
      var scale = Math.min(W / sw, H / sh) * 0.92;
      var dw = sw * scale;
      var dh = sh * scale;
      var dx = (W - dw) * 0.5;
      var dy = (H - dh) * 0.5 - bounce;
      blitCtx.drawImage(fallbackImg, 0, 0, sw, sh, dx, dy, dw, dh);
      canvasTex.needsUpdate = true;
    }

    function captureOffscreenToBlit() {
      if (!offscreenEl || !blitCtx || !canvasTex) return false;
      var src = offscreenEl.querySelector('canvas[data-spine-warp-output="1"]') || offscreenEl.querySelector("canvas") || offscreenEl.querySelector("img");
      if (!src) return false;
      var sw = src.width || src.naturalWidth || 0;
      var sh = src.height || src.naturalHeight || 0;
      if (sw <= 0 || sh <= 0) return false;

      try {
        blitCtx.clearRect(0, 0, W, H);
        // 等比居中铺入离屏画布，保证不拉伸变形
        var scale = Math.min(W / sw, H / sh);
        var dw = sw * scale;
        var dh = sh * scale;
        var dx = (W - dw) * 0.5;
        var dy = (H - dh) * 0.5;
        blitCtx.drawImage(src, 0, 0, sw, sh, dx, dy, dw, dh);

        // 仅在首帧尚未出图时临时展示预览图，绝不永久锁死，一旦 WebGL 实时画面就绪立刻切回活帧
        if (!hasSeenLivePixel) {
          if (!isBlitBlankSample()) {
            hasSeenLivePixel = true;
          } else if (fallbackImg && fallbackImg.complete && fallbackImg.naturalWidth > 0) {
            drawFallbackPreview();
            return true;
          }
        }

        canvasTex.needsUpdate = true;
        return true;
      } catch (_) {
        return false;
      }
    }

    function tick(ts) {
      if (disposed) return;
      rafId = global.requestAnimationFrame(tick);

      var nowMs = ts || Date.now();
      var nowSec = nowMs * 0.001;
      var frame = buildCallFrame(nowSec);

      if (adapter) {
        if (typeof adapter.applyCallFrame === "function") {
          try { adapter.applyCallFrame(frame); } catch (_) {}
        } else if (typeof adapter.setAnimation === "function") {
          var targetClip = isTalking ? "happy" : "idle";
          if (targetClip !== lastClipSent) {
            lastClipSent = targetClip;
            try { adapter.setAnimation(targetClip); } catch (_) {}
          }
        }
      }

      // 双速节流：播报说话 30fps（33ms），静止待机 15fps（66ms）
      var interval = isTalking ? 33 : 66;
      if (nowMs - lastCopyMs >= interval) {
        lastCopyMs = nowMs;
        captureOffscreenToBlit();
      }
    }

    async function boot() {
      try {
        if (!petId) throw new Error("未指定桌宠 ID");
        var store = global.HomeDollPetStore;
        var engine = global.HomeDollPetEngine;
        if (!store || typeof store.listAllPets !== "function" || !engine || typeof engine.getAdapterFactory !== "function") {
          throw new Error("桌宠引擎尚未就绪");
        }
        var allPets = await store.listAllPets();
        var pet = Array.isArray(allPets) ? allPets.find(function (p) { return p && String(p.id) === petId; }) : null;
        if (disposed) return;
        if (!pet) {
          throw new Error("所选桌宠已不存在，已回退默认主播");
        }
        activePetType = String(pet.type || "");
        var prevUrl = extractPreviewUrl(pet);
        if (prevUrl && typeof global.Image === "function") {
          try {
            fallbackImg = new global.Image();
            fallbackImg.crossOrigin = "anonymous";
            fallbackImg.src = prevUrl;
          } catch (_) {
            fallbackImg = null;
          }
        }

        var factory = engine.getAdapterFactory(pet.type);
        if (!factory) {
          throw new Error("暂不支持该桌宠类型：" + pet.type);
        }

        acquireDesktopPetPause();
        pauseAcquired = true;

        offscreenEl = document.createElement("div");
        offscreenEl.setAttribute("data-gln-offscreen-anchor", pet.id);
        offscreenEl.style.cssText =
          "position:fixed;left:-9999px;top:0;width:" + W + "px;height:" + H +
          "px;opacity:0.001;pointer-events:none;z-index:-1;overflow:hidden;background:transparent;";
        document.body.appendChild(offscreenEl);

        adapter = factory();
        await adapter.mount(offscreenEl, pet, {
          width: W,
          height: H,
          scale: 1,
          initialClip: "idle",
          videoCallMode: true,
          preserveDrawingBuffer: true,
          maxDpr: 1.5
        });

        if (disposed) {
          dispose();
          return;
        }

        blitCanvas = document.createElement("canvas");
        blitCanvas.width = W;
        blitCanvas.height = H;
        blitCtx = blitCanvas.getContext("2d");

        if (THREE && typeof THREE.CanvasTexture === "function") {
          canvasTex = new THREE.CanvasTexture(blitCanvas);
          if (THREE.SRGBColorSpace && "colorSpace" in canvasTex) {
            canvasTex.colorSpace = THREE.SRGBColorSpace;
          }
          canvasTex.needsUpdate = true;
        }

        // 首帧立即拷贝一次
        captureOffscreenToBlit();

        if (typeof onTextureReady === "function") {
          onTextureReady(canvasTex, W / H, {
            id: pet.id,
            name: pet.name || "桌宠主播",
            type: pet.type,
            typeBadge: getPetTypeBadge(pet)
          });
        }

        rafId = global.requestAnimationFrame(tick);
      } catch (err) {
        if (!disposed && typeof onError === "function") {
          onError((err && err.message) || "桌宠主播加载失败");
        }
        dispose();
      }
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) {
        try { global.cancelAnimationFrame(rafId); } catch (_) {}
        rafId = 0;
      }
      if (adapter) {
        try { adapter.destroy && adapter.destroy(); } catch (_) {}
        adapter = null;
      }
      if (offscreenEl) {
        try {
          var glCanvas = offscreenEl.querySelector("canvas");
          if (glCanvas && glCanvas.getContext) {
            var gl = glCanvas.getContext("webgl2") || glCanvas.getContext("webgl");
            if (gl && gl.getExtension) {
              var lose = gl.getExtension("WEBGL_lose_context");
              if (lose) lose.loseContext();
            }
          }
        } catch (_) {}
        try { offscreenEl.remove(); } catch (_) {}
        offscreenEl = null;
      }
      if (canvasTex) {
        try { canvasTex.dispose && canvasTex.dispose(); } catch (_) {}
        canvasTex = null;
      }
      blitCanvas = null;
      blitCtx = null;
      if (pauseAcquired) {
        pauseAcquired = false;
        releaseDesktopPetPause();
      }
    }

    boot();

    return {
      setTalking: function (v) { isTalking = Boolean(v); },
      pulseSyllable: function () { syllableLevel = Math.min(1, Math.max(syllableLevel, 0.85)); },
      setMood: function (m) {
        if (["happy", "angry", "sad", "surprised", "relaxed"].indexOf(m) >= 0) mood = m;
      },
      setUserTransform: function (sc, ox, oy) {
        userTransform.scale = Number(sc) || 1.0;
        userTransform.offsetX = Number(ox) || 0;
        userTransform.offsetY = Number(oy) || 0;
      },
      getPetType: function () { return activePetType; },
      dispose: dispose
    };
  }

  global.GuanglingNewsAnchorAdapter = {
    listAvailablePets: listAvailablePets,
    getPetTypeBadge: getPetTypeBadge,
    getDefaultTransformForPetType: getDefaultTransformForPetType,
    inferMoodFromLine: inferMoodFromLine,
    getActivePauseRefs: function () { return activePauseRefs; },
    createStudioAnchorSession: createStudioAnchorSession
  };
})(window);

