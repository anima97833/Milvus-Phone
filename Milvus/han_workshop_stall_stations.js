/**
 * Milvus/han_workshop_stall_stations.js
 * 「东汉夜市摊」四门类台面渲染、配方矢量本体重绘、按需 Canvas 特效与 WebAudio 冰糖脆响引擎
 *
 * 架构红线：
 * 1. 独立模块化封装糖葫芦（圆形熬糖铜锅 + 凉石凝糖台）与蛋糕双台，零改动 app.min.js
 * 2. 彻底禁止用 posterDataUrl 海报卡片充当食物本体：优先透明 spriteDataUrl，旧档按配方/描述动态矢量重绘（同饮料机制）
 * 3. 糖葫芦方案 A 二段工艺：先入左侧圆形熬糖铜锅挂热糖浆 -> 再移至右侧凉石台极速凝成脆糖壳（附 WebAudio 冰糖脆响）
 * 4. Canvas 粒子严格按当前激活台面按需渲染，全程零 Emoji
 */
(function (global) {
  "use strict";

  var STATION_META = {
    grill: {
      id: "grill",
      shortLabel: "炙烤",
      label: "炭火烤炉",
      fullName: "炭火炙烤",
      rowId: "grills-row",
      trayId: "skewer-tray",
      slotAttr: "slot",
      readyTag: "烤熟",
      burntTagLeft: "烤焦",
      burntTagRight: "烤焦",
      prefix: "cskw_"
    },
    drink: {
      id: "drink",
      shortLabel: "曲水饮",
      label: "温茶暖饮台",
      fullName: "曲水调饮",
      rowId: "drinks-row",
      trayId: "drink-tray",
      slotAttr: "dslot",
      readyTag: "可出杯",
      burntTagLeft: "茶凉了",
      burntTagRight: "冰化了",
      prefix: "craft_"
    },
    tanghulu: {
      id: "tanghulu",
      shortLabel: "糖葫芦",
      label: "熬糖铜锅与凉石台",
      fullName: "锦绣糖坊",
      rowId: "tanghulus-row",
      trayId: "tanghulu-tray",
      slotAttr: "tslot",
      readyTag: "脆糖壳",
      burntTagLeft: "焦糖苦",
      burntTagRight: "返潮了",
      prefix: "cthl_"
    },
    cake: {
      id: "cake",
      shortLabel: "糕点",
      label: "奶油裱花台",
      fullName: "暖光糕点",
      rowId: "cakes-row",
      trayId: "cake-tray",
      slotAttr: "cslot",
      readyTag: "可出盘",
      burntTagLeft: "干硬了",
      burntTagRight: "融霜了",
      prefix: "ccake_"
    }
  };

  function escHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* =========================================================================
     1. WebAudio 冰糖脆响合成器（零外链音频，纯浏览器实时合成）
     ========================================================================= */
  var _audioCtx = null;
  function getAudioCtx() {
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return null;
      if (!_audioCtx) _audioCtx = new Ctx();
      if (_audioCtx.state === "suspended") _audioCtx.resume();
      return _audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playNoiseBurst(ctx, startTime, duration, freq, qVal, gainPeak) {
    var sampleRate = ctx.sampleRate || 44100;
    var length = Math.max(64, Math.floor(sampleRate * duration));
    var buffer = ctx.createBuffer(1, length, sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      var env = Math.pow(1 - i / length, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, startTime);
    filter.Q.setValueAtTime(qVal, startTime);
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  function playTonePing(ctx, startTime, freqStart, freqEnd, duration, gainPeak, wave) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = wave || "sine";
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  function playTanghuluSound(kind) {
    var ctx = getAudioCtx();
    if (!ctx) return;
    var now = ctx.currentTime;
    try {
      if (kind === "dip") {
        // 下铜锅滚糖浆：温润冒泡咕嘟两声
        playTonePing(ctx, now, 220, 390, 0.09, 0.07, "sine");
        playTonePing(ctx, now + 0.07, 290, 480, 0.08, 0.05, "sine");
      } else if (kind === "glazed") {
        // 挂浆完成：琥珀晶莹轻提示
        playTonePing(ctx, now, 780, 1180, 0.11, 0.055, "triangle");
      } else if (kind === "crisp") {
        // 凉石凝成脆糖壳：冰糖结晶 + 清脆“咔嚓”玻璃糖壳声
        playNoiseBurst(ctx, now, 0.045, 4200, 3.2, 0.22);
        playNoiseBurst(ctx, now + 0.032, 0.055, 6200, 4.0, 0.18);
        playTonePing(ctx, now + 0.01, 2650, 3400, 0.09, 0.06, "triangle");
        playTonePing(ctx, now + 0.045, 3520, 4180, 0.12, 0.05, "sine");
      } else if (kind === "serve") {
        // 上盘脆响：两连清脆冰糖“咔吱咔嚓”
        playNoiseBurst(ctx, now, 0.038, 4800, 3.5, 0.20);
        playTonePing(ctx, now, 2900, 3600, 0.06, 0.045, "triangle");
        playNoiseBurst(ctx, now + 0.065, 0.048, 5600, 3.8, 0.22);
        playTonePing(ctx, now + 0.065, 3300, 4400, 0.09, 0.05, "sine");
      }
    } catch (_) { }
  }

  /* =========================================================================
     2. 门类三：糖葫芦双台（左：真圆形熬糖铜锅 / 右：凉石凝糖台，共 8 槽）
     ========================================================================= */
  function buildTanghuluStationsHTML() {
    return '' +
      '<div class="drink-station-box tanghulu-station-box tanghulu-pot-box">' +
      '<canvas class="drink-effect-canvas" id="tanghulu-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="xMidYMid meet">' +
      '<defs>' +
      '<radialGradient id="thlPotSyrup" cx="46%" cy="42%" r="54%">' +
      '<stop offset="0%" stop-color="#FCE09A"/>' +
      '<stop offset="45%" stop-color="#E39A46"/>' +
      '<stop offset="85%" stop-color="#B86224"/>' +
      '<stop offset="100%" stop-color="#8B4016"/>' +
      '</radialGradient>' +
      '<linearGradient id="thlCopperBody" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0%" stop-color="#7D4A3A"/>' +
      '<stop offset="28%" stop-color="#C68668"/>' +
      '<stop offset="55%" stop-color="#E6B292"/>' +
      '<stop offset="82%" stop-color="#A86950"/>' +
      '<stop offset="100%" stop-color="#6B3C2F"/>' +
      '</linearGradient>' +
      '<linearGradient id="thlCopperRim" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#F6D4BA"/>' +
      '<stop offset="50%" stop-color="#C98A6B"/>' +
      '<stop offset="100%" stop-color="#8A523F"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<!-- 锅底炭炉柔影 -->' +
      '<ellipse cx="105" cy="138" rx="76" ry="15" fill="rgba(72,42,36,0.28)" />' +
      '<!-- 左右对称双铜耳 -->' +
      '<path d="M26,76 C8,72 8,96 28,94" fill="none" stroke="#8A523F" stroke-width="6.5" stroke-linecap="round" />' +
      '<path d="M26,76 C10,73 10,94 28,93" fill="none" stroke="#E6B494" stroke-width="2.6" stroke-linecap="round" />' +
      '<path d="M184,76 C202,72 202,96 182,94" fill="none" stroke="#8A523F" stroke-width="6.5" stroke-linecap="round" />' +
      '<path d="M184,76 C200,73 200,94 182,93" fill="none" stroke="#E6B494" stroke-width="2.6" stroke-linecap="round" />' +
      '<!-- 圆形紫铜锅肚（2.5D 立体弧底） -->' +
      '<path d="M26,76 A79,54 0 0,0 184,76 L178,108 C170,136 142,146 105,146 C68,146 40,136 32,108 Z" fill="url(#thlCopperBody)" stroke="#5A362C" stroke-width="2.2" />' +
      '<!-- 锅身束腰金纹 -->' +
      '<path d="M35,104 Q105,122 175,104" fill="none" stroke="#F4D3B6" stroke-width="1.6" stroke-opacity="0.65" />' +
      '<!-- 宽圆铜锅口沿 -->' +
      '<ellipse cx="105" cy="74" rx="80" ry="56" fill="url(#thlCopperRim)" stroke="#5A362C" stroke-width="2.4" />' +
      '<!-- 锅内深壁与滚烫琥珀冰糖浆 -->' +
      '<ellipse cx="105" cy="74" rx="70" ry="47" fill="#703618" stroke="#5A3018" stroke-width="1.4" />' +
      '<ellipse cx="105" cy="77" rx="67" ry="44" fill="url(#thlPotSyrup)" />' +
      '<!-- 糖浆熬煮涟漪与冰糖气泡高光 -->' +
      '<ellipse cx="105" cy="77" rx="52" ry="33" fill="none" stroke="#FFF1C8" stroke-width="1.2" stroke-opacity="0.45" stroke-dasharray="10 8" />' +
      '<ellipse cx="80" cy="64" rx="16" ry="9" fill="#FFF4D2" opacity="0.34" />' +
      '<circle cx="136" cy="86" r="5" fill="#FFE8B0" opacity="0.55" />' +
      '<circle cx="146" cy="74" r="3" fill="#FFF8E2" opacity="0.65" />' +
      '<circle cx="68" cy="88" r="3.6" fill="#FFE8B0" opacity="0.5" />' +
      '<!-- 锅沿高光弧线 -->' +
      '<path d="M34,58 A76,52 0 0,1 176,58" fill="none" stroke="#FFF5EA" stroke-width="2.2" stroke-opacity="0.72" stroke-linecap="round" />' +
      '<!-- 铜锅底牌铭文 -->' +
      '<rect x="64" y="131" width="82" height="19" rx="9.5" fill="#F8E8DA" stroke="#6E4438" stroke-width="1.5" />' +
      '<text x="105" y="144" font-size="10.5" fill="#5A352C" font-weight="bold" text-anchor="middle">1. 熬糖铜锅</text>' +
      '</svg>' +
      '<div class="tanghulu-slots-layer tanghulu-pot-slots">' +
      '<div class="tanghulu-slot" data-tslot="0"></div>' +
      '<div class="tanghulu-slot" data-tslot="1"></div>' +
      '<div class="tanghulu-slot" data-tslot="2"></div>' +
      '<div class="tanghulu-slot" data-tslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box tanghulu-station-box">' +
      '<canvas class="drink-effect-canvas" id="tanghulu-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<rect x="24" y="148" width="14" height="8" rx="2" fill="#88A09E" stroke="#4D6164" stroke-width="1.8" />' +
      '<rect x="172" y="148" width="14" height="8" rx="2" fill="#88A09E" stroke="#4D6164" stroke-width="1.8" />' +
      '<polygon points="6,126 204,126 198,150 12,150" fill="#B6CCC8" stroke="#4D6164" stroke-width="2" />' +
      '<line x1="10" y1="138" x2="200" y2="138" stroke="#8FA8A4" stroke-width="2" />' +
      '<polygon points="16,8 194,8 206,126 4,126" fill="#D8E8E4" stroke="#4D6164" stroke-width="2.2" />' +
      '<polygon points="24,16 186,16 194,116 16,116" fill="#EAF4F2" stroke="#789490" stroke-width="1.8" />' +
      '<g fill="#FFFFFF" stroke="#A6C8C4" stroke-width="1.1" opacity="0.88">' +
      '<polygon points="38,34 48,28 54,38 44,44"/>' +
      '<polygon points="150,32 162,28 166,40 154,42"/>' +
      '<polygon points="66,90 78,86 82,98 70,100"/>' +
      '<polygon points="134,88 144,82 150,94 138,98"/>' +
      '</g>' +
      '<rect x="102" y="16" width="6" height="100" fill="#B6CCC8" stroke="#4D6164" stroke-width="1.4" />' +
      '<path d="M16,8 L4,126 M194,8 L206,126" stroke="#FFFFFF" stroke-width="2.6" fill="none" />' +
      '<text x="105" y="143" font-size="10.5" fill="#3F565A" font-weight="bold" text-anchor="middle">2. 凉石凝脆台</text>' +
      '</svg>' +
      '<div class="tanghulu-slots-layer">' +
      '<div class="tanghulu-slot" data-tslot="4"></div>' +
      '<div class="tanghulu-slot" data-tslot="5"></div>' +
      '<div class="tanghulu-slot" data-tslot="6"></div>' +
      '<div class="tanghulu-slot" data-tslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  /* =========================================================================
     3. 门类四：蛋糕双台（左：暖光裱花转盘 / 右：琉璃冰酪冷柜，共 8 槽）
     ========================================================================= */
  function buildCakeStationsHTML() {
    return '' +
      '<div class="drink-station-box cake-station-box">' +
      '<canvas class="drink-effect-canvas" id="cake-canvas-0"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<rect x="24" y="148" width="14" height="8" rx="2" fill="#A88A7E" stroke="#5E464E" stroke-width="1.8" />' +
      '<rect x="172" y="148" width="14" height="8" rx="2" fill="#A88A7E" stroke="#5E464E" stroke-width="1.8" />' +
      '<polygon points="6,126 204,126 198,150 12,150" fill="#DFC8B8" stroke="#5E464E" stroke-width="2" />' +
      '<line x1="10" y1="138" x2="200" y2="138" stroke="#BA9F8E" stroke-width="2" />' +
      '<polygon points="16,8 194,8 206,126 4,126" fill="#F5E6D6" stroke="#5E464E" stroke-width="2.2" />' +
      '<polygon points="24,16 186,16 194,116 16,116" fill="#FBF2E8" stroke="#B08E7A" stroke-width="1.8" />' +
      '<ellipse cx="64" cy="70" rx="34" ry="30" fill="#F2D2B4" opacity="0.52" />' +
      '<ellipse cx="146" cy="70" rx="34" ry="30" fill="#F2D2B4" opacity="0.52" />' +
      '<ellipse cx="64" cy="70" rx="24" ry="20" fill="none" stroke="#C99B8E" stroke-width="1.8" stroke-dasharray="4 3" />' +
      '<ellipse cx="146" cy="70" rx="24" ry="20" fill="none" stroke="#C99B8E" stroke-width="1.8" stroke-dasharray="4 3" />' +
      '<rect x="102" y="16" width="6" height="100" fill="#DFC8B8" stroke="#5E464E" stroke-width="1.4" />' +
      '<path d="M16,8 L4,126 M194,8 L206,126" stroke="#FFF9F2" stroke-width="2.6" fill="none" />' +
      '<text x="105" y="143" font-size="11" fill="#5A3F4A" font-weight="bold" text-anchor="middle">暖光裱花转盘</text>' +
      '</svg>' +
      '<div class="cake-slots-layer">' +
      '<div class="cake-slot" data-cslot="0"></div>' +
      '<div class="cake-slot" data-cslot="1"></div>' +
      '<div class="cake-slot" data-cslot="2"></div>' +
      '<div class="cake-slot" data-cslot="3"></div>' +
      '</div>' +
      '</div>' +
      '<div class="drink-station-box cake-station-box">' +
      '<canvas class="drink-effect-canvas" id="cake-canvas-1"></canvas>' +
      '<svg class="grill-svg" viewBox="0 0 210 160" preserveAspectRatio="none">' +
      '<rect x="24" y="148" width="14" height="8" rx="2" fill="#9286A4" stroke="#4F455E" stroke-width="1.8" />' +
      '<rect x="172" y="148" width="14" height="8" rx="2" fill="#9286A4" stroke="#4F455E" stroke-width="1.8" />' +
      '<polygon points="6,126 204,126 198,150 12,150" fill="#CCC1D9" stroke="#4F455E" stroke-width="2" />' +
      '<line x1="10" y1="138" x2="200" y2="138" stroke="#A698B8" stroke-width="2" />' +
      '<polygon points="16,8 194,8 206,126 4,126" fill="#E5DCEB" stroke="#4F455E" stroke-width="2.2" />' +
      '<polygon points="24,16 186,16 194,116 16,116" fill="#EDF2FA" stroke="#8C82A6" stroke-width="1.8" />' +
      '<path d="M36,20 L58,112 M124,20 L146,112" stroke="#FFFFFF" stroke-width="8" stroke-opacity="0.38" />' +
      '<rect x="102" y="16" width="6" height="100" fill="#CCC1D9" stroke="#4F455E" stroke-width="1.4" />' +
      '<path d="M16,8 L4,126 M194,8 L206,126" stroke="#FFFFFF" stroke-width="2.6" fill="none" />' +
      '<text x="105" y="143" font-size="11" fill="#4B3E5E" font-weight="bold" text-anchor="middle">琉璃冰酪冷柜</text>' +
      '</svg>' +
      '<div class="cake-slots-layer">' +
      '<div class="cake-slot" data-cslot="4"></div>' +
      '<div class="cake-slot" data-cslot="5"></div>' +
      '<div class="cake-slot" data-cslot="6"></div>' +
      '<div class="cake-slot" data-cslot="7"></div>' +
      '</div>' +
      '</div>';
  }

  /* =========================================================================
     4. 糖葫芦透明本体渲染（严禁回退海报卡片！优先 spriteDataUrl，否则按配方/描述动态矢量重绘）
     ========================================================================= */
  var THL_COLOR_MAP = {
    strawberry: { fill: "#E04A52", stroke: "#8A1E26", shape: "berry" },
    hawthorn: { fill: "#C93438", stroke: "#6E181C", shape: "round" },
    green_grape: { fill: "#95C968", stroke: "#48742B", shape: "oval" },
    purple_grape: { fill: "#7A5299", stroke: "#422759", shape: "oval" },
    tangerine_seg: { fill: "#F0953C", stroke: "#995216", shape: "round" },
    kiwi_slice: { fill: "#78B852", stroke: "#3F6E24", shape: "round" },
    dragonfruit_wedge: { fill: "#E3528A", stroke: "#8A224B", shape: "round" },
    pineapple_chunk: { fill: "#F2C84B", stroke: "#9E7818", shape: "cube" },
    blueberry: { fill: "#4F6AA8", stroke: "#283966", shape: "round" },
    milk_skin_fold: { fill: "#FBF1DC", stroke: "#B89870", shape: "cube" },
    milk_skin_roll: { fill: "#F8EBD0", stroke: "#B29068", shape: "cube" },
    hawthorn_milk: { fill: "#D9565A", stroke: "#82262A", shape: "round" },
    cheese_cube: { fill: "#F7D97A", stroke: "#A88428", shape: "cube" },
    glutinous_ball: { fill: "#FAF6EE", stroke: "#B5A898", shape: "round" },
    osmanthus_cake: { fill: "#F3D28B", stroke: "#A67C32", shape: "cube" },
    red_date_walnut: { fill: "#8C3B34", stroke: "#4D1B18", shape: "oval" },
    marshmallow_twist: { fill: "#F6C8D6", stroke: "#B8788E", shape: "cube" }
  };

  function parseTanghuluPalette(item) {
    var r = (item && item.recipe && typeof item.recipe === "object") ? item.recipe : {};
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var fruits = [];
    if (Array.isArray(r.ingredientIds) && r.ingredientIds.length > 0) {
      for (var i = 0; i < Math.min(5, r.ingredientIds.length); i++) {
        fruits.push(THL_COLOR_MAP[r.ingredientIds[i]] || THL_COLOR_MAP.hawthorn);
      }
    } else {
      if (/草莓|红颜/.test(text)) fruits.push(THL_COLOR_MAP.strawberry);
      if (/青提|晴王|猕猴桃/.test(text)) fruits.push(THL_COLOR_MAP.green_grape);
      if (/葡萄|蓝莓/.test(text)) fruits.push(THL_COLOR_MAP.purple_grape);
      if (/奶皮|糯米|芝士|奶酪/.test(text)) fruits.push(THL_COLOR_MAP.milk_skin_fold);
      if (/橘|橙|凤梨|桂花/.test(text)) fruits.push(THL_COLOR_MAP.tangerine_seg);
      if (/山楂|红果/.test(text)) fruits.push(THL_COLOR_MAP.hawthorn);
      while (fruits.length < 4) {
        fruits.push(fruits.length % 2 === 0 ? THL_COLOR_MAP.strawberry : THL_COLOR_MAP.hawthorn);
      }
      fruits = fruits.slice(0, 4);
    }
    var glazeColor = "#FFF8E6";
    if (r.coatingId === "amber" || /琥珀|焦糖/.test(text)) glazeColor = "#F5B85B";
    else if (r.coatingId === "brown_sugar" || /红糖|黑糖/.test(text)) glazeColor = "#B86436";
    else if (r.coatingId === "strawberry" || /粉晶|草莓糖/.test(text)) glazeColor = "#F6A6B8";
    else if (r.coatingId === "blueberry" || /星空|蓝莓糖/.test(text)) glazeColor = "#9CB2E8";
    return { fruits: fruits, glazeColor: glazeColor };
  }

  function getCraftTanghuluHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-skewer-sprite" src="' + item.spriteDataUrl + '" alt="' + escHtml(item.name || "糖葫芦") + '">';
    }
    var pal = parseTanghuluPalette(item);
    var count = pal.fruits.length;
    var stepY = count >= 5 ? 19 : 23;
    var startY = count >= 5 ? 24 : 28;
    var bodies = "";
    for (var i = 0; i < count; i++) {
      var f = pal.fruits[i];
      var cy = startY + i * stepY;
      if (f.shape === "cube") {
        bodies += '<rect x="19" y="' + (cy - 9) + '" width="22" height="18" rx="5" fill="' + f.fill + '" stroke="' + f.stroke + '" stroke-width="1.6"/>';
      } else if (f.shape === "oval") {
        bodies += '<ellipse cx="30" cy="' + cy + '" rx="10.5" ry="11.5" fill="' + f.fill + '" stroke="' + f.stroke + '" stroke-width="1.6"/>';
      } else {
        bodies += '<circle cx="30" cy="' + cy + '" r="10.8" fill="' + f.fill + '" stroke="' + f.stroke + '" stroke-width="1.6"/>';
      }
      bodies += '<circle cx="26" cy="' + (cy - 4) + '" r="2.8" fill="#FFFFFF" opacity="0.82"/>';
    }
    return '' +
      '<svg viewBox="0 0 60 140">' +
      '<line x1="30" y1="7" x2="30" y2="134" stroke="#C89B5B" stroke-width="3.4" stroke-linecap="round"/>' +
      '<rect x="27.5" y="114" width="5" height="18" rx="2" fill="#B58446"/>' +
      bodies +
      '<path d="M18,22 Q13,44 18,66 Q14,88 19,106" fill="none" stroke="' + pal.glazeColor + '" stroke-width="2.2" stroke-opacity="0.78" stroke-linecap="round"/>' +
      '<path d="M41,26 Q45,48 41,70 Q44,88 40,104" fill="none" stroke="' + pal.glazeColor + '" stroke-width="1.4" stroke-opacity="0.58" stroke-linecap="round"/>' +
      '</svg>';
  }

  /* =========================================================================
     5. 蛋糕透明本体渲染（严禁回退海报卡片！优先 spriteDataUrl，否则按配方/描述动态矢量重绘）
     ========================================================================= */
  function parseCakePalette(item) {
    var r = (item && item.recipe && typeof item.recipe === "object") ? item.recipe : {};
    var text = ((item && item.name) || "") + " " + ((item && item.desc) || "");
    var body = "#FFF6EC";
    var top = "#FFFDF8";
    var drip = "#F2B8C2";
    var berry = "#D94E52";

    var fc = r.frostingColorId || "";
    if (fc === "blush" || /粉|草莓|树莓|胭脂|洛神|桃/.test(text)) { body = "#FAD8DF"; top = "#FCE7EC"; drip = "#E47E96"; }
    else if (fc === "pistachio" || /抹茶|开心果|青梅|竹|薄荷/.test(text)) { body = "#DCECD2"; top = "#EAF4E2"; drip = "#86B572"; }
    else if (fc === "taro" || /芋泥|紫|葡萄|紫苏/.test(text)) { body = "#E4D8F0"; top = "#EFE8F7"; drip = "#9E82C4"; }
    else if (fc === "cocoa" || /可可|巧|黑糖|摩卡|乌梅/.test(text)) { body = "#D9B8A6"; top = "#E8CFC0"; drip = "#6E4234"; }
    else if (fc === "butter" || /焦糖|芒|崖蜜|桂花|黄/.test(text)) { body = "#FBE9C4"; top = "#FDF2DA"; drip = "#D99442"; }

    if (r.dripGlazeId === "dark_choco" || /黑巧|甘纳许/.test(text)) drip = "#663B2E";
    else if (r.dripGlazeId === "matcha_glaze" || /抹茶淋面/.test(text)) drip = "#7BA866";
    else if (r.dripGlazeId === "caramel" || /焦糖淋|桂花蜜/.test(text)) drip = "#D68E3C";
    else if (r.dripGlazeId === "white_choco" || /白巧|牛乳/.test(text)) drip = "#FFFDF8";

    if (/蓝莓|石榴/.test(text)) berry = "#5368A6";
    else if (/芒|枇杷|橘/.test(text)) berry = "#EE9A3A";
    else if (/无花果|紫/.test(text)) berry = "#8C4D72";

    return { body: body, top: top, drip: drip, berry: berry };
  }

  function getCraftCakeHTML(item) {
    if (item && item.spriteDataUrl) {
      return '<img class="craft-cake-sprite" src="' + item.spriteDataUrl + '" alt="' + escHtml(item.name || "蛋糕") + '">';
    }
    var p = parseCakePalette(item);
    return '' +
      '<svg viewBox="0 0 88 96">' +
      '<!-- 瓷盘底座 -->' +
      '<ellipse cx="44" cy="83" rx="34" ry="8" fill="#EFE4DA" stroke="#6E535F" stroke-width="1.6"/>' +
      '<ellipse cx="44" cy="81" rx="28" ry="5" fill="#FFF9F2" opacity="0.8"/>' +
      '<!-- 底层蛋糕 -->' +
      '<rect x="15" y="48" width="58" height="31" rx="9" fill="' + p.body + '" stroke="#73535A" stroke-width="1.8"/>' +
      '<!-- 淋面滴落 -->' +
      '<path d="M15,55 Q21,66 27,57 Q33,69 39,58 Q45,67 51,57 Q57,68 63,57 Q68,64 73,55 L73,48 L15,48 Z" fill="' + p.drip + '" opacity="0.9"/>' +
      '<!-- 上层奶油顶 -->' +
      '<rect x="23" y="30" width="42" height="20" rx="7" fill="' + p.top + '" stroke="#73535A" stroke-width="1.6"/>' +
      '<!-- 裱花奶油珠边 -->' +
      '<circle cx="23" cy="49" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="33" cy="50" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="44" cy="50.5" r="3.6" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="55" cy="50" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<circle cx="65" cy="49" r="3.4" fill="#FFFDF9" stroke="#8C6A72" stroke-width="1"/>' +
      '<!-- 顶面鲜果与薄荷叶 -->' +
      '<ellipse cx="36" cy="27" rx="5.5" ry="3" transform="rotate(-24 36 27)" fill="#7EB56E" stroke="#456E38" stroke-width="1"/>' +
      '<ellipse cx="52" cy="27" rx="5.5" ry="3" transform="rotate(24 52 27)" fill="#7EB56E" stroke="#456E38" stroke-width="1"/>' +
      '<circle cx="34" cy="28" r="5" fill="' + p.berry + '" stroke="#5A222A" stroke-width="1.2"/>' +
      '<circle cx="54" cy="28" r="5" fill="' + p.berry + '" stroke="#5A222A" stroke-width="1.2"/>' +
      '<circle cx="44" cy="23" r="6" fill="' + p.berry + '" stroke="#5A222A" stroke-width="1.3"/>' +
      '<circle cx="42" cy="21" r="1.8" fill="#FFFFFF" opacity="0.85"/>' +
      '<!-- 食用金箔点缀 -->' +
      '<circle cx="29" cy="38" r="1.4" fill="#E8B94A"/>' +
      '<circle cx="58" cy="39" r="1.4" fill="#E8B94A"/>' +
      '</svg>';
  }

  /* =========================================================================
     5.5 历史旧作品海报自动抠图引擎（从已保存海报精确裁切玩家真实作品本体并去背景）
     ========================================================================= */
  var _posterSpriteCache = {};

  function extractTransparentSpriteFromPoster(posterDataUrl, kind) {
    return new Promise(function (resolve) {
      if (!posterDataUrl || typeof document === "undefined") {
        resolve("");
        return;
      }
      var cacheKey = kind + "::" + posterDataUrl.slice(0, 64) + "::" + posterDataUrl.length;
      if (_posterSpriteCache[cacheKey]) {
        resolve(_posterSpriteCache[cacheKey]);
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var iw = img.naturalWidth || img.width;
          var ih = img.naturalHeight || img.height;
          if (!iw || !ih) { resolve(""); return; }

          // 1. 按工坊海报精确版式裁切出“纯食物本体区域”（严格避开标题、外框、印章与底部贺卡）
          var sx, sy, sw, sh;
          if (kind === "cake") {
            sx = Math.round(iw * 0.10);
            sy = Math.round(ih * 0.125);
            sw = Math.round(iw * 0.80);
            sh = Math.round(ih * 0.605);
          } else {
            // tanghulu：画面框在 x:68..PW-68, y:68..1128（约 y: 5.5% ~ 69%）
            sx = Math.round(iw * 0.18);
            sy = Math.round(ih * 0.06);
            sw = Math.round(iw * 0.64);
            sh = Math.round(ih * 0.625);
          }

          var maxDim = 220;
          var sc = Math.min(maxDim / sw, maxDim / sh, 1);
          var cw = Math.max(48, Math.round(sw * sc));
          var ch = Math.max(48, Math.round(sh * sc));

          var cvs = document.createElement("canvas");
          cvs.width = cw;
          cvs.height = ch;
          var ctx = cvs.getContext("2d");
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);

          var imgData = ctx.getImageData(0, 0, cw, ch);
          var d = imgData.data;

          // 2. 逐行采样左右边缘像素作为该行渐变背景基准色
          var rowBgR = new Float32Array(ch);
          var rowBgG = new Float32Array(ch);
          var rowBgB = new Float32Array(ch);
          for (var y = 0; y < ch; y++) {
            var rSum = 0, gSum = 0, bSum = 0, cnt = 0;
            var samples = [0, 1, 2, cw - 3, cw - 2, cw - 1];
            for (var s = 0; s < samples.length; s++) {
              var x = samples[s];
              if (x < 0 || x >= cw) continue;
              var idx = (y * cw + x) * 4;
              if (d[idx + 3] < 20) continue;
              rSum += d[idx];
              gSum += d[idx + 1];
              bSum += d[idx + 2];
              cnt++;
            }
            if (cnt > 0) {
              rowBgR[y] = rSum / cnt;
              rowBgG[y] = gSum / cnt;
              rowBgB[y] = bSum / cnt;
            }
          }

          // 3. 四边 BFS 连通域洪水填充去背景（保留内部白色奶油/糖壳不被误删）
          var visited = new Uint8Array(cw * ch);
          var removed = new Uint8Array(cw * ch);
          var q = new Int32Array(cw * ch);
          var head = 0, tail = 0;
          var tol = kind === "cake" ? 26 : 34;

          function isBgPixel(x, y) {
            var p = (y * cw + x) * 4;
            if (d[p + 3] < 20) return true;
            var dr = d[p] - rowBgR[y];
            var dg = d[p + 1] - rowBgG[y];
            var db = d[p + 2] - rowBgB[y];
            return Math.sqrt(dr * dr + dg * dg + db * db) <= tol;
          }

          function enqueue(x, y) {
            var pos = y * cw + x;
            if (visited[pos]) return;
            if (!isBgPixel(x, y)) return;
            visited[pos] = 1;
            removed[pos] = 1;
            q[tail++] = pos;
          }

          for (var bx = 0; bx < cw; bx++) {
            enqueue(bx, 0);
            enqueue(bx, ch - 1);
          }
          for (var by = 0; by < ch; by++) {
            enqueue(0, by);
            enqueue(cw - 1, by);
          }

          while (head < tail) {
            var cur = q[head++];
            var cx = cur % cw;
            var cy = (cur - cx) / cw;
            if (cx > 0) enqueue(cx - 1, cy);
            if (cx < cw - 1) enqueue(cx + 1, cy);
            if (cy > 0) enqueue(cx, cy - 1);
            if (cy < ch - 1) enqueue(cx, cy + 1);
          }

          // 4. 应用透明通道并对前景边缘做 1px 柔和羽化
          var keptCount = 0;
          var minX = cw, minY = ch, maxX = 0, maxY = 0;
          for (var py = 0; py < ch; py++) {
            for (var px = 0; px < cw; px++) {
              var pos = py * cw + px;
              var p4 = pos * 4;
              if (removed[pos]) {
                d[p4 + 3] = 0;
              } else {
                // 检查 4 邻域是否贴着透明背景，轻微羽化消除锯齿
                var adjRemoved =
                  (px > 0 && removed[pos - 1]) ||
                  (px < cw - 1 && removed[pos + 1]) ||
                  (py > 0 && removed[pos - cw]) ||
                  (py < ch - 1 && removed[pos + cw]);
                if (adjRemoved) {
                  var dr2 = d[p4] - rowBgR[py];
                  var dg2 = d[p4 + 1] - rowBgG[py];
                  var db2 = d[p4 + 2] - rowBgB[py];
                  var dist2 = Math.sqrt(dr2 * dr2 + dg2 * dg2 + db2 * db2);
                  if (dist2 < tol * 1.45) {
                    d[p4 + 3] = Math.round(d[p4 + 3] * 0.45);
                  }
                }
                if (d[p4 + 3] > 28) {
                  keptCount++;
                  if (px < minX) minX = px;
                  if (px > maxX) maxX = px;
                  if (py < minY) minY = py;
                  if (py > maxY) maxY = py;
                }
              }
            }
          }

          ctx.putImageData(imgData, 0, 0);

          // 5. 若遇到深色纹理砖墙背景导致去背面积极小，则采用柔和椭圆透明渐隐裁切，确保依然显示玩家真实成品而非卡片框
          var keptRatio = keptCount / (cw * ch);
          var outCvs = document.createElement("canvas");
          if (keptRatio > 0.90) {
            outCvs.width = cw;
            outCvs.height = ch;
            var octx = outCvs.getContext("2d");
            octx.save();
            octx.beginPath();
            octx.ellipse(cw * 0.5, ch * 0.5, cw * 0.46, ch * 0.47, 0, 0, Math.PI * 2);
            octx.clip();
            octx.drawImage(cvs, 0, 0);
            octx.restore();
          } else if (maxX > minX && maxY > minY) {
            var pad = 4;
            var rx = Math.max(0, minX - pad);
            var ry = Math.max(0, minY - pad);
            var rw = Math.min(cw - rx, maxX - minX + pad * 2);
            var rh = Math.min(ch - ry, maxY - minY + pad * 2);
            outCvs.width = rw;
            outCvs.height = rh;
            outCvs.getContext("2d").drawImage(cvs, rx, ry, rw, rh, 0, 0, rw, rh);
          } else {
            resolve("");
            return;
          }

          var resultUrl = outCvs.toDataURL("image/png");
          _posterSpriteCache[cacheKey] = resultUrl;
          resolve(resultUrl);
        } catch (_) {
          resolve("");
        }
      };
      img.onerror = function () { resolve(""); };
      img.src = posterDataUrl;
    });
  }

  /* =========================================================================
     6. 按需 Canvas 粒子特效：仅对当前激活台面绘制，隐藏台面零 GPU/CPU 开销
     ========================================================================= */
  function startStationFxLoop(getActiveMode) {
    if (typeof document === "undefined" || typeof requestAnimationFrame === "undefined") return;
    var configs = [
      { id: "tanghulu-canvas-0", mode: "tanghulu", kind: "syrup" },
      { id: "tanghulu-canvas-1", mode: "tanghulu", kind: "frost" },
      { id: "cake-canvas-0", mode: "cake", kind: "warm" },
      { id: "cake-canvas-1", mode: "cake", kind: "sparkle" }
    ];
    var instances = configs.map(function (cfg) {
      var cvs = document.getElementById(cfg.id);
      if (!cvs) return null;
      var ctx = cvs.getContext("2d");
      var particles = [];
      for (var i = 0; i < 12; i++) {
        particles.push({
          x: 0.22 + Math.random() * 0.56,
          y: 0.25 + Math.random() * 0.52,
          r: 1.8 + Math.random() * 3.0,
          sp: 0.003 + Math.random() * 0.005,
          ph: Math.random() * Math.PI * 2
        });
      }
      return { cfg: cfg, cvs: cvs, ctx: ctx, particles: particles };
    }).filter(Boolean);

    function frame() {
      var active = typeof getActiveMode === "function" ? getActiveMode() : "";
      for (var i = 0; i < instances.length; i++) {
        var inst = instances[i];
        if (inst.cfg.mode !== active) continue;
        var w = inst.cvs.width = inst.cvs.clientWidth || 160;
        var h = inst.cvs.height = inst.cvs.clientHeight || 120;
        inst.ctx.clearRect(0, 0, w, h);
        for (var j = 0; j < inst.particles.length; j++) {
          var p = inst.particles[j];
          p.y -= p.sp;
          p.ph += 0.06;
          if (p.y < 0.16) {
            p.y = 0.68 + Math.random() * 0.12;
            p.x = 0.24 + Math.random() * 0.52;
          }
          var px = (p.x + Math.sin(p.ph) * 0.025) * w;
          var py = p.y * h;
          inst.ctx.beginPath();
          if (inst.cfg.kind === "syrup") {
            // 圆形熬糖锅里翻涌的琥珀糖泡
            inst.ctx.strokeStyle = "rgba(255, 240, 198, 0.72)";
            inst.ctx.fillStyle = "rgba(248, 200, 112, 0.42)";
            inst.ctx.lineWidth = 1.1;
            inst.ctx.arc(px, py, p.r, 0, Math.PI * 2);
            inst.ctx.fill();
            inst.ctx.stroke();
          } else if (inst.cfg.kind === "frost") {
            inst.ctx.fillStyle = "rgba(218, 246, 242, 0.58)";
            inst.ctx.arc(px, py, p.r * 0.9, 0, Math.PI * 2);
            inst.ctx.fill();
          } else if (inst.cfg.kind === "warm") {
            inst.ctx.fillStyle = "rgba(248, 212, 166, 0.40)";
            inst.ctx.arc(px, py, p.r * 1.1, 0, Math.PI * 2);
            inst.ctx.fill();
          } else {
            inst.ctx.fillStyle = "rgba(232, 224, 255, 0.62)";
            inst.ctx.arc(px, py, p.r * 0.8, 0, Math.PI * 2);
            inst.ctx.fill();
          }
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  global.HanStallStations = {
    STATION_META: STATION_META,
    buildTanghuluStationsHTML: buildTanghuluStationsHTML,
    buildCakeStationsHTML: buildCakeStationsHTML,
    getCraftTanghuluHTML: getCraftTanghuluHTML,
    getCraftCakeHTML: getCraftCakeHTML,
    extractTransparentSpriteFromPoster: extractTransparentSpriteFromPoster,
    playTanghuluSound: playTanghuluSound,
    startStationFxLoop: startStationFxLoop
  };
})(typeof window !== "undefined" ? window : globalThis);
