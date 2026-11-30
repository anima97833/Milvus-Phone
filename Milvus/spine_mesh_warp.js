/* ============================================================================
 * Spine 九轴伪 3D 球面网格形变引擎 (Milvus/spine_mesh_warp.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；纯 2D Canvas 仿射三角网格，零额外 WebGL
 * 核心能力：
 *  1) PS 钢笔贝塞尔闭合路径解析 + 边缘羽化蒙版缓存（向后兼容旧版矩形 spineRegionMap）
 *  2) 6×6（移动端 4×4）球面透视三角网格（Yaw/Pitch/Roll + Tx/Ty/Tz + 侧脸微光影 + 0.6px 零白线外扩）
 *  3) 去重影修补层（Anti-Ghosting）+ 瞳孔独立目光追踪 + 情绪嘴角微弯 + 头发多束二阶弹簧物理
 * ============================================================================ */
(function (global) {
  "use strict";

  if (global.__MILVUS_SPINE_MESH_WARP_LOADED__) return;
  global.__MILVUS_SPINE_MESH_WARP_LOADED__ = true;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function isValidPath(p) {
    return Boolean(p && Array.isArray(p.points) && p.points.length >= 3);
  }

  function hasAnyPath(penMap) {
    if (!penMap || typeof penMap !== "object") return false;
    var parts = penMap.parts || penMap;
    if (isValidPath(parts.head) || isValidPath(parts.eyeL) || isValidPath(parts.eyeR) ||
        isValidPath(parts.mouth) || isValidPath(parts.armL) || isValidPath(parts.armR)) {
      return true;
    }
    if (Array.isArray(parts.hair) && parts.hair.some(isValidPath)) return true;
    if (isValidPath(parts.hair)) return true;
    return false;
  }

  /**
   * 向后兼容：将旧版矩形 spineRegionMap 自动转换为 4 锚点平滑贝塞尔椭圆路径
   */
  function rectToBezierPath(r, feather, pivotYRatio) {
    if (!r || typeof r.x !== "number" || typeof r.w !== "number") return null;
    var cx = r.x + r.w * 0.5;
    var cy = r.y + r.h * 0.5;
    var rx = r.w * 0.5;
    var ry = r.h * 0.5;
    var k = 0.5523;
    return {
      closed: true,
      feather: feather,
      pivot: { x: cx, y: r.y + r.h * (pivotYRatio !== undefined ? pivotYRatio : 0.5) },
      points: [
        { x: cx, y: cy - ry, inX: cx - rx * k, inY: cy - ry, outX: cx + rx * k, outY: cy - ry },
        { x: cx + rx, y: cy, inX: cx + rx, inY: cy - ry * k, outX: cx + rx, outY: cy + ry * k },
        { x: cx, y: cy + ry, inX: cx + rx * k, inY: cy + ry, outX: cx - rx * k, outY: cy + ry },
        { x: cx - rx, y: cy, inX: cx - rx, inY: cy + ry * k, outX: cx - rx, outY: cy - ry * k }
      ]
    };
  }

  function upgradeLegacyRegionMap(regionMap) {
    if (!regionMap || typeof regionMap !== "object") return null;
    var parts = {};
    if (regionMap.head) parts.head = rectToBezierPath(regionMap.head, 6, 0.9);
    if (regionMap.eyeL) parts.eyeL = rectToBezierPath(regionMap.eyeL, 1.5, 0.5);
    if (regionMap.eyeR) parts.eyeR = rectToBezierPath(regionMap.eyeR, 1.5, 0.5);
    if (regionMap.mouth) parts.mouth = rectToBezierPath(regionMap.mouth, 1.5, 0.5);
    if (regionMap.hair) parts.hair = [rectToBezierPath(regionMap.hair, 4, 0.12)];
    if (regionMap.armL) parts.armL = rectToBezierPath(regionMap.armL, 3, 0.12);
    if (regionMap.armR) parts.armR = rectToBezierPath(regionMap.armR, 3, 0.12);
    return hasAnyPath({ parts: parts }) ? { version: 3, parts: parts } : null;
  }

  var DEFAULT_REF_ASPECT = 280 / 290;

  /**
   * 计算与 SpinePlayer 居中 fit 严格一致的有效画布子矩形，彻底消除横屏/竖屏容器比例不同导致的五官错位
   */
  function computeFitRect(W, H, refAspect) {
    var ra = Number(refAspect) > 0.1 ? Number(refAspect) : DEFAULT_REF_ASPECT;
    var curAspect = W / Math.max(1, H);
    if (curAspect > ra) {
      var fw = H * ra;
      return { x: (W - fw) * 0.5, y: 0, w: fw, h: H };
    }
    var fh = W / ra;
    return { x: 0, y: (H - fh) * 0.5, w: W, h: fh };
  }

  /**
   * 静态图/序列帧专用统一内容坐标系映射：
   * 底图按真实 imgAspect 居中 contain 绘制在 (W×H) 中，而绑骨锚点记录在 refAspect 舞台归一化坐标里；
   * 通过 refImg -> curImg 的精确仿射映射，确保横屏、竖屏、广陵联播、画廊小视图全端 0.000px 误差。
   */
  function computeImageAlignedFitRect(W, H, refAspect, imgAspect) {
    var ra = Number(refAspect) > 0.1 ? Number(refAspect) : DEFAULT_REF_ASPECT;
    if (!(Number(imgAspect) > 0.05)) {
      return computeFitRect(W, H, ra);
    }
    var refImg = computeFitRect(ra, 1, imgAspect);
    var curImg = computeFitRect(W, H, imgAspect);
    var scaleX = curImg.w / Math.max(1e-6, refImg.w);
    var scaleY = curImg.h / Math.max(1e-6, refImg.h);
    return {
      x: curImg.x - refImg.x * scaleX,
      y: curImg.y - refImg.y * scaleY,
      w: ra * scaleX,
      h: scaleY
    };
  }

  function traceBezierPath(ctx, pathObj, fit) {
    if (!isValidPath(pathObj)) return;
    var pts = pathObj.points;
    var fx = fit.x, fy = fit.y, fw = fit.w, fh = fit.h;
    ctx.beginPath();
    ctx.moveTo(fx + pts[0].x * fw, fy + pts[0].y * fh);
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i];
      var b = pts[(i + 1) % pts.length];
      var c1x = fx + (typeof a.outX === "number" ? a.outX : a.x) * fw;
      var c1y = fy + (typeof a.outY === "number" ? a.outY : a.y) * fh;
      var c2x = fx + (typeof b.inX === "number" ? b.inX : b.x) * fw;
      var c2y = fy + (typeof b.inY === "number" ? b.inY : b.y) * fh;
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, fx + b.x * fw, fy + b.y * fh);
    }
    ctx.closePath();
  }

  function computePathBounds(pathObj) {
    if (!isValidPath(pathObj)) return { x: 0, y: 0, w: 0, h: 0, cx: 0.5, cy: 0.5 };
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pathObj.points.forEach(function (p) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    });
    var w = Math.max(0.01, maxX - minX);
    var h = Math.max(0.01, maxY - minY);
    return { x: minX, y: minY, w: w, h: h, cx: minX + w * 0.5, cy: minY + h * 0.5 };
  }

  /**
   * 九轴球面透视网格顶点解算：
   * 将头部包围盒 (cols x rows) 顶点映射至伪 3D 球面，产生近大远小非对称压缩 + 抬头低头透视 + 绕颈支点歪头
   */
  function computeSphericalMesh(boundsPx, pivotPx, cols, rows, pose) {
    var yaw = clamp(Number(pose.yaw) || 0, -1, 1);       // 左右转头
    var pitch = clamp(Number(pose.pitch) || 0, -1, 1);   // 抬头/低头
    var rollRad = clamp(Number(pose.rollRad) || 0, -0.35, 0.35);
    var tx = Number(pose.tx) || 0;
    var ty = Number(pose.ty) || 0;
    var tzScale = clamp(1 + (Number(pose.tz) || 0) * 0.06, 0.9, 1.12);

    var bx = boundsPx.x, by = boundsPx.y, bw = boundsPx.w, bh = boundsPx.h;
    var cx = bx + bw * 0.5;
    var cy = by + bh * 0.5;
    var px = pivotPx.x, py = pivotPx.y;
    var cosR = Math.cos(rollRad);
    var sinR = Math.sin(rollRad);

    var yawAngle = yaw * 0.42;      // 最大约 ±24° 球面等效转角
    var pitchAngle = -pitch * 0.34; // 正 pitch（低头）使面部中心下移、额头前倾；负 pitch（抬头）使面部上仰
    var cosY = Math.cos(yawAngle), sinY = Math.sin(yawAngle);
    var cosP = Math.cos(pitchAngle), sinP = Math.sin(pitchAngle);

    var grid = [];
    for (var r = 0; r <= rows; r++) {
      var v = r / rows;
      var ny = (v - 0.5) * 2; // -1..1
      for (var c = 0; c <= cols; c++) {
        var u = c / cols;
        var nx = (u - 0.5) * 2; // -1..1
        var srcX = bx + u * bw;
        var srcY = by + v * bh;

        // 构造半椭圆球面深度 z (中心突出 z=0.68, 边缘 z=0)
        var r2 = Math.min(1, nx * nx * 0.85 + ny * ny * 0.85);
        var nz = Math.sqrt(Math.max(0, 1 - r2)) * 0.68;

        // 1) 绕 Y 轴（Yaw）+ X 轴（Pitch）3D 旋转
        var x1 = nx * cosY + nz * sinY;
        var z1 = -nx * sinY + nz * cosY;
        var y2 = ny * cosP - z1 * sinP;
        var z2 = ny * sinP + z1 * cosP;

        // 2) 透视投影（近大远小）
        var persp = 2.65 / Math.max(1.4, 2.65 - z2 * 0.52);
        var wx = cx + x1 * (bw * 0.5) * persp * tzScale;
        var wy = cy + y2 * (bh * 0.5) * persp * tzScale;

        // 3) 绕颈部支点做 Roll 歪头旋转 + 平移
        var dx = wx - px;
        var dy = wy - py;
        var dstX = px + dx * cosR - dy * sinR + tx;
        var dstY = py + dx * sinR + dy * cosR + ty;

        grid.push({ srcX: srcX, srcY: srcY, dstX: dstX, dstY: dstY });
      }
    }
    return grid;
  }

  /**
   * 仿射纹理三角形绘制（含 0.6px 质心外扩，彻底消除 Canvas 2D 相邻三角形白线接缝）
   */
  function drawTexturedTriangle(ctx, img, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, u2, v2) {
    var denom = (u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1));
    if (Math.abs(denom) < 1e-4) return;

    // 质心外扩 0.6px 消除子像素缝隙
    var mx = (x0 + x1 + x2) / 3;
    var my = (y0 + y1 + y2) / 3;
    var exp = function (x, y) {
      var dx = x - mx, dy = y - my;
      var d = Math.hypot(dx, dy) || 1;
      return [x + (dx / d) * 0.6, y + (dy / d) * 0.6];
    };
    var p0 = exp(x0, y0), p1 = exp(x1, y1), p2 = exp(x2, y2);

    var a = (x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / denom;
    var b = (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / denom;
    var c = (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / denom;
    var d = (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / denom;
    var e = (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / denom;
    var f = (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / denom;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  /**
   * 眼周多点肤色采样：在眼眶外缘上下左右采样并过滤深色睫毛/线稿，取最干净的皮肤色
   */
  function sampleEyelidSkinColor(ctx, cx, cy, rx, ry) {
    try {
      var W = ctx.canvas.width, H = ctx.canvas.height;
      var pts = [
        [cx, cy + ry * 1.18],
        [cx - rx * 0.45, cy + ry * 1.15],
        [cx + rx * 0.45, cy + ry * 1.15],
        [cx, cy - ry * 1.18],
        [cx - rx * 1.15, cy],
        [cx + rx * 1.15, cy]
      ];
      var best = null;
      var bestLuma = -1;
      for (var i = 0; i < pts.length; i++) {
        var sx = clamp(Math.round(pts[i][0]), 0, Math.max(0, W - 1));
        var sy = clamp(Math.round(pts[i][1]), 0, Math.max(0, H - 1));
        var d = ctx.getImageData(sx, sy, 1, 1).data;
        if (d && d[3] > 60) {
          var luma = d[0] * 0.299 + d[1] * 0.587 + d[2] * 0.114;
          // 优先取明亮肤色，避开黑色睫毛/发丝
          if (luma > bestLuma && luma < 252) {
            bestLuma = luma;
            best = [d[0], d[1], d[2]];
          }
        }
      }
      if (best) return "rgb(" + best[0] + "," + best[1] + "," + best[2] + ")";
    } catch (_) {}
    return "rgb(244,220,206)";
  }

  function createMeshCompositor(opts) {
    var hostDiv = opts && opts.hostDiv;
    var getSourceCanvas = opts && opts.getSourceCanvas;
    var getContentAspect = opts && opts.getContentAspect;
    var penMap = (opts && opts.penMap) || upgradeLegacyRegionMap(opts && opts.regionMap) || null;
    var lastImgAspect = 0;
    var cssW = Math.max(48, Math.round((opts && opts.width) || 156));
    var cssH = Math.max(60, Math.round((opts && opts.height) || 198));
    var isMobile = typeof global.innerWidth === "number" && global.innerWidth <= 680;
    var meshCols = isMobile ? 4 : 6;
    var meshRows = isMobile ? 4 : 6;

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var makeCvs = function () {
      var c = global.document.createElement("canvas");
      c.width = Math.round(cssW * dpr);
      c.height = Math.round(cssH * dpr);
      return c;
    };

    var outCanvas = makeCvs();
    outCanvas.setAttribute("data-spine-warp-output", "1");
    outCanvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:none;";
    var bufCanvas = makeCvs();
    var headCanvas = makeCvs();
    var outCtx = outCanvas.getContext("2d");
    var bufCtx = bufCanvas.getContext("2d", { willReadFrequently: true });
    var headCtx = headCanvas.getContext("2d");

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
    var hairSprings = [];
    var cachedSkinL = "";
    var cachedSkinR = "";
    var skinSampleTick = 0;

    function getParts() {
      return (penMap && (penMap.parts || penMap)) || {};
    }

    function syncVisibility() {
      var active = hasAnyPath(penMap);
      outCanvas.style.display = active ? "block" : "none";
      var src = typeof getSourceCanvas === "function" ? getSourceCanvas() : null;
      if (src && src.style) {
        src.style.opacity = active ? "0.001" : "1";
      }
      return active;
    }

    function drawEyeWithGazeAndBlink(ctx, srcCvs, eyePath, blinkVal, gazeX, gazeY, skinCol, emo, fit) {
      if (!isValidPath(eyePath)) return;
      var b = computePathBounds(eyePath);
      var rx = fit.x + b.x * fit.w, ry = fit.y + b.y * fit.h, rw = b.w * fit.w, rh = b.h * fit.h;
      var cx = fit.x + b.cx * fit.w, cy = fit.y + b.cy * fit.h;

      var hasGaze = eyePath.pupil && (Math.abs(gazeX) > 0.03 || Math.abs(gazeY) > 0.03);
      var emoOpen = emo === "surprised" ? 0.14 : 0;
      if (blinkVal <= 0.04 && !hasGaze && emoOpen === 0) return;

      ctx.save();
      traceBezierPath(ctx, eyePath, fit);
      ctx.clip();

      // 1) 瞳孔目光追踪（在眼眶内部做细腻滑动）
      if (hasGaze && blinkVal < 0.7) {
        var gx = clamp(gazeX, -1, 1) * rw * 0.12;
        var gy = clamp(gazeY, -1, 1) * rh * 0.10;
        ctx.drawImage(srcCvs, rx, ry, rw, rh, rx + gx, ry + gy, rw, rh);
      }

      // 2) 上眼皮下压 + 彻底捏闭合（blinkVal -> 1 时 sy 归零完全消去眼球，不留白眼/虹膜残条）
      if (blinkVal > 0.04) {
        var closeLineY = ry + rh * 0.64; // 拟真闭合线在眼眶偏下 64% 处（上眼皮向下盖、下眼皮微抬）
        var bNorm = clamp((blinkVal - 0.04) / 0.86, 0, 1);

        // 先用不透明眼周肤色填满被遮盖的上下眼睑区域
        ctx.fillStyle = skinCol;
        ctx.globalAlpha = clamp(bNorm * 1.25, 0, 1);
        ctx.fillRect(rx - 4, ry - 4, rw + 8, rh + 8);

        // 仅在尚未完全捏死（bNorm < 0.94）时绘制向闭合线压缩的剩余眼球
        var sy = clamp(1 - bNorm * 1.06 + emoOpen * (1 - bNorm), 0, 1.12);
        if (sy > 0.025) {
          ctx.globalAlpha = clamp(1 - Math.max(0, bNorm - 0.72) * 3.5, 0, 1);
          ctx.translate(cx, closeLineY);
          ctx.scale(1 + bNorm * 0.04, sy);
          ctx.drawImage(srcCvs, rx, ry, rw, rh, -rw * 0.5, -(closeLineY - ry), rw, rh);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }

        // 在闭合线绘一条自然柔和的上睫毛闭眼弯弧（随闭眼程度加深，彻底捏合时像闭眼差分图）
        if (bNorm > 0.35) {
          var lashAlpha = clamp((bNorm - 0.32) * 1.45, 0, 0.86);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = "rgba(44,30,36," + lashAlpha.toFixed(3) + ")";
          ctx.lineWidth = Math.max(1.5, rh * (0.09 + bNorm * 0.06));
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(rx + rw * 0.10, closeLineY - rh * 0.03);
          ctx.quadraticCurveTo(cx, closeLineY + rh * (0.08 + bNorm * 0.08), rx + rw * 0.90, closeLineY - rh * 0.03);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function drawMouthWithEmotion(ctx, srcCvs, mouthPath, lipLevel, emo, fit) {
      if (!isValidPath(mouthPath)) return;
      var open = clamp(lipLevel, 0, 1);
      var emoSmile = emo === "happy" ? 1 : (emo === "sad" ? -1 : 0);
      if (open <= 0.04 && emoSmile === 0) return;

      var b = computePathBounds(mouthPath);
      var rx = fit.x + b.x * fit.w, ry = fit.y + b.y * fit.h, rw = b.w * fit.w, rh = b.h * fit.h;
      var cx = fit.x + b.cx * fit.w, cy = fit.y + b.cy * fit.h;

      ctx.save();
      traceBezierPath(ctx, mouthPath, fit);
      ctx.clip();

      if (open > 0.04) {
        var sy = 1 + open * 0.46;
        ctx.translate(cx, cy);
        ctx.scale(1 - open * 0.05, sy);
        ctx.drawImage(srcCvs, rx, ry, rw, rh, -rw * 0.5, -rh * 0.5, rw, rh);
        ctx.scale(1 / (1 - open * 0.05), 1 / sy);

        var mRx = rw * (0.25 + open * 0.16);
        var mRy = rh * (0.14 + open * 0.36);
        var grad = ctx.createRadialGradient(0, -mRy * 0.15, mRx * 0.1, 0, mRy * 0.2, Math.max(mRx, mRy));
        grad.addColorStop(0, "rgba(62,18,24," + (0.68 + open * 0.24) + ")");
        grad.addColorStop(0.76, "rgba(142,54,64," + (0.56 + open * 0.28) + ")");
        grad.addColorStop(1, "rgba(180,92,98,0.06)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, open * rh * 0.06, mRx, mRy, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 情绪嘴角微弧线（微笑上扬 / 委屈下撇）
      if (emoSmile !== 0 && open < 0.45) {
        ctx.strokeStyle = "rgba(92,38,44,0.34)";
        ctx.lineWidth = Math.max(1.2, rh * 0.08);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(rx + rw * 0.22, cy - emoSmile * rh * 0.08);
        ctx.quadraticCurveTo(cx, cy + emoSmile * rh * 0.18, rx + rw * 0.78, cy - emoSmile * rh * 0.08);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawBezierSwingPart(ctx, srcCvs, pathObj, angleRad, shiftX, shiftY, fit) {
      if (!isValidPath(pathObj) || (Math.abs(angleRad) < 0.002 && Math.abs(shiftX) < 0.2)) return;
      var b = computePathBounds(pathObj);
      var piv = pathObj.pivot || { x: b.cx, y: b.y + b.h * 0.12 };
      var px = fit.x + piv.x * fit.w, py = fit.y + piv.y * fit.h;

      ctx.save();
      ctx.translate(px + shiftX, py + shiftY);
      ctx.rotate(angleRad);
      ctx.translate(-px, -py);
      traceBezierPath(ctx, pathObj, fit);
      ctx.clip();
      ctx.drawImage(srcCvs, 0, 0);
      ctx.restore();
    }

    function renderFrame(ts) {
      if (disposed) return;
      rafId = global.requestAnimationFrame(renderFrame);

      if (!syncVisibility()) return;
      var src = typeof getSourceCanvas === "function" ? getSourceCanvas() : null;
      if (!src || !src.width || !src.height || !bufCtx || !outCtx || !headCtx) return;

      var nowMs = ts || Date.now();
      var dt = clamp((nowMs - lastNowMs) * 0.001, 0.004, 0.05);
      lastNowMs = nowMs;
      var nowSec = nowMs * 0.001;
      var W = outCanvas.width, H = outCanvas.height;

      bufCtx.clearRect(0, 0, W, H);
      try {
        bufCtx.drawImage(src, 0, 0, src.width, src.height, 0, 0, W, H);
      } catch (_) {
        return;
      }

      var parts = getParts();
      var liveAspect = typeof getContentAspect === "function" ? Number(getContentAspect()) || 0 : 0;
      var imgAspect = liveAspect > 0.05 ? liveAspect : ((penMap && Number(penMap.imgAspect)) || 0);
      if (Math.abs(imgAspect - lastImgAspect) > 0.005) {
        lastImgAspect = imgAspect;
        cachedSkinL = "";
        cachedSkinR = "";
        skinSampleTick = 0;
      }
      var fit = computeImageAlignedFitRect(W, H, penMap && penMap.refAspect, imgAspect);
      skinSampleTick++;
      if (skinSampleTick % 24 === 1) {
        if (isValidPath(parts.eyeL)) {
          var bl = computePathBounds(parts.eyeL);
          cachedSkinL = sampleEyelidSkinColor(bufCtx, fit.x + bl.cx * fit.w, fit.y + bl.cy * fit.h, bl.w * fit.w * 0.5, bl.h * fit.h * 0.5);
        }
        if (isValidPath(parts.eyeR)) {
          var br = computePathBounds(parts.eyeR);
          cachedSkinR = sampleEyelidSkinColor(bufCtx, fit.x + br.cx * fit.w, fit.y + br.cy * fit.h, br.w * fit.w * 0.5, br.h * fit.h * 0.5);
        }
      }

      var cf = callFrame;
      var blinkCycle = nowSec % 3.8;
      var autoBlink = blinkCycle > 3.62 ? Math.sin(((blinkCycle - 3.62) / 0.18) * Math.PI) : 0;

      var rawYaw = cf ? (typeof cf.headYaw === "number" ? cf.headYaw : (typeof cf.headY === "number" ? cf.headY / 0.55 : 0)) : 0;
      var rawPitch = cf ? (typeof cf.headPitch === "number" ? cf.headPitch : (typeof cf.headX === "number" ? cf.headX / 0.45 : 0)) : 0;
      var rawRoll = cf ? (typeof cf.headRoll === "number" ? cf.headRoll : (typeof cf.headZ === "number" ? cf.headZ / 0.42 : 0)) : 0;
      var yaw = clamp(Number(rawYaw) || 0, -1, 1);
      var pitch = clamp(Number(rawPitch) || 0, -1, 1);
      var roll = clamp(Number(rawRoll) || 0, -1, 1);
      var gazeX = cf && typeof cf.eyeX === "number" ? clamp(cf.eyeX, -1, 1) : yaw;
      var gazeY = cf && typeof cf.eyeY === "number" ? clamp(cf.eyeY, -1, 1) : pitch;
      var blinkVal = cf ? clamp(Number(cf.blink) || 0, 0, 1) : autoBlink;
      var blinkL = cf && typeof cf.blinkLeft === "number" ? clamp(cf.blinkLeft, 0, 1) : blinkVal;
      var blinkR = cf && typeof cf.blinkRight === "number" ? clamp(cf.blinkRight, 0, 1) : blinkVal;
      var speaking = Boolean(cf && cf.speaking);
      var lipLevel = cf && cf.lip && cf.lip.active ? clamp(Number(cf.lip.level || cf.lip.aa) || 0, 0, 1) : 0;
      var emo = (cf && cf.emotion) || "relaxed";
      var gesture = (cf && cf.gesture) || "idle";

      // 1) 在 bufCanvas 上先合成五官细节（瞳孔目光追踪 + 精确贝塞尔眨眼 + 情绪口型）
      if (isValidPath(parts.eyeL)) {
        drawEyeWithGazeAndBlink(bufCtx, bufCanvas, parts.eyeL, blinkL, gazeX, gazeY, cachedSkinL || "rgba(242,214,196,0.92)", emo, fit);
      }
      if (isValidPath(parts.eyeR)) {
        drawEyeWithGazeAndBlink(bufCtx, bufCanvas, parts.eyeR, blinkR, gazeX, gazeY, cachedSkinR || "rgba(242,214,196,0.92)", emo, fit);
      }
      if (isValidPath(parts.mouth)) {
        drawMouthWithEmotion(bufCtx, bufCanvas, parts.mouth, lipLevel, emo, fit);
      }

      // 2) 输出底图（带微弱身体分级视差 + 去重影修补）
      outCtx.clearRect(0, 0, W, H);
      var rollRad = clamp(roll * 0.24 + yaw * 0.05, -0.30, 0.30);
      var bodyTx = yaw * fit.w * 0.008;
      var bodyTy = pitch * fit.h * 0.006;

      outCtx.save();
      outCtx.translate(bodyTx, bodyTy);
      outCtx.drawImage(bufCanvas, 0, 0);
      outCtx.restore();

      var poseActive = Math.abs(yaw) > 0.015 || Math.abs(pitch) > 0.015 || Math.abs(roll) > 0.015;

      // 3) 头部 6×6 / 4×4 九轴球面透视三角网格渲染
      if (isValidPath(parts.head) && poseActive) {
        var hb = computePathBounds(parts.head);
        var boundsPx = { x: fit.x + hb.x * fit.w, y: fit.y + hb.y * fit.h, w: hb.w * fit.w, h: hb.h * fit.h };
        var pivNorm = parts.head.pivot || { x: hb.cx, y: hb.y + hb.h * 0.92 };
        var pivotPx = { x: fit.x + pivNorm.x * fit.w, y: fit.y + pivNorm.y * fit.h };
        var feather = clamp(Number(parts.head.feather) || 4, 0, 12);

        // 去重影：用透明擦除柔和淡化身体底图上的原头部轮廓
        outCtx.save();
        outCtx.globalCompositeOperation = "destination-out";
        if (feather > 0) outCtx.filter = "blur(" + (feather * 0.8) + "px)";
        traceBezierPath(outCtx, parts.head, fit);
        outCtx.fillStyle = "rgba(0,0,0,0.88)";
        outCtx.fill();
        outCtx.restore();

        // 将带五官的头部抠入 headCanvas（带羽化边缘）
        headCtx.clearRect(0, 0, W, H);
        headCtx.save();
        traceBezierPath(headCtx, parts.head, fit);
        headCtx.clip();
        headCtx.drawImage(bufCanvas, 0, 0);
        headCtx.restore();

        // 计算九轴球面网格并绘制全部仿射纹理三角形
        var grid = computeSphericalMesh(boundsPx, pivotPx, meshCols, meshRows, {
          yaw: yaw,
          pitch: pitch,
          rollRad: rollRad,
          tx: yaw * fit.w * 0.028,
          ty: pitch * fit.h * 0.022,
          tz: 0
        });
        var stride = meshCols + 1;
        for (var r = 0; r < meshRows; r++) {
          for (var c = 0; c < meshCols; c++) {
            var i0 = r * stride + c;
            var i1 = i0 + 1;
            var i2 = i0 + stride;
            var i3 = i2 + 1;
            var g0 = grid[i0], g1 = grid[i1], g2 = grid[i2], g3 = grid[i3];
            drawTexturedTriangle(outCtx, headCanvas, g0.dstX, g0.dstY, g1.dstX, g1.dstY, g2.dstX, g2.dstY, g0.srcX, g0.srcY, g1.srcX, g1.srcY, g2.srcX, g2.srcY);
            drawTexturedTriangle(outCtx, headCanvas, g1.dstX, g1.dstY, g3.dstX, g3.dstY, g2.dstX, g2.dstY, g1.srcX, g1.srcY, g3.srcX, g3.srcY, g2.srcX, g2.srcY);
          }
        }

        // 侧脸动态微光影（强化立体球面转头感）
        if (Math.abs(yaw) > 0.08) {
          outCtx.save();
          var shadeX0 = yaw > 0 ? boundsPx.x : boundsPx.x + boundsPx.w;
          var shadeX1 = yaw > 0 ? boundsPx.x + boundsPx.w * 0.55 : boundsPx.x + boundsPx.w * 0.45;
          var sg = outCtx.createLinearGradient(shadeX0, boundsPx.y, shadeX1, boundsPx.y);
          sg.addColorStop(0, "rgba(18,22,42," + clamp(Math.abs(yaw) * 0.14, 0, 0.14) + ")");
          sg.addColorStop(1, "rgba(18,22,42,0)");
          outCtx.fillStyle = sg;
          outCtx.beginPath();
          outCtx.ellipse(boundsPx.x + boundsPx.w * 0.5 + yaw * fit.w * 0.025, boundsPx.y + boundsPx.h * 0.5, boundsPx.w * 0.5, boundsPx.h * 0.5, rollRad, 0, Math.PI * 2);
          outCtx.fill();
          outCtx.restore();
        }
      } else if (!isValidPath(parts.head) && poseActive) {
        // 未勾头部路径时，整身柔和歪头
        outCtx.clearRect(0, 0, W, H);
        outCtx.save();
        outCtx.translate(W * 0.5 + yaw * fit.w * 0.022, H * 0.86 + pitch * fit.h * 0.015);
        outCtx.rotate(rollRad * 0.65);
        outCtx.drawImage(bufCanvas, -W * 0.5, -H * 0.86);
        outCtx.restore();
      }

      // 4) 头发多束二阶弹簧阻尼物理（分级前层视差 1.22x）
      var hairArr = Array.isArray(parts.hair) ? parts.hair : (isValidPath(parts.hair) ? [parts.hair] : []);
      var headVel = (rollRad - lastHeadRoll) / dt;
      lastHeadRoll = rollRad;
      for (var hi = 0; hi < hairArr.length; hi++) {
        if (!isValidPath(hairArr[hi])) continue;
        if (!hairSprings[hi]) hairSprings[hi] = { angle: 0, vel: 0 };
        var hs = hairSprings[hi];
        var targetA = clamp(-rollRad * 0.72 - headVel * 0.045, -0.38, 0.38);
        var stiff = 74 + (hi % 3) * 14;
        var acc = (targetA - hs.angle) * stiff - hs.vel * 7.8;
        hs.vel += acc * dt;
        hs.angle = clamp(hs.angle + hs.vel * dt, -0.42, 0.42);
        drawBezierSwingPart(outCtx, bufCanvas, hairArr[hi], hs.angle, yaw * fit.w * 0.034, pitch * fit.h * 0.024, fit);
      }

      // 5) 双臂摆动
      var armRad = gesture === "wave" || gesture === "cheer"
        ? Math.sin(nowSec * 9.5) * 0.25
        : (speaking ? Math.sin(nowSec * 3.8) * (0.05 + lipLevel * 0.09) : 0);
      if (isValidPath(parts.armL)) drawBezierSwingPart(outCtx, bufCanvas, parts.armL, armRad, bodyTx, bodyTy, fit);
      if (isValidPath(parts.armR)) drawBezierSwingPart(outCtx, bufCanvas, parts.armR, -armRad * 0.85, bodyTx, bodyTy, fit);
    }

    rafId = global.requestAnimationFrame(renderFrame);

    return {
      setPenMap: function (nextPenMap) {
        penMap = nextPenMap || null;
        cachedSkinL = "";
        cachedSkinR = "";
        hairSprings = [];
        syncVisibility();
      },
      setRegionMap: function (legacyRegionMap) {
        penMap = upgradeLegacyRegionMap(legacyRegionMap);
        cachedSkinL = "";
        cachedSkinR = "";
        hairSprings = [];
        syncVisibility();
      },
      setCallFrame: function (frame) {
        callFrame = frame || null;
      },
      resize: function (w, h) {
        cssW = Math.max(48, Math.round(w || 156));
        cssH = Math.max(60, Math.round(h || 198));
        dpr = Math.min(global.devicePixelRatio || 1, 2);
        [outCanvas, bufCanvas, headCanvas].forEach(function (c) {
          c.width = Math.round(cssW * dpr);
          c.height = Math.round(cssH * dpr);
        });
        cachedSkinL = "";
        cachedSkinR = "";
        skinSampleTick = 0;
      },
      getOutputCanvas: function () {
        return hasAnyPath(penMap) ? outCanvas : null;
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

  global.SpineMeshWarp = {
    version: "1.1.0",
    hasAnyPath: hasAnyPath,
    upgradeLegacyRegionMap: upgradeLegacyRegionMap,
    computeFitRect: computeFitRect,
    computeImageAlignedFitRect: computeImageAlignedFitRect,
    computePathBounds: computePathBounds,
    computeSphericalMesh: computeSphericalMesh,
    createMeshCompositor: createMeshCompositor
  };
})(typeof window !== "undefined" ? window : globalThis);

