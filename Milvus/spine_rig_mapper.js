/* ============================================================================
 * Spine PS 钢笔精修工坊 × 1x~5x 缩放视口 × 九轴试玩 (Milvus/spine_rig_mapper.js v3.0)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；零新增 localStorage；零 Emoji
 * 核心能力：
 *  1) 1× ~ 5× 滚轮/双指缩放 + 抓手/右键/空格平移 + 一键「聚焦面部」+「冻结姿势」
 *  2) PS 钢笔工具：点击落锚点、按住拉贝塞尔曲线手柄、拖拽已有锚点/手柄微调、
 *     靠近首点自动吸附闭合、撤销、羽化滑块、眼眶瞳孔点选、多发束路径支持
 *  3) 底部九轴全功能实时试玩（Yaw / Pitch / Roll / 眨眼 / 张嘴 / 情绪 / 挥手）
 *  4) 一键导出/导入精修标注 JSON，持久化写入 HomeDollPetStore (pet.meta.spinePenMap)
 * ============================================================================ */
(function (global) {
  "use strict";

  global.__MILVUS_SPINE_RIG_MAPPER_LOADED__ = true;

  var PARTS = [
    { key: "head", label: "头部", color: "#F59E0B", defFeather: 6, hint: "用钢笔沿下颌线与发际线勾出头部闭合曲线（支持九轴球面转头）" },
    { key: "eyeL", label: "左眼", color: "#38BDF8", defFeather: 1.5, hasPupil: true, hint: "放大后沿左眼睫毛勾出闭合曲线，可再点「瞳孔」开启目光追踪" },
    { key: "eyeR", label: "右眼", color: "#38BDF8", defFeather: 1.5, hasPupil: true, hint: "放大后沿右眼睫毛勾出闭合曲线，可再点「瞳孔」开启目光追踪" },
    { key: "mouth", label: "嘴巴", color: "#FB7185", defFeather: 1.5, hint: "沿上下唇线精细勾出嘴巴曲线（支持口型与情绪嘴角微弯）" },
    { key: "hair", label: "头发", color: "#A78BFA", defFeather: 4, multi: true, hint: "可勾勒最多 3 缕独立发束/马尾（歪头时各自二阶弹簧甩动）" },
    { key: "armL", label: "左臂", color: "#34D399", defFeather: 3, hint: "勾出左臂轮廓（说话与挥手时自然摆动）" },
    { key: "armR", label: "右臂", color: "#34D399", defFeather: 3, hint: "勾出右臂轮廓（说话与挥手时自然摆动）" }
  ];

  function deepClone(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (_) { return {}; }
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  /**
   * 纯坐标换算工具（供单测与视口交互共用）：屏幕相对视口像素 -> 归一化模型坐标 [0,1]
   */
  function viewportToNorm(localX, localY, stageW, stageH, zoom, panX, panY) {
    var cx = stageW * 0.5;
    var cy = stageH * 0.5;
    var ux = (localX - cx - panX) / Math.max(0.1, zoom) + cx;
    var uy = (localY - cy - panY) / Math.max(0.1, zoom) + cy;
    return {
      x: clamp(ux / Math.max(1, stageW), 0, 1),
      y: clamp(uy / Math.max(1, stageH), 0, 1)
    };
  }

  function createEmptyPath(defFeather) {
    return { closed: false, feather: defFeather || 2, points: [] };
  }

  function open(petRecord, opts) {
    if (!petRecord || (petRecord.type !== "spine" && petRecord.type !== "frames")) return;
    var old = global.document.getElementById("milvus-spine-rig-mapper-mask");
    if (old) old.remove();

    var onSaved = opts && opts.onSaved;
    var engine = global.HomeDollPetEngine;
    var store = global.HomeDollPetStore;
    var pauseAcquired = false;

    try {
      if (engine && typeof engine.setExternalPause === "function") {
        engine.setExternalPause(true);
        pauseAcquired = true;
      }
    } catch (_) { }

    var mask = global.document.createElement("div");
    mask.id = "milvus-spine-rig-mapper-mask";
    mask.style.cssText =
      "position:fixed;inset:0;z-index:99998;background:rgba(5,8,18,0.92);backdrop-filter:blur(10px);" +
      "display:flex;align-items:center;justify-content:center;padding:8px;color:#F8FAFC;" +
      "font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;";

    var card = global.document.createElement("div");
    card.style.cssText =
      "width:100%;max-width:460px;max-height:95dvh;border-radius:18px;background:#0F172A;" +
      "border:1px solid rgba(148,163,184,0.28);display:flex;flex-direction:column;overflow:hidden;" +
      "box-shadow:0 24px 60px rgba(0,0,0,0.78);";
    mask.appendChild(card);
    global.document.body.appendChild(mask);

    var STAGE_W = 280;
    var STAGE_H = 290;
    var adapter = null;
    var activePartIdx = 0;
    var activeHairIdx = 0;
    var toolMode = "pen"; // "pen" | "pan" | "pupil"
    var freezePose = false;
    var zoom = 1.0;
    var panX = 0;
    var panY = 0;
    var spaceHeld = false;
    var closed = false;

    // 加载已有钢笔路径或从旧版矩形升级
    var initPen = (petRecord.meta && petRecord.meta.spinePenMap && petRecord.meta.spinePenMap.parts)
      ? deepClone(petRecord.meta.spinePenMap)
      : (petRecord.meta && petRecord.meta.spineRegionMap && global.SpineMeshWarp
        ? global.SpineMeshWarp.upgradeLegacyRegionMap(petRecord.meta.spineRegionMap)
        : null);
    var draftPen = (initPen && initPen.parts) ? initPen : { version: 3, parts: {} };

    var testFrame = {
      headYaw: 0, headPitch: 0, headRoll: 0,
      blink: 0, speaking: false, emotion: "relaxed", gesture: "idle",
      lip: { active: false, level: 0, aa: 0 }
    };

    // 交互状态：拖拽新建手柄 / 拖动已有锚点 / 拖动已有手柄 / 抓手平移
    var dragOp = null;

    function getActivePathObj(createIfMissing) {
      var part = PARTS[activePartIdx];
      if (part.multi) {
        if (!Array.isArray(draftPen.parts.hair)) draftPen.parts.hair = [];
        if (createIfMissing && !draftPen.parts.hair[activeHairIdx]) {
          draftPen.parts.hair[activeHairIdx] = createEmptyPath(part.defFeather);
        }
        return draftPen.parts.hair[activeHairIdx] || null;
      }
      if (createIfMissing && !draftPen.parts[part.key]) {
        draftPen.parts[part.key] = createEmptyPath(part.defFeather);
      }
      return draftPen.parts[part.key] || null;
    }

    function hasClosedPath(partKey) {
      if (partKey === "hair") {
        return Array.isArray(draftPen.parts.hair) && draftPen.parts.hair.some(function (p) { return p && p.closed && p.points.length >= 3; });
      }
      var p = draftPen.parts[partKey];
      return Boolean(p && p.closed && Array.isArray(p.points) && p.points.length >= 3);
    }

    function syncPenToPreview() {
      if (adapter && typeof adapter.reloadPenMap === "function") {
        // 仅将已闭合且 >=3 点的路径送入实时渲染，避免绘制中途闪烁
        var cleanParts = {};
        Object.keys(draftPen.parts).forEach(function (k) {
          var val = draftPen.parts[k];
          if (k === "hair" && Array.isArray(val)) {
            var validH = val.filter(function (x) { return x && x.closed && x.points && x.points.length >= 3; });
            if (validH.length) cleanParts.hair = validH;
          } else if (val && val.closed && val.points && val.points.length >= 3) {
            cleanParts[k] = val;
          }
        });
        adapter.reloadPenMap({ version: 3, parts: cleanParts });
      }
    }

    function pushTestFrame() {
      if (!adapter || typeof adapter.applyCallFrame !== "function") return;
      var active = Math.abs(testFrame.headYaw) > 0.02 || Math.abs(testFrame.headPitch) > 0.02 ||
        Math.abs(testFrame.headRoll) > 0.02 || testFrame.blink > 0.02 ||
        testFrame.lip.level > 0.02 || testFrame.emotion !== "relaxed" || testFrame.gesture === "wave";
      adapter.applyCallFrame(active ? Object.assign({}, testFrame) : null);
    }

    function applyViewportTransform() {
      var wrap = card.querySelector("#pen-viewport-inner");
      if (wrap) {
        wrap.style.transform = "translate(" + panX.toFixed(1) + "px," + panY.toFixed(1) + "px) scale(" + zoom.toFixed(3) + ")";
      }
      var zLbl = card.querySelector("#pen-zoom-badge");
      if (zLbl) zLbl.textContent = zoom.toFixed(1) + "×";
    }

    function setZoomCentered(nextZoom, pivotLocalX, pivotLocalY) {
      var clamped = clamp(nextZoom, 1.0, 5.0);
      if (clamped === 1.0) {
        zoom = 1.0; panX = 0; panY = 0;
        applyViewportTransform();
        return;
      }
      var cx = STAGE_W * 0.5, cy = STAGE_H * 0.5;
      var px = typeof pivotLocalX === "number" ? pivotLocalX : cx;
      var py = typeof pivotLocalY === "number" ? pivotLocalY : cy;
      var ratio = clamped / zoom;
      panX = (px - cx) - ((px - cx) - panX) * ratio;
      panY = (py - cy) - ((py - cy) - panY) * ratio;
      zoom = clamped;
      var maxPan = STAGE_W * (zoom - 1) * 0.65;
      panX = clamp(panX, -maxPan, maxPan);
      panY = clamp(panY, -maxPan, maxPan);
      applyViewportTransform();
    }

    function drawSinglePath(ctx, pathObj, color, isAct) {
      if (!pathObj || !Array.isArray(pathObj.points) || pathObj.points.length === 0) return;
      var pts = pathObj.points;
      var W = STAGE_W, H = STAGE_H;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = (isAct ? 1.8 : 1.1) / zoom;
      ctx.setLineDash(isAct ? [] : [4 / zoom, 3 / zoom]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x * W, pts[0].y * H);
      var segCount = pathObj.closed ? pts.length : pts.length - 1;
      for (var i = 0; i < segCount; i++) {
        var a = pts[i];
        var b = pts[(i + 1) % pts.length];
        var c1x = (typeof a.outX === "number" ? a.outX : a.x) * W;
        var c1y = (typeof a.outY === "number" ? a.outY : a.y) * H;
        var c2x = (typeof b.inX === "number" ? b.inX : b.x) * W;
        var c2y = (typeof b.inY === "number" ? b.inY : b.y) * H;
        ctx.bezierCurveTo(c1x, c1y, c2x, c2y, b.x * W, b.y * H);
      }
      if (pathObj.closed) {
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.globalAlpha = isAct ? 0.14 : 0.06;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.stroke();

      // 仅在当前激活路径绘制 PS 钢笔锚点与贝塞尔控制柄
      if (isAct) {
        var rAnchor = 3.6 / zoom;
        var rHandle = 2.6 / zoom;
        pts.forEach(function (p, idx) {
          var ax = p.x * W, ay = p.y * H;
          // 控制柄连线
          ctx.setLineDash([]);
          ctx.strokeStyle = "rgba(255,255,255,0.62)";
          ctx.lineWidth = 0.9 / zoom;
          if (typeof p.inX === "number" && (Math.abs(p.inX - p.x) > 0.002 || Math.abs(p.inY - p.y) > 0.002)) {
            ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(p.inX * W, p.inY * H); ctx.stroke();
            ctx.fillStyle = "#E0F2FE";
            ctx.beginPath(); ctx.arc(p.inX * W, p.inY * H, rHandle, 0, Math.PI * 2); ctx.fill();
          }
          if (typeof p.outX === "number" && (Math.abs(p.outX - p.x) > 0.002 || Math.abs(p.outY - p.y) > 0.002)) {
            ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(p.outX * W, p.outY * H); ctx.stroke();
            ctx.fillStyle = "#FEF08A";
            ctx.beginPath(); ctx.arc(p.outX * W, p.outY * H, rHandle, 0, Math.PI * 2); ctx.fill();
          }
          // 锚点方块（首点高亮绿圈提示可闭合）
          ctx.fillStyle = idx === 0 && !pathObj.closed && pts.length >= 3 ? "#34D399" : "#FFFFFF";
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.4 / zoom;
          ctx.fillRect(ax - rAnchor, ay - rAnchor, rAnchor * 2, rAnchor * 2);
          ctx.strokeRect(ax - rAnchor, ay - rAnchor, rAnchor * 2, rAnchor * 2);
        });

        // 瞳孔标记点
        if (pathObj.pupil) {
          ctx.fillStyle = "#38BDF8";
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.4 / zoom;
          ctx.beginPath();
          ctx.arc(pathObj.pupil.x * W, pathObj.pupil.y * H, 4.2 / zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function drawOverlay() {
      var ov = card.querySelector("#spine-pen-overlay");
      if (!ov) return;
      var ctx = ov.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, ov.width, ov.height);

      var curPart = PARTS[activePartIdx];
      PARTS.forEach(function (p) {
        var isActPart = p.key === curPart.key;
        if (p.key === "hair") {
          var arr = Array.isArray(draftPen.parts.hair) ? draftPen.parts.hair : [];
          arr.forEach(function (hp, hi) {
            drawSinglePath(ctx, hp, p.color, isActPart && hi === activeHairIdx);
          });
        } else {
          drawSinglePath(ctx, draftPen.parts[p.key], p.color, isActPart);
        }
      });
    }

    function cleanupAndClose() {
      if (closed) return;
      closed = true;
      global.removeEventListener("keydown", onKeyDown);
      global.removeEventListener("keyup", onKeyUp);
      if (adapter) {
        try { adapter.destroy && adapter.destroy(); } catch (_) { }
        adapter = null;
      }
      if (mask && mask.parentNode) mask.parentNode.removeChild(mask);
      if (pauseAcquired) {
        pauseAcquired = false;
        try { engine && engine.setExternalPause && engine.setExternalPause(false); } catch (_) { }
      }
    }

    function onKeyDown(ev) {
      if (ev.code === "Space") spaceHeld = true;
      if (ev.key === "Escape") cleanupAndClose();
    }
    function onKeyUp(ev) {
      if (ev.code === "Space") spaceHeld = false;
    }
    global.addEventListener("keydown", onKeyDown);
    global.addEventListener("keyup", onKeyUp);

    card.innerHTML =
      '<div style="padding:10px 13px;border-bottom:1px solid rgba(255,255,255,0.09);display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
      '<div>' +
      '<div style="font-size:13.5px;font-weight:700;color:#FEF3C7;">Spine PS 钢笔精修 × 九轴工坊</div>' +
      '<div style="font-size:10px;color:#94A3B8;margin-top:1px;">点击落点 / 拖拽拉曲线手柄 / 滚轮放大 1×~5× 精修</div>' +
      '</div>' +
      '<div style="display:flex;gap:5px;align-items:center;">' +
      '<button type="button" id="btn-pen-freeze" style="border:1px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.12);color:#BAE6FD;border-radius:999px;padding:3px 9px;font-size:10.5px;cursor:pointer;">冻结姿势</button>' +
      '<button type="button" id="btn-mapper-close" style="border:none;background:rgba(255,255,255,0.1);color:#E2E8F0;border-radius:999px;padding:4px 10px;font-size:11px;cursor:pointer;">关闭</button>' +
      '</div>' +
      '</div>' +
      '<div id="mapper-parts-bar" style="display:flex;gap:5px;overflow-x:auto;padding:7px 11px;border-bottom:1px solid rgba(255,255,255,0.07);background:rgba(255,255,255,0.02);"></div>' +
      '<div id="pen-viewport-outer" style="position:relative;height:292px;background:radial-gradient(circle at 50% 45%,#1E293B 0%,#090E1A 100%);display:flex;align-items:center;justify-content:center;overflow:hidden;user-select:none;touch-action:none;">' +
      '<div id="pen-viewport-inner" style="position:relative;width:' + STAGE_W + 'px;height:' + STAGE_H + 'px;transform-origin:50% 50%;will-change:transform;">' +
      '<div id="spine-mapper-stage" style="width:' + STAGE_W + 'px;height:' + STAGE_H + 'px;position:relative;"></div>' +
      '<canvas id="spine-pen-overlay" width="' + STAGE_W + '" height="' + STAGE_H + '" style="position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;z-index:5;"></canvas>' +
      '</div>' +
      '<div style="position:absolute;top:7px;right:8px;display:flex;gap:4px;z-index:8;">' +
      '<button type="button" id="btn-tool-pen" style="border-radius:7px;padding:3px 7px;font-size:10px;cursor:pointer;border:1px solid #F59E0B;background:rgba(245,158,11,0.28);color:#FEF3C7;">钢笔</button>' +
      '<button type="button" id="btn-tool-pan" style="border-radius:7px;padding:3px 7px;font-size:10px;cursor:pointer;border:1px solid rgba(255,255,255,0.2);background:rgba(15,23,42,0.75);color:#CBD5E1;">抓手</button>' +
      '<button type="button" id="btn-zoom-face" style="border-radius:7px;padding:3px 7px;font-size:10px;cursor:pointer;border:1px solid rgba(56,189,248,0.4);background:rgba(15,23,42,0.75);color:#BAE6FD;">聚焦面部</button>' +
      '<button type="button" id="btn-zoom-reset" style="border-radius:7px;padding:3px 7px;font-size:10px;cursor:pointer;border:1px solid rgba(255,255,255,0.2);background:rgba(15,23,42,0.75);color:#E2E8F0;"><span id="pen-zoom-badge">1.0×</span></button>' +
      '</div>' +
      '<div id="mapper-stage-hint" style="position:absolute;bottom:6px;left:10px;right:10px;text-align:center;font-size:10px;color:#FEF3C7;background:rgba(15,23,42,0.8);padding:3px 8px;border-radius:999px;pointer-events:none;z-index:8;"></div>' +
      '</div>' +
      '<div id="pen-subbar" style="padding:6px 11px;border-top:1px solid rgba(255,255,255,0.07);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;font-size:10.5px;color:#CBD5E1;"></div>' +
      '<div style="padding:8px 12px 11px;border-top:1px solid rgba(255,255,255,0.09);background:rgba(0,0,0,0.32);display:flex;flex-direction:column;gap:6px;">' +
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;font-size:10.5px;color:#E2E8F0;">' +
      '<label style="display:flex;align-items:center;gap:4px;">转头<input id="sl-yaw" type="range" min="-1" max="1" step="0.05" value="0" style="width:100%;"></label>' +
      '<label style="display:flex;align-items:center;gap:4px;">抬头<input id="sl-pitch" type="range" min="-1" max="1" step="0.05" value="0" style="width:100%;"></label>' +
      '<label style="display:flex;align-items:center;gap:4px;">歪头<input id="sl-roll" type="range" min="-1" max="1" step="0.05" value="0" style="width:100%;"></label>' +
      '<label style="display:flex;align-items:center;gap:4px;">眨眼<input id="sl-blink" type="range" min="0" max="1" step="0.05" value="0" style="width:100%;"></label>' +
      '<label style="display:flex;align-items:center;gap:4px;">张嘴<input id="sl-mouth" type="range" min="0" max="1" step="0.05" value="0" style="width:100%;"></label>' +
      '<select id="sl-emo" style="background:#1E293B;color:#FEF3C7;border:1px solid rgba(255,255,255,0.18);border-radius:6px;padding:2px 4px;font-size:10px;">' +
      '<option value="relaxed">情绪:自然</option>' +
      '<option value="happy">情绪:微笑</option>' +
      '<option value="surprised">情绪:惊讶</option>' +
      '<option value="sad">情绪:委屈</option>' +
      '</select>' +
      '</div>' +
      '<div style="display:flex;gap:6px;margin-top:2px;">' +
      '<button type="button" id="btn-pen-export" style="border:1px solid rgba(148,163,184,0.35);background:rgba(255,255,255,0.05);color:#CBD5E1;border-radius:9px;padding:6px 9px;font-size:10.5px;cursor:pointer;">导出JSON</button>' +
      '<button type="button" id="btn-pen-import" style="border:1px solid rgba(148,163,184,0.35);background:rgba(255,255,255,0.05);color:#CBD5E1;border-radius:9px;padding:6px 9px;font-size:10.5px;cursor:pointer;">导入</button>' +
      '<button type="button" id="btn-mapper-save" style="flex:1;border:none;background:linear-gradient(135deg,#0D9488,#2563EB);color:#FFF;border-radius:9px;padding:7px;font-size:12px;font-weight:700;cursor:pointer;">保存精修标注</button>' +
      '</div>' +
      '</div>';

    card.querySelector("#btn-mapper-close").onclick = cleanupAndClose;

    // 冻结姿势开关
    card.querySelector("#btn-pen-freeze").onclick = function () {
      freezePose = !freezePose;
      if (adapter && typeof adapter.setFreezePose === "function") adapter.setFreezePose(freezePose);
      var b = card.querySelector("#btn-pen-freeze");
      b.textContent = freezePose ? "已冻结(点击解冻)" : "冻结姿势";
      b.style.background = freezePose ? "rgba(245,158,11,0.28)" : "rgba(56,189,248,0.12)";
      b.style.color = freezePose ? "#FEF3C7" : "#BAE6FD";
    };

    function updateToolButtons() {
      var bp = card.querySelector("#btn-tool-pen");
      var bh = card.querySelector("#btn-tool-pan");
      bp.style.borderColor = toolMode === "pen" ? "#F59E0B" : "rgba(255,255,255,0.2)";
      bp.style.background = toolMode === "pen" ? "rgba(245,158,11,0.28)" : "rgba(15,23,42,0.75)";
      bh.style.borderColor = toolMode === "pan" ? "#F59E0B" : "rgba(255,255,255,0.2)";
      bh.style.background = toolMode === "pan" ? "rgba(245,158,11,0.28)" : "rgba(15,23,42,0.75)";
      var ov = card.querySelector("#spine-pen-overlay");
      if (ov) ov.style.cursor = toolMode === "pan" ? "grab" : "crosshair";
    }
    card.querySelector("#btn-tool-pen").onclick = function () { toolMode = "pen"; updateToolButtons(); };
    card.querySelector("#btn-tool-pan").onclick = function () { toolMode = "pan"; updateToolButtons(); };
    card.querySelector("#btn-zoom-face").onclick = function () {
      zoom = 2.6; panX = 0; panY = STAGE_H * 0.42;
      applyViewportTransform();
      drawOverlay();
    };
    card.querySelector("#btn-zoom-reset").onclick = function () {
      zoom = 1.0; panX = 0; panY = 0;
      applyViewportTransform();
      drawOverlay();
    };

    // 九轴滑块监听
    card.querySelector("#sl-yaw").oninput = function (e) { testFrame.headYaw = parseFloat(e.target.value) || 0; pushTestFrame(); };
    card.querySelector("#sl-pitch").oninput = function (e) { testFrame.headPitch = parseFloat(e.target.value) || 0; pushTestFrame(); };
    card.querySelector("#sl-roll").oninput = function (e) { testFrame.headRoll = parseFloat(e.target.value) || 0; pushTestFrame(); };
    card.querySelector("#sl-blink").oninput = function (e) { testFrame.blink = parseFloat(e.target.value) || 0; pushTestFrame(); };
    card.querySelector("#sl-mouth").oninput = function (e) {
      var v = parseFloat(e.target.value) || 0;
      testFrame.speaking = v > 0.05;
      testFrame.lip = { active: v > 0.05, level: v, aa: v };
      pushTestFrame();
    };
    card.querySelector("#sl-emo").onchange = function (e) { testFrame.emotion = e.target.value || "relaxed"; pushTestFrame(); };

    // 导出 / 导入 JSON
    card.querySelector("#btn-pen-export").onclick = function () {
      var json = JSON.stringify(draftPen, null, 2);
      if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
        global.navigator.clipboard.writeText(json).then(function () {
          global.alert("已复制精修标注 JSON 到剪贴板，可随时备份或导入。");
        }, function () {
          global.prompt("请复制以下标注 JSON：", json);
        });
      } else {
        global.prompt("请复制以下标注 JSON：", json);
      }
    };
    card.querySelector("#btn-pen-import").onclick = function () {
      var raw = global.prompt("请粘贴之前导出的精修标注 JSON：");
      if (!raw) return;
      try {
        var parsed = JSON.parse(raw);
        if (!parsed || !parsed.parts) throw new Error("格式缺少 parts 字段");
        draftPen = parsed;
        syncPenToPreview();
        renderUI();
      } catch (e) {
        global.alert("导入失败：" + ((e && e.message) || e));
      }
    };

    function renderUI() {
      var part = PARTS[activePartIdx];
      var bar = card.querySelector("#mapper-parts-bar");
      bar.innerHTML = PARTS.map(function (p, i) {
        var isAct = i === activePartIdx;
        var ok = hasClosedPath(p.key);
        return '<button type="button" data-pidx="' + i + '" style="flex-shrink:0;border-radius:999px;padding:3px 9px;font-size:11px;cursor:pointer;' +
          'border:1px solid ' + (isAct ? p.color : (ok ? 'rgba(52,211,153,0.45)' : 'rgba(255,255,255,0.16)')) + ';' +
          'background:' + (isAct ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.04)') + ';' +
          'color:' + (isAct ? '#FFF' : (ok ? '#6EE7B7' : '#CBD5E1')) + ';">' +
          p.label + (ok ? ' ✓' : '') + '</button>';
      }).join("");
      bar.querySelectorAll("button").forEach(function (btn) {
        btn.onclick = function () {
          activePartIdx = Number(btn.dataset.pidx) || 0;
          if (toolMode === "pupil") toolMode = "pen";
          updateToolButtons();
          renderUI();
        };
      });

      var hintEl = card.querySelector("#mapper-stage-hint");
      if (hintEl) hintEl.textContent = toolMode === "pupil" ? "在眼眶内部轻点一下设置瞳孔中心" : part.hint;

      var pathObj = getActivePathObj(false);
      var ptCount = pathObj ? pathObj.points.length : 0;
      var sub = card.querySelector("#pen-subbar");
      var hairBtns = part.multi
        ? '<span style="display:inline-flex;gap:3px;">' +
        [0, 1, 2].map(function (hi) {
          return '<button type="button" class="hair-slot-btn" data-hi="' + hi + '" style="border-radius:6px;padding:2px 6px;font-size:10px;cursor:pointer;border:1px solid ' + (hi === activeHairIdx ? '#A78BFA' : 'rgba(255,255,255,0.18)') + ';background:' + (hi === activeHairIdx ? 'rgba(167,139,250,0.25)' : 'transparent') + ';color:#E2E8F0;">发束' + (hi + 1) + '</button>';
        }).join("") +
        '</span>'
        : '';

      sub.innerHTML =
        '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">' +
        hairBtns +
        '<button type="button" id="btn-pen-close" ' + (ptCount >= 3 && (!pathObj || !pathObj.closed) ? '' : 'disabled style="opacity:0.45;"') + ' style="border:1px solid rgba(52,211,153,0.5);background:rgba(16,185,129,0.2);color:#A7F3D0;border-radius:7px;padding:2px 8px;font-size:10.5px;cursor:pointer;">闭合(' + ptCount + '点)</button>' +
        '<button type="button" id="btn-pen-undo" style="border:1px solid rgba(255,255,255,0.18);background:transparent;color:#CBD5E1;border-radius:7px;padding:2px 7px;font-size:10.5px;cursor:pointer;">撤销</button>' +
        '<button type="button" id="btn-pen-clear" style="border:1px solid rgba(248,113,113,0.35);background:transparent;color:#FCA5A5;border-radius:7px;padding:2px 7px;font-size:10.5px;cursor:pointer;">重画</button>' +
        (part.hasPupil ? '<button type="button" id="btn-pen-pupil" style="border:1px solid ' + (toolMode === "pupil" ? "#38BDF8" : "rgba(56,189,248,0.4)") + ';background:' + (toolMode === "pupil" ? "rgba(56,189,248,0.28)" : "transparent") + ';color:#BAE6FD;border-radius:7px;padding:2px 7px;font-size:10.5px;cursor:pointer;">点瞳孔</button>' : '') +
        '</div>' +
        '<label style="display:inline-flex;align-items:center;gap:4px;font-size:10px;">羽化<input id="sl-feather" type="range" min="0" max="12" step="0.5" value="' + (pathObj ? (pathObj.feather || 0) : part.defFeather) + '" style="width:54px;"></label>';

      sub.querySelectorAll(".hair-slot-btn").forEach(function (b) {
        b.onclick = function () { activeHairIdx = Number(b.dataset.hi) || 0; renderUI(); };
      });
      sub.querySelector("#btn-pen-close").onclick = function () {
        var p = getActivePathObj(false);
        if (p && p.points.length >= 3) {
          p.closed = true;
          syncPenToPreview();
          renderUI();
        }
      };
      sub.querySelector("#btn-pen-undo").onclick = function () {
        var p = getActivePathObj(false);
        if (p && p.points.length > 0) {
          p.points.pop();
          if (p.points.length < 3) p.closed = false;
          syncPenToPreview();
          renderUI();
        }
      };
      sub.querySelector("#btn-pen-clear").onclick = function () {
        if (part.multi) {
          if (Array.isArray(draftPen.parts.hair)) draftPen.parts.hair[activeHairIdx] = createEmptyPath(part.defFeather);
        } else {
          delete draftPen.parts[part.key];
        }
        syncPenToPreview();
        renderUI();
      };
      var pBtn = sub.querySelector("#btn-pen-pupil");
      if (pBtn) {
        pBtn.onclick = function () {
          toolMode = toolMode === "pupil" ? "pen" : "pupil";
          updateToolButtons();
          renderUI();
        };
      }
      var fSl = sub.querySelector("#sl-feather");
      if (fSl) {
        fSl.oninput = function (e) {
          var p = getActivePathObj(true);
          p.feather = parseFloat(e.target.value) || 0;
          syncPenToPreview();
        };
      }
      drawOverlay();
    }

    // 视口滚轮缩放
    var outerVp = card.querySelector("#pen-viewport-outer");
    outerVp.onwheel = function (ev) {
      ev.preventDefault();
      var rect = outerVp.getBoundingClientRect();
      var lx = ev.clientX - rect.left - (rect.width - STAGE_W) * 0.5;
      var ly = ev.clientY - rect.top - (rect.height - STAGE_H) * 0.5;
      var factor = ev.deltaY < 0 ? 1.18 : 0.85;
      setZoomCentered(zoom * factor, lx, ly);
      drawOverlay();
    };
    outerVp.oncontextmenu = function (ev) { ev.preventDefault(); };

    // 钢笔锚点命中与拖拽交互
    var ovEl = card.querySelector("#spine-pen-overlay");
    function getNormFromEvent(ev) {
      var rect = outerVp.getBoundingClientRect();
      var lx = ev.clientX - rect.left - (rect.width - STAGE_W) * 0.5;
      var ly = ev.clientY - rect.top - (rect.height - STAGE_H) * 0.5;
      return viewportToNorm(lx, ly, STAGE_W, STAGE_H, zoom, panX, panY);
    }

    function hitTestPath(pathObj, normPt) {
      if (!pathObj || !Array.isArray(pathObj.points)) return null;
      var thresh = 11 / (STAGE_W * zoom);
      for (var i = 0; i < pathObj.points.length; i++) {
        var p = pathObj.points[i];
        if (Math.hypot(normPt.x - p.x, normPt.y - p.y) <= thresh) return { type: "anchor", idx: i };
        if (typeof p.outX === "number" && Math.hypot(normPt.x - p.outX, normPt.y - p.outY) <= thresh) return { type: "out", idx: i };
        if (typeof p.inX === "number" && Math.hypot(normPt.x - p.inX, normPt.y - p.inY) <= thresh) return { type: "in", idx: i };
      }
      return null;
    }

    outerVp.onpointerdown = function (ev) {
      if (ev.target && ev.target.tagName === "BUTTON") return;
      ev.preventDefault();
      if (outerVp.setPointerCapture) try { outerVp.setPointerCapture(ev.pointerId); } catch (_) { }

      // 右键 / 抓手工具 / 按住空格 -> 平移画布
      if (toolMode === "pan" || spaceHeld || ev.button === 2) {
        dragOp = { mode: "pan", startX: ev.clientX, startY: ev.clientY, origPanX: panX, origPanY: panY };
        return;
      }

      var npt = getNormFromEvent(ev);
      var pathObj = getActivePathObj(true);

      // 点选瞳孔模式
      if (toolMode === "pupil") {
        pathObj.pupil = { x: Number(npt.x.toFixed(4)), y: Number(npt.y.toFixed(4)) };
        toolMode = "pen";
        updateToolButtons();
        syncPenToPreview();
        renderUI();
        return;
      }

      // 1) 检查是否命中已有锚点或手柄
      var hit = hitTestPath(pathObj, npt);
      if (hit) {
        // 未闭合且 >=3 点时点击首锚点 -> 自动吸附闭合！
        if (!pathObj.closed && hit.type === "anchor" && hit.idx === 0 && pathObj.points.length >= 3) {
          pathObj.closed = true;
          syncPenToPreview();
          renderUI();
          return;
        }
        dragOp = { mode: "edit", hit: hit, pathObj: pathObj };
        return;
      }

      // 2) 未闭合时新增钢笔锚点（按住拖动即拉出对称贝塞尔曲线手柄）
      if (!pathObj.closed) {
        var newPt = {
          x: Number(npt.x.toFixed(4)),
          y: Number(npt.y.toFixed(4)),
          inX: Number(npt.x.toFixed(4)),
          inY: Number(npt.y.toFixed(4)),
          outX: Number(npt.x.toFixed(4)),
          outY: Number(npt.y.toFixed(4))
        };
        pathObj.points.push(newPt);
        dragOp = { mode: "pullHandle", pt: newPt, pathObj: pathObj };
        renderUI();
      }
    };

    outerVp.onpointermove = function (ev) {
      if (!dragOp) return;
      if (dragOp.mode === "pan") {
        panX = dragOp.origPanX + (ev.clientX - dragOp.startX);
        panY = dragOp.origPanY + (ev.clientY - dragOp.startY);
        applyViewportTransform();
        return;
      }
      var npt = getNormFromEvent(ev);
      if (dragOp.mode === "pullHandle") {
        var p = dragOp.pt;
        var dx = npt.x - p.x;
        var dy = npt.y - p.y;
        p.outX = Number((p.x + dx).toFixed(4));
        p.outY = Number((p.y + dy).toFixed(4));
        p.inX = Number((p.x - dx).toFixed(4));
        p.inY = Number((p.y - dy).toFixed(4));
        drawOverlay();
      } else if (dragOp.mode === "edit") {
        var ep = dragOp.pathObj.points[dragOp.hit.idx];
        if (!ep) return;
        if (dragOp.hit.type === "anchor") {
          var mx = npt.x - ep.x, my = npt.y - ep.y;
          ep.x = Number(npt.x.toFixed(4));
          ep.y = Number(npt.y.toFixed(4));
          if (typeof ep.inX === "number") { ep.inX = Number((ep.inX + mx).toFixed(4)); ep.inY = Number((ep.inY + my).toFixed(4)); }
          if (typeof ep.outX === "number") { ep.outX = Number((ep.outX + mx).toFixed(4)); ep.outY = Number((ep.outY + my).toFixed(4)); }
        } else if (dragOp.hit.type === "out") {
          ep.outX = Number(npt.x.toFixed(4));
          ep.outY = Number(npt.y.toFixed(4));
        } else if (dragOp.hit.type === "in") {
          ep.inX = Number(npt.x.toFixed(4));
          ep.inY = Number(npt.y.toFixed(4));
        }
        drawOverlay();
      }
    };

    outerVp.onpointerup = function () {
      if (!dragOp) return;
      var wasEdit = dragOp.mode === "edit" || dragOp.mode === "pullHandle";
      dragOp = null;
      if (wasEdit) syncPenToPreview();
    };

    card.querySelector("#btn-mapper-save").onclick = async function () {
      if (!store || typeof store.savePet !== "function") {
        cleanupAndClose();
        return;
      }
      try {
        var latest = (typeof store.getPetById === "function" ? await store.getPetById(petRecord.id) : null) || petRecord;
        var nextMeta = Object.assign({}, latest.meta || {}, {
          spinePenMap: Object.assign({}, draftPen, {
            version: 3,
            refAspect: STAGE_W / STAGE_H,
            imgAspect: (function () {
              var stEl = overlay.querySelector("#spine-mapper-stage");
              var im = stEl ? stEl.querySelector("img") : null;
              return im && im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 0;
            })(),
            updatedAt: Date.now()
          }),
          spineRigMap: Object.assign({}, (latest.meta && latest.meta.spineRigMap) || {}, { version: 3, autoGuessed: false, updatedAt: Date.now() })
        });
        var updated = Object.assign({}, latest, { meta: nextMeta });
        await store.savePet(updated);
        if (typeof onSaved === "function") onSaved(updated);
        cleanupAndClose();
      } catch (err) {
        global.alert("保存精修标注失败：" + ((err && err.message) || err));
      }
    };

    renderUI();
    updateToolButtons();

    (async function bootPreview() {
      try {
        if (!engine || typeof engine.getAdapterFactory !== "function") throw new Error("桌宠引擎未就绪");
        var factory = engine.getAdapterFactory(petRecord.type);
        if (!factory) throw new Error("对应桌宠适配器未加载：" + petRecord.type);
        adapter = factory();
        var stage = card.querySelector("#spine-mapper-stage");
        await adapter.mount(stage, petRecord, {
          width: STAGE_W,
          height: STAGE_H,
          videoCallMode: true,
          preserveDrawingBuffer: true
        });
        if (closed) {
          adapter.destroy && adapter.destroy();
          return;
        }
        syncPenToPreview();
        renderUI();
      } catch (err) {
        var hintEl = card.querySelector("#mapper-stage-hint");
        if (hintEl) hintEl.textContent = "预览加载失败：" + ((err && err.message) || err);
      }
    })();
  }

  global.SpineRigMapper = {
    version: "3.0.0",
    PARTS: PARTS,
    viewportToNorm: viewportToNorm,
    open: open
  };
})(typeof window !== "undefined" ? window : globalThis);
