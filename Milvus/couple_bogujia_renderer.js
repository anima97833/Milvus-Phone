/**
 * Milvus/couple_bogujia_renderer.js
 * 情侣空间 · 东汉博古展示架 · 1:1 2.5D 建筑移轴纯矢量 SVG 渲染器与手绘图标库（Phase 2）
 *
 * 严格 1:1 复刻 架子.html 世界坐标系（X ∈ [-4.64, +4.64], Y ∈ [0, 16.88]）
 * 四层渲染管线：底层落地投影 -> 背柱与暖金射灯光池层板顶面 -> 9 大展品陈列层 -> 前框、6 处雀替、鎏金铜包角与 3 组可拉出回纹抽屉
 * 全程零 Emoji，所有图标均为简约矢量手绘 SVG。
 */
(function (global) {
  "use strict";

  var React = global.React;
  var h = React ? React.createElement : null;

  // ==================== 1. 坐标系映射与移轴投影常数 ====================
  // viewBox: 0 0 960 1740
  var SX_ORIGIN = 480;
  var SX_SCALE = 96;
  var SY_ORIGIN = 1710;
  var SY_SCALE = 98;

  // 建筑移轴背平面偏移向量（对应 架子.html 左上方消失点 (-11.2, 16.35, 38.0)）
  var BACK_DX = -22;
  var BACK_DY = -16;

  function sx(x) {
    return +(SX_ORIGIN + x * SX_SCALE).toFixed(2);
  }
  function sy(y) {
    return +(SY_ORIGIN - y * SY_SCALE).toFixed(2);
  }
  function sw(w) {
    return +(w * SX_SCALE).toFixed(2);
  }
  function sh(hh) {
    return +(hh * SY_SCALE).toFixed(2);
  }

  // ==================== 2. 简约矢量手绘 SVG 图标库（零 Emoji） ====================

  function createIcon(paths, size, color, strokeWidth) {
    if (!h) return null;
    var s = size || 18;
    var c = color || "currentColor";
    var swVal = strokeWidth || 1.6;
    return h(
      "svg",
      {
        width: s,
        height: s,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: c,
        strokeWidth: swVal,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "inline-block", flexShrink: 0, verticalAlign: "middle" }
      },
      paths
    );
  }

  var CoupleBogujiaIcons = {
    // 情侣空间入口卡片专用：简约手绘博古架图标
    BogujiaTileIcon: function (props) {
      var s = (props && props.size) || 22;
      var c = (props && props.color) || "#7A4B33";
      return createIcon([
        h("rect", { key: "f", x: "4", y: "3", width: "16", height: "18", rx: "1.2" }),
        h("line", { key: "t1", x1: "4", y1: "6", x2: "20", y2: "6" }),
        h("line", { key: "m1", x1: "4", y1: "12.5", x2: "20", y2: "12.5" }),
        h("line", { key: "v1", x1: "13.5", y1: "6", x2: "13.5", y2: "12.5" }),
        h("line", { key: "v2", x1: "9.5", y1: "12.5", x2: "9.5", y2: "21" }),
        h("line", { key: "s1", x1: "9.5", y1: "16.8", x2: "15.5", y2: "16.8" }),
        h("path", { key: "v3", d: "M7.8 11.4 C7.8 9.6 9.8 9.6 9.8 11.4", strokeWidth: "1.4" }),
        h("circle", { key: "d1", cx: "16.8", cy: "18.8", r: "0.7", fill: c })
      ], s, c, 1.55);
    },
    BackIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M15 5 L8 12 L15 19" })
      ], (props && props.size) || 18, props && props.color, 1.8);
    },
    AutoArrangeIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M12 3 L13.8 8.2 L19 10 L13.8 11.8 L12 17 L10.2 11.8 L5 10 L10.2 8.2 Z" }),
        h("path", { key: "p2", d: "M18.5 16 L19.3 18.2 L21.5 19 L19.3 19.8 L18.5 22 L17.7 19.8 L15.5 19 L17.7 18.2 Z" })
      ], (props && props.size) || 16, props && props.color, 1.5);
    },
    PaletteIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M4 6 H20 M4 12 H20 M4 18 H20" }),
        h("circle", { key: "c1", cx: "9", cy: "6", r: "2", fill: "currentColor" }),
        h("circle", { key: "c2", cx: "15", cy: "12", r: "2", fill: "currentColor" }),
        h("circle", { key: "c3", cx: "11", cy: "18", r: "2", fill: "currentColor" })
      ], (props && props.size) || 16, props && props.color, 1.5);
    },
    DrawerArchiveIcon: function (props) {
      return createIcon([
        h("rect", { key: "r1", x: "3.5", y: "4.5", width: "17", height: "15", rx: "1.8" }),
        h("line", { key: "l1", x1: "3.5", y1: "12", x2: "20.5", y2: "12" }),
        h("path", { key: "p1", d: "M9.5 8.2 H14.5 M9.5 15.8 H14.5" })
      ], (props && props.size) || 16, props && props.color, 1.55);
    },
    PlusIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M12 5 V19 M5 12 H19" })
      ], (props && props.size) || 16, props && props.color, 1.7);
    },
    CloseIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M6 6 L18 18 M18 6 L6 18" })
      ], (props && props.size) || 16, props && props.color, 1.7);
    },
    SwapIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M7 7 H18 L15 4" }),
        h("path", { key: "p2", d: "M17 17 H6 L9 20" })
      ], (props && props.size) || 15, props && props.color, 1.6);
    },
    RemoveIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M4 7 H20" }),
        h("path", { key: "p2", d: "M9 7 V4.8 H15 V7" }),
        h("path", { key: "p3", d: "M6.5 7 L7.5 19.5 H16.5 L17.5 7" })
      ], (props && props.size) || 15, props && props.color, 1.55);
    },
    FrameIcon: function (props) {
      return createIcon([
        h("rect", { key: "r1", x: "4", y: "4", width: "16", height: "16", rx: "2" }),
        h("rect", { key: "r2", x: "7.5", y: "7.5", width: "9", height: "9", rx: "1" })
      ], (props && props.size) || 15, props && props.color, 1.5);
    },
    ChevronLeftIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M14.5 6 L8.5 12 L14.5 18" })
      ], (props && props.size) || 15, props && props.color, 1.7);
    },
    ChevronRightIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M9.5 6 L15.5 12 L9.5 18" })
      ], (props && props.size) || 15, props && props.color, 1.7);
    },
    ZoomInIcon: function (props) {
      return createIcon([
        h("circle", { key: "c1", cx: "11", cy: "11", r: "6.5" }),
        h("path", { key: "p1", d: "M16 16 L20.5 20.5" }),
        h("path", { key: "p2", d: "M11 8.2 V13.8 M8.2 11 H13.8" })
      ], (props && props.size) || 15, props && props.color, 1.6);
    },
    ZoomOutIcon: function (props) {
      return createIcon([
        h("circle", { key: "c1", cx: "11", cy: "11", r: "6.5" }),
        h("path", { key: "p1", d: "M16 16 L20.5 20.5" }),
        h("path", { key: "p2", d: "M8.2 11 H13.8" })
      ], (props && props.size) || 15, props && props.color, 1.6);
    },
    ResetViewIcon: function (props) {
      return createIcon([
        h("path", { key: "p1", d: "M4.5 9 V5 H8.5 M19.5 9 V5 H15.5 M4.5 15 V19 H8.5 M19.5 15 V19 H15.5" })
      ], (props && props.size) || 14, props && props.color, 1.6);
    },
    WorkshopIcon: function (props) {
      var key = (props && props.workshop) || "other";
      var s = (props && props.size) || 15;
      var c = (props && props.color) || "currentColor";
      if (key === "porcelain") {
        // 简约梅瓶线稿
        return createIcon([
          h("path", { key: "p1", d: "M9.5 4 H14.5 M10.5 4 V6.2 C7.8 7.6 7.4 11.4 8.4 15.2 L9.5 20 H14.5 L15.6 15.2 C16.6 11.4 16.2 7.6 13.5 6.2 V4" })
        ], s, c, 1.5);
      }
      if (key === "sachet") {
        // 简约香囊线稿
        return createIcon([
          h("path", { key: "p1", d: "M12 3 V6.5 M9.5 6.5 H14.5" }),
          h("path", { key: "p2", d: "M9.5 6.5 C6.5 9.2 6.5 15.2 9.5 17.6 H14.5 C17.5 15.2 17.5 9.2 14.5 6.5" }),
          h("path", { key: "p3", d: "M10.5 17.6 V21 M12 17.6 V21.5 M13.5 17.6 V21" })
        ], s, c, 1.5);
      }
      if (key === "cake") {
        // 简约糕点线稿
        return createIcon([
          h("path", { key: "p1", d: "M5 13 H19 V19 H5 Z" }),
          h("path", { key: "p2", d: "M6.5 13 C6.5 10.2 9 9.5 12 9.5 C15 9.5 17.5 10.2 17.5 13" }),
          h("path", { key: "p3", d: "M12 9.5 V6.8 M12 5.2 C12.8 4.4 13.5 5.4 12 6.4" })
        ], s, c, 1.5);
      }
      if (key === "han_ice" || key === "drink") {
        // 简约冰饮/茶盏线稿
        return createIcon([
          h("path", { key: "p1", d: "M6.5 9.5 H17.5 L15.8 18.5 C15.6 19.4 14.8 20 13.8 20 H10.2 C9.2 20 8.4 19.4 8.2 18.5 Z" }),
          h("path", { key: "p2", d: "M8.5 9.5 C9.2 6.8 14.8 6.8 15.5 9.5" }),
          h("line", { key: "l1", x1: "14.5", y1: "4.5", x2: "13", y2: "9.5" })
        ], s, c, 1.5);
      }
      if (key === "doll") {
        // 简约棉花娃娃线稿
        return createIcon([
          h("circle", { key: "c1", cx: "12", cy: "8.5", r: "4" }),
          h("path", { key: "p1", d: "M7.5 19.5 C7.5 15.2 9.2 13.2 12 13.2 C14.8 13.2 16.5 15.2 16.5 19.5" }),
          h("circle", { key: "e1", cx: "10.6", cy: "8.3", r: "0.5", fill: c }),
          h("circle", { key: "e2", cx: "13.4", cy: "8.3", r: "0.5", fill: c })
        ], s, c, 1.5);
      }
      return createIcon([
        h("path", { key: "p1", d: "M12 4 L19 12 L12 20 L5 12 Z" }),
        h("circle", { key: "c1", cx: "12", cy: "12", r: "2" })
      ], s, c, 1.5);
    }
  };

  // ==================== 3. 几何构件 SVG 绘制辅助 ====================

  // 绘制前/背双柱中的背柱（Layer 1）
  function renderBackPillar(key, xBack, yBottom, yTop, thickness, wood) {
    var w = sw(thickness * 0.92);
    var x = sx(xBack) - w / 2 + BACK_DX;
    var y = sy(yTop) + BACK_DY;
    var hh = sy(yBottom) - sy(yTop);
    return h("g", { key: key }, [
      h("rect", {
        key: "base",
        x: x,
        y: y,
        width: w,
        height: hh,
        fill: "url(#bgj-back-wood-" + wood.id + ")"
      }),
      h("rect", {
        key: "grain",
        x: x,
        y: y,
        width: w,
        height: hh,
        fill: "url(#bgj-wood-grain-v)",
        opacity: 0.25
      }),
      h("line", {
        key: "rim",
        x1: x + 1.5,
        y1: y,
        x2: x + 1.5,
        y2: y + hh,
        stroke: "#ffe6bd",
        strokeWidth: 1.4,
        opacity: 0.55
      })
    ]);
  }

  // 绘制前立柱（Layer 3）
  function renderFrontPillar(key, xFront, yBottom, yTop, thickness, wood) {
    var w = sw(thickness);
    var x = sx(xFront) - w / 2;
    var y = sy(yTop);
    var hh = sy(yBottom) - sy(yTop);
    return h("g", { key: key }, [
      h("rect", {
        key: "body",
        x: x,
        y: y,
        width: w,
        height: hh,
        fill: "url(#bgj-front-wood-" + wood.id + ")"
      }),
      h("rect", {
        key: "grain",
        x: x,
        y: y,
        width: w,
        height: hh,
        fill: "url(#bgj-wood-grain-v)",
        opacity: 0.35
      }),
      // 左侧受暖光微亮边线
      h("line", {
        key: "hl",
        x1: x + 1.5,
        y1: y,
        x2: x + 1.5,
        y2: y + hh,
        stroke: wood.frontHighlight,
        strokeWidth: 1.5,
        opacity: 0.72
      }),
      // 右侧深沉暗边
      h("line", {
        key: "sh",
        x1: x + w - 1,
        y1: y,
        x2: x + w - 1,
        y2: y + hh,
        stroke: wood.frontDark,
        strokeWidth: 2,
        opacity: 0.85
      })
    ]);
  }

  // 绘制层板透视顶面与暖金射灯光池（Layer 1）
  function renderShelfTopSurface(key, xLeft, xRight, yLevel, thickness, spotIntensity, wood) {
    var x1 = sx(xLeft);
    var x2 = sx(xRight);
    var yFrontTop = sy(yLevel + thickness / 2);
    var bx1 = x1 + BACK_DX;
    var bx2 = x2 + BACK_DX;
    var byBackTop = yFrontTop + BACK_DY;
    var polyPts = [
      x1 + "," + yFrontTop,
      x2 + "," + yFrontTop,
      bx2 + "," + byBackTop,
      bx1 + "," + byBackTop
    ].join(" ");

    var boardWidthWorld = xRight - xLeft;
    var spotPositions = boardWidthWorld > 4.2 ? [0.27, 0.73] : [0.5];
    var spotOpacity = Math.max(0, Math.min(1, (spotIntensity / 100) * 0.88));
    var clipId = "bgj-shelf-clip-" + key;

    var spotEls = spotPositions.map(function (ratio, idx) {
      var cx = x1 + (x2 - x1) * ratio + BACK_DX * 0.48;
      var cy = yFrontTop + BACK_DY * 0.5;
      var rx = Math.max(58, (x2 - x1) * (boardWidthWorld > 4.2 ? 0.28 : 0.42));
      var ry = 18;
      return h("ellipse", {
        key: "sp-" + idx,
        cx: cx,
        cy: cy,
        rx: rx,
        ry: ry,
        fill: "url(#bgj-spot-glow)",
        opacity: spotOpacity
      });
    });

    return h("g", { key: key }, [
      h("defs", { key: "d" },
        h("clipPath", { id: clipId },
          h("polygon", { points: polyPts })
        )
      ),
      h("polygon", {
        key: "top-base",
        points: polyPts,
        fill: "url(#bgj-shelf-top-" + wood.id + ")"
      }),
      h("g", { key: "spots", clipPath: "url(#" + clipId + ")" }, spotEls),
      // 后缘细金暖线
      h("line", {
        key: "back-edge",
        x1: bx1,
        y1: byBackTop,
        x2: bx2,
        y2: byBackTop,
        stroke: "#f5d49c",
        strokeWidth: 1.2,
        opacity: 0.42
      })
    ]);
  }

  // 绘制层板前缘深紫檀主体与古典线脚（Layer 3）
  function renderShelfFrontEdge(key, xLeft, xRight, yLevel, thickness, wood, isCantileverRight) {
    var x1 = sx(xLeft);
    var x2 = sx(xRight) + (isCantileverRight ? 5 : 0);
    var yTop = sy(yLevel + thickness / 2);
    var hh = sh(thickness);
    var w = x2 - x1;

    // 左侧纵深连接侧枨（连接前后）
    var leftSidePoly = [
      x1 + "," + yTop,
      (x1 + BACK_DX) + "," + (yTop + BACK_DY),
      (x1 + BACK_DX) + "," + (yTop + hh + BACK_DY),
      x1 + "," + (yTop + hh)
    ].join(" ");

    return h("g", { key: key }, [
      h("polygon", {
        key: "lside",
        points: leftSidePoly,
        fill: wood.backDark,
        opacity: 0.85
      }),
      h("rect", {
        key: "front",
        x: x1,
        y: yTop,
        width: w,
        height: hh,
        fill: "url(#bgj-front-wood-h-" + wood.id + ")"
      }),
      h("rect", {
        key: "grain",
        x: x1,
        y: yTop,
        width: w,
        height: hh,
        fill: "url(#bgj-wood-grain-h)",
        opacity: 0.35
      }),
      // 古典双层微凸线脚
      h("line", {
        key: "m1",
        x1: x1,
        y1: yTop + 2.2,
        x2: x2,
        y2: yTop + 2.2,
        stroke: wood.frontHighlight,
        strokeWidth: 1.4,
        opacity: 0.78
      }),
      h("line", {
        key: "m2",
        x1: x1,
        y1: yTop + hh * 0.55,
        x2: x2,
        y2: yTop + hh * 0.55,
        stroke: wood.frontDark,
        strokeWidth: 1.4,
        opacity: 0.7
      }),
      h("line", {
        key: "m3",
        x1: x1,
        y1: yTop + hh - 1,
        x2: x2,
        y2: yTop + hh - 1,
        stroke: "#120a08",
        strokeWidth: 1.8,
        opacity: 0.75
      })
    ]);
  }

  // 绘制 6 处传统云纹雕花雀替（牙头）
  function renderCorbelBracket(key, xJoint, yUnderShelf, wood) {
    var x0 = sx(xJoint);
    var y0 = sy(yUnderShelf);
    // 按 架子.html 阶梯云头轮廓 1:1 映射
    var d = [
      "M", x0, y0,
      "L", x0 + 44, y0,
      "L", x0 + 44, y0 + 9,
      "Q", x0 + 32, y0 + 11, x0 + 28, y0 + 20,
      "L", x0 + 21, y0 + 20,
      "Q", x0 + 14, y0 + 22, x0 + 10, y0 + 35,
      "L", x0 + 6, y0 + 43,
      "L", x0, y0 + 43,
      "Z"
    ].join(" ");

    return h("g", { key: key }, [
      h("path", {
        key: "body",
        d: d,
        fill: wood.frontBase,
        stroke: wood.frontDark,
        strokeWidth: 1.2
      }),
      h("path", {
        key: "carve",
        d: "M " + (x0 + 6) + " " + (y0 + 7) + " H " + (x0 + 34) + " M " + (x0 + 6) + " " + (y0 + 7) + " V " + (y0 + 32),
        fill: "none",
        stroke: wood.frontHighlight,
        strokeWidth: 1.3,
        opacity: 0.65
      })
    ]);
  }

  // 绘制顶部左右祥云鎏金铜包角
  function renderTopCloudBrassCorner(key, xCorner, yCorner, isLeft) {
    var x0 = sx(xCorner);
    var y0 = sy(yCorner);
    var dir = isLeft ? 1 : -1;
    var d = [
      "M", x0, y0,
      "L", x0 + dir * 84, y0,
      "L", x0 + dir * 84, y0 + 14,
      "Q", x0 + dir * 72, y0 + 25, x0 + dir * 58, y0 + 23,
      "L", x0 + dir * 30, y0 + 23,
      "Q", x0 + dir * 23, y0 + 25, x0 + dir * 23, y0 + 33,
      "L", x0 + dir * 23, y0 + 51,
      "Q", x0 + dir * 21, y0 + 67, x0, y0 + 72,
      "Z"
    ].join(" ");

    return h("g", { key: key }, [
      h("path", {
        key: "plate",
        d: d,
        fill: "url(#bgj-brass-grad)",
        stroke: "#6b4c1e",
        strokeWidth: 1.3
      }),
      // 内部鎏金回纹浮雕刻线
      h("path", {
        key: "relief",
        d: "M " + (x0 + dir * 10) + " " + (y0 + 10) + " H " + (x0 + dir * 68) + " M " + (x0 + dir * 10) + " " + (y0 + 10) + " V " + (y0 + 54),
        fill: "none",
        stroke: "#fff2cc",
        strokeWidth: 1.6,
        opacity: 0.72
      })
    ]);
  }

  // 绘制左下底座修长卷云铜包角
  function renderBottomLeftBrassCorner(key, xCorner, yCorner) {
    var x0 = sx(xCorner);
    var y0 = sy(yCorner);
    var d = [
      "M", x0, y0,
      "L", x0, y0 - 60,
      "Q", x0 + 17, y0 - 54, x0 + 21, y0 - 35,
      "L", x0 + 25, y0 - 23,
      "L", x0 + 70, y0 - 21,
      "Q", x0 + 91, y0 - 19, x0 + 101, y0,
      "Z"
    ].join(" ");
    return h("g", { key: key }, [
      h("path", {
        key: "plate",
        d: d,
        fill: "url(#bgj-brass-grad)",
        stroke: "#6b4c1e",
        strokeWidth: 1.3
      }),
      h("path", {
        key: "line",
        d: "M " + (x0 + 10) + " " + (y0 - 44) + " V " + (y0 - 10) + " H " + (x0 + 78),
        fill: "none",
        stroke: "#fff2cc",
        strokeWidth: 1.5,
        opacity: 0.68
      })
    ]);
  }

  // 绘制 2 处悬空转角回纹铜套
  function renderFloatingBrassCap(key, xPos, yPos, turnLeft, wood) {
    var cx = sx(xPos);
    var cy = sy(yPos);
    var dir = turnLeft ? -1 : 1;
    return h("g", { key: key }, [
      h("rect", {
        key: "v",
        x: cx - 13,
        y: cy - 21,
        width: 26,
        height: 34,
        rx: 2,
        fill: "url(#bgj-brass-grad)",
        stroke: "#6b4c1e",
        strokeWidth: 1.2
      }),
      h("rect", {
        key: "h",
        x: cx + dir * 5 - 17,
        y: cy - 12,
        width: 34,
        height: 24,
        rx: 2,
        fill: "url(#bgj-brass-grad)",
        stroke: "#6b4c1e",
        strokeWidth: 1.2
      }),
      // 几何回纹刻线
      h("rect", {
        key: "in1",
        x: cx + dir * 2 - 8,
        y: cy - 10,
        width: 16,
        height: 16,
        fill: wood.frontBase
      }),
      h("rect", {
        key: "in2",
        x: cx + dir * 2 - 4.5,
        y: cy - 6.5,
        width: 9,
        height: 9,
        fill: "url(#bgj-brass-grad)"
      })
    ]);
  }

  // 绘制 3 组可交互回纹抽屉组件
  function renderDrawerUnit(key, drawerId, xLeft, xRight, yBottom, yTop, wood, spotIntensity, isOpen, hasBottomLegs, unplacedCount, onToggleDrawer, onOpenPickerFromDrawer) {
    var x1 = sx(xLeft);
    var x2 = sx(xRight);
    var y1 = sy(yTop);
    var y2 = sy(yBottom);
    var w = x2 - x1;
    var hh = y2 - y1;

    // 抽屉外框左侧受光侧壁（移轴透视）
    var leftWallPoly = [
      x1 + "," + y1,
      (x1 + BACK_DX) + "," + (y1 + BACK_DY),
      (x1 + BACK_DX) + "," + (y2 + BACK_DY),
      x1 + "," + y2
    ].join(" ");

    // 抽屉壳体顶面暖金光池
    var topPoly = [
      x1 + "," + y1,
      x2 + "," + y1,
      (x2 + BACK_DX) + "," + (y1 + BACK_DY),
      (x1 + BACK_DX) + "," + (y1 + BACK_DY)
    ].join(" ");
    var topClipId = "bgj-drw-top-" + drawerId;
    var spotOpacity = Math.max(0, Math.min(1, (spotIntensity / 100) * 0.85));

    // 拉出位移（沿移轴反方向向前下平滑滑出）
    var slideDx = isOpen ? 16 : 0;
    var slideDy = isOpen ? 12 : 0;

    // 抽屉面板内部金线与右下角如意回纹卷草
    var fx = x1 + 11;
    var fy = y1 + 10;
    var fw = w - 22;
    var fh = hh - 20;
    var m = 10;
    var rx = fx + fw - m - 8;
    var ry = fy + fh - m - 7;

    var shortLegsEl = null;
    if (hasBottomLegs) {
      var legH = sh(0.42);
      shortLegsEl = h("g", { key: "legs" }, [
        h("rect", {
          key: "bleg",
          x: x1 + 6 + BACK_DX,
          y: y2 + BACK_DY,
          width: 18,
          height: legH,
          fill: "url(#bgj-back-wood-" + wood.id + ")"
        }),
        h("rect", {
          key: "fleg",
          x: x1 + 6,
          y: y2,
          width: 20,
          height: legH,
          fill: "url(#bgj-front-wood-" + wood.id + ")"
        })
      ]);
    }

    return h("g", { key: key }, [
      shortLegsEl,
      h("defs", { key: "d" },
        h("clipPath", { id: topClipId }, h("polygon", { points: topPoly }))
      ),
      // 壳体左侧受光壁与顶面
      h("polygon", { key: "lw", points: leftWallPoly, fill: "url(#bgj-back-wood-" + wood.id + ")" }),
      h("polygon", { key: "tp", points: topPoly, fill: "url(#bgj-shelf-top-" + wood.id + ")" }),
      h("g", { key: "sp", clipPath: "url(#" + topClipId + ")" },
        h("ellipse", {
          cx: (x1 + x2) / 2 + BACK_DX * 0.45,
          cy: y1 + BACK_DY * 0.5,
          rx: w * 0.42,
          ry: 16,
          fill: "url(#bgj-spot-glow)",
          opacity: spotOpacity
        })
      ),
      // 壳体黑底内腔（抽屉拉开时露出樟木内盒与点选入口）
      h("rect", {
        key: "cavity",
        x: x1,
        y: y1,
        width: w,
        height: hh,
        fill: "#1a110e",
        stroke: wood.frontBase,
        strokeWidth: 6
      }),
      isOpen && h("g", {
        key: "inner-box",
        style: { cursor: "pointer" },
        onClick: function (ev) {
          ev.stopPropagation();
          if (onOpenPickerFromDrawer) onOpenPickerFromDrawer(drawerId);
        }
      }, [
        // 樟木内盒侧壁与底板
        h("polygon", {
          key: "in-top",
          points: [
            (x1 + 10) + "," + (y1 + 10),
            (x2 - 10) + "," + (y1 + 10),
            (x2 - 10 + slideDx) + "," + (y1 + 10 + slideDy),
            (x1 + 10 + slideDx) + "," + (y1 + 10 + slideDy)
          ].join(" "),
          fill: "#b88959"
        }),
        h("polygon", {
          key: "in-left",
          points: [
            (x1 + 10) + "," + (y1 + 10),
            (x1 + 10 + slideDx) + "," + (y1 + 10 + slideDy),
            (x1 + 10 + slideDx) + "," + (y2 - 10 + slideDy),
            (x1 + 10) + "," + (y2 - 10)
          ].join(" "),
          fill: "#8f653c"
        })
      ]),
      // 可滑动抽屉正面面板
      h("g", {
        key: "face-group",
        style: {
          cursor: "pointer",
          transition: "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)",
          transform: "translate(" + slideDx + "px, " + slideDy + "px)"
        },
        onClick: function (ev) {
          ev.stopPropagation();
          if (isOpen && onOpenPickerFromDrawer) {
            onOpenPickerFromDrawer(drawerId);
          } else if (onToggleDrawer) {
            onToggleDrawer(drawerId);
          }
        }
      }, [
        // 拉出后的投影
        isOpen && h("rect", {
          key: "drop",
          x: fx - 2,
          y: fy + 8,
          width: fw + 4,
          height: fh + 4,
          rx: 2,
          fill: "#000000",
          opacity: 0.36
        }),
        // 抽屉外凸实木框
        h("rect", {
          key: "rim",
          x: fx - 4,
          y: fy - 4,
          width: fw + 8,
          height: fh + 8,
          fill: wood.frontBase,
          stroke: wood.frontDark,
          strokeWidth: 2
        }),
        // 抽屉面板
        h("rect", {
          key: "panel",
          x: fx,
          y: fy,
          width: fw,
          height: fh,
          fill: wood.drawerBase
        }),
        h("rect", {
          key: "grain",
          x: fx,
          y: fy,
          width: fw,
          height: fh,
          fill: "url(#bgj-wood-grain-h)",
          opacity: 0.3
        }),
        // 暗金微雕内框线
        h("rect", {
          key: "gold-frame",
          x: fx + m,
          y: fy + m,
          width: fw - m * 2,
          height: fh - m * 2,
          fill: "none",
          stroke: wood.drawerLine,
          strokeWidth: 2.2,
          opacity: 0.78
        }),
        // 左上角对称小拐角
        h("path", {
          key: "tl-corner",
          d: "M " + (fx + m + 6) + " " + (fy + m + 18) + " V " + (fy + m + 6) + " H " + (fx + m + 22),
          fill: "none",
          stroke: wood.drawerLine,
          strokeWidth: 1.8,
          opacity: 0.8
        }),
        // 右下角传统如意回纹卷草（1:1 复刻 架子.html）
        h("path", {
          key: "br-meander",
          d: "M " + (rx - 40) + " " + ry + " H " + (rx - 8) + " A 7 7 0 0 0 " + (rx - 8) + " " + (ry - 14) + " H " + (rx - 24) + " A 6 6 0 0 0 " + (rx - 24) + " " + (ry - 2) + " H " + (rx - 14),
          fill: "none",
          stroke: wood.drawerLine,
          strokeWidth: 1.9,
          opacity: 0.85
        }),
        // 中央极简铜拉手微光点
        h("line", {
          key: "pull",
          x1: fx + fw / 2 - 14,
          y1: fy + fh / 2,
          x2: fx + fw / 2 + 14,
          y2: fy + fh / 2,
          stroke: "url(#bgj-brass-grad)",
          strokeWidth: 3.2,
          strokeLinecap: "round",
          opacity: 0.86
        }),
        // 拉开状态提示：点击打开抽屉秘藏
        isOpen && h("text", {
          key: "open-tip",
          x: fx + fw / 2,
          y: fy + fh / 2 + 24,
          textAnchor: "middle",
          fontSize: "14",
          fontFamily: "'Noto Serif SC', serif",
          fill: "#f0d39c",
          letterSpacing: "2"
        }, unplacedCount > 0 ? ("秘藏待陈 · " + unplacedCount + " 件") : "轻点查看藏品")
      ])
    ]);
  }

  // ==================== 4. 展品装裱与古典窗格裁切（Layer 2） ====================

  function buildFrameClipPath(shape, x, y, w, hh) {
    if (shape === "fan") {
      // 团扇圆镜
      var r = Math.min(w, hh) * 0.48;
      var cx = x + w / 2;
      var cy = y + hh / 2;
      return h("circle", { cx: cx, cy: cy, r: r });
    }
    if (shape === "begonia") {
      // 古典海棠花窗轮廓
      var inset = Math.min(w, hh) * 0.10;
      var x1 = x + inset, x2 = x + w - inset;
      var y1 = y + inset, y2 = y + hh - inset;
      var mx = x + w / 2, my = y + hh / 2;
      var d = [
        "M", mx, y1 - inset * 0.45,
        "Q", x2 + inset * 0.25, y1 - inset * 0.2, x2 + inset * 0.15, my,
        "Q", x2 + inset * 0.25, y2 + inset * 0.2, mx, y2 + inset * 0.45,
        "Q", x1 - inset * 0.25, y2 + inset * 0.2, x1 - inset * 0.15, my,
        "Q", x1 - inset * 0.25, y1 - inset * 0.2, mx, y1 - inset * 0.45,
        "Z"
      ].join(" ");
      return h("path", { d: d });
    }
    if (shape === "card") {
      return h("rect", { x: x, y: y, width: w, height: hh, rx: 10 });
    }
    // 默认 scroll：宣纸微拱卷轴框
    return h("rect", { x: x, y: y, width: w, height: hh, rx: 6 });
  }

  function renderSlotItem(slot, displayItem, opts) {
    var x1 = sx(slot.xMin);
    var x2 = sx(slot.xMax);
    var yBase = sy(slot.yBase);
    var yTop = sy(slot.yTop);
    var cellW = x2 - x1;
    var cellH = yBase - yTop;

    var isMovingSource = opts.movingFromSlotId === slot.id;
    var isSwapTarget = Boolean(opts.movingFromSlotId && opts.movingFromSlotId !== slot.id);

    // 展位点击热区
    if (!displayItem) {
      var padX = Math.min(22, cellW * 0.1);
      var padY = Math.min(24, cellH * 0.1);
      return h("g", {
        key: "slot-" + slot.id,
        style: { cursor: "pointer" },
        onClick: function () {
          if (opts.onSlotClick) opts.onSlotClick(slot.id, null);
        }
      }, [
        // 透明点击感应区（保障移动端大热区）
        h("rect", {
          key: "hit",
          x: x1 + 4,
          y: yTop + 4,
          width: cellW - 8,
          height: cellH - 8,
          fill: "transparent"
        }),
        // 仅在编辑/布展态、或换位态时显露雅致虚线金框与手绘十字
        (opts.showEmptyGuides || isSwapTarget) && h("g", { key: "guide", opacity: isSwapTarget ? 0.92 : 0.62 }, [
          h("rect", {
            key: "dash",
            x: x1 + padX,
            y: yTop + padY,
            width: cellW - padX * 2,
            height: cellH - padY * 2 - 10,
            rx: 10,
            fill: isSwapTarget ? "rgba(224,182,115,0.14)" : "rgba(212,175,115,0.05)",
            stroke: isSwapTarget ? "#e0b673" : "#b89056",
            strokeWidth: isSwapTarget ? 2.2 : 1.5,
            strokeDasharray: "7 6"
          }),
          h("path", {
            key: "plus",
            d: "M " + (x1 + cellW / 2 - 11) + " " + (yTop + cellH / 2 - 4) + " H " + (x1 + cellW / 2 + 11) +
              " M " + (x1 + cellW / 2) + " " + (yTop + cellH / 2 - 15) + " V " + (yTop + cellH / 2 + 7),
            stroke: "#c99b56",
            strokeWidth: 2,
            strokeLinecap: "round"
          }),
          h("text", {
            key: "lbl",
            x: x1 + cellW / 2,
            y: yTop + cellH / 2 + 28,
            textAnchor: "middle",
            fontSize: "14",
            fontFamily: "'Noto Serif SC', serif",
            fill: "#a8824e",
            letterSpacing: "1.5"
          }, isSwapTarget ? "移至此处" : "轻点陈设")
        ])
      ]);
    }

    // 已陈列展品：默认「器物直摆」(frameShape === "object") 直接摆放透明抠图器物本身，稳落于层板顶面
    var frameShape = displayItem.frameShape || "object";
    var filterMode = opts.directionFilter || "all";
    var isDimmed = false;
    if (filterMode === "to_char" && displayItem.direction !== "to_char") isDimmed = true;
    if (filterMode === "to_user" && displayItem.direction !== "to_user") isDimmed = true;

    var sealText = displayItem.direction === "to_char" ? "赠" : (displayItem.direction === "to_user" ? "礼" : "藏");
    var sealBg = displayItem.direction === "to_char" ? "#9e3b2e" : (displayItem.direction === "to_user" ? "#b8823c" : "#5a6b5e");
    var objSrc = displayItem.cutout || displayItem.thumb || displayItem.image || "";

    // === 模式 A：纯器物直摆（默认）— 直接立于博古架层板，无长图白底与遮挡卡片框 ===
    if (frameShape === "object") {
      var objW = Math.min(cellW - 14, 248);
      var objH = Math.min(cellH - 18, 286);
      var ox = x1 + (cellW - objW) / 2 - 4;
      var oy = yBase - objH - 9;

      return h("g", {
        key: "slot-" + slot.id,
        style: {
          cursor: "pointer",
          opacity: isDimmed ? 0.22 : 1,
          transition: "opacity 0.28s ease"
        },
        onClick: function () {
          if (opts.onSlotClick) opts.onSlotClick(slot.id, displayItem);
        }
      }, [
        h("rect", {
          key: "hit",
          x: x1 + 4,
          y: yTop + 4,
          width: cellW - 8,
          height: cellH - 8,
          fill: "transparent"
        }),
        h("ellipse", {
          key: "shadow-soft",
          cx: ox + objW / 2,
          cy: yBase - 6,
          rx: objW * 0.36,
          ry: 10,
          fill: "#1a0e09",
          opacity: 0.36
        }),
        h("ellipse", {
          key: "shadow-core",
          cx: ox + objW / 2,
          cy: yBase - 7,
          rx: objW * 0.22,
          ry: 5.5,
          fill: "#120805",
          opacity: 0.45
        }),
        objSrc && h("image", {
          key: "obj-img",
          href: objSrc,
          x: ox,
          y: oy,
          width: objW,
          height: objH,
          preserveAspectRatio: "xMidYMax meet",
          filter: "url(#bgj-obj-shadow)"
        }),
        isMovingSource && h("rect", {
          key: "moving-ring",
          x: ox - 4,
          y: oy - 4,
          width: objW + 8,
          height: objH + 8,
          rx: 12,
          fill: "none",
          stroke: "#f0c674",
          strokeWidth: 3,
          strokeDasharray: "8 5"
        })
      ]);
    }

    // === 模式 B：古典装裱窗格（宣纸卷轴 / 海棠窗格 / 团扇圆镜） ===
    var maxW = Math.min(cellW - 26, 224);
    var maxH = Math.min(cellH - 36, 268);
    var boxW = frameShape === "fan" ? Math.min(maxW, maxH) : maxW;
    var boxH = frameShape === "fan" ? boxW : maxH;
    var bx = x1 + (cellW - boxW) / 2 - 4;
    var by = yBase - boxH - 18;
    var clipId = "bgj-item-clip-" + slot.id;

    return h("g", {
      key: "slot-" + slot.id,
      style: {
        cursor: "pointer",
        opacity: isDimmed ? 0.24 : 1,
        transition: "opacity 0.28s ease"
      },
      onClick: function () {
        if (opts.onSlotClick) opts.onSlotClick(slot.id, displayItem);
      }
    }, [
      h("defs", { key: "d" },
        h("clipPath", { id: clipId }, buildFrameClipPath(frameShape, bx + 5, by + 5, boxW - 10, boxH - 10))
      ),
      h("ellipse", {
        key: "shadow",
        cx: bx + boxW / 2,
        cy: yBase - 6,
        rx: boxW * 0.44,
        ry: 9,
        fill: "#1a0e09",
        opacity: 0.42
      }),
      h("g", { key: "stand" }, [
        h("rect", {
          key: "s1",
          x: bx + boxW * 0.22,
          y: yBase - 16,
          width: boxW * 0.56,
          height: 8,
          rx: 2,
          fill: "#2e1c17",
          stroke: "#6e4b3c",
          strokeWidth: 1
        }),
        h("rect", {
          key: "s2",
          x: bx + boxW * 0.16,
          y: yBase - 9,
          width: boxW * 0.68,
          height: 5,
          rx: 1.5,
          fill: "#1f120e"
        })
      ]),
      frameShape === "fan"
        ? h("circle", {
          key: "frame-bg",
          cx: bx + boxW / 2,
          cy: by + boxH / 2,
          r: Math.min(boxW, boxH) * 0.48 + 4,
          fill: "#f7efe1",
          stroke: isMovingSource ? "#e8bd6b" : "#c49a5d",
          strokeWidth: isMovingSource ? 3.5 : 2.2
        })
        : h("rect", {
          key: "frame-bg",
          x: bx,
          y: by,
          width: boxW,
          height: boxH,
          rx: 7,
          fill: "#f7efe1",
          stroke: isMovingSource ? "#e8bd6b" : "#c49a5d",
          strokeWidth: isMovingSource ? 3.5 : 2.2
        }),
      objSrc
        ? h("image", {
          key: "img",
          href: objSrc,
          x: bx + 8,
          y: by + 8,
          width: boxW - 16,
          height: boxH - 16,
          preserveAspectRatio: "xMidYMid meet",
          clipPath: "url(#" + clipId + ")"
        })
        : h("rect", {
          key: "img-fallback",
          x: bx + 5,
          y: by + 5,
          width: boxW - 10,
          height: boxH - 10,
          fill: "#e8dcc8",
          clipPath: "url(#" + clipId + ")"
        }),
      h("rect", {
        key: "light-wash",
        x: bx + 5,
        y: by + 5,
        width: boxW - 10,
        height: boxH - 10,
        fill: "url(#bgj-item-top-warm)",
        opacity: Math.max(0, Math.min(0.42, (opts.spotIntensity / 100) * 0.25)),
        clipPath: "url(#" + clipId + ")",
        style: { pointerEvents: "none" }
      }),
      h("g", { key: "seal" }, [
        h("rect", {
          key: "sb",
          x: bx + boxW - 26,
          y: by + 6,
          width: 20,
          height: 20,
          rx: 3,
          fill: sealBg,
          stroke: "#f6e5c3",
          strokeWidth: 1.1,
          opacity: 0.92
        }),
        h("text", {
          key: "st",
          x: bx + boxW - 16,
          y: by + 20.5,
          textAnchor: "middle",
          fontSize: "12.5",
          fontFamily: "'Noto Serif SC', serif",
          fontWeight: "600",
          fill: "#fdf6ea"
        }, sealText)
      ]),
      isMovingSource && h("rect", {
        key: "moving-ring",
        x: bx - 4,
        y: by - 4,
        width: boxW + 8,
        height: boxH + 8,
        rx: 10,
        fill: "none",
        stroke: "#f0c674",
        strokeWidth: 3,
        strokeDasharray: "8 5"
      })
    ]);
  }

  // ==================== 5. 主组件：CoupleBogujiaSVG ====================

  function CoupleBogujiaSVG(props) {
    if (!h) return null;
    var Engine = global.CoupleBogujiaEngine;
    var slots = (Engine && Engine.BOGUJIA_SLOTS) || [];
    var woodThemes = (Engine && Engine.WOOD_THEMES) || {};
    var wood = woodThemes[props.woodTheme] || woodThemes.zitan || {
      id: "zitan",
      frontBase: "#3a2722",
      frontDark: "#241612",
      frontMid: "#4a332c",
      frontHighlight: "#694a3f",
      backBase: "#c99766",
      backDark: "#96683d",
      shelfTopStart: "#936a49",
      shelfTopMid: "#ad8059",
      shelfTopEnd: "#6d4c36",
      drawerBase: "#3d2924",
      drawerLine: "#9c7852"
    };

    var spotIntensity = typeof props.spotIntensity === "number" ? props.spotIntensity : 100;
    var rackSlots = props.rackSlots || {};
    var liveItemsByUid = props.liveItemsByUid || {};
    var openDrawers = props.openDrawers || {};
    var unplacedCount = Number(props.unplacedCount) || 0;

    return h(
      "svg",
      {
        viewBox: "0 0 960 1740",
        width: "100%",
        height: "100%",
        preserveAspectRatio: "xMidYMid meet",
        style: {
          display: "block",
          userSelect: "none",
          WebkitTapHighlightColor: "transparent",
          overflow: "visible"
        }
      },
      [
        // === 全局渐变与程序化木纹 Pattern 定义 ===
        h("defs", { key: "defs" }, [
          // 前柱深木竖向渐变
          h("linearGradient", { key: "g1", id: "bgj-front-wood-" + wood.id, x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
            h("stop", { key: "s1", offset: "0%", stopColor: wood.frontMid }),
            h("stop", { key: "s2", offset: "45%", stopColor: wood.frontBase }),
            h("stop", { key: "s3", offset: "100%", stopColor: wood.frontDark })
          ]),
          // 前缘横木竖向渐变
          h("linearGradient", { key: "g2", id: "bgj-front-wood-h-" + wood.id, x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
            h("stop", { key: "s1", offset: "0%", stopColor: wood.frontMid }),
            h("stop", { key: "s2", offset: "55%", stopColor: wood.frontBase }),
            h("stop", { key: "s3", offset: "100%", stopColor: wood.frontDark })
          ]),
          // 背柱暖光受光木料渐变
          h("linearGradient", { key: "g3", id: "bgj-back-wood-" + wood.id, x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
            h("stop", { key: "s1", offset: "0%", stopColor: wood.backBase }),
            h("stop", { key: "s2", offset: "100%", stopColor: wood.backDark })
          ]),
          // 层板顶面受光胡桃木渐变
          h("linearGradient", { key: "g4", id: "bgj-shelf-top-" + wood.id, x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
            h("stop", { key: "s1", offset: "0%", stopColor: wood.shelfTopStart }),
            h("stop", { key: "s2", offset: "50%", stopColor: wood.shelfTopMid }),
            h("stop", { key: "s3", offset: "100%", stopColor: wood.shelfTopEnd })
          ]),
          // 原图标志性暖金射灯光池径向渐变
          h("radialGradient", { key: "g5", id: "bgj-spot-glow", cx: "50%", cy: "50%", r: "50%" }, [
            h("stop", { key: "s1", offset: "0%", stopColor: "#ffe4a3", stopOpacity: "0.95" }),
            h("stop", { key: "s2", offset: "38%", stopColor: "#f0be73", stopOpacity: "0.62" }),
            h("stop", { key: "s3", offset: "74%", stopColor: "#c38e54", stopOpacity: "0.22" }),
            h("stop", { key: "s4", offset: "100%", stopColor: "#966941", stopOpacity: "0" })
          ]),
          // 鎏金黄铜包角金属渐变
          h("linearGradient", { key: "g6", id: "bgj-brass-grad", x1: "0%", y1: "0%", x2: "100%", y2: "100%" }, [
            h("stop", { key: "s1", offset: "0%", stopColor: "#f3d89c" }),
            h("stop", { key: "s2", offset: "45%", stopColor: "#cfa358" }),
            h("stop", { key: "s3", offset: "100%", stopColor: "#8e682c" })
          ]),
          // 展品顶光融合薄雾
          h("linearGradient", { key: "g7", id: "bgj-item-top-warm", x1: "0%", y1: "0%", x2: "0%", y2: "100%" }, [
            h("stop", { key: "s1", offset: "0%", stopColor: "#ffdf9e", stopOpacity: "0.85" }),
            h("stop", { key: "s2", offset: "45%", stopColor: "#ffdf9e", stopOpacity: "0.12" }),
            h("stop", { key: "s3", offset: "100%", stopColor: "#1a0e09", stopOpacity: "0.22" })
          ]),
          // 程序化竖向细木纹 Pattern
          h("pattern", { key: "p1", id: "bgj-wood-grain-v", width: "16", height: "64", patternUnits: "userSpaceOnUse" }, [
            h("path", { key: "a", d: "M3 0 Q5 32 3 64 M9 0 Q7 32 10 64 M14 0 Q15 32 13 64", fill: "none", stroke: "#180d0a", strokeWidth: "0.9", opacity: "0.45" })
          ]),
          // 程序化横向细木纹 Pattern
          h("pattern", { key: "p2", id: "bgj-wood-grain-h", width: "64", height: "16", patternUnits: "userSpaceOnUse" }, [
            h("path", { key: "a", d: "M0 3 Q32 5 64 3 M0 9 Q32 7 64 10 M0 14 Q32 15 64 13", fill: "none", stroke: "#180d0a", strokeWidth: "0.9", opacity: "0.45" })
          ]),
          // 器物柔和立体阴影滤镜
          h("filter", { key: "f1", id: "bgj-obj-shadow", x: "-15%", y: "-10%", width: "130%", height: "130%" }, [
            h("feDropShadow", { key: "ds", dx: "0", dy: "5", stdDeviation: "4", floodColor: "#1a0e09", floodOpacity: "0.28" })
          ])
        ]),

        // === Layer 0 · 底座落地投影 ===
        h("ellipse", {
          key: "floor-shadow",
          cx: 472,
          cy: 1716,
          rx: 445,
          ry: 16,
          fill: "#1a110d",
          opacity: props.bgTheme === "dark" ? 0.55 : 0.16
        }),

        // === Layer 1 · 背框立柱、背横枨与层板暖金射灯光池顶面 ===
        h("g", { key: "layer-back" }, [
          // 外框背立柱
          renderBackPillar("bp-l", -4.22, 0.0, 16.85, 0.28, wood),
          renderBackPillar("bp-r", 4.50, 0.0, 16.85, 0.28, wood),
          // 顶部二层横枨（背）
          h("rect", {
            key: "frieze-back",
            x: sx(-4.30) + BACK_DX,
            y: sy(16.215) + BACK_DY,
            width: sw(8.8),
            height: sh(0.15),
            fill: "url(#bgj-back-wood-" + wood.id + ")"
          }),
          // 内部 4 根立柱的背柱
          renderBackPillar("bp-ur", 1.10, 9.75, 16.14, 0.24, wood),
          renderBackPillar("bp-ml", -1.50, 8.40, 12.82, 0.24, wood),
          renderBackPillar("bp-ll-hang", -2.80, 4.95, 8.40, 0.24, wood),
          renderBackPillar("bp-ll-bot", -1.90, 0.82, 4.95, 0.24, wood),

          // 全部 6 块层板的移轴受光顶面（带单/双暖金射灯光池）
          renderShelfTopSurface("st-crown", -4.64, 4.64, 16.72, 0.30, spotIntensity * 0.4, wood),
          renderShelfTopSurface("st-tl", -4.50, 1.10, 12.82, 0.22, spotIntensity, wood),
          renderShelfTopSurface("st-center", -1.50, 1.10, 9.75, 0.22, spotIntensity, wood),
          renderShelfTopSurface("st-mid", -1.50, 4.50, 8.40, 0.22, spotIntensity, wood),
          renderShelfTopSurface("st-lowl", -2.80, 0.28, 4.95, 0.22, spotIntensity, wood),
          renderShelfTopSurface("st-base", -4.50, 4.50, 0.82, 0.22, spotIntensity, wood)
        ]),

        // === Layer 2 · 东汉工坊 9 大展品陈列层 ===
        h("g", { key: "layer-items" }, slots.map(function (slot) {
          var entry = rackSlots[slot.id] || null;
          var displayItem = entry && Engine ? Engine.resolveSlotDisplayItem(entry, liveItemsByUid) : null;
          return renderSlotItem(slot, displayItem, {
            spotIntensity: spotIntensity,
            directionFilter: props.directionFilter || "all",
            showEmptyGuides: Boolean(props.showEmptyGuides),
            movingFromSlotId: props.movingFromSlotId || null,
            onSlotClick: props.onSlotClick
          });
        })),

        // === Layer 3 · 深紫檀前框、线脚、6 处雕花雀替、3 组可交互回纹抽屉与鎏金铜件 ===
        h("g", { key: "layer-front" }, [
          // 底座古典多层线脚（Y = 0.0..0.72）
          h("g", { key: "plinth" }, [
            h("rect", {
              key: "apron",
              x: sx(-4.50),
              y: sy(0.71),
              width: sw(9.0),
              height: sh(0.58),
              fill: "url(#bgj-front-wood-h-" + wood.id + ")"
            }),
            h("rect", {
              key: "groove",
              x: sx(-4.25),
              y: sy(0.52),
              width: sw(8.5),
              height: sh(0.22),
              fill: wood.frontDark,
              stroke: wood.frontHighlight,
              strokeWidth: 1,
              opacity: 0.8
            }),
            h("rect", {
              key: "foot",
              x: sx(-4.61),
              y: sy(0.16),
              width: sw(9.22),
              height: sh(0.16),
              fill: wood.frontDark
            })
          ]),

          // 外框左右主立柱（前）
          renderFrontPillar("fp-l", -4.50, 0.0, 16.85, 0.28, wood),
          renderFrontPillar("fp-r", 4.50, 0.0, 16.85, 0.28, wood),

          // 顶部二层横枨（前）+ 3 处格栅短柱 + 左右回纹挂落
          h("rect", {
            key: "frieze-front",
            x: sx(-4.50),
            y: sy(16.215),
            width: sw(9.0),
            height: sh(0.15),
            fill: "url(#bgj-front-wood-h-" + wood.id + ")"
          }),
          [-1.85, -1.15, 1.10].map(function (strutX, idx) {
            return h("rect", {
              key: "strut-" + idx,
              x: sx(strutX) - sw(0.08),
              y: sy(16.66),
              width: sw(0.16),
              height: sh(0.48),
              fill: wood.frontBase,
              stroke: wood.frontDark,
              strokeWidth: 1
            });
          }),
          // 顶部左右内角回纹挂落
          [-4.22, 4.22].map(function (cx, idx) {
            var dir = idx === 0 ? 1 : -1;
            return h("g", { key: "ear-" + idx }, [
              h("rect", { key: "h", x: sx(cx) - 15, y: sy(15.86), width: 30, height: 8, fill: wood.frontBase }),
              h("rect", { key: "v", x: sx(cx) + dir * 8 - 4, y: sy(16.05), width: 8, height: 22, fill: wood.frontBase })
            ]);
          }),

          // 内部 4 根前立柱
          renderFrontPillar("fp-ur", 1.10, 9.75, 16.14, 0.24, wood),
          renderFrontPillar("fp-ml", -1.50, 8.40, 12.82, 0.24, wood),
          renderFrontPillar("fp-ll-hang", -2.80, 4.95, 8.40, 0.24, wood),
          renderFrontPillar("fp-ll-bot", -1.90, 0.82, 4.95, 0.24, wood),

          // 全部 6 块层板的前缘线脚
          renderShelfFrontEdge("sf-crown", -4.64, 4.64, 16.72, 0.30, wood, false),
          renderShelfFrontEdge("sf-tl", -4.50, 1.10, 12.82, 0.22, wood, false),
          renderShelfFrontEdge("sf-center", -1.50, 1.10, 9.75, 0.22, wood, false),
          renderShelfFrontEdge("sf-mid", -1.50, 4.50, 8.40, 0.22, wood, false),
          renderShelfFrontEdge("sf-lowl", -2.80, 0.28, 4.95, 0.22, wood, true),
          renderShelfFrontEdge("sf-base", -4.50, 4.50, 0.82, 0.22, wood, false),

          // 6 处传统云纹雕花雀替（牙头）精准落位
          renderCorbelBracket("cb-1", -4.36, 12.71, wood),
          renderCorbelBracket("cb-2", -1.38, 12.71, wood),
          renderCorbelBracket("cb-3", 1.22, 11.40, wood),
          renderCorbelBracket("cb-4", -1.38, 9.64, wood),
          renderCorbelBracket("cb-5", -2.68, 8.29, wood),
          renderCorbelBracket("cb-6", -1.78, 4.84, wood),

          // 3 组可交互回纹抽屉
          renderDrawerUnit("drw-tr", "top_right", 1.10, 4.50, 11.40, 12.50, wood, spotIntensity, Boolean(openDrawers.top_right), false, unplacedCount, props.onToggleDrawer, props.onOpenPickerFromDrawer),
          renderDrawerUnit("drw-ml", "mid_left", -4.50, -1.50, 8.40, 9.55, wood, spotIntensity, Boolean(openDrawers.mid_left), false, unplacedCount, props.onToggleDrawer, props.onOpenPickerFromDrawer),
          renderDrawerUnit("drw-br", "bot_right", 0.72, 4.50, 1.24, 2.45, wood, spotIntensity, Boolean(openDrawers.bot_right), true, unplacedCount, props.onToggleDrawer, props.onOpenPickerFromDrawer),

          // 2 处悬空转角回纹铜套
          renderFloatingBrassCap("fc-ur", 1.10, 9.75, true, wood),
          renderFloatingBrassCap("fc-ll", -2.80, 4.95, false, wood),

          // 四角祥云鎏金铜包角与右下铜护角
          renderTopCloudBrassCorner("bc-tl", -4.66, 16.88, true),
          renderTopCloudBrassCorner("bc-tr", 4.66, 16.88, false),
          renderBottomLeftBrassCorner("bc-bl", -4.66, 0.0),
          h("rect", {
            key: "bc-br",
            x: sx(4.50) - 16,
            y: sy(0.15),
            width: 32,
            height: 16,
            rx: 1.5,
            fill: "url(#bgj-brass-grad)",
            stroke: "#6b4c1e",
            strokeWidth: 1.2
          })
        ])
      ]
    );
  }

  global.CoupleBogujiaSVG = CoupleBogujiaSVG;
  global.CoupleBogujiaIcons = CoupleBogujiaIcons;
})(window);

