/* ============================================================================
 * Spine 骨骼动捕与口型驱动内核 (Milvus/spine_rig_driver.js)
 * ----------------------------------------------------------------------------
 * 架构红线：0 行改动 Milvus/app.min.js；纯数学与骨骼增量拦截内核
 * 核心能力：
 *  1) 兼容 Spine 3.8 / 4.1 / 4.2 / 4.3（原样透传 updateWorldTransform 参数）
 *  2) 相对增量叠加（不覆写原 idle 待机动画）
 *  3) 头部 3 轴 + 头发二阶弹簧阻尼物理 + 眼/嘴三层驱动（叠轨动画 / 切插槽附件 / 骨骼缩放）+ 双臂安全限幅
 *  4) 内置 autoGuessRigMap：在用户手动标注前，先对常见中/英/日命名做保守自动预猜
 * ============================================================================ */
(function (global) {
  "use strict";

  if (global.__MILVUS_SPINE_RIG_DRIVER_LOADED__) return;
  global.__MILVUS_SPINE_RIG_DRIVER_LOADED__ = true;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function findBone(skeleton, name) {
    if (!skeleton || !name) return null;
    if (typeof skeleton.findBone === "function") {
      try {
        var b = skeleton.findBone(name);
        if (b) return b;
      } catch (_) {}
    }
    var list = skeleton.bones || [];
    for (var i = 0; i < list.length; i++) {
      var bn = list[i] && list[i].data && list[i].data.name;
      if (bn === name) return list[i];
    }
    return null;
  }

  function listSlotAttachments(skeleton, slotName) {
    var out = [];
    if (!skeleton || !slotName || !skeleton.data) return out;
    var slotIdx = -1;
    var slots = skeleton.slots || [];
    for (var i = 0; i < slots.length; i++) {
      if (slots[i] && slots[i].data && slots[i].data.name === slotName) {
        slotIdx = i;
        break;
      }
    }
    if (slotIdx < 0) return out;
    var seen = {};
    var addFromSkin = function (skin) {
      if (!skin) return;
      if (typeof skin.getAttachments === "function") {
        try {
          var entries = skin.getAttachments();
          for (var j = 0; j < entries.length; j++) {
            var e = entries[j];
            if (e && e.slotIndex === slotIdx && e.name && !seen[e.name]) {
              seen[e.name] = true;
              out.push(e.name);
            }
          }
        } catch (_) {}
      } else if (skin.attachments && skin.attachments[slotIdx]) {
        var map = skin.attachments[slotIdx];
        Object.keys(map).forEach(function (k) {
          if (!seen[k]) { seen[k] = true; out.push(k); }
        });
      }
    };
    addFromSkin(skeleton.skin);
    addFromSkin(skeleton.data.defaultSkin);
    if (Array.isArray(skeleton.data.skins)) {
      skeleton.data.skins.forEach(addFromSkin);
    }
    return out;
  }

  /**
   * 自动保守预猜常见中/英/日 Spine 骨骼与插槽命名
   */
  function autoGuessRigMap(skeleton, animNames) {
    var map = {
      version: 1,
      autoGuessed: true,
      head: null,
      neck: null,
      eyeL: null,
      eyeR: null,
      mouth: null,
      armL: null,
      armR: null,
      hair: [],
      torso: null
    };
    if (!skeleton || !Array.isArray(skeleton.bones)) return map;

    var bones = skeleton.bones
      .map(function (b) { return b && b.data && b.data.name ? String(b.data.name) : ""; })
      .filter(function (n) { return n && !/^root$/i.test(n); });

    var pickBone = function (re, excludeRe) {
      for (var i = 0; i < bones.length; i++) {
        var n = bones[i];
        if (re.test(n) && (!excludeRe || !excludeRe.test(n))) return n;
      }
      return "";
    };

    var headB = pickBone(/(^|[_\-\s])(head|tou|atama|顔|头)([_\-\s0-9]|$)/i, /hair|fa|ear|eye|mouth|brow|hat/i);
    if (headB) map.head = { bone: headB, sensitivity: 1.0, invertX: false };

    var neckB = pickBone(/(^|[_\-\s])(neck|bozi|kubi|脖|颈)([_\-\s0-9]|$)/i);
    if (neckB) map.neck = { bone: neckB };

    var torsoB = pickBone(/(^|[_\-\s])(chest|torso|body|shen|胸|身)([_\-\s0-9]|$)/i, /hair|arm|leg/i);
    if (torsoB) map.torso = { bone: torsoB };

    var eyeLB = pickBone(/(eye.*l|l.*eye|left.*eye|zuoyan|左眼|目.*l)/i, /brow|lash/i);
    var eyeRB = pickBone(/(eye.*r|r.*eye|right.*eye|youyan|右眼|目.*r)/i, /brow|lash/i);
    var eyeSingle = !eyeLB && !eyeRB ? pickBone(/(^|[_\-\s])(eye|eyes|yan|眼|目)([_\-\s0-9]|$)/i, /brow|lash/i) : "";

    var anims = Array.isArray(animNames) ? animNames : [];
    var blinkAnim = anims.find(function (a) { return /blink|zhayan|眨眼|まばたき/i.test(a); }) || "";
    var talkAnim = anims.find(function (a) { return /talk|speak|mouth|shuo|说话|口パク/i.test(a); }) || "";

    if (blinkAnim) {
      map.eyeL = { mode: "anim", bone: eyeLB || eyeSingle, animName: blinkAnim };
    } else if (eyeLB || eyeSingle) {
      map.eyeL = { mode: "bone", bone: eyeLB || eyeSingle };
    }
    if (!blinkAnim && eyeRB) {
      map.eyeR = { mode: "bone", bone: eyeRB };
    }

    var mouthB = pickBone(/(^|[_\-\s])(mouth|zui|lip|kuchi|嘴|口)([_\-\s0-9]|$)/i);
    if (talkAnim) {
      map.mouth = { mode: "anim", bone: mouthB, animName: talkAnim };
    } else if (mouthB) {
      map.mouth = { mode: "bone", bone: mouthB };
    }

    var armLB = pickBone(/(arm.*l|l.*arm|left.*arm|zuoshou|左臂|左手|腕.*l)/i);
    var armRB = pickBone(/(arm.*r|r.*arm|right.*arm|youshou|右臂|右手|腕.*r)/i);
    if (armLB) map.armL = { bone: armLB, maxDeg: 22 };
    if (armRB) map.armR = { bone: armRB, maxDeg: 22 };

    // 头发/刘海/马尾（最多自动收集 6 根）
    for (var h = 0; h < bones.length && map.hair.length < 6; h++) {
      if (/(hair|liuhai|mawei|ponytail|bangs|fa_|toufa|发|髪)/i.test(bones[h])) {
        map.hair.push(bones[h]);
      }
    }

    return map;
  }

  function createDriver(opts) {
    var skeleton = opts && opts.skeleton;
    var animationState = opts && opts.animationState;
    var rigMap = (opts && opts.rigMap) || autoGuessRigMap(skeleton, opts && opts.animNames);

    if (!skeleton || typeof skeleton.updateWorldTransform !== "function") {
      return {
        setCallFrame: function () {},
        setRigMap: function () {},
        triggerPreviewBone: function () {},
        getRigMap: function () { return rigMap; },
        detach: function () {}
      };
    }

    var origUpdateWorldTransform = skeleton.updateWorldTransform;
    var detached = false;
    var callFrame = null;
    var lastNowMs = Date.now();
    var lastHeadRoll = 0;
    var lastBlinkActive = false;
    var lastTalkAnimActive = false;

    // 头发二阶弹簧物理状态表 { [boneName]: { angle, vel } }
    var hairSprings = {};
    // 标注向导单骨试动预览状态
    var previewState = { boneName: "", partKey: "", untilMs: 0 };

    function safeSetAttachment(slotName, attName) {
      if (!slotName || !attName) return;
      try {
        if (typeof skeleton.setAttachment === "function") {
          skeleton.setAttachment(slotName, attName);
        }
      } catch (_) {}
    }

    function applyEyeControl(cfg, blinkVal) {
      if (!cfg) return;
      var mode = cfg.mode || "bone";
      if (mode === "anim" && cfg.animName && animationState && typeof animationState.setAnimation === "function") {
        var isBlink = blinkVal > 0.55;
        if (isBlink && !lastBlinkActive) {
          try { animationState.setAnimation(1, cfg.animName, false); } catch (_) {}
        }
        lastBlinkActive = isBlink;
        return;
      }
      if (mode === "slot" && cfg.slot) {
        if (blinkVal > 0.5 && cfg.closedAttachment) {
          safeSetAttachment(cfg.slot, cfg.closedAttachment);
        } else if (cfg.openAttachment) {
          safeSetAttachment(cfg.slot, cfg.openAttachment);
        }
        return;
      }
      if (cfg.bone) {
        var b = findBone(skeleton, cfg.bone);
        if (b && typeof b.scaleY === "number") {
          b.scaleY *= clamp(1 - blinkVal * 0.88, 0.08, 1.05);
        }
      }
    }

    function applyMouthControl(cfg, lipLevel, speaking) {
      if (!cfg) return;
      var mode = cfg.mode || "bone";
      if (mode === "anim" && cfg.animName && animationState && typeof animationState.setAnimation === "function") {
        var active = Boolean(speaking || lipLevel > 0.15);
        if (active && !lastTalkAnimActive) {
          try { animationState.setAnimation(2, cfg.animName, true); } catch (_) {}
        } else if (!active && lastTalkAnimActive) {
          try {
            if (typeof animationState.clearTrack === "function") animationState.clearTrack(2);
          } catch (_) {}
        }
        lastTalkAnimActive = active;
        return;
      }
      if (mode === "slot" && cfg.slot) {
        if (lipLevel > 0.55 && (cfg.wideAttachment || cfg.openAttachment)) {
          safeSetAttachment(cfg.slot, cfg.wideAttachment || cfg.openAttachment);
        } else if (lipLevel > 0.14 && cfg.openAttachment) {
          safeSetAttachment(cfg.slot, cfg.openAttachment);
        } else if (cfg.closedAttachment) {
          safeSetAttachment(cfg.slot, cfg.closedAttachment);
        }
        return;
      }
      if (cfg.bone) {
        var b = findBone(skeleton, cfg.bone);
        if (b && typeof b.scaleY === "number") {
          var openFactor = clamp(lipLevel, 0, 1);
          b.scaleY *= (1 + openFactor * 0.48);
          if (typeof b.y === "number") b.y -= openFactor * 1.6;
        }
      }
    }

    function applyRigDeltas() {
      var nowMs = Date.now();
      var dt = clamp((nowMs - lastNowMs) * 0.001, 0.004, 0.05);
      lastNowMs = nowMs;
      var nowSec = nowMs * 0.001;

      // 1) 标注工坊单骨试动预览（优先级最高）
      if (previewState.boneName && nowMs < previewState.untilMs) {
        var pb = findBone(skeleton, previewState.boneName);
        if (pb) {
          var phase = Math.sin(nowSec * 16);
          if (previewState.partKey === "eyeL" || previewState.partKey === "eyeR") {
            pb.scaleY *= clamp(1 - Math.abs(phase) * 0.82, 0.12, 1);
          } else if (previewState.partKey === "mouth") {
            pb.scaleY *= (1 + Math.abs(phase) * 0.55);
          } else {
            pb.rotation += phase * 14;
          }
        }
        return;
      }

      if (!rigMap) return;

      // 若没有外部视频/联播帧，提供柔和自然的主屏自动眨眼与微呼吸
      var cf = callFrame;
      var blinkCycle = nowSec % 4.1;
      var autoBlink = blinkCycle > 3.92 ? Math.sin(((blinkCycle - 3.92) / 0.18) * Math.PI) : 0;

      var headYaw = cf ? clamp(Number(cf.headYaw) || 0, -1, 1) : 0;
      var headPitch = cf ? clamp(Number(cf.headPitch) || 0, -1, 1) : 0;
      var headRoll = cf ? clamp(Number(cf.headRoll) || 0, -1, 1) : 0;
      var blinkVal = cf ? clamp(Number(cf.blink) || 0, 0, 1) : autoBlink;
      var blinkL = cf && typeof cf.blinkLeft === "number" ? clamp(cf.blinkLeft, 0, 1) : blinkVal;
      var blinkR = cf && typeof cf.blinkRight === "number" ? clamp(cf.blinkRight, 0, 1) : blinkVal;
      var speaking = Boolean(cf && cf.speaking);
      var lipLevel = cf && cf.lip && cf.lip.active ? clamp(Number(cf.lip.level || cf.lip.aa) || 0, 0, 1) : 0;
      var gesture = (cf && cf.gesture) || "idle";

      // 2) 头部 / 颈部增量叠加
      var headDeltaDeg = 0;
      if (rigMap.head && rigMap.head.bone) {
        var hb = findBone(skeleton, rigMap.head.bone);
        if (hb) {
          var sens = clamp(Number(rigMap.head.sensitivity) || 1.0, 0.2, 2.0);
          var dir = rigMap.head.invertX ? -1 : 1;
          headDeltaDeg = clamp((headRoll * 18 + headYaw * 6) * sens * dir, -24, 24);
          hb.rotation += headDeltaDeg;
          hb.x += headYaw * 5.5 * sens * dir;
          hb.y += -headPitch * 4.2 * sens;
        }
      }
      if (rigMap.neck && rigMap.neck.bone) {
        var nb = findBone(skeleton, rigMap.neck.bone);
        if (nb) nb.rotation += headDeltaDeg * 0.35;
      }

      // 3) 头发二阶弹簧阻尼物理（跟随头部角加速度滞后甩动）
      var headVel = (headDeltaDeg - lastHeadRoll) / dt;
      lastHeadRoll = headDeltaDeg;
      var hairList = Array.isArray(rigMap.hair) ? rigMap.hair : [];
      for (var i = 0; i < hairList.length; i++) {
        var hName = hairList[i];
        var hairBone = findBone(skeleton, hName);
        if (!hairBone) continue;
        if (!hairSprings[hName]) hairSprings[hName] = { angle: 0, vel: 0 };
        var st = hairSprings[hName];
        var targetA = clamp(-headDeltaDeg * 0.55 - headVel * 0.035, -26, 26);
        var stiffness = 78 + (i % 3) * 14;
        var damping = 8.5;
        var acc = (targetA - st.angle) * stiffness - st.vel * damping;
        st.vel += acc * dt;
        st.angle = clamp(st.angle + st.vel * dt, -30, 30);
        hairBone.rotation += st.angle;
      }

      // 4) 眼睛三层控制
      applyEyeControl(rigMap.eyeL, blinkL);
      if (rigMap.eyeR && (!rigMap.eyeL || rigMap.eyeL.mode !== "anim")) {
        applyEyeControl(rigMap.eyeR, blinkR);
      }

      // 5) 嘴巴三层控制
      applyMouthControl(rigMap.mouth, lipLevel, speaking);

      // 6) 左右臂安全限幅摆动
      var waveSwing = gesture === "wave" || gesture === "cheer"
        ? Math.sin(nowSec * 9.5) * 18
        : (speaking ? Math.sin(nowSec * 3.8) * (4 + lipLevel * 6) : 0);
      if (rigMap.armL && rigMap.armL.bone) {
        var al = findBone(skeleton, rigMap.armL.bone);
        if (al) {
          var maxL = clamp(Number(rigMap.armL.maxDeg) || 22, 5, 45);
          al.rotation += clamp(waveSwing, -maxL, maxL);
        }
      }
      if (rigMap.armR && rigMap.armR.bone) {
        var ar = findBone(skeleton, rigMap.armR.bone);
        if (ar) {
          var maxR = clamp(Number(rigMap.armR.maxDeg) || 22, 5, 45);
          ar.rotation += clamp(-waveSwing * 0.8, -maxR, maxR);
        }
      }

      // 7) 躯干呼吸微起伏
      if (rigMap.torso && rigMap.torso.bone) {
        var tb = findBone(skeleton, rigMap.torso.bone);
        if (tb && typeof tb.scaleY === "number") {
          tb.scaleY *= (1 + Math.sin(nowSec * 2.1) * 0.012);
        }
      }
    }

    // 包装 updateWorldTransform：原样透传参数，天然兼容 Spine 3.8 / 4.1 / 4.2 / 4.3
    skeleton.updateWorldTransform = function () {
      if (!detached) {
        try { applyRigDeltas(); } catch (_) {}
      }
      return origUpdateWorldTransform.apply(this, arguments);
    };

    return {
      setCallFrame: function (frame) {
        callFrame = frame || null;
      },
      setRigMap: function (nextMap) {
        rigMap = nextMap || autoGuessRigMap(skeleton);
        hairSprings = {};
      },
      triggerPreviewBone: function (boneName, partKey, durationMs) {
        previewState.boneName = String(boneName || "");
        previewState.partKey = String(partKey || "");
        previewState.untilMs = Date.now() + (Number(durationMs) || 900);
      },
      getRigMap: function () {
        return rigMap;
      },
      detach: function () {
        if (detached) return;
        detached = true;
        try { skeleton.updateWorldTransform = origUpdateWorldTransform; } catch (_) {}
        hairSprings = {};
        callFrame = null;
      }
    };
  }

  global.SpineRigDriver = {
    version: "1.0.0",
    autoGuessRigMap: autoGuessRigMap,
    listSlotAttachments: listSlotAttachments,
    createDriver: createDriver
  };
})(typeof window !== "undefined" ? window : globalThis);

