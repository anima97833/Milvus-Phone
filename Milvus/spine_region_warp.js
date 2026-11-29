/* ============================================================================
 * Spine 区域框选 · 强行视觉形变引擎 (Milvus/spine_region_warp.js)
 * ----------------------------------------------------------------------------
 * 解决痛点：许多 Spine 模型没有独立眼/嘴/头骨骼（五官画在整张脸上），
 *          通过用户直接「框选区域（0~1 归一化矩形）」，系统实时对 Spine 渲染帧做
 *          局部像素级强行形变（歪头/转头、肤色眼睑闭合眨眼、动态口腔张嘴、头发弹簧摆动）。
 * 架构红线：0 行改动 Milvus/app.min.js；纯 2D Canvas 合成，零额外 WebGL Context。
 * ============================================================================ */
(function (global) {
  "use strict";

  if (global.__MILVUS_SPINE_REGION_WARP_LOADED__) return;
  global.__MILVUS_SPINE_REGION_WARP_LOADED__ = true;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function hasAnyRegion(regionMap) {
    if (!regionMap || typeof regionMap !== "object") return false;
    return Boolean(
      regionMap.head || regionMap.eyeL || regionMap.eyeR ||
      regionMap.mouth || regionMap.hair || regionMap.armL || regionMap.armR
    );
  }

  function sampleEdgeColor(ctx, x, y, w, h) {
    try {
      var sx = clamp(Math.round(x + w * 0.5), 0, Math.max(0, ctx.canvas.width - 1));
      var sy = clamp(Math.round(y + Math.max(1, h * 0.08)), 0, Math.max(0, ctx.canvas.height - 1));
      var d = ctx.getImageData(sx, sy, 1, 1).data;
      if (d && d[3] > 30) {
        return "rgba(" + d[0] + "," + d[1] + "," + d[2] + ",0.94)";
      }
    } catch (_) {}
    return "rgba(242,214,196,0.92)";
  }

  function createWarpCompositor(opts) {
    var hostDiv = opts && opts.hostDiv;
    var getSourceCanvas = opts && opts.getSourceCanvas;
    var regionMap = (opts && opts.regionMap) || null;
    var cssW = Math.max(48, Math.round((opts && opts.width) || 156));
    var cssH = Math.max(60, Math.round((opts && opts.height) || 198));

    var outCanvas = global.document.createElement("canvas");
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    outCanvas.width = Math.round(cssW * dpr);
    outCanvas.height = Math.round(cssH * dpr);
    outCanvas.setAttribute("data-spine-warp-output", "1");
    outCanvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:none;";

    var bufCanvas = global.document.createElement("canvas");
    bufCanvas.width = outCanvas.width;
    bufCanvas.height = outCanvas.height;
    var bufCtx = bufCanvas.getContext("2d", { willReadFrequently: true });
    var outCtx = outCanvas.getContext("2d");

    if (hostDiv) {
      if (hostDiv.style && (!hostDiv.style.position || hostDiv.style.position === "static")) {
        hostDiv.style.position = "relative";
      }
      hostDiv.appendChild(outCanvas);
    }

    var disposed = false;
    var rafId = 0;
    var callFrame = null;
    var lastNowMs = Date.now();
    var lastHeadRoll = 0;
    var hairSpring = { angle: 0, vel: 0 };
    var cachedSkinL = "";
    var cachedSkinR = "";
    var skinSampleTick = 0;

    function syncVisibility() {
      var active = hasAnyRegion(regionMap);
      outCanvas.style.display = active ? "block" : "none";
      var src = typeof getSourceCanvas === "function" ? getSourceCanvas() : null;
      if (src && src.style) {
        // 启用区域形变时，底层 WebGL 画布保持渲染但视觉隐身，由表层形变画布统一显示
        src.style.opacity = active ? "0.001" : "1";
      }
      return active;
    }

    function drawBlinkingEye(ctx, srcCanvas, reg, blinkVal, skinCol) {
      if (!reg || blinkVal <= 0.04) return;
      var W = ctx.canvas.width;
      var H = ctx.canvas.height;
      var rx = reg.x * W;
      var ry = reg.y * H;
      var rw = Math.max(4, reg.w * W);
      var rh = Math.max(4, reg.h * H);
      var cx = rx + rw * 0.5;
      var cy = ry + rh * 0.52;

      ctx.save();
      // 1. 椭圆裁剪眼眶区域，用眼周肤色柔和覆盖原睁眼区域
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw * 0.54, rh * 0.54, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = skinCol;
      ctx.globalAlpha = clamp(blinkVal * 1.15, 0, 0.96);
      ctx.fillRect(rx - 2, ry - 2, rw + 4, rh + 4);

      // 2. 将原眼睛像素垂直压扁（模拟眼睑合拢）
      var sy = clamp(1 - blinkVal * 0.88, 0.08, 1);
      ctx.globalAlpha = 1;
      ctx.translate(cx, cy);
      ctx.scale(1 + blinkVal * 0.06, sy);
      ctx.drawImage(srcCanvas, rx, ry, rw, rh, -rw * 0.5, -rh * 0.5, rw, rh);

      // 3. 闭眼接近完全时描一条柔和睫毛弯弧
      if (blinkVal > 0.55) {
        ctx.scale(1, 1 / sy);
        ctx.strokeStyle = "rgba(45,30,36," + clamp((blinkVal - 0.5) * 1.3, 0, 0.72) + ")";
        ctx.lineWidth = Math.max(1.4, rh * 0.09);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-rw * 0.34, 0);
        ctx.quadraticCurveTo(0, rh * 0.14 * blinkVal, rw * 0.34, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawTalkingMouth(ctx, srcCanvas, reg, lipLevel) {
      if (!reg || lipLevel <= 0.05) return;
      var W = ctx.canvas.width;
      var H = ctx.canvas.height;
      var rx = reg.x * W;
      var ry = reg.y * H;
      var rw = Math.max(4, reg.w * W);
      var rh = Math.max(4, reg.h * H);
      var cx = rx + rw * 0.5;
      var cy = ry + rh * 0.5;
      var open = clamp(lipLevel, 0, 1);

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy + open * rh * 0.08, rw * 0.54, rh * (0.5 + open * 0.38), 0, 0, Math.PI * 2);
      ctx.clip();

      // 1. 拉伸原嘴部像素形成微张外轮廓
      var sy = 1 + open * 0.42;
      ctx.translate(cx, cy);
      ctx.scale(1 - open * 0.06, sy);
      ctx.drawImage(srcCanvas, rx, ry, rw, rh, -rw * 0.5, -rh * 0.5, rw, rh);
      ctx.scale(1 / (1 - open * 0.06), 1 / sy);

      // 2. 在嘴部中央叠加柔和口腔阴影 + 微红舌尖质感
      var mRx = rw * (0.24 + open * 0.14);
      var mRy = rh * (0.12 + open * 0.34);
      var grad = ctx.createRadialGradient(0, -mRy * 0.15, mRx * 0.1, 0, mRy * 0.2, Math.max(mRx, mRy));
      grad.addColorStop(0, "rgba(68,22,28," + (0.65 + open * 0.25) + ")");
      grad.addColorStop(0.75, "rgba(138,54,62," + (0.55 + open * 0.28) + ")");
      grad.addColorStop(1, "rgba(180,92,98,0.08)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, open * rh * 0.06, mRx, mRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawSwingRegion(ctx, srcCanvas, reg, angleRad) {
      if (!reg || Math.abs(angleRad) < 0.003) return;
      var W = ctx.canvas.width;
      var H = ctx.canvas.height;
      var rx = reg.x * W;
      var ry = reg.y * H;
      var rw = Math.max(4, reg.w * W);
      var rh = Math.max(4, reg.h * H);
      var pivotX = rx + rw * 0.5;
      var pivotY = ry + rh * 0.12;

      ctx.save();
      ctx.translate(pivotX, pivotY);
      ctx.rotate(angleRad);
      ctx.beginPath();
      ctx.ellipse(0, rh * 0.38, rw * 0.52, rh * 0.52, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(srcCanvas, rx, ry, rw, rh, -rw * 0.5, -rh * 0.12, rw, rh);
      ctx.restore();
    }

    function renderFrame(ts) {
      if (disposed) return;
      rafId = global.requestAnimationFrame(renderFrame);

      if (!syncVisibility()) return;
      var src = typeof getSourceCanvas === "function" ? getSourceCanvas() : null;
      if (!src || !src.width || !src.height || !bufCtx || !outCtx) return;

      var nowMs = ts || Date.now();
      var dt = clamp((nowMs - lastNowMs) * 0.001, 0.004, 0.05);
      lastNowMs = nowMs;
      var nowSec = nowMs * 0.001;

      var W = outCanvas.width;
      var H = outCanvas.height;

      // 将底层 Spine 画布等比拷入 bufCanvas
      bufCtx.clearRect(0, 0, W, H);
      try {
        bufCtx.drawImage(src, 0, 0, src.width, src.height, 0, 0, W, H);
      } catch (_) {
        return;
      }

      // 周期采样眼周肤色（降低 getImageData 频率）
      skinSampleTick++;
      if (skinSampleTick % 24 === 1) {
        if (regionMap.eyeL) {
          cachedSkinL = sampleEdgeColor(bufCtx, regionMap.eyeL.x * W, regionMap.eyeL.y * H, regionMap.eyeL.w * W, regionMap.eyeL.h * H);
        }
        if (regionMap.eyeR) {
          cachedSkinR = sampleEdgeColor(bufCtx, regionMap.eyeR.x * W, regionMap.eyeR.y * H, regionMap.eyeR.w * W, regionMap.eyeR.h * H);
        }
      }

      var cf = callFrame;
      var blinkCycle = nowSec % 3.8;
      var autoBlink = blinkCycle > 3.62 ? Math.sin(((blinkCycle - 3.62) / 0.18) * Math.PI) : 0;

      var headRoll = cf ? clamp(Number(cf.headRoll) || 0, -1, 1) : 0;
      var headYaw = cf ? clamp(Number(cf.headYaw) || 0, -1, 1) : 0;
      var headPitch = cf ? clamp(Number(cf.headPitch) || 0, -1, 1) : 0;
      var blinkVal = cf ? clamp(Number(cf.blink) || 0, 0, 1) : autoBlink;
      var blinkL = cf && typeof cf.blinkLeft === "number" ? clamp(cf.blinkLeft, 0, 1) : blinkVal;
      var blinkR = cf && typeof cf.blinkRight === "number" ? clamp(cf.blinkRight, 0, 1) : blinkVal;
      var speaking = Boolean(cf && cf.speaking);
      var lipLevel = cf && cf.lip && cf.lip.active ? clamp(Number(cf.lip.level || cf.lip.aa) || 0, 0, 1) : 0;
      var gesture = (cf && cf.gesture) || "idle";

      // 先在 bufCanvas 上合成眼、嘴局部形变（这样头歪的时候眼睛嘴巴会跟着一起歪！）
      if (regionMap.eyeL) drawBlinkingEye(bufCtx, bufCanvas, regionMap.eyeL, blinkL, cachedSkinL || "rgba(242,214,196,0.92)");
      if (regionMap.eyeR) drawBlinkingEye(bufCtx, bufCanvas, regionMap.eyeR, blinkR, cachedSkinR || "rgba(242,214,196,0.92)");
      if (regionMap.mouth) drawTalkingMouth(bufCtx, bufCanvas, regionMap.mouth, lipLevel);

      // 输出到 outCanvas：底图 + 头部透视歪头 + 头发/双臂摆动
      outCtx.clearRect(0, 0, W, H);
      var rollRad = clamp(headRoll * 0.22 + headYaw * 0.06, -0.28, 0.28);
      var shiftX = headYaw * W * 0.032;
      var shiftY = -headPitch * H * 0.024;

      if (regionMap.head) {
        // 先画原身体底图
        outCtx.drawImage(bufCanvas, 0, 0);
        // 再以头框底边中点（颈部）为支点，叠加旋转/平移后的头部区域
        var hr = regionMap.head;
        var hx = hr.x * W, hy = hr.y * H, hw = hr.w * W, hh = hr.h * H;
        var pivotX = hx + hw * 0.5;
        var pivotY = hy + hh * 0.92;
        outCtx.save();
        outCtx.translate(pivotX + shiftX, pivotY + shiftY);
        outCtx.rotate(rollRad);
        outCtx.scale(1 + headPitch * 0.02, 1 - Math.abs(headYaw) * 0.02);
        outCtx.beginPath();
        outCtx.ellipse(0, -hh * 0.42, hw * 0.56, hh * 0.56, 0, 0, Math.PI * 2);
        outCtx.clip();
        outCtx.drawImage(bufCanvas, hx, hy, hw, hh, -hw * 0.5, -hh * 0.92, hw, hh);
        outCtx.restore();
      } else {
        // 未单独框选头部时，整身以底部中点做柔和歪头与呼吸微动
        outCtx.save();
        outCtx.translate(W * 0.5 + shiftX, H * 0.86 + shiftY);
        outCtx.rotate(rollRad * 0.65);
        outCtx.drawImage(bufCanvas, -W * 0.5, -H * 0.86);
        outCtx.restore();
      }

      // 头发二阶弹簧甩动
      if (regionMap.hair) {
        var headVel = (rollRad - lastHeadRoll) / dt;
        var targetA = clamp(-rollRad * 0.65 - headVel * 0.04, -0.35, 0.35);
        var acc = (targetA - hairSpring.angle) * 75 - hairSpring.vel * 8.0;
        hairSpring.vel += acc * dt;
        hairSpring.angle = clamp(hairSpring.angle + hairSpring.vel * dt, -0.38, 0.38);
        drawSwingRegion(outCtx, bufCanvas, regionMap.hair, hairSpring.angle);
      }
      lastHeadRoll = rollRad;

      // 双臂挥手/说话摆动
      var armRad = gesture === "wave" || gesture === "cheer"
        ? Math.sin(nowSec * 9.5) * 0.24
        : (speaking ? Math.sin(nowSec * 3.8) * (0.05 + lipLevel * 0.09) : 0);
      if (regionMap.armL) drawSwingRegion(outCtx, bufCanvas, regionMap.armL, armRad);
      if (regionMap.armR) drawSwingRegion(outCtx, bufCanvas, regionMap.armR, -armRad * 0.85);
    }

    rafId = global.requestAnimationFrame(renderFrame);

    return {
      setRegionMap: function (nextMap) {
        regionMap = nextMap || null;
        cachedSkinL = "";
        cachedSkinR = "";
        syncVisibility();
      },
      setCallFrame: function (frame) {
        callFrame = frame || null;
      },
      resize: function (w, h) {
        cssW = Math.max(48, Math.round(w || 156));
        cssH = Math.max(60, Math.round(h || 198));
        dpr = Math.min(global.devicePixelRatio || 1, 2);
        outCanvas.width = Math.round(cssW * dpr);
        outCanvas.height = Math.round(cssH * dpr);
        bufCanvas.width = outCanvas.width;
        bufCanvas.height = outCanvas.height;
      },
      getOutputCanvas: function () {
        return hasAnyRegion(regionMap) ? outCanvas : null;
      },
      dispose: function () {
        if (disposed) return;
        disposed = true;
        if (rafId) {
          try { global.cancelAnimationFrame(rafId); } catch (_) {}
          rafId = 0;
        }
        var src = typeof getSourceCanvas === "function" ? getSourceCanvas() : null;
        if (src && src.style) src.style.opacity = "1";
        if (outCanvas && outCanvas.parentNode) outCanvas.parentNode.removeChild(outCanvas);
      }
    };
  }

  global.SpineRegionWarp = {
    version: "1.0.0",
    hasAnyRegion: hasAnyRegion,
    createWarpCompositor: createWarpCompositor
  };
})(typeof window !== "undefined" ? window : globalThis);

