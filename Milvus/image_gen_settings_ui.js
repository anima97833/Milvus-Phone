/**
 * Milvus/image_gen_settings_ui.js (v1.0)
 * 生图中心全局配置面板 + 名士角色外貌锚点设置卡片 + 传讯图片原地重绘微按钮
 * 设计规范：零 Emoji，纯简约矢量 SVG，东汉宣纸雅致视觉风格
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_IMAGE_GEN_SETTINGS_UI_LOADED__) return;
  global.__MILVUS_IMAGE_GEN_SETTINGS_UI_LOADED__ = true;

  function hub() {
    return global.ImageGenHub || null;
  }

  function diag() {
    return global.ImageGenDiagnostics || null;
  }

  // ==========================================
  // 1. 极简矢量 SVG 图标集（零 Emoji）
  // ==========================================
  function svgIcon(React, paths, size, color) {
    const h = React.createElement;
    return h(
      "svg",
      {
        width: String(size || 15),
        height: String(size || 15),
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.9",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0, display: "block" }
      },
      ...paths
    );
  }

  function iconCheck(React, color) {
    const h = React.createElement;
    return svgIcon(React, [h("polyline", { points: "20 6 9 17 4 12" })], 14, color);
  }

  function iconRefresh(React, color, size) {
    const h = React.createElement;
    return svgIcon(
      React,
      [
        h("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }),
        h("polyline", { points: "21 3 21 9 15 9" })
      ],
      size || 13,
      color
    );
  }

  function iconList(React, color) {
    const h = React.createElement;
    return svgIcon(
      React,
      [
        h("line", { x1: "8", y1: "6", x2: "21", y2: "6" }),
        h("line", { x1: "8", y1: "12", x2: "21", y2: "12" }),
        h("line", { x1: "8", y1: "18", x2: "21", y2: "18" }),
        h("circle", { cx: "4", cy: "6", r: "1" }),
        h("circle", { cx: "4", cy: "12", r: "1" }),
        h("circle", { cx: "4", cy: "18", r: "1" })
      ],
      14,
      color
    );
  }

  function iconUpload(React, color) {
    const h = React.createElement;
    return svgIcon(
      React,
      [
        h("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }),
        h("polyline", { points: "17 8 12 3 7 8" }),
        h("line", { x1: "12", y1: "3", x2: "12", y2: "15" })
      ],
      14,
      color
    );
  }

  function iconEye(React, open, color) {
    const h = React.createElement;
    if (open) {
      return svgIcon(
        React,
        [
          h("path", { d: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" }),
          h("circle", { cx: "12", cy: "12", r: "3" })
        ],
        14,
        color
      );
    }
    return svgIcon(
      React,
      [
        h("path", { d: "M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.4 0-10-7-10-7a18.4 18.4 0 0 1 5.06-5.94" }),
        h("path", { d: "M9.9 4.24A9.12 9.12 0 0 1 12 4c6.4 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19" }),
        h("line", { x1: "1", y1: "1", x2: "23", y2: "23" })
      ],
      14,
      color
    );
  }

  // ==========================================
  // 2. 本地图片压缩为 DataURL（<=1024px，零外链 CORS 风险）
  // ==========================================
  function compressImageFileToDataUrl(file, maxSide) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error("未选择图片文件"));
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const limit = maxSide || 1024;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > limit || h > limit) {
              const scale = limit / Math.max(w, h);
              w = Math.max(1, Math.round(w * scale));
              h = Math.max(1, Math.round(h * scale));
            }
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, w, h);
            let out = "";
            try {
              out = canvas.toDataURL("image/webp", 0.86);
            } catch (e) {}
            if (!out || !out.startsWith("data:image/")) {
              out = canvas.toDataURL("image/jpeg", 0.86);
            }
            resolve(out);
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = () => reject(new Error("无法解析该图片文件"));
        img.src = String(reader.result || "");
      };
      reader.onerror = () => reject(new Error("读取图片文件失败"));
      reader.readAsDataURL(file);
    });
  }

  // ==========================================
  // 3. 全局「生图中心」配置面板
  // ==========================================
  const S = {
    card: {
      backgroundColor: "#ffffff",
      borderRadius: "14px",
      border: "1px solid rgba(168, 152, 132, 0.25)",
      padding: "14px",
      marginBottom: "12px",
      boxShadow: "0 2px 8px rgba(60, 48, 38, 0.04)"
    },
    label: {
      display: "block",
      fontSize: "12px",
      fontWeight: 600,
      color: "#4a3f36",
      marginBottom: "6px"
    },
    subDesc: {
      fontSize: "11px",
      color: "#8b7c6e",
      lineHeight: "1.45"
    },
    input: {
      width: "100%",
      boxSizing: "border-box",
      padding: "9px 11px",
      fontSize: "13px",
      color: "#362d26",
      backgroundColor: "#faf7f2",
      border: "1px solid rgba(168, 152, 132, 0.34)",
      borderRadius: "10px",
      outline: "none"
    },
    btnPrimary: {
      padding: "9px 14px",
      fontSize: "13px",
      fontWeight: 600,
      color: "#fffdf9",
      backgroundColor: "#b86b5e",
      border: "none",
      borderRadius: "10px",
      cursor: "pointer"
    },
    btnGhost: {
      padding: "7px 11px",
      fontSize: "12px",
      fontWeight: 500,
      color: "#5b4e43",
      backgroundColor: "#f7f3ec",
      border: "1px solid rgba(168, 152, 132, 0.34)",
      borderRadius: "9px",
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      gap: "5px"
    }
  };

  function ImageGenHubSettingsPanel(props) {
    const React = global.React;
    const engine = hub();
    if (!React || !engine) return null;
    const h = React.createElement;
    const onClose = props && props.onClose;

    const [cfg, setCfg] = React.useState(() => engine.loadConfig());
    const [showKey, setShowKey] = React.useState(false);
    const [showAdv, setShowAdv] = React.useState(false);
    const [showLogModal, setShowLogModal] = React.useState(false);
    const [modelSearch, setModelSearch] = React.useState("");
    const [statusMsg, setStatusMsg] = React.useState("");
    const [statusErr, setStatusErr] = React.useState("");
    const [busyConn, setBusyConn] = React.useState(false);
    const [busyModels, setBusyModels] = React.useState(false);
    const [testPrompt, setTestPrompt] = React.useState("ancient Chinese courtyard in autumn twilight, lantern light, delicate brushwork, no text");
    const [busyTest, setBusyTest] = React.useState(false);
    const [testImgUrl, setTestImgUrl] = React.useState("");
    const [testCost, setTestCost] = React.useState("");
    const [testReport, setTestReport] = React.useState("");

    const verified = engine.isConfigVerified(cfg);
    const isBuiltin = cfg.protocol === "builtin_free";

    const update = (patch) => {
      setCfg((prev) => ({ ...prev, ...patch }));
      setStatusErr("");
    };

    const handleProtocolChange = (protoId) => {
      if (protoId === "builtin_free") {
        update({ protocol: "builtin_free", enabled: false });
        return;
      }
      const presetMatch = Object.values(engine.PROVIDER_PRESETS).find((p) => p.protocol === protoId);
      const patch = { protocol: protoId, enabled: true };
      if (presetMatch && (!cfg.url || cfg.protocol !== protoId)) {
        patch.provider = presetMatch.key;
        patch.url = presetMatch.url;
        patch.model = presetMatch.defaultModel;
        patch.size = presetMatch.size;
      }
      update(patch);
    };

    const handleSelectPreset = (presetKey) => {
      const p = engine.PROVIDER_PRESETS[presetKey];
      if (!p) return;
      update({
        protocol: p.protocol,
        provider: p.key,
        enabled: p.protocol !== "builtin_free",
        url: p.url,
        model: p.defaultModel,
        size: p.size
      });
      setStatusMsg(`已填入预设：${p.name}`);
      setStatusErr("");
    };

    const handleTestConnection = async () => {
      setBusyConn(true);
      setStatusMsg("");
      setStatusErr("");
      try {
        const res = await engine.testConnection(cfg);
        const verifiedCfg = engine.saveConfig({
          ...cfg,
          fetchedModels: Array.isArray(res.models) && res.models.length ? res.models : cfg.fetchedModels,
          verifiedAt: Date.now(),
          verifiedSignature: engine.computeConfigSignature(cfg)
        });
        setCfg(verifiedCfg);
        setStatusMsg(res.message || "连通性校验通过并已保存");
      } catch (err) {
        setStatusErr((err && err.message) || "连接检测失败");
      } finally {
        setBusyConn(false);
      }
    };

    const handleFetchModels = async () => {
      setBusyModels(true);
      setStatusMsg("");
      setStatusErr("");
      try {
        const models = await engine.fetchModels(cfg);
        const next = engine.saveConfig({
          ...cfg,
          fetchedModels: models,
          model: cfg.model || models[0] || ""
        });
        setCfg(next);
        setStatusMsg(`已拉取 ${models.length} 个模型，生图模型已置顶`);
      } catch (err) {
        setStatusErr((err && err.message) || "拉取模型失败");
      } finally {
        setBusyModels(false);
      }
    };

    const handleSave = () => {
      if (!isBuiltin && (!String(cfg.apiKey || "").trim() || !String(cfg.url || "").trim())) {
        setStatusErr("商业生图协议请填写完整的 API 地址与 API Key，或切换为「内置免费」模式");
        return;
      }
      const saved = engine.saveConfig({ ...cfg, enabled: !isBuiltin });
      setCfg(saved);
      setStatusMsg("生图配置已保存生效");
      if (typeof onClose === "function") {
        setTimeout(() => onClose(), 320);
      }
    };

    const handleTestGenerate = async () => {
      if (!testPrompt.trim()) {
        setTestReport("请输入测试生图提示词");
        return;
      }
      const saved = engine.saveConfig({ ...cfg, enabled: !isBuiltin });
      setCfg(saved);
      setBusyTest(true);
      setTestImgUrl("");
      setTestReport("");
      setTestCost("");
      const t0 = Date.now();
      try {
        const url = await engine.generateImage(testPrompt.trim(), {
          configOverride: saved,
          feature: "生图中心 · 测试生图",
          ignoreDisabled: true,
          strictCommercial: !isBuiltin
        });
        setTestCost(((Date.now() - t0) / 1000).toFixed(1));
        setTestImgUrl(url);
      } catch (err) {
        const d = diag();
        setTestReport(
          d && typeof d.formatErrorReport === "function"
            ? d.formatErrorReport(err, { feature: "测试生图" })
            : ((err && err.message) || String(err))
        );
      } finally {
        setBusyTest(false);
      }
    };

    const filteredModels = (cfg.fetchedModels || []).filter((m) =>
      !modelSearch.trim() || String(m).toLowerCase().includes(modelSearch.trim().toLowerCase())
    );

    const activeProto = engine.PROTOCOLS.find((p) => p.id === cfg.protocol) || engine.PROTOCOLS[0];

    return h(
      "div",
      {
        style: {
          padding: "12px 14px 36px",
          backgroundColor: "#f8f4ec",
          minHeight: "100%",
          color: "#362d26"
        }
      },
      // 顶部栏：连通绿灯 + 调用日志按钮
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "12px"
          }
        },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "7px" } },
          h("span", {
            style: {
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              backgroundColor: isBuiltin ? "#9c8d7d" : (verified ? "#5b8a52" : "#d49a4a")
            }
          }),
          h(
            "span",
            { style: { fontSize: "12px", fontWeight: 600, color: "#4e433a" } },
            isBuiltin ? "当前：内置免费模式" : (verified ? "接口已校验连通" : "待校验连接")
          )
        ),
        h(
          "button",
          {
            type: "button",
            onClick: () => setShowLogModal(true),
            style: S.btnGhost
          },
          iconList(React, "#5b4e43"),
          "调用日志"
        )
      ),

      // 卡片 1：生图协议切换
      h(
        "div",
        { style: S.card },
        h("label", { style: S.label }, "生图协议"),
        h(
          "div",
          {
            style: {
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: "8px",
              marginBottom: "8px"
            }
          },
          engine.PROTOCOLS.map((proto) => {
            const active = cfg.protocol === proto.id;
            return h(
              "button",
              {
                key: proto.id,
                type: "button",
                onClick: () => handleProtocolChange(proto.id),
                style: {
                  padding: "9px 10px",
                  borderRadius: "10px",
                  border: active ? "1.5px solid #b86b5e" : "1px solid rgba(168, 152, 132, 0.3)",
                  backgroundColor: active ? "#faf0ec" : "#fcfaf6",
                  color: active ? "#8f3f34" : "#554a40",
                  fontSize: "12px",
                  fontWeight: active ? 600 : 500,
                  textAlign: "left",
                  cursor: "pointer"
                }
              },
              proto.label
            );
          })
        ),
        h("div", { style: S.subDesc }, activeProto.desc)
      ),

      // 卡片 2：常用服务商预设 + 接口配置（非内置模式）
      !isBuiltin
        ? h(
            "div",
            { style: S.card },
            h("label", { style: S.label }, "快捷服务商预设"),
            h(
              "div",
              { style: { display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "12px" } },
              Object.values(engine.PROVIDER_PRESETS)
                .filter((p) => p.protocol === cfg.protocol)
                .map((p) =>
                  h(
                    "button",
                    {
                      key: p.key,
                      type: "button",
                      onClick: () => handleSelectPreset(p.key),
                      style: {
                        padding: "5px 10px",
                        fontSize: "11px",
                        borderRadius: "8px",
                        border: cfg.provider === p.key ? "1px solid #b86b5e" : "1px solid rgba(168, 152, 132, 0.3)",
                        backgroundColor: cfg.provider === p.key ? "#f7e8e4" : "#faf7f2",
                        color: cfg.provider === p.key ? "#8f3f34" : "#5c5046",
                        cursor: "pointer"
                      }
                    },
                    p.name
                  )
                )
            ),
            h("label", { style: S.label }, "接口地址 (Base URL)"),
            h("input", {
              type: "text",
              value: cfg.url || "",
              placeholder: cfg.protocol === "novelai" ? "https://image.novelai.net 或兼容中转地址" : "https://api.siliconflow.cn/v1",
              onChange: (e) => update({ url: e.target.value }),
              style: { ...S.input, marginBottom: "10px" }
            }),
            h("label", { style: S.label }, "API Key / 访问密钥"),
            h(
              "div",
              { style: { position: "relative", marginBottom: "10px" } },
              h("input", {
                type: showKey ? "text" : "password",
                value: cfg.apiKey || "",
                placeholder: "填入对应平台的 API Key",
                onChange: (e) => update({ apiKey: e.target.value }),
                style: { ...S.input, paddingRight: "38px" }
              }),
              h(
                "button",
                {
                  type: "button",
                  onClick: () => setShowKey((v) => !v),
                  style: {
                    position: "absolute",
                    right: "8px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    border: "none",
                    background: "transparent",
                    color: "#7b6c5e",
                    cursor: "pointer",
                    padding: "4px"
                  }
                },
                iconEye(React, showKey, "#7b6c5e")
              )
            ),
            h("label", { style: S.label }, "生图模型 ID"),
            h("input", {
              type: "text",
              value: cfg.model || "",
              placeholder: "如 black-forest-labs/FLUX.1-schnell 或 nai-diffusion-4-5-full",
              onChange: (e) => update({ model: e.target.value }),
              style: { ...S.input, marginBottom: "10px" }
            }),
            // 操作按钮：测试连接 & 拉取模型
            h(
              "div",
              { style: { display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "8px" } },
              h(
                "button",
                {
                  type: "button",
                  disabled: busyConn,
                  onClick: handleTestConnection,
                  style: S.btnGhost
                },
                iconCheck(React, "#5b8a52"),
                busyConn ? "检测中..." : "测试连接"
              ),
              cfg.protocol !== "async_task"
                ? h(
                    "button",
                    {
                      type: "button",
                      disabled: busyModels,
                      onClick: handleFetchModels,
                      style: S.btnGhost
                    },
                    iconRefresh(React, "#5b4e43", 13),
                    busyModels ? "拉取中..." : "拉取模型"
                  )
                : null,
              h(
                "button",
                {
                  type: "button",
                  onClick: () => setShowAdv((v) => !v),
                  style: S.btnGhost
                },
                showAdv ? "收起高级参数" : "高级参数 / 反代"
              )
            ),
            // 拉取到的模型搜索选择
            (cfg.fetchedModels || []).length > 0
              ? h(
                  "div",
                  { style: { marginTop: "8px" } },
                  h("input", {
                    type: "text",
                    value: modelSearch,
                    placeholder: `搜索已拉取的 ${cfg.fetchedModels.length} 个模型...`,
                    onChange: (e) => setModelSearch(e.target.value),
                    style: { ...S.input, fontSize: "12px", padding: "7px 10px", marginBottom: "6px" }
                  }),
                  h(
                    "div",
                    {
                      style: {
                        maxHeight: "120px",
                        overflowY: "auto",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "5px"
                      }
                    },
                    filteredModels.slice(0, 40).map((m) =>
                      h(
                        "button",
                        {
                          key: m,
                          type: "button",
                          onClick: () => update({ model: m }),
                          style: {
                            padding: "4px 8px",
                            fontSize: "11px",
                            borderRadius: "7px",
                            border: cfg.model === m ? "1px solid #b86b5e" : "1px solid rgba(168, 152, 132, 0.28)",
                            backgroundColor: cfg.model === m ? "#f7e8e4" : "#faf7f2",
                            color: cfg.model === m ? "#8f3f34" : "#5a4e44",
                            cursor: "pointer"
                          }
                        },
                        m
                      )
                    )
                  )
                )
              : null,
            // 高级参数折叠区
            showAdv
              ? h(
                  "div",
                  {
                    style: {
                      marginTop: "10px",
                      paddingTop: "10px",
                      borderTop: "1px dashed rgba(168, 152, 132, 0.35)"
                    }
                  },
                  cfg.protocol === "novelai"
                    ? h(
                        "div",
                        { style: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px", marginBottom: "10px" } },
                        h(
                          "div",
                          null,
                          h("label", { style: S.label }, "宽 (Width)"),
                          h("input", { type: "number", value: cfg.naiWidth, onChange: (e) => update({ naiWidth: Number(e.target.value) }), style: S.input })
                        ),
                        h(
                          "div",
                          null,
                          h("label", { style: S.label }, "高 (Height)"),
                          h("input", { type: "number", value: cfg.naiHeight, onChange: (e) => update({ naiHeight: Number(e.target.value) }), style: S.input })
                        ),
                        h(
                          "div",
                          null,
                          h("label", { style: S.label }, "步数 (Steps)"),
                          h("input", { type: "number", value: cfg.naiSteps, onChange: (e) => update({ naiSteps: Number(e.target.value) }), style: S.input })
                        ),
                        h(
                          "div",
                          null,
                          h("label", { style: S.label }, "引导系数 (Scale)"),
                          h("input", { type: "number", step: "0.5", value: cfg.naiScale, onChange: (e) => update({ naiScale: Number(e.target.value) }), style: S.input })
                        )
                      )
                    : h(
                        "div",
                        { style: { marginBottom: "10px" } },
                        h("label", { style: S.label }, "画幅尺寸 (Size)"),
                        h("input", {
                          type: "text",
                          value: cfg.size || "1024x1024",
                          placeholder: "如 1024x1024 或 768x1024",
                          onChange: (e) => update({ size: e.target.value }),
                          style: S.input
                        })
                      ),
                  h("label", { style: S.label }, "可选自定义反代前缀（留空即纯前端直连）"),
                  h("input", {
                    type: "text",
                    value: cfg.proxyPrefix || "",
                    placeholder: "仅在遇到 CORS 拦截时填写，如 https://your-worker.dev/?url=",
                    onChange: (e) => update({ proxyPrefix: e.target.value }),
                    style: S.input
                  }),
                  h(
                    "div",
                    { style: { ...S.subDesc, marginTop: "4px" } },
                    "如 NovelAI 官方域因浏览器跨域被拦截，可填入自己的 Cloudflare Worker 反代地址；使用已开放 CORS 的中转站则无需填写。"
                  )
                )
              : null
          )
        : // 内置免费模式配置卡片
          h(
            "div",
            { style: S.card },
            h("label", { style: S.label }, "可选 Pollinations API Key（留空为免 Key 体验）"),
            h("input", {
              type: "password",
              value: cfg.pollinationsApiKey || "",
              placeholder: "若遇 402 限流可填入个人 Pollinations Key",
              onChange: (e) => update({ pollinationsApiKey: e.target.value }),
              style: { ...S.input, marginBottom: "8px" }
            }),
            h(
              "div",
              { style: S.subDesc },
              "内置免费模式适合轻度体验；如需稳定高清、固定名士画风与外貌锚点，建议切换至「OpenAI 兼容」或「NovelAI」协议。"
            ),
            // 保留已有的太疾驰按需点击生图开关（仅内置模式生效）
            global.TjcBuiltinOnDemandImg && typeof global.TjcBuiltinOnDemandImg.renderSettingsToggle === "function"
              ? h("div", { style: { marginTop: "10px" } }, global.TjcBuiltinOnDemandImg.renderSettingsToggle())
              : null
          ),

      // 状态反馈
      statusMsg
        ? h("div", { style: { fontSize: "12px", color: "#4b7543", marginBottom: "10px", padding: "0 4px" } }, statusMsg)
        : null,
      statusErr
        ? h("div", { style: { fontSize: "12px", color: "#b4473a", marginBottom: "10px", padding: "0 4px" } }, statusErr)
        : null,

      // 卡片 3：测试生图 & 排障报告
      h(
        "div",
        { style: S.card },
        h("label", { style: S.label }, "生图实测与排障"),
        h("textarea", {
          rows: 2,
          value: testPrompt,
          onChange: (e) => setTestPrompt(e.target.value),
          style: { ...S.input, resize: "vertical", marginBottom: "8px" }
        }),
        h(
          "div",
          { style: { display: "flex", gap: "8px" } },
          h(
            "button",
            {
              type: "button",
              disabled: busyTest,
              onClick: handleTestGenerate,
              style: { ...S.btnGhost, flex: 1, justifyContent: "center" }
            },
            busyTest ? "正在生成..." : "测试生图"
          ),
          h(
            "button",
            {
              type: "button",
              onClick: handleSave,
              style: { ...S.btnPrimary, flex: 1 }
            },
            "保存配置"
          )
        ),
        testImgUrl
          ? h(
              "div",
              { style: { marginTop: "10px" } },
              h("div", { style: { fontSize: "11px", color: "#5b8a52", marginBottom: "6px" } }, `生成成功（耗时 ${testCost}s）`),
              h("img", {
                src: testImgUrl,
                alt: "测试生图结果",
                style: { width: "100%", maxHeight: "260px", objectFit: "contain", borderRadius: "10px", border: "1px solid rgba(168, 152, 132, 0.25)" }
              })
            )
          : null,
        testReport
          ? h(
              "pre",
              {
                style: {
                  marginTop: "10px",
                  padding: "10px",
                  fontSize: "11px",
                  lineHeight: "1.48",
                  color: "#8f342a",
                  backgroundColor: "#fdf4f2",
                  border: "1px solid rgba(196, 102, 90, 0.3)",
                  borderRadius: "10px",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word"
                }
              },
              testReport
            )
          : null
      ),

      // 调用日志弹窗
      diag() && typeof diag().renderLogModal === "function"
        ? diag().renderLogModal(showLogModal, () => setShowLogModal(false))
        : null
    );
  }

  // ==========================================
  // 4. 名士对话设置 · 角色外貌锚点 & 本地参考脸卡片
  // ==========================================
  function CharacterImageAnchorCard(props) {
    const React = global.React;
    const engine = hub();
    if (!React || !engine || !props || !props.charId) return null;
    const h = React.createElement;
    const charId = String(props.charId);
    const charName = props.charName || "名士";

    const [anchor, setAnchor] = React.useState(() => engine.getCharAnchor(charId));
    const [expanded, setExpanded] = React.useState(false);
    const [localPreview, setLocalPreview] = React.useState("");
    const [notice, setNotice] = React.useState("");
    const fileInputRef = React.useRef(null);

    React.useEffect(() => {
      const a = engine.getCharAnchor(charId);
      setAnchor(a);
      if (a.hasLocalRef) {
        engine.getLocalRefImage(charId).then((url) => setLocalPreview(url || "")).catch(() => {});
      } else {
        setLocalPreview("");
      }
    }, [charId]);

    const patchAnchor = (patch) => {
      const next = engine.saveCharAnchor(charId, patch);
      setAnchor(next);
    };

    const handleUploadRef = async (ev) => {
      const file = ev && ev.target && ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageFileToDataUrl(file, 1024);
        await engine.saveLocalRefImage(charId, dataUrl);
        patchAnchor({ hasLocalRef: true });
        setLocalPreview(dataUrl);
        setNotice("本地参考脸已存入本地库（零跨域风险）");
      } catch (err) {
        setNotice((err && err.message) || "上传参考图失败");
      }
      if (ev && ev.target) ev.target.value = "";
    };

    const handleRemoveLocalRef = async () => {
      await engine.deleteLocalRefImage(charId);
      patchAnchor({ hasLocalRef: false });
      setLocalPreview("");
      setNotice("已清除本地参考脸");
    };

    return h(
      "div",
      {
        style: {
          padding: "12px",
          borderRadius: "12px",
          backgroundColor: "#faf7f2",
          border: "1px solid rgba(176, 158, 136, 0.3)",
          marginTop: "10px"
        }
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            cursor: "pointer"
          },
          onClick: () => setExpanded((v) => !v)
        },
        h(
          "div",
          null,
          h("div", { style: { fontSize: "13px", fontWeight: 600, color: "#3d332c" } }, `${charName} · 生图外貌锚点`),
          h(
            "div",
            { style: { fontSize: "11px", color: "#8c7b6b", marginTop: "2px" } },
            anchor.enabled ? "已开启角色外貌锁定与参考图" : "未开启（点击展开配置固定长相/画风）"
          )
        ),
        h(
          "span",
          {
            style: {
              fontSize: "11px",
              padding: "3px 8px",
              borderRadius: "8px",
              backgroundColor: anchor.enabled ? "#eef5eb" : "#f1ece4",
              color: anchor.enabled ? "#4a7342" : "#7c6e60"
            }
          },
          expanded ? "收起" : (anchor.enabled ? "已启用" : "配置")
        )
      ),
      expanded
        ? h(
            "div",
            { style: { marginTop: "12px", display: "flex", flexDirection: "column", gap: "9px" } },
            // 开关行
            h(
              "div",
              { style: { display: "flex", gap: "8px" } },
              h(
                "button",
                {
                  type: "button",
                  onClick: () => patchAnchor({ enabled: !anchor.enabled }),
                  style: {
                    flex: 1,
                    padding: "7px 8px",
                    fontSize: "12px",
                    borderRadius: "8px",
                    border: anchor.enabled ? "1px solid #5b8a52" : "1px solid rgba(168, 152, 132, 0.35)",
                    backgroundColor: anchor.enabled ? "#eef5eb" : "#ffffff",
                    color: anchor.enabled ? "#3f6938" : "#5e534a",
                    cursor: "pointer"
                  }
                },
                anchor.enabled ? "外貌锚点：已开启" : "外貌锚点：已关闭"
              ),
              h(
                "button",
                {
                  type: "button",
                  onClick: () => patchAnchor({ allowProactive: !anchor.allowProactive }),
                  style: {
                    flex: 1,
                    padding: "7px 8px",
                    fontSize: "12px",
                    borderRadius: "8px",
                    border: anchor.allowProactive ? "1px solid #b86b5e" : "1px solid rgba(168, 152, 132, 0.35)",
                    backgroundColor: anchor.allowProactive ? "#faf0ec" : "#ffffff",
                    color: anchor.allowProactive ? "#8f3f34" : "#5e534a",
                    cursor: "pointer"
                  }
                },
                anchor.allowProactive ? "允许主动发图" : "仅索图时发图"
              )
            ),
            h(
              "div",
              null,
              h("label", { style: S.label }, "名士固定外貌锚点（自然语言或英文标签）"),
              h("textarea", {
                rows: 2,
                value: anchor.appearanceAnchors || "",
                placeholder: "如：black long hair, golden eyes, red and gold hanfu, sharp jawline",
                onChange: (e) => patchAnchor({ appearanceAnchors: e.target.value, characterTags: e.target.value }),
                style: { ...S.input, fontSize: "12px" }
              })
            ),
            h(
              "div",
              null,
              h("label", { style: S.label }, "固定画风串（可选）"),
              h("input", {
                type: "text",
                value: anchor.styleTags || "",
                placeholder: "如：semi-realistic pseudo-impasto, Chinese ink aesthetic, warm lighting",
                onChange: (e) => patchAnchor({ styleTags: e.target.value }),
                style: { ...S.input, fontSize: "12px" }
              })
            ),
            h(
              "div",
              null,
              h("label", { style: S.label }, "殿下（用户）外貌锚点（合照时自动注入，可选）"),
              h("input", {
                type: "text",
                value: anchor.userTags || "",
                placeholder: "如：1girl, dark brown hair, embroidered hanfu",
                onChange: (e) => patchAnchor({ userTags: e.target.value }),
                style: { ...S.input, fontSize: "12px" }
              })
            ),
            // 参考脸：本地上传 + URL 备选
            h(
              "div",
              null,
              h("label", { style: S.label }, "参考脸 / 参考图（推荐本地上传，零 CORS 报错）"),
              h("input", {
                ref: fileInputRef,
                type: "file",
                accept: "image/*",
                onChange: handleUploadRef,
                style: { display: "none" }
              }),
              h(
                "div",
                { style: { display: "flex", gap: "8px", alignItems: "center", marginBottom: "6px" } },
                h(
                  "button",
                  {
                    type: "button",
                    onClick: () => fileInputRef.current && fileInputRef.current.click(),
                    style: S.btnGhost
                  },
                  iconUpload(React, "#5b4e43"),
                  localPreview ? "更换本地参考图" : "本地相册上传"
                ),
                localPreview
                  ? h(
                      "button",
                      {
                        type: "button",
                        onClick: handleRemoveLocalRef,
                        style: { ...S.btnGhost, color: "#a84a3e" }
                      },
                      "清除"
                    )
                  : null
              ),
              localPreview
                ? h("img", {
                    src: localPreview,
                    alt: "参考图预览",
                    style: { width: "72px", height: "72px", objectFit: "cover", borderRadius: "8px", border: "1px solid rgba(168, 152, 132, 0.3)", marginBottom: "6px" }
                  })
                : null,
              h("input", {
                type: "text",
                value: anchor.referenceImageUrl || "",
                placeholder: "或填外链参考图 URL（用于 GPT Image 2 等需公网 URL 的协议）",
                onChange: (e) => patchAnchor({ referenceImageUrl: e.target.value }),
                style: { ...S.input, fontSize: "12px" }
              })
            ),
            notice ? h("div", { style: { fontSize: "11px", color: "#5b7c54" } }, notice) : null
          )
        : null
    );
  }

  // ==========================================
  // 5. 传讯生图气泡「原地重绘」微按钮
  // ==========================================
  function RerollImageButton(props) {
    const React = global.React;
    const engine = hub();
    if (!React || !engine || !props || !props.msg) return null;
    const h = React.createElement;
    const msg = props.msg;
    const prompt = String(msg.imagePrompt || (msg.imageDirective && msg.imageDirective.prompt) || "").trim();
    if (!prompt) return null;

    const [loading, setLoading] = React.useState(false);

    const handleReroll = async (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      if (loading) return;
      setLoading(true);
      try {
        const nextUrl = await engine.generateForCharacter(
          props.chatData || { id: msg.characterId, name: "" },
          { prompt },
          { feature: "传讯 · 原地重绘" }
        );
        if (nextUrl && typeof props.onReplaced === "function") {
          props.onReplaced(nextUrl);
        }
      } catch (err) {
        const d = diag();
        const summary = d && typeof d.getErrorSummary === "function" ? d.getErrorSummary(err) : ((err && err.message) || "重绘失败");
        if (typeof global.alert === "function") global.alert(`原地重绘失败：${summary}`);
      } finally {
        setLoading(false);
      }
    };

    return h(
      "button",
      {
        type: "button",
        title: "原地重新生成此图（不重跑对话）",
        disabled: loading,
        onClick: handleReroll,
        style: {
          marginTop: "5px",
          padding: "2px 8px",
          fontSize: "11px",
          color: "#6e6053",
          backgroundColor: "rgba(250, 246, 238, 0.92)",
          border: "1px solid rgba(168, 152, 132, 0.34)",
          borderRadius: "9px",
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          cursor: loading ? "wait" : "pointer"
        }
      },
      iconRefresh(React, "#6e6053", 11),
      loading ? "重绘中..." : "重绘此图"
    );
  }

  function renderRerollButton(props) {
    const React = global.React;
    if (!React) return null;
    return React.createElement(RerollImageButton, props);
  }

  const api = {
    version: "1.0.0",
    ImageGenHubSettingsPanel,
    CharacterImageAnchorCard,
    RerollImageButton,
    renderRerollButton
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.ImageGenSettingsUI = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
