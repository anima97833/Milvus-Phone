/* ============================================================================
 * 星屿回响 · 独立模块化宿主桥接引擎 (Milvus/star_isle_app.js)
 * ----------------------------------------------------------------------------
 * 架构规范：对齐 han-workshop-grafting（独立宿主桥 + 全屏 iframe + 双向 postMessage）
 *  - Phase 1（当前）：纯净独立 App 接入、主屏桌宠自动休眠/恢复、加载与兜底返回管控
 *  - Phase 2（预留）：STAR_ISLE_LIST_CHARS / STAR_ISLE_AI_REQUEST /
 *                    STAR_ISLE_SAVE_BACKPACK / STAR_ISLE_FORWARD_CHAT
 * ============================================================================ */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000176";
  var PAGE_SRC = encodeURI("./星屿.html") + "?v=" + PAGE_VERSION;

  function setDesktopPetPaused(flag) {
    try {
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(Boolean(flag));
      }
    } catch (_) {}
  }

  /**
   * 预留 RPC 路由表（Phase 2 讨论 AI 玩法后在此扩展，无需改动 app.min.js）
   */
  var customRpcHandlers = {};

  function registerRpcHandler(type, fn) {
    if (type && typeof fn === "function") {
      customRpcHandlers[String(type)] = fn;
    }
  }

  function StarIsleAppPage(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var onClose = props && props.onClose;
    var iframeRef = useRef(null);
    var _r = useState(false);
    var hostReady = _r[0], setHostReady = _r[1];
    var _err = useState(false);
    var loadError = _err[0], setLoadError = _err[1];

    function handleSafeClose() {
      try {
        if (iframeRef.current && iframeRef.current.contentWindow) {
          iframeRef.current.contentWindow.postMessage({ type: "STAR_ISLE_SHUTDOWN" }, "*");
        }
      } catch (_) {}
      if (typeof onClose === "function") onClose();
    }

    // 挂载时暂停主屏桌宠，卸载时恢复
    useEffect(function () {
      setDesktopPetPaused(true);
      return function () {
        setDesktopPetPaused(false);
      };
    }, []);

    // 监听来自 星屿.html 的 postMessage 通信
    useEffect(function () {
      function onMessage(e) {
        if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
        var data = e.data;
        if (!data || typeof data !== "object" || typeof data.type !== "string") return;
        if (data.type.indexOf("STAR_ISLE_") !== 0) return;

        var reply = function (payload) {
          try {
            if (iframeRef.current && iframeRef.current.contentWindow) {
              iframeRef.current.contentWindow.postMessage(
                Object.assign({ type: data.type + "_RES", reqId: data.reqId || "" }, payload || {}),
                "*"
              );
            }
          } catch (_) {}
        };

        if (data.type === "STAR_ISLE_READY") {
          setHostReady(true);
          setLoadError(false);
          try {
            iframeRef.current.contentWindow.postMessage(
              { type: "STAR_ISLE_HOST_INIT", host: "Milvus-Phone", version: "1.1.0", aiEnabled: Boolean(global.StarIsleSeaAI) },
              "*"
            );
          } catch (_) {}
          // 自动推送小手机本尊身份与传讯名士列表给星屿
          if (global.StarIsleSeaAI && typeof global.StarIsleSeaAI.syncIdentities === "function") {
            global.StarIsleSeaAI.syncIdentities().then(function (identities) {
              try {
                if (iframeRef.current && iframeRef.current.contentWindow) {
                  iframeRef.current.contentWindow.postMessage(
                    { type: "STAR_ISLE_IDENTITIES_PUSH", data: identities },
                    "*"
                  );
                }
              } catch (_) {}
            }).catch(function () {});
          }
          return;
        }

        if (data.type === "STAR_ISLE_CLOSE") {
          handleSafeClose();
          return;
        }

        // 内置星海 AI / 身份同步 RPC 路由（委托给独立模块 Milvus/star_isle_sea_ai.js）
        if (data.type === "STAR_ISLE_SYNC_IDENTITIES" && global.StarIsleSeaAI) {
          global.StarIsleSeaAI.syncIdentities().then(
            function (res) { reply({ ok: true, data: res }); },
            function (err) { reply({ ok: false, error: (err && err.message) || "SYNC_FAILED" }); }
          );
          return;
        }
        if (data.type === "STAR_ISLE_GEN_BOTTLE" && global.StarIsleSeaAI) {
          global.StarIsleSeaAI.generateCharBottle(data.charId || "", {
            excludeCharId: data.excludeCharId || "",
            sliceId: data.sliceId || ""
          }).then(
            function (bottle) { reply({ ok: true, data: bottle }); },
            function (err) { reply({ ok: false, error: (err && err.message) || "GEN_BOTTLE_FAILED" }); }
          );
          return;
        }
        if (data.type === "STAR_ISLE_GEN_ECHO" && global.StarIsleSeaAI) {
          global.StarIsleSeaAI.generateCharEcho(data.charId, data.bottle, data.replyText, {
            replierName: data.replierName || ""
          }).then(
            function (echo) { reply({ ok: true, data: echo }); },
            function (err) { reply({ ok: false, error: (err && err.message) || "GEN_ECHO_FAILED" }); }
          );
          return;
        }

        // Phase 2 预留扩展槽
        if (customRpcHandlers[data.type]) {
          Promise.resolve(customRpcHandlers[data.type](data)).then(
            function (res) { reply({ ok: true, data: res }); },
            function (err) { reply({ ok: false, error: (err && err.message) || "RPC_ERROR" }); }
          );
          return;
        }

        if (
          data.type === "STAR_ISLE_LIST_CHARS" ||
          data.type === "STAR_ISLE_AI_REQUEST" ||
          data.type === "STAR_ISLE_SAVE_BACKPACK" ||
          data.type === "STAR_ISLE_FORWARD_CHAT"
        ) {
          reply({ ok: false, reason: "AI_NOT_ENABLED_YET" });
        }
      }

      function onKeyDown(ev) {
        if (ev.key === "Escape") handleSafeClose();
      }

      global.addEventListener("message", onMessage);
      global.addEventListener("keydown", onKeyDown);
      return function () {
        global.removeEventListener("message", onMessage);
        global.removeEventListener("keydown", onKeyDown);
      };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-star-isle-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99990,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "radial-gradient(ellipse at 50% 0%, #172144 0%, #0c1228 45%, #050814 100%)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden"
        }
      },
      // 兜底返回按钮：仅在 iframe 尚未完成握手或加载异常时显示，避免与星屿内部顶栏返回键重复
      (!hostReady || loadError) &&
        h(
          "button",
          {
            type: "button",
            onClick: handleSafeClose,
            style: {
              position: "absolute",
              top: "calc(12px + env(safe-area-inset-top, 0px))",
              right: "14px",
              zIndex: 20,
              padding: "6px 12px",
              borderRadius: "999px",
              border: "1px solid rgba(167,139,250,0.45)",
              background: "rgba(15,23,42,0.82)",
              color: "#E2E8F0",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              backdropFilter: "blur(10px)"
            }
          },
          "← 返回主屏"
        ),

      loadError &&
        h(
          "div",
          {
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 10,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "12px",
              color: "#CBD5E1",
              fontSize: "13px",
              padding: "24px",
              textAlign: "center"
            }
          },
          h("div", { style: { fontSize: "28px" } }, "✦"),
          h("div", null, "星屿页面加载失败，请确认项目目录下存在「星屿.html」"),
          h(
            "button",
            {
              type: "button",
              onClick: handleSafeClose,
              style: {
                padding: "8px 18px",
                borderRadius: "999px",
                border: "1px solid rgba(167,139,250,0.5)",
                background: "rgba(99,102,241,0.3)",
                color: "#F8FAFC",
                cursor: "pointer"
              }
            },
            "返回主屏"
          )
        ),

      h("iframe", {
        ref: iframeRef,
        title: "星屿回响 · StarIsle",
        src: PAGE_SRC,
        allow: "autoplay",
        onError: function () { setLoadError(true); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#050814"
        }
      })
    );
  }

  global.StarIsleAppPage = StarIsleAppPage;
  global.StarIsleBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    registerRpcHandler: registerRpcHandler
  };
})(typeof window !== "undefined" ? window : globalThis);
