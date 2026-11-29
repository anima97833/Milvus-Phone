/**
 * Milvus/godot_cartridge_runner.js
 * 傩·掌机 · Godot 4.x Web 内存虚拟文件系统 (VFS Shim) + 沙盒 iframe 运行器（Phase 2）
 *
 * 核心机制：
 * 1. 从 NuoGodotCartridgeStore 读取 IndexedDB 内的全部文件 Blob，生成临时 Blob URL 映射表
 * 2. 向 Godot 入口 index.html 注入轻量 VFS_SHIM_SCRIPT：
 *    - 拦截 window.fetch / XMLHttpRequest.prototype.open，将相对路径 (.wasm / .pck / .js / .png) 无缝重定向到内存 Blob
 *    - 拦截 WebAssembly.instantiateStreaming，安全降级为 arrayBuffer -> WebAssembly.instantiate（免疫 Blob MIME 校验失败）
 *    - 拦截 AudioWorklet.prototype.addModule / window.Worker，确保 Godot 4 Web Audio 音效与工作线程路径不 404
 *    - 拦截 AudioContext 构造，支持掌机静音键联动与首次点击自动 resume
 *    - 接收父窗口 ANO_GODOT_KEY 消息，在 Godot canvas 上派发标准 KeyboardEvent / MouseEvent
 * 3. 严格生命周期管理：切换卡带或关闭掌机时彻底卸载 iframe 并 revokeObjectURL 释放全部内存
 */
