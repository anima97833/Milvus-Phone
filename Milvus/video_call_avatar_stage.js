/* ============================================================================
 * 传讯视频通话 · 桌宠全模型统一舞台 (NuoVideoCallAvatarStage)
 * ----------------------------------------------------------------------------
 * 100% 复用桌面宠物底座（VRM/GLB、Live2D、Spine、棉花娃娃、序列帧/敲击桌宠）：
 *  - 自动在通话期间暂停主屏桌宠渲染，防止移动端 WebGL Context Lost
 *  - 由 NuoVideoCallDirector + NuoVideoCallLipSync 每帧驱动表情、肢体动作与口型
 *  - 支持拖拽平移、滚轮/按钮缩放、一键脸部特写/全身切换，并持久化到视频通话 IDB
 *  - 提供 NuoVideoCallPetPickerModal 形象绑定弹窗，一键绑定或切回静态立绘
 * ============================================================================ */
(function (global) {
  "use strict";

  var activeStageCount = 0;

  function acquireDesktopPetPause() {
    activeStageCount++;
    try {
      if (activeStageCount === 1 && global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(true);
      }
    } catch (_) {}
  }

  function releaseDesktopPetPause() {
    activeStageCount = Math.max(0, activeStageCount - 1);
    try {
      if (activeStageCount === 0 && global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(false);
      }
    } catch (_) {}
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function getPetTypeBadge(pet) {
    if (!pet) return "形象";
    if (pet.type === "glb") return (pet.meta && pet.meta.isVrm) || (pet.files && pet.files.isVrm) ? "3D VRM" : "3D GLB";
    if (pet.type === "live2d") return "Live2D";
    if (pet.type === "spine") return "Spine";
    if (pet.type === "cotton") return "棉花娃娃";
    if (pet.type === "frames") {
      if (pet.meta && pet.meta.isClicker) return "敲击桌宠";
      return "序列帧/GIF";
    }
    return pet.type || "桌宠";
  }

  var EMOTION_BADGE = {
    happy: "😊 开心",
    angry: "😠 恼怒",
    sad: "🥺 委屈",
    surprised: "😮 惊讶",
    relaxed: "😌 柔和"
  };

  function NuoVideoCallAvatarStage(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var petId = props.petId || "";
    var isSpeaking = Boolean(props.isSpeaking);
    var latestText = props.latestText || "";
    var latestAction = props.latestAction || "";
    var turnSeq = props.turnSeq || 0;
    var isSolo = Boolean(props.isSolo);
    var faceTrackMode = Boolean(props.faceTrackMode);
    var faceTrackSource = props.faceTrackSource || null;
    var compactPip = Boolean(props.compactPip);
    var onSaveFraming = props.onSaveFraming;
    var onOpenPicker = props.onOpenPicker;
    var onFaceTrackError = props.onFaceTrackError;

    var defaultFraming = (props.framing && typeof props.framing === "object")
      ? { scale: Number(props.framing.scale) || (compactPip ? 1.55 : 1.15), offsetX: Number(props.framing.offsetX) || 0, offsetY: Number(props.framing.offsetY) || (compactPip ? -0.18 : 0.08) }
      : { scale: compactPip ? 1.55 : 1.15, offsetX: 0, offsetY: compactPip ? -0.18 : 0.08 };

    var _f = useState(defaultFraming);
    var framing = _f[0], setFraming = _f[1];
    var _cm = useState(false);
    var closeUpMode = _cm[0], setCloseUpMode = _cm[1];
    var _st = useState("loading"); // loading | ready | error | missing
    var loadStatus = _st[0], setLoadStatus = _st[1];
    var _err = useState("");
    var errMsg = _err[0], setErrMsg = _err[1];
    var _petMeta = useState(null);
    var petMeta = _petMeta[0], setPetMeta = _petMeta[1];
    var _emo = useState("");
    var liveEmotion = _emo[0], setLiveEmotion = _emo[1];
    var _ctrl = useState(false);
    var showControls = _ctrl[0], setShowControls = _ctrl[1];
    var _ftStatus = useState("");
    var faceTrackStatus = _ftStatus[0], setFaceTrackStatus = _ftStatus[1];

    var wrapRef = useRef(null);
    var mountRef = useRef(null);
    var adapterRef = useRef(null);
    var directorRef = useRef(null);
    var lipRef = useRef(null);
    var trackerRef = useRef(null);
    var rafRef = useRef(0);
    var framingRef = useRef(framing);
    var closeUpRef = useRef(closeUpMode);
    var dragRef = useRef(null);
    var saveTimerRef = useRef(null);
    var lastClipSentRef = useRef("idle");
    var lastEmoBadgeRef = useRef("");

    framingRef.current = framing;
    closeUpRef.current = closeUpMode;

    // 同步外部切换角色时传入的 framing
    useEffect(function () {
      if (props.framing && typeof props.framing === "object") {
        setFraming({
          scale: Number(props.framing.scale) || 1.15,
          offsetX: Number(props.framing.offsetX) || 0,
          offsetY: Number(props.framing.offsetY) || 0.08
        });
      }
    }, [props.charId, petId]);

    function scheduleSaveFraming(nextF) {
      if (typeof onSaveFraming !== "function") return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(function () {
        onSaveFraming({ avatarFraming: nextF });
      }, 320);
    }

    // 暂停/恢复主屏桌宠
    useEffect(function () {
      acquireDesktopPetPause();
      return function () {
        releaseDesktopPetPause();
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      };
    }, []);

    // 挂载桌宠模型 + 启动导演与口型驱动循环
    useEffect(function () {
      var alive = true;
      setLoadStatus("loading");
      setErrMsg("");

      if (!directorRef.current && global.NuoVideoCallDirector) {
        directorRef.current = global.NuoVideoCallDirector.createDirectorSession();
      }
      if (!lipRef.current && global.NuoVideoCallLipSync) {
        lipRef.current = global.NuoVideoCallLipSync.createLipSyncFeed();
      }

      var cleanupResize = null;

      async function boot() {
        try {
          var store = global.HomeDollPetStore;
          var engine = global.HomeDollPetEngine;
          if (!store || typeof store.listAllPets !== "function" || !engine || typeof engine.getAdapterFactory !== "function") {
            throw new Error("桌宠引擎尚未就绪");
          }
          var allPets = await store.listAllPets();
          var pet = allPets.find(function (p) { return p && p.id === petId; });
          if (!alive) return;
          if (!pet) {
            setPetMeta(null);
            setLoadStatus("missing");
            return;
          }
          setPetMeta({ id: pet.id, name: pet.name, type: pet.type, badge: getPetTypeBadge(pet) });

          var factory = engine.getAdapterFactory(pet.type);
          if (!factory) {
            throw new Error("暂不支持该类型模型：" + pet.type);
          }

          var container = mountRef.current;
          if (!container) return;
          var rect = container.getBoundingClientRect();
          var w = Math.max(110, Math.round(rect.width || (compactPip ? 140 : isSolo ? 360 : 220)));
          var hPx = Math.max(130, Math.round(rect.height || (compactPip ? 180 : isSolo ? 480 : 240)));

          var adapter = factory();
          adapterRef.current = adapter;
          await adapter.mount(container, pet, {
            width: w,
            height: hPx,
            scale: 1,
            initialClip: "idle",
            videoCallMode: true,
            maxDpr: compactPip ? 1.5 : 2
          });
          if (!alive) {
            try { adapter.destroy && adapter.destroy(); } catch (_) {}
            adapterRef.current = null;
            return;
          }

          setLoadStatus("ready");

          // 若启用我方面捕模式，懒加载并启动 MediaPipe Face Landmarker
          if (faceTrackMode && global.NuoVideoCallFaceTrack) {
            var tracker = global.NuoVideoCallFaceTrack.createFaceTrackerSession({
              lowPower: compactPip,
              onStatus: function (s) { if (alive) setFaceTrackStatus(s); }
            });
            trackerRef.current = tracker;
            tracker.start(faceTrackSource).catch(function (ftErr) {
              if (!alive) return;
              var msg = (ftErr && ftErr.message) || "面捕启动失败";
              setFaceTrackStatus("");
              if (typeof onFaceTrackError === "function") onFaceTrackError(msg);
            });
          }

          // 监听容器尺寸变化
          var handleResize = function () {
            if (!mountRef.current || !adapterRef.current || typeof adapterRef.current.resize !== "function") return;
            var r = mountRef.current.getBoundingClientRect();
            if (r.width > 40 && r.height > 40) {
              adapterRef.current.resize(Math.round(r.width), Math.round(r.height));
            }
          };
          if (typeof global.ResizeObserver === "function") {
            var ro = new global.ResizeObserver(handleResize);
            ro.observe(container);
            cleanupResize = function () { try { ro.disconnect(); } catch (_) {} };
          } else {
            global.addEventListener("resize", handleResize);
            cleanupResize = function () { global.removeEventListener("resize", handleResize); };
          }

          // 启动每帧驱动循环
          var tick = function () {
            if (!alive) return;
            var nowMs = Date.now();
            var trackedFrame = trackerRef.current ? trackerRef.current.getLatestFrame() : null;
            var lipSample = lipRef.current ? lipRef.current.sample(nowMs) : { active: false, level: 0, vowel: "aa", aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
            var frame = trackedFrame || (directorRef.current ? directorRef.current.step(nowMs, lipSample) : null);
            var ad = adapterRef.current;

            if (frame && ad) {
              var curF = framingRef.current;
              var effectiveFraming = closeUpRef.current
                ? { scale: clamp(curF.scale * 1.9, 2.2, 3.8), offsetX: curF.offsetX, offsetY: clamp(curF.offsetY - 0.52, -1.35, 0.85) }
                : curF;

              if (typeof ad.applyCallFrame === "function") {
                frame.framing = effectiveFraming;
                ad.applyCallFrame(frame);
              } else {
                // 对 Live2D / Spine / 棉花娃娃 / 序列帧等非 VRM 适配器做通用动作映射与镜头平移缩放
                var targetClip = "idle";
                if (frame.gesture === "wave" || frame.gesture === "cheer" || frame.gesture === "dance") targetClip = "wave";
                else if (frame.emotion === "happy" || frame.gesture === "wink") targetClip = "happy";
                else if (frame.gesture === "shy" || frame.emotion === "sad") targetClip = "shy";
                else if (frame.speaking) targetClip = "happy";
                if (targetClip !== lastClipSentRef.current && typeof ad.setAnimation === "function") {
                  lastClipSentRef.current = targetClip;
                  try { ad.setAnimation(targetClip); } catch (_) {}
                }
                if (mountRef.current) {
                  var bounceY = frame.speaking ? -Math.round((frame.lip.level || 0) * 6) : 0;
                  var tx = Math.round(effectiveFraming.offsetX * 140);
                  var ty = Math.round(-effectiveFraming.offsetY * 140) + bounceY;
                  mountRef.current.style.transform = "translate3d(" + tx + "px," + ty + "px,0) scale(" + effectiveFraming.scale.toFixed(3) + ")";
                }
              }

              var nextBadge = frame.emotionWeight > 0.25 && EMOTION_BADGE[frame.emotion] ? EMOTION_BADGE[frame.emotion] : "";
              if (nextBadge !== lastEmoBadgeRef.current) {
                lastEmoBadgeRef.current = nextBadge;
                setLiveEmotion(nextBadge);
              }
            }
            rafRef.current = global.requestAnimationFrame(tick);
          };
          rafRef.current = global.requestAnimationFrame(tick);
        } catch (err) {
          if (!alive) return;
          setErrMsg((err && err.message) || "形象加载失败");
          setLoadStatus("error");
        }
      }

      boot();

      return function () {
        alive = false;
        if (rafRef.current) {
          global.cancelAnimationFrame(rafRef.current);
          rafRef.current = 0;
        }
        if (cleanupResize) cleanupResize();
        if (trackerRef.current) {
          try { trackerRef.current.stop(); } catch (_) {}
          trackerRef.current = null;
        }
        if (adapterRef.current) {
          try { adapterRef.current.destroy && adapterRef.current.destroy(); } catch (_) {}
          adapterRef.current = null;
        }
        if (mountRef.current) {
          mountRef.current.style.transform = "";
          mountRef.current.innerHTML = "";
        }
      };
    }, [petId, faceTrackMode]);

    // 监听 AI 新一轮台词与发言状态，触发表演时间轴与口型
    useEffect(function () {
      if (directorRef.current) {
        directorRef.current.setSpeaking(isSpeaking);
      }
      if (isSpeaking && latestText) {
        if (directorRef.current) {
          directorRef.current.triggerText(latestText, latestAction);
        }
        if (lipRef.current) {
          lipRef.current.setSpeaking(true, latestText);
        }
      } else if (!isSpeaking && lipRef.current) {
        lipRef.current.setSpeaking(false);
      }
    }, [isSpeaking, latestText, latestAction, turnSeq]);

    // 拖拽调机位
    var onPointerDown = function (e) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      dragRef.current = {
        x: e.clientX,
        y: e.clientY,
        ox: framingRef.current.offsetX,
        oy: framingRef.current.offsetY,
        moved: false
      };
      try { e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
    };
    var onPointerMove = function (e) {
      if (!dragRef.current) return;
      var dx = e.clientX - dragRef.current.x;
      var dy = e.clientY - dragRef.current.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
      var rect = wrapRef.current ? wrapRef.current.getBoundingClientRect() : { width: 300, height: 400 };
      var nextF = {
        scale: framingRef.current.scale,
        offsetX: clamp(dragRef.current.ox + dx / Math.max(180, rect.width), -0.85, 0.85),
        offsetY: clamp(dragRef.current.oy - dy / Math.max(200, rect.height), -0.85, 0.85)
      };
      setFraming(nextF);
      scheduleSaveFraming(nextF);
    };
    var onPointerUp = function () {
      if (dragRef.current && !dragRef.current.moved) {
        setShowControls(function (v) { return !v; });
      }
      dragRef.current = null;
    };
    var onWheel = function (e) {
      e.preventDefault();
      var delta = e.deltaY < 0 ? 0.18 : -0.18;
      var nextF = {
        scale: clamp(Number((framingRef.current.scale + delta).toFixed(2)), 0.55, 4.0),
        offsetX: framingRef.current.offsetX,
        offsetY: framingRef.current.offsetY
      };
      setFraming(nextF);
      scheduleSaveFraming(nextF);
    };

    var adjustScale = function (delta) {
      var nextF = {
        scale: clamp(Number((framingRef.current.scale + delta).toFixed(2)), 0.55, 4.0),
        offsetX: framingRef.current.offsetX,
        offsetY: framingRef.current.offsetY
      };
      setFraming(nextF);
      scheduleSaveFraming(nextF);
    };

    var resetFraming = function () {
      var nextF = { scale: 1.15, offsetX: 0, offsetY: 0.08 };
      setCloseUpMode(false);
      setFraming(nextF);
      scheduleSaveFraming(nextF);
    };

    return h(
      "div",
      {
        ref: wrapRef,
        onPointerDown: onPointerDown,
        onPointerMove: onPointerMove,
        onPointerUp: onPointerUp,
        onPointerCancel: onPointerUp,
        onWheel: onWheel,
        onMouseEnter: function () { setShowControls(true); },
        onMouseLeave: function () { setShowControls(false); },
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 2,
          overflow: "hidden",
          cursor: dragRef.current ? "grabbing" : "grab",
          touchAction: "none",
          userSelect: "none"
        }
      },
      // 实际承载桌宠 WebGL/Canvas 的舞台层
      h("div", {
        ref: mountRef,
        "data-avatar-stage-id": props.charId || "",
        style: {
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
          transition: "transform 120ms ease-out"
        }
      }),

      // 加载中 / 缺失 / 错误提示
      loadStatus === "loading" &&
        h(
          "div",
          {
            style: {
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none"
            }
          },
          h(
            "div",
            {
              style: {
                padding: "6px 12px",
                borderRadius: "999px",
                background: "rgba(15,23,42,0.75)",
                border: "1px solid rgba(255,255,255,0.14)",
                fontSize: "12px",
                color: "#E2E8F0"
              }
            },
            "✨ 正在唤醒桌宠舞台…"
          )
        ),

      (loadStatus === "error" || loadStatus === "missing") &&
        h(
          "div",
          {
            style: {
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              background: "rgba(15,23,42,0.48)"
            }
          },
          h("div", { style: { fontSize: "12.5px", color: "#FCA5A5" } }, loadStatus === "missing" ? "绑定的桌宠已被移除" : ("模型加载失败：" + errMsg)),
          typeof onOpenPicker === "function" &&
            h(
              "button",
              {
                type: "button",
                className: "vce-pill-btn",
                onClick: function (e) { e.stopPropagation(); onOpenPicker(); }
              },
              "🎭 重新绑定桌宠形象"
            )
        ),

      // 左上角：模型类型 + 实时演出情绪气泡（迷你自拍画中画仅显示精简状态）
      loadStatus === "ready" && !compactPip &&
        h(
          "div",
          {
            style: {
              position: "absolute",
              top: "10px",
              left: "10px",
              zIndex: 6,
              display: "flex",
              alignItems: "center",
              gap: "6px",
              pointerEvents: "none"
            }
          },
          petMeta &&
            h(
              "span",
              {
                style: {
                  padding: "2px 8px",
                  borderRadius: "999px",
                  background: "rgba(15,23,42,0.68)",
                  border: "1px solid rgba(255,255,255,0.16)",
                  fontSize: "10.5px",
                  color: "#CBD5E1",
                  backdropFilter: "blur(6px)"
                }
              },
              (faceTrackMode ? "👁️ 面捕·" : "🎭 ") + petMeta.badge
            ),
          faceTrackMode && faceTrackStatus &&
            h(
              "span",
              {
                style: {
                  padding: "2px 8px",
                  borderRadius: "999px",
                  background: "rgba(16,185,129,0.72)",
                  border: "1px solid rgba(110,231,183,0.45)",
                  fontSize: "10.5px",
                  color: "#ECFDF5",
                  backdropFilter: "blur(6px)"
                }
              },
              faceTrackStatus
            ),
          !faceTrackMode && liveEmotion &&
            h(
              "span",
              {
                style: {
                  padding: "2px 8px",
                  borderRadius: "999px",
                  background: "rgba(37,99,235,0.72)",
                  border: "1px solid rgba(147,197,253,0.4)",
                  fontSize: "10.5px",
                  color: "#F8FAFC",
                  backdropFilter: "blur(6px)"
                }
              },
              liveEmotion
            )
        ),

      // 迷你自拍画中画：右上角提供超精简特写/全身一键切换按钮
      loadStatus === "ready" && compactPip &&
        h(
          "button",
          {
            type: "button",
            className: "vce-pill-btn",
            title: "切换特写 / 全身",
            onPointerDown: function (e) { e.stopPropagation(); },
            onClick: function (e) { e.stopPropagation(); setCloseUpMode(function (v) { return !v; }); },
            style: {
              position: "absolute",
              top: "4px",
              right: "4px",
              zIndex: 7,
              padding: "1px 5px",
              fontSize: "9.5px",
              background: closeUpMode ? "rgba(37,99,235,0.82)" : "rgba(15,23,42,0.72)",
              color: "#F8FAFC"
            }
          },
          closeUpMode ? "🧍" : "🔍"
        ),

      // 右上角：机位微调与换形象浮动工具条（迷你画中画隐藏以避免遮挡画面）
      loadStatus === "ready" && !compactPip &&
        h(
          "div",
          {
            onPointerDown: function (e) { e.stopPropagation(); },
            style: {
              position: "absolute",
              top: "10px",
              right: isSolo ? "122px" : "10px",
              zIndex: 6,
              display: "flex",
              alignItems: "center",
              gap: "4px",
              opacity: showControls ? 1 : 0.25,
              transition: "opacity 180ms ease"
            }
          },
          h(
            "button",
            {
              type: "button",
              className: "vce-pill-btn",
              title: "切换特写 / 全身机位",
              style: { padding: "3px 7px", fontSize: "11px", ...(closeUpMode ? { borderColor: "#60A5FA", color: "#BFDBFE" } : {}) },
              onClick: function (e) { e.stopPropagation(); setCloseUpMode(function (v) { return !v; }); }
            },
            closeUpMode ? "🧍 全身" : "🔍 特写"
          ),
          h(
            "button",
            {
              type: "button",
              className: "vce-pill-btn",
              title: "放大",
              style: { padding: "3px 6px", fontSize: "11px" },
              onClick: function (e) { e.stopPropagation(); adjustScale(0.24); }
            },
            "+"
          ),
          h(
            "button",
            {
              type: "button",
              className: "vce-pill-btn",
              title: "缩小",
              style: { padding: "3px 6px", fontSize: "11px" },
              onClick: function (e) { e.stopPropagation(); adjustScale(-0.24); }
            },
            "−"
          ),
          h(
            "button",
            {
              type: "button",
              className: "vce-pill-btn",
              title: "重置机位",
              style: { padding: "3px 6px", fontSize: "11px" },
              onClick: function (e) { e.stopPropagation(); resetFraming(); }
            },
            "↺"
          ),
          typeof onOpenPicker === "function" &&
            h(
              "button",
              {
                type: "button",
                className: "vce-pill-btn",
                title: "更换出镜桌宠或切回立绘",
                style: { padding: "3px 7px", fontSize: "11px" },
                onClick: function (e) { e.stopPropagation(); onOpenPicker(); }
              },
              "🎭"
            )
        )
    );
  }

  /**
   * 桌宠形象绑定弹窗（复用 HomeDollPetStore.listAllPets）
   */
  function NuoVideoCallPetPickerModal(props) {
    var React = global.React;
    if (!React || !props.open) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;

    var _list = useState([]);
    var pets = _list[0], setPets = _list[1];
    var _ld = useState(true);
    var loading = _ld[0], setLoading = _ld[1];

    useEffect(function () {
      if (!props.open) return;
      var alive = true;
      setLoading(true);
      var store = global.HomeDollPetStore;
      if (!store || typeof store.listAllPets !== "function") {
        setPets([]);
        setLoading(false);
        return;
      }
      store.listAllPets().then(function (list) {
        if (!alive) return;
        setPets(Array.isArray(list) ? list : []);
        setLoading(false);
      }).catch(function () {
        if (!alive) return;
        setPets([]);
        setLoading(false);
      });
      return function () { alive = false; };
    }, [props.open]);

    return h(
      "div",
      {
        onClick: props.onClose,
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 60,
          background: "rgba(2,6,23,0.72)",
          backdropFilter: "blur(6px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px"
        }
      },
      h(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            width: "min(440px, 94%)",
            maxHeight: "78vh",
            background: "#181A20",
            border: "1px solid rgba(255,255,255,0.14)",
            borderRadius: "16px",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            color: "#F1F5F9",
            boxShadow: "0 20px 50px rgba(0,0,0,0.55)"
          }
        },
        h(
          "div",
          {
            style: {
              padding: "12px 14px",
              borderBottom: "1px solid rgba(255,255,255,0.08)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px"
            }
          },
          h("div", { style: { fontWeight: 700, fontSize: "13.5px" } }, "🎭 为「" + (props.charName || "名士") + "」绑定 3D / 桌宠出镜形象"),
          h("button", { type: "button", className: "vce-pill-btn", onClick: props.onClose }, "关闭")
        ),
        h(
          "div",
          {
            style: {
              padding: "12px 14px",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              fontSize: "12.5px"
            }
          },
          h(
            "div",
            { style: { fontSize: "11.5px", color: "#94A3B8", lineHeight: 1.5 } },
            "直接复用你在主屏桌面宠物里导入的所有模型（VRM/GLB 3D、Live2D、Spine、棉花娃娃、序列帧/敲击桌宠）。通话时 AI 发言将自动驱动表情、肢体动作与实时口型；拖拽画面可调机位。"
          ),
          props.currentPetId &&
            h(
              "button",
              {
                type: "button",
                className: "vce-pill-btn",
                style: { alignSelf: "flex-start", borderColor: "#F59E0B", color: "#FDE68A" },
                onClick: function () { props.onSelectPet(""); }
              },
              "🖼️ 解除绑定，切回静态立绘 / 头像"
            ),
          loading
            ? h("div", { style: { padding: "24px 0", textAlign: "center", color: "#94A3B8" } }, "正在读取桌宠模型库…")
            : pets.length === 0
            ? h(
                "div",
                {
                  style: {
                    padding: "20px 12px",
                    textAlign: "center",
                    color: "#94A3B8",
                    background: "rgba(255,255,255,0.04)",
                    borderRadius: "10px",
                    lineHeight: 1.6
                  }
                },
                "桌宠库里还没有模型哦～请先回到主屏「桌面宠物」设置中导入 .vrm / .glb / Live2D / Spine / 序列帧或棉花娃娃，即可在此一键绑定出镜。"
              )
            : pets.map(function (p) {
                var selected = p.id === props.currentPetId;
                return h(
                  "button",
                  {
                    key: p.id,
                    type: "button",
                    onClick: function () { props.onSelectPet(p.id); },
                    style: {
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      padding: "10px 12px",
                      borderRadius: "12px",
                      border: selected ? "1px solid #3B82F6" : "1px solid rgba(255,255,255,0.1)",
                      background: selected ? "rgba(37,99,235,0.22)" : "rgba(255,255,255,0.04)",
                      color: "#F8FAFC",
                      cursor: "pointer",
                      textAlign: "left"
                    }
                  },
                  h(
                    "div",
                    { style: { display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 } },
                    h("div", { style: { fontWeight: 600, fontSize: "13px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, p.name || "未命名桌宠"),
                    h("div", { style: { fontSize: "11px", color: "#94A3B8" } }, getPetTypeBadge(p))
                  ),
                  h(
                    "span",
                    {
                      style: {
                        fontSize: "11.5px",
                        padding: "3px 9px",
                        borderRadius: "999px",
                        background: selected ? "#2563EB" : "rgba(255,255,255,0.1)",
                        color: "#fff",
                        flexShrink: 0
                      }
                    },
                    selected ? "✓ 出镜中" : "选用"
                  )
                );
              })
        )
      )
    );
  }

  /**
   * 抓拍指定角色（通常为 "__self__"）的虚拟皮套实时画面，合成为 max-640px JPEG DataURL 供视觉模型识别
   */
  function captureAvatarStageSnapshot(charId, opts) {
    try {
      if (!global.document) return null;
      var id = String(charId || "__self__");
      var stageEl = global.document.querySelector('[data-avatar-stage-id="' + id.replace(/"/g, '\\"') + '"]');
      if (!stageEl) return null;
      var srcCanvas = stageEl.querySelector("canvas");
      var srcImg = !srcCanvas ? stageEl.querySelector("img") : null;
      var src = srcCanvas || srcImg;
      if (!src) return null;

      var sw = srcCanvas ? (srcCanvas.width || srcCanvas.clientWidth || 320) : (srcImg.naturalWidth || srcImg.clientWidth || 320);
      var sh = srcCanvas ? (srcCanvas.height || srcCanvas.clientHeight || 320) : (srcImg.naturalHeight || srcImg.clientHeight || 320);
      if (sw <= 0 || sh <= 0) return null;

      var maxSide = (opts && Number(opts.maxSide)) || 640;
      var scale = Math.min(1, maxSide / Math.max(sw, sh));
      var outW = Math.max(64, Math.round(sw * scale));
      var outH = Math.max(64, Math.round(sh * scale));

      var outCanvas = global.document.createElement("canvas");
      outCanvas.width = outW;
      outCanvas.height = outH;
      var ctx = outCanvas.getContext("2d");
      if (!ctx) return null;

      // 填充深色舞台底色，防止透明 PNG/WebGL 导出 JPEG 时变纯黑
      var grad = ctx.createLinearGradient(0, 0, 0, outH);
      grad.addColorStop(0, "#1E293B");
      grad.addColorStop(1, "#0F172A");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(src, 0, 0, outW, outH);

      return outCanvas.toDataURL("image/jpeg", 0.8);
    } catch (_) {
      return null;
    }
  }

  NuoVideoCallAvatarStage.captureSnapshot = captureAvatarStageSnapshot;
  global.NuoVideoCallAvatarStage = NuoVideoCallAvatarStage;
  global.NuoVideoCallPetPickerModal = NuoVideoCallPetPickerModal;
})(typeof window !== "undefined" ? window : globalThis);

