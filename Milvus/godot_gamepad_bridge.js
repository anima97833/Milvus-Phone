/**
 * Milvus/godot_gamepad_bridge.js
 * 傩·掌机 · Godot Web 虚拟手柄映射 + 小手机生态通信网桥（Phase 2）
 *
 * 职责：
 * 1. 将「傩·掌机」拟物十字键 / A / B / Start / Select 实时映射并转发至 Godot 沙盒 iframe
 * 2. 支持按卡带切换键位预设（横版动作/射击 A/D+Space+左键射击 vs 经典方向键 ↑↓←→+Z/X）
 * 3. 接收 Godot 通过 JavaScriptBridge.eval("window.parent.postMessage(...)") 回传的战绩/事件，
 *    自动刷新最高分并可选触发主屏桌宠气泡吐槽
 */
(function (global) {
  "use strict";

  var activeIframe = null;
  var activeMeta = null;
  var activePresetId = "platformer_shoot";
  var listenerBound = false;

  function getStore() {
    return global.NuoGodotCartridgeStore || null;
  }

  function getPreset(presetId) {
    var st = getStore();
    var presets = (st && st.KEYMAP_PRESETS) || {};
    return presets[presetId] || presets.platformer_shoot || {
      id: "platformer_shoot",
      up: { code: "Space", key: " ", keyCode: 32 },
      down: { code: "KeyS", key: "s", keyCode: 83 },
      left: { code: "KeyA", key: "a", keyCode: 65 },
      right: { code: "KeyD", key: "d", keyCode: 68 },
      a: { code: "Space", key: " ", keyCode: 32 },
      b: { code: "MouseLeft", key: "MouseLeft", keyCode: 0 },
      start: { code: "Enter", key: "Enter", keyCode: 13 },
      select: { code: "Escape", key: "Escape", keyCode: 27 }
    };
  }

  // 将 arcade_app.js 传来的物理/拟物按键规格映射到当前 Godot 卡带键位（可同时派发方向键+WASD提高兼容性）
  function resolveGodotKeys(spec) {
    if (!spec) return [];
    var code = String(spec.code || "");
    var preset = getPreset(activePresetId);

    if (activePresetId === "platformer_shoot") {
      if (code === "ArrowLeft" || code === "KeyA") {
        return [
          { code: "KeyA", key: "a", keyCode: 65 },
          { code: "ArrowLeft", key: "ArrowLeft", keyCode: 37 }
        ];
      }
      if (code === "ArrowRight" || code === "KeyD") {
        return [
          { code: "KeyD", key: "d", keyCode: 68 },
          { code: "ArrowRight", key: "ArrowRight", keyCode: 39 }
        ];
      }
      if (code === "ArrowUp" || code === "Space" || code === "KeyZ" || code === "KeyW") {
        return [
          { code: "Space", key: " ", keyCode: 32 },
          { code: "ArrowUp", key: "ArrowUp", keyCode: 38 }
        ];
      }
      if (code === "ArrowDown" || code === "KeyS") {
        return [
          { code: "KeyS", key: "s", keyCode: 83 },
          { code: "ArrowDown", key: "ArrowDown", keyCode: 40 }
        ];
      }
      if (code === "KeyX" || code === "KeyJ") {
        return [
          preset.b || { code: "MouseLeft", key: "MouseLeft", keyCode: 0 }
        ];
      }
    }

    // 经典方向键模式或其余按键直通
    return [{
      code: spec.code || "",
      key: spec.key || "",
      keyCode: Number(spec.keyCode) || 0
    }];
  }

  function postToIframe(payload) {
    if (!activeIframe || !activeIframe.contentWindow) return false;
    try {
      activeIframe.contentWindow.postMessage(payload, "*");
      return true;
    } catch (_) {
      return false;
    }
  }

  function bindEcosystemMessageListener() {
    if (listenerBound || typeof global.addEventListener !== "function") return;
    listenerBound = true;
    global.addEventListener("message", function (ev) {
      var data = ev && ev.data;
      if (!data || data.source !== "ano-godot-cartridge") return;

      var evt = String(data.event || "score");
      var score = Number(data.score);
      var note = String(data.note || "").trim();
      var title = String(data.title || (activeMeta && activeMeta.title) || "掌机游戏").trim();

      // 1) 若分数刷新历史最高分，自动持久化到卡带元数据
      if (activeMeta && activeMeta.id && Number.isFinite(score) && score > (Number(activeMeta.bestScore) || 0)) {
        activeMeta.bestScore = score;
        var st = getStore();
        if (st && typeof st.updateCartridgeMeta === "function") {
          st.updateCartridgeMeta(activeMeta.id, { bestScore: score }).catch(function () {});
        }
      }

      // 2) 若开启了主屏桌宠，触发轻量化气泡互动
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.say === "function") {
        var line = "";
        if (note) line = note;
        else if (evt === "victory") line = "「" + title + "」通关啦！" + (Number.isFinite(score) ? " 得分 " + score : "");
        else if (evt === "game_over") line = "「" + title + "」再来一局吧" + (Number.isFinite(score) ? "（本局 " + score + " 分）" : "");
        else if (Number.isFinite(score)) line = "「" + title + "」当前 " + score + " 分！";
        if (line) global.HomeDollPetEngine.say(line, 3600);
      }

      // 3) 派发全局事件供未来朋友圈/记忆胶囊订阅
      try {
        if (typeof CustomEvent === "function") {
          global.dispatchEvent(new CustomEvent("nuo-godot-cartridge-event", {
            detail: {
              cartridgeId: activeMeta ? activeMeta.id : "",
              title: title,
              event: evt,
              score: Number.isFinite(score) ? score : null,
              note: note
            }
          }));
        }
      } catch (_) {}
    });
  }

  bindEcosystemMessageListener();

  global.NuoGodotGamepadBridge = {
    version: "1.0.0",
    attachIframe: function (iframeEl, cartridgeMeta) {
      activeIframe = iframeEl || null;
      activeMeta = cartridgeMeta || null;
      activePresetId = (cartridgeMeta && cartridgeMeta.keymapId) || "platformer_shoot";
    },
    detachIframe: function (iframeEl) {
      if (!iframeEl || activeIframe === iframeEl) {
        activeIframe = null;
        activeMeta = null;
      }
    },
    isActive: function () {
      return Boolean(activeIframe && activeIframe.isConnected && activeIframe.contentWindow);
    },
    getPresetId: function () {
      return activePresetId;
    },
    setPresetId: function (presetId) {
      activePresetId = presetId || "platformer_shoot";
      if (activeMeta && activeMeta.id) {
        activeMeta.keymapId = activePresetId;
        var st = getStore();
        if (st && typeof st.updateCartridgeMeta === "function") {
          st.updateCartridgeMeta(activeMeta.id, {
            keymapId: activePresetId,
            keymap: getPreset(activePresetId)
          }).catch(function () {});
        }
      }
    },
    dispatchArcadeKey: function (eventType, spec, repeat) {
      if (!this.isActive()) return false;
      var keys = resolveGodotKeys(spec);
      for (var i = 0; i < keys.length; i++) {
        postToIframe({
          type: "ANO_GODOT_KEY",
          eventType: eventType === "keyup" ? "keyup" : "keydown",
          code: keys[i].code,
          key: keys[i].key,
          keyCode: keys[i].keyCode,
          repeat: Boolean(repeat)
        });
      }
      return true;
    },
    setMuted: function (muted) {
      postToIframe({ type: "ANO_GODOT_MUTE", muted: Boolean(muted) });
    },
    focusGame: function () {
      postToIframe({ type: "ANO_GODOT_FOCUS" });
    }
  };
})(typeof window !== "undefined" ? window : globalThis);