(function (global) {
  "use strict";

  function buildVfsShimCode(vfsMapJson) {
    return (
      "(function(){\n" +
      "  'use strict';\n" +
      "  var VFS = " + vfsMapJson + ";\n" +
      "  function lookupVfs(rawUrl){\n" +
      "    if(!rawUrl || typeof rawUrl !== 'string') return null;\n" +
      "    if(/^(blob:|data:|https?:\\/\\/)/i.test(rawUrl)){\n" +
      "      // 同源相对解析后如果尾段命中 VFS 也放行（例如 new URL('Platformer.pck', location.href)）\n" +
      "      if(rawUrl.indexOf('blob:') === 0 || rawUrl.indexOf('data:') === 0) return null;\n" +
      "      try{\n" +
      "        var u = new URL(rawUrl, location.href);\n" +
      "        var p = decodeURIComponent(u.pathname || '').replace(/^\\/+/, '');\n" +
      "        if(VFS[p]) return VFS[p];\n" +
      "        var base = p.split('/').pop();\n" +
      "        if(base && VFS[base]) return VFS[base];\n" +
      "      }catch(_){}\n" +
      "      return null;\n" +
      "    }\n" +
      "    var clean = rawUrl.split('?')[0].split('#')[0].replace(/^\\.\\/+/, '').replace(/^\\/+/, '');\n" +
      "    if(VFS[clean]) return VFS[clean];\n" +
      "    try{\n" +
      "      var dec = decodeURIComponent(clean);\n" +
      "      if(VFS[dec]) return VFS[dec];\n" +
      "      var b = dec.split('/').pop();\n" +
      "      if(b && VFS[b]) return VFS[b];\n" +
      "    }catch(_){}\n" +
      "    var b2 = clean.split('/').pop();\n" +
      "    return (b2 && VFS[b2]) ? VFS[b2] : null;\n" +
      "  }\n" +
      "\n" +
      "  // 1) 拦截 fetch\n" +
      "  var origFetch = window.fetch;\n" +
      "  if(origFetch){\n" +
      "    window.fetch = function(input, init){\n" +
      "      var urlStr = (typeof input === 'string') ? input : (input && input.url ? input.url : '');\n" +
      "      var mapped = lookupVfs(urlStr);\n" +
      "      if(mapped){\n" +
      "        return origFetch.call(window, mapped, init);\n" +
      "      }\n" +
      "      return origFetch.apply(window, arguments);\n" +
      "    };\n" +
      "  }\n" +
      "\n" +
      "  // 2) 拦截 XMLHttpRequest\n" +
      "  var origXhrOpen = XMLHttpRequest.prototype.open;\n" +
      "  XMLHttpRequest.prototype.open = function(method, url){\n" +
      "    var mapped = lookupVfs(String(url || ''));\n" +
      "    if(mapped){\n" +
      "      var args = Array.prototype.slice.call(arguments);\n" +
      "      args[1] = mapped;\n" +
      "      return origXhrOpen.apply(this, args);\n" +
      "    }\n" +
      "    return origXhrOpen.apply(this, arguments);\n" +
      "  };\n" +
      "\n" +
      "  // 3) 拦截 WebAssembly.instantiateStreaming（绕开 Blob URL MIME 严格校验）\n" +
      "  if(window.WebAssembly && typeof window.WebAssembly.instantiateStreaming === 'function'){\n" +
      "    window.WebAssembly.instantiateStreaming = function(source, importObject){\n" +
      "      return Promise.resolve(source)\n" +
      "        .then(function(res){ return res.arrayBuffer(); })\n" +
      "        .then(function(buf){ return window.WebAssembly.instantiate(buf, importObject); });\n" +
      "    };\n" +
      "  }\n" +
      "\n" +
      "  // 4) 拦截 AudioWorklet.addModule 与 Worker\n" +
      "  if(window.AudioWorklet && window.AudioWorklet.prototype && window.AudioWorklet.prototype.addModule){\n" +
      "    var origAddMod = window.AudioWorklet.prototype.addModule;\n" +
      "    window.AudioWorklet.prototype.addModule = function(url, opts){\n" +
      "      var mapped = lookupVfs(String(url || ''));\n" +
      "      return origAddMod.call(this, mapped || url, opts);\n" +
      "    };\n" +
      "  }\n" +
      "  if(typeof window.Worker === 'function'){\n" +
      "    var OrigWorker = window.Worker;\n" +
      "    window.Worker = function(url, opts){\n" +
      "      var mapped = lookupVfs(String(url || ''));\n" +
      "      return new OrigWorker(mapped || url, opts);\n" +
      "    };\n" +
      "    window.Worker.prototype = OrigWorker.prototype;\n" +
      "  }\n" +
      "\n" +
      "  // 5) 跟踪 AudioContext 以支持静音键与首次手势解锁\n" +
      "  var audioContexts = [];\n" +
      "  var isMuted = false;\n" +
      "  var OrigAC = window.AudioContext || window.webkitAudioContext;\n" +
      "  if(OrigAC){\n" +
      "    var PatchedAC = function(){\n" +
      "      var ctx = new (Function.prototype.bind.apply(OrigAC, [null].concat(Array.prototype.slice.call(arguments))))();\n" +
      "      audioContexts.push(ctx);\n" +
      "      if(isMuted){ try{ ctx.suspend(); }catch(_){} }\n" +
      "      return ctx;\n" +
      "    };\n" +
      "    PatchedAC.prototype = OrigAC.prototype;\n" +
      "    window.AudioContext = PatchedAC;\n" +
      "    if(window.webkitAudioContext) window.webkitAudioContext = PatchedAC;\n" +
      "  }\n" +
      "  function syncAudioState(){\n" +
      "    audioContexts.forEach(function(ctx){\n" +
      "      try{\n" +
      "        if(isMuted) ctx.suspend();\n" +
      "        else if(ctx.state === 'suspended') ctx.resume();\n" +
      "      }catch(_){}\n" +
      "    });\n" +
      "  }\n" +
      "\n" +
      "  // 6) 接收掌机虚拟按键与静音指令\n" +
      "  window.addEventListener('message', function(ev){\n" +
      "    var d = ev && ev.data;\n" +
      "    if(!d || typeof d !== 'object') return;\n" +
      "    if(d.type === 'ANO_GODOT_MUTE'){\n" +
      "      isMuted = Boolean(d.muted);\n" +
      "      syncAudioState();\n" +
      "      return;\n" +
      "    }\n" +
      "    if(d.type === 'ANO_GODOT_FOCUS'){\n" +
      "      var cv0 = document.querySelector('canvas');\n" +
      "      try{ window.focus(); if(cv0) cv0.focus(); }catch(_){}\n" +
      "      syncAudioState();\n" +
      "      return;\n" +
      "    }\n" +
      "    if(d.type === 'ANO_GODOT_KEY'){\n" +
      "      syncAudioState();\n" +
      "      var cv = document.querySelector('canvas');\n" +
      "      if(cv && document.activeElement !== cv){ try{ cv.focus(); }catch(_){} }\n" +
      "      if(d.code === 'MouseLeft' && cv){\n" +
      "        var rect = cv.getBoundingClientRect();\n" +
      "        var cx = rect.left + rect.width * 0.65;\n" +
      "        var cy = rect.top + rect.height * 0.5;\n" +
      "        var mType = d.eventType === 'keyup' ? 'mouseup' : 'mousedown';\n" +
      "        try{\n" +
      "          cv.dispatchEvent(new MouseEvent(mType, { bubbles:true, cancelable:true, clientX:cx, clientY:cy, button:0, buttons: mType==='mousedown'?1:0 }));\n" +
      "        }catch(_){}\n" +
      "        return;\n" +
      "      }\n" +
      "      try{\n" +
      "        var kev = new KeyboardEvent(d.eventType || 'keydown', {\n" +
      "          key: d.key || '', code: d.code || '', keyCode: d.keyCode || 0, which: d.keyCode || 0,\n" +
      "          bubbles: true, cancelable: true, repeat: Boolean(d.repeat)\n" +
      "        });\n" +
      "        Object.defineProperty(kev, 'keyCode', { get: function(){ return d.keyCode || 0; } });\n" +
      "        Object.defineProperty(kev, 'which', { get: function(){ return d.keyCode || 0; } });\n" +
      "        (cv || window).dispatchEvent(kev);\n" +
      "      }catch(_){}\n" +
      "    }\n" +
      "  });\n" +
      "\n" +
      "  // 7) 捕获运行时异常回传给掌机界面\n" +
      "  window.addEventListener('error', function(e){\n" +
      "    try{ window.parent.postMessage({ type:'ANO_GODOT_ERROR', message: (e && e.message) || '脚本运行异常' }, '*'); }catch(_){}\n" +
      "  });\n" +
      "  window.addEventListener('unhandledrejection', function(e){\n" +
      "    var msg = (e && e.reason && (e.reason.message || String(e.reason))) || 'Promise 异常';\n" +
      "    try{ window.parent.postMessage({ type:'ANO_GODOT_ERROR', message: msg }, '*'); }catch(_){}\n" +
      "  });\n" +
      "\n" +
      "  // 8) 确保 Godot canvas 撑满掌机视口且居中\n" +
      "  window.addEventListener('DOMContentLoaded', function(){\n" +
      "    var st = document.createElement('style');\n" +
      "    st.textContent = 'html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0F172A;touch-action:none;}canvas{display:block;max-width:100%;max-height:100%;margin:auto;}';\n" +
      "    document.head.appendChild(st);\n" +
      "    try{ window.parent.postMessage({ type:'ANO_GODOT_READY' }, '*'); }catch(_){}\n" +
      "  });\n" +
      "})();\n"
    );
  }

  function rewriteHtmlAssetRefs(htmlText, vfsMap) {
    // 改写 <script src="xxx.js"> 与 <link href="xxx"> 指向内存 Blob URL
    return String(htmlText || "").replace(
      /(<(?:script|link|img)\b[^>]*?\s(?:src|href)=["'])([^"']+)(["'])/gi,
      function (full, pre, rawUrl, post) {
        if (/^(blob:|data:|https?:\/\/|#)/i.test(rawUrl)) return full;
        var clean = rawUrl.split("?")[0].split("#")[0].replace(/^\.\/+/, "").replace(/^\/+/, "");
        var mapped = vfsMap[clean] || vfsMap[clean.split("/").pop()];
        return mapped ? (pre + mapped + post) : full;
      }
    );
  }

  async function mountCartridge(containerEl, cartridgeId, opts) {
    var store = global.NuoGodotCartridgeStore;
    if (!store) throw new Error("Godot 卡带库模块未加载");
    var record = await store.getCartridge(cartridgeId);
    if (!record || !record.files) throw new Error("未找到该 Godot 卡带数据，请重新导入");

    var createdUrls = [];
    var vfsMap = {};
    var fileKeys = Object.keys(record.files);
    for (var i = 0; i < fileKeys.length; i++) {
      var rel = fileKeys[i];
      var blob = record.files[rel];
      if (!blob) continue;
      var u = URL.createObjectURL(blob);
      createdUrls.push(u);
      vfsMap[rel] = u;
      var base = rel.split("/").pop();
      if (base && !vfsMap[base]) vfsMap[base] = u;
    }

    var entryKey = record.entryHtml && record.files[record.entryHtml] ? record.entryHtml : "index.html";
    var entryBlob = record.files[entryKey];
    if (!entryBlob) throw new Error("卡带缺少入口文件：" + entryKey);

    var rawHtml = await entryBlob.text();
    // 单线程卡带自动关闭 ensureCrossOriginIsolationHeaders，防止 Godot 在 Blob iframe 内尝试注册 Service Worker 报错
    if (!record.threaded) {
      rawHtml = rawHtml.replace(/"ensureCrossOriginIsolationHeaders"\s*:\s*true/gi, '"ensureCrossOriginIsolationHeaders":false');
    }
    var rewrittenHtml = rewriteHtmlAssetRefs(rawHtml, vfsMap);
    var shimTag = "<script>" + buildVfsShimCode(JSON.stringify(vfsMap)) + "</script>";

    var finalHtml;
    if (/<head[^>]*>/i.test(rewrittenHtml)) {
      finalHtml = rewrittenHtml.replace(/<head[^>]*>/i, function (m) { return m + "\n" + shimTag; });
    } else {
      finalHtml = "<!DOCTYPE html><html><head>" + shimTag + "</head><body>" + rewrittenHtml + "</body></html>";
    }

    var htmlBlob = new Blob([finalHtml], { type: "text/html; charset=utf-8" });
    var htmlUrl = URL.createObjectURL(htmlBlob);
    createdUrls.push(htmlUrl);

    var iframe = global.document.createElement("iframe");
    iframe.src = htmlUrl;
    iframe.setAttribute("allow", "autoplay; gamepad; fullscreen");
    iframe.style.cssText = "width:100%;height:100%;border:none;display:block;background:#0F172A;";

    var onMessage = function (ev) {
      if (!iframe.contentWindow || ev.source !== iframe.contentWindow) return;
      var d = ev.data;
      if (!d || typeof d !== "object") return;
      if (d.type === "ANO_GODOT_READY" && opts && typeof opts.onReady === "function") {
        opts.onReady();
      } else if (d.type === "ANO_GODOT_ERROR" && opts && typeof opts.onError === "function") {
        opts.onError(String(d.message || "运行异常"));
      }
    };
    global.addEventListener("message", onMessage);

    containerEl.innerHTML = "";
    containerEl.appendChild(iframe);

    if (global.NuoGodotGamepadBridge) {
      global.NuoGodotGamepadBridge.attachIframe(iframe, record);
      if (opts && opts.isMuted) {
        setTimeout(function () {
          if (global.NuoGodotGamepadBridge) global.NuoGodotGamepadBridge.setMuted(true);
        }, 400);
      }
    }

    return {
      iframe: iframe,
      record: record,
      destroy: function () {
        global.removeEventListener("message", onMessage);
        if (global.NuoGodotGamepadBridge) {
          global.NuoGodotGamepadBridge.detachIframe(iframe);
        }
        try {
          if (iframe && iframe.parentNode) iframe.parentNode.removeChild(iframe);
        } catch (_) {}
        for (var j = 0; j < createdUrls.length; j++) {
          try { URL.revokeObjectURL(createdUrls[j]); } catch (_) {}
        }
        createdUrls = [];
      }
    };
  }

  // ==================== React Viewport Component for 傩·掌机 ====================

  function NuoGodotPlayerView(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var cartridgeId = props && props.cartridgeId;
    var gameTitle = (props && props.gameTitle) || "Godot 卡带";
    var isMuted = Boolean(props && props.isMuted);

    var hostRef = useRef(null);
    var sessionRef = useRef(null);
    var [status, setStatus] = useState("loading"); // loading | ready | error
    var [errorText, setErrorText] = useState("");
    var [engineVer, setEngineVer] = useState("");
    var [presetId, setPresetId] = useState("platformer_shoot");

    useEffect(function () {
      var cancelled = false;
      setStatus("loading");
      setErrorText("");

      if (typeof global.location !== "undefined" && global.location.protocol === "file:") {
        setStatus("error");
        setErrorText("当前为本地 file:// 协议打开，浏览器安全策略会限制 Godot WASM 运行。请通过 GitHub Pages 或本地 HTTP 服务（如 VS Code Live Server）访问后再插卡游玩。");
        return;
      }

      if (!hostRef.current || !cartridgeId) return;
      mountCartridge(hostRef.current, cartridgeId, {
        isMuted: isMuted,
        onReady: function () {
          if (!cancelled) setStatus("ready");
        },
        onError: function (msg) {
          if (cancelled) return;
          if (/SharedArrayBuffer|crossOriginIsolated/i.test(msg)) {
            setStatus("error");
            setErrorText("该卡带依赖 SharedArrayBuffer（多线程导出），请在 Godot 导出 Web 时取消勾选 Thread Support 后重新导出单线程版本。");
          } else if (/WebGL|Forward/i.test(msg)) {
            setStatus("error");
            setErrorText("WebGL2 初始化失败：请确认在 Godot 右上角已将渲染器切为 Compatibility（兼容模式）后再导出 Web。");
          } else {
            console.warn("[GodotCartridge] runtime warning:", msg);
          }
        }
      }).then(function (sess) {
        if (cancelled) {
          sess.destroy();
          return;
        }
        sessionRef.current = sess;
        setEngineVer((sess.record && sess.record.engineVersion) || "4.x");
        setPresetId((sess.record && sess.record.keymapId) || "platformer_shoot");
        // 兜底：若 iframe DOMContentLoaded 早于监听器，1.2s 后自动收起启动遮罩
        setTimeout(function () {
          if (!cancelled) setStatus(function (prev) { return prev === "loading" ? "ready" : prev; });
        }, 1200);
      }).catch(function (err) {
        if (!cancelled) {
          setStatus("error");
          setErrorText((err && err.message) || "Godot 卡带启动失败");
        }
      });

      return function () {
        cancelled = true;
        if (sessionRef.current) {
          sessionRef.current.destroy();
          sessionRef.current = null;
        }
      };
    }, [cartridgeId]);

    useEffect(function () {
      if (global.NuoGodotGamepadBridge && global.NuoGodotGamepadBridge.isActive()) {
        global.NuoGodotGamepadBridge.setMuted(isMuted);
      }
    }, [isMuted]);

    function toggleKeymapPreset() {
      var next = presetId === "platformer_shoot" ? "classic_arrows" : "platformer_shoot";
      setPresetId(next);
      if (global.NuoGodotGamepadBridge) {
        global.NuoGodotGamepadBridge.setPresetId(next);
      }
    }

    return h("div", {
      style: {
        width: "100%",
        height: "100%",
        position: "relative",
        background: "#0F172A",
        overflow: "hidden"
      }
    },
      h("div", {
        ref: hostRef,
        style: { width: "100%", height: "100%" }
      }),

      // 右上角轻量键位预设切换胶囊（不遮挡主体）
      status === "ready" && h("button", {
        type: "button",
        onClick: toggleKeymapPreset,
        title: "点击切换掌机按键映射",
        style: {
          position: "absolute",
          top: "6px",
          right: "6px",
          zIndex: 12,
          padding: "2px 7px",
          borderRadius: "999px",
          border: "1px solid rgba(255,255,255,0.22)",
          background: "rgba(15, 23, 42, 0.72)",
          color: "#E2E8F0",
          fontSize: "9.5px",
          fontWeight: 700,
          cursor: "pointer",
          backdropFilter: "blur(4px)"
        }
      }, presetId === "platformer_shoot" ? "⌨️ 横版射击" : "⌨️ 方向键"),

      // 启动加载遮罩
      status === "loading" && h("div", {
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 15,
          background: "radial-gradient(circle, #1E293B 0%, #0F172A 100%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
          color: "#94A3B8",
          padding: "16px",
          textAlign: "center"
        }
      },
        h("div", { style: { fontSize: "28px" } }, "🕹️"),
        h("div", { style: { fontSize: "12px", fontWeight: 800, color: "#E2E8F0", letterSpacing: "0.5px" } }, "GODOT " + (engineVer || "4.x") + " WASM BOOTING..."),
        h("div", { style: { fontSize: "10.5px", color: "#64748B" } }, "正在加载卡带「" + gameTitle + "」")
      ),

      // 诊断错误遮罩
      status === "error" && h("div", {
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 20,
          background: "rgba(15, 23, 42, 0.94)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
          padding: "16px",
          textAlign: "center"
        }
      },
        h("div", { style: { fontSize: "24px" } }, "⚠️"),
        h("div", { style: { fontSize: "12px", fontWeight: 800, color: "#FCA5A5" } }, "Godot 卡带无法启动"),
        h("div", { style: { fontSize: "11px", color: "#CBD5E1", lineHeight: 1.55, maxWidth: "280px" } }, errorText)
      )
    );
  }

  global.NuoGodotCartridgeRunner = {
    version: "1.0.0",
    mountCartridge: mountCartridge,
    buildVfsShimCode: buildVfsShimCode,
    rewriteHtmlAssetRefs: rewriteHtmlAssetRefs
  };
  global.NuoGodotPlayerView = NuoGodotPlayerView;
})(typeof window !== "undefined" ? window : globalThis);

