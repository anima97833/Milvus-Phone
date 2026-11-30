/**
 * Milvus/image_gen_diagnostics.js (v1.0)
 * 生图系统标准化错误诊断、敏感信息脱敏与 5 天调用日志引擎（零 Emoji，纯简约矢量 SVG）
 * 职责：
 *  1. ImageGenError：记录错误编号、协议、失败阶段、HTTP 状态、脱敏响应体与底层异常
 *  2. 中文精准排障建议 getDiagnosis(error)：区分 401/402/403/404/429/5xx/CORS/超时/ZIP解析/参考图CORS
 *  3. 调用日志库（localStorage("milvus_image_gen_log_v1")，保留 5 天 / 最多 120 条）
 *  4. 极简调用日志弹窗组件 renderLogModal(isOpen, onClose)
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_IMAGE_GEN_DIAGNOSTICS_LOADED__) return;
  global.__MILVUS_IMAGE_GEN_DIAGNOSTICS_LOADED__ = true;

  const LOG_STORAGE_KEY = "milvus_image_gen_log_v1";
  const RETENTION_MS = 5 * 24 * 60 * 60 * 1000;
  const MAX_ENTRIES = 120;

  // ==========================================
  // 1. 敏感信息脱敏与 URL 安全裁剪
  // ==========================================
  function safeEndpoint(value) {
    if (!value) return "";
    try {
      const u = new URL(String(value));
      return `${u.origin}${u.pathname}`;
    } catch (e) {
      return String(value).replace(/\?.*$/, "");
    }
  }

  function redactSensitiveText(value) {
    return String(value || "")
      .replace(/(Bearer\s+)[A-Za-z0-9._\-+/=]{8,}/gi, "$1***REDACTED***")
      .replace(/\b(sk|pst|nai|pk|rk|key)[-_][A-Za-z0-9._\-]{10,}/gi, "$1-***REDACTED***")
      .replace(/("?(?:api[_-]?key|authorization|token|secret)"?\s*[:=]\s*"?)[^"\s,}]{8,}/gi, "$1***REDACTED***")
      .replace(/(data:image\/[a-zA-Z0-9.+-]+;base64,)[A-Za-z0-9+/=]{60,}/gi, "$1[BASE64_OMITTED]");
  }

  function extractErrorMessage(err) {
    if (!err) return "";
    if (typeof err === "string") return err;
    if (err instanceof Error) return err.message || String(err);
    if (typeof err === "object" && err.message) return String(err.message);
    return String(err);
  }

  // ==========================================
  // 2. 标准化生图错误类 ImageGenError
  // ==========================================
  class ImageGenError extends Error {
    constructor(message, details) {
      super(message || "图片生成失败");
      const d = details || {};
      this.name = "ImageGenError";
      this.provider = d.provider || "";
      this.stage = d.stage || "";
      this.endpoint = d.endpoint || "";
      this.status = typeof d.status === "number" ? d.status : undefined;
      this.statusText = d.statusText || "";
      this.responseBody = d.responseBody ? redactSensitiveText(String(d.responseBody).slice(0, 2600)) : "";
      this.causeMessage = d.cause ? extractErrorMessage(d.cause) : "";
      this.occurredAt = Date.now();
      const stamp = new Date(this.occurredAt).toISOString().replace(/\D/g, "").slice(0, 14);
      const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
      this.errorId = `IMG-${stamp}-${rand}`;
    }
  }

  function createError(message, details) {
    return new ImageGenError(message, details);
  }

  async function readErrorResponse(response) {
    if (!response) return "";
    try {
      const data = await response.clone().json();
      return redactSensitiveText(JSON.stringify(data, null, 2).slice(0, 2600));
    } catch (e) {
      try {
        const text = await response.text();
        return redactSensitiveText(String(text || "").slice(0, 2600));
      } catch (e2) {
        return "";
      }
    }
  }

  function getErrorSummary(error, fallback) {
    const msg = extractErrorMessage(error) || fallback || "图片生成失败";
    if (error instanceof ImageGenError && error.status && !msg.includes(String(error.status))) {
      return `${msg}（HTTP ${error.status}）`;
    }
    return msg;
  }

  function getDiagnosis(error) {
    const known = error instanceof ImageGenError ? error : null;
    const summary = getErrorSummary(error);
    const hay = `${summary} ${(known && known.causeMessage) || ""} ${(known && known.responseBody) || ""}`.toLowerCase();

    if (known && known.stage && known.stage.includes("参考图")) {
      return "参考图外链可能禁止浏览器跨域读取（CORS）。建议改用「本地相册上传」直接存入本地库，或更换允许跨域的图床直链。";
    }
    if (known && (known.status === 401 || known.status === 403)) {
      return "API Key 无效、已过期或无权调用该模型/渠道。请核对 Key、所选协议以及服务商后台权限。";
    }
    if (known && known.status === 402) {
      return "账户余额不足或上游免费服务已要求付费/填写 Key（HTTP 402）。请充值余额或切换其他可用生图协议。";
    }
    if (known && known.status === 404) {
      return "生图端点不存在（HTTP 404）。请核对接口地址 URL 与当前所选协议（如 OpenAI 兼容 / NovelAI / 异步任务）是否匹配。";
    }
    if (known && known.status === 429) {
      return "触发速率限制或并发上限（HTTP 429）。请稍等片刻再试，或查看服务商额度与并发规则。";
    }
    if (known && known.status >= 500) {
      return "请求已送达但上游生图服务器异常（HTTP 5xx）。通常为服务商临时波动，请稍后重试。";
    }
    if (/failed to fetch|load failed|networkerror|cors|网络/.test(hay)) {
      return "浏览器未能拿到 HTTP 响应，通常是网络不通或目标接口未开放跨域头（CORS，如 NovelAI 官方直连）。可填写「可选反代前缀」或改用支持 CORS 的中转地址。";
    }
    if (/timeout|abort|超时|轮询/.test(hay)) {
      return "生图等待超时或被主动取消。若使用按次扣费接口，建议先到服务商后台确认任务是否已完成再决定是否重试。";
    }
    if (/zip|json|解析|图片/.test(hay)) {
      return "接口已返回数据，但响应格式与当前所选协议不匹配。请核对协议类型并查看下方接口返回详情。";
    }
    return "请核对接口地址、API Key、模型名称与余额状态，并可复制完整排障详情用于定位。";
  }

  function formatErrorReport(error, opts) {
    const o = opts || {};
    const known = error instanceof ImageGenError ? error : null;
    const occurredAt = (known && known.occurredAt) || Date.now();
    const summary = getErrorSummary(error);
    const lines = [
      `错误编号：${(known && known.errorId) || `IMG-${new Date(occurredAt).toISOString().replace(/\D/g, "").slice(0, 14)}`}`,
      `时间：${new Date(occurredAt).toLocaleString()}`,
      o.feature ? `场景：${o.feature}` : "",
      `协议：${(known && known.provider) || o.provider || "生图接口"}`,
      `阶段：${(known && known.stage) || o.stage || "生成图片"}`,
      known && known.endpoint ? `端点：${safeEndpoint(known.endpoint)}` : "",
      known && known.status ? `状态：HTTP ${known.status}${known.statusText ? ` ${known.statusText}` : ""}` : "",
      `摘要：${redactSensitiveText(summary)}`,
      known && known.causeMessage && known.causeMessage !== summary ? `底层：${redactSensitiveText(known.causeMessage)}` : "",
      known && known.responseBody ? `\n接口返回（已脱敏）：\n${known.responseBody}` : "",
      `\n排查建议：${getDiagnosis(error)}`,
      "\n（本报告已自动隐藏 API Key、鉴权头与图片 Base64 数据）"
    ];
    return lines.filter(Boolean).join("\n");
  }

  // ==========================================
  // 3. 5 天调用日志持久化库
  // ==========================================
  function readLogs() {
    try {
      if (!global.localStorage) return [];
      const raw = global.localStorage.getItem(LOG_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const cutoff = Date.now() - RETENTION_MS;
      return parsed
        .filter((item) => item && typeof item.timestamp === "number" && item.timestamp >= cutoff)
        .slice(0, MAX_ENTRIES);
    } catch (e) {
      return [];
    }
  }

  function writeLogs(entries) {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
    } catch (e) {}
  }

  function getLogs() {
    const list = readLogs();
    writeLogs(list);
    return list;
  }

  function clearLogs() {
    try {
      if (global.localStorage) global.localStorage.removeItem(LOG_STORAGE_KEY);
    } catch (e) {}
  }

  function recordSuccess(context, startedAt) {
    const ctx = context || {};
    const now = Date.now();
    const entry = {
      id: `img-ok-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ok: true,
      feature: ctx.feature || "通用生图",
      provider: ctx.provider || "生图接口",
      model: ctx.model || "",
      endpoint: safeEndpoint(ctx.endpoint),
      durationMs: Math.max(0, now - (startedAt || now)),
      diagnosis: "调用成功，图片已返回。"
    };
    writeLogs([entry, ...readLogs()]);
    return entry;
  }

  function recordFailure(error, context, startedAt) {
    const ctx = context || {};
    const now = Date.now();
    const known = error instanceof ImageGenError ? error : null;
    const provider = (known && known.provider) || ctx.provider || "生图接口";
    const feature = ctx.feature || "通用生图";
    const entry = {
      id: (known && known.errorId) || `img-fail-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ok: false,
      feature,
      provider,
      model: ctx.model || "",
      endpoint: safeEndpoint((known && known.endpoint) || ctx.endpoint),
      durationMs: Math.max(0, now - (startedAt || now)),
      status: known && known.status,
      stage: known && known.stage,
      diagnosis: getDiagnosis(error),
      detail: formatErrorReport(error, { feature, provider })
    };
    writeLogs([entry, ...readLogs()]);
    return entry;
  }

  // ==========================================
  // 4. 零 Emoji 简约日志弹窗组件
  // ==========================================
  function createCloseSvg(React) {
    const h = React.createElement;
    return h(
      "svg",
      { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round" },
      h("line", { x1: "18", y1: "6", x2: "6", y2: "18" }),
      h("line", { x1: "6", y1: "6", x2: "18", y2: "18" })
    );
  }

  function ImageGenLogModal(props) {
    const React = global.React;
    if (!React || !props || !props.isOpen) return null;
    const h = React.createElement;
    const [logs, setLogs] = React.useState(getLogs);
    const [expandedId, setExpandedId] = React.useState(null);
    const [copiedId, setCopiedId] = React.useState("");

    React.useEffect(() => {
      if (props.isOpen) setLogs(getLogs());
    }, [props.isOpen]);

    const handleCopy = (entry) => {
      const text = entry.detail || `${entry.feature} | ${entry.provider} | ${entry.model} | ${entry.diagnosis}`;
      try {
        if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
          global.navigator.clipboard.writeText(text);
        }
        setCopiedId(entry.id);
        setTimeout(() => setCopiedId(""), 1500);
      } catch (e) {}
    };

    const handleClear = () => {
      clearLogs();
      setLogs([]);
    };

    return h(
      "div",
      {
        onClick: () => props.onClose && props.onClose(),
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99999,
          backgroundColor: "rgba(32, 26, 22, 0.48)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px"
        }
      },
      h(
        "div",
        {
          onClick: (e) => e && e.stopPropagation && e.stopPropagation(),
          style: {
            width: "100%",
            maxWidth: "440px",
            maxHeight: "82vh",
            backgroundColor: "#fcfaf5",
            borderRadius: "16px",
            border: "1px solid rgba(168, 152, 132, 0.35)",
            boxShadow: "0 14px 36px rgba(32, 24, 18, 0.22)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden"
          }
        },
        h(
          "div",
          {
            style: {
              padding: "14px 16px",
              borderBottom: "1px solid rgba(168, 152, 132, 0.22)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between"
            }
          },
          h(
            "div",
            null,
            h("div", { style: { fontSize: "15px", fontWeight: 600, color: "#352c25" } }, "生图调用记录"),
            h("div", { style: { fontSize: "11px", color: "#8c7d6e", marginTop: "2px" } }, "仅留存近 5 天记录，自动脱敏密钥")
          ),
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "8px" } },
            logs.length > 0
              ? h(
                  "button",
                  {
                    type: "button",
                    onClick: handleClear,
                    style: {
                      padding: "4px 10px",
                      fontSize: "11px",
                      borderRadius: "8px",
                      border: "1px solid rgba(180, 90, 80, 0.35)",
                      backgroundColor: "#fff8f6",
                      color: "#a84a3e",
                      cursor: "pointer"
                    }
                  },
                  "清空"
                )
              : null,
            h(
              "button",
              {
                type: "button",
                onClick: () => props.onClose && props.onClose(),
                style: {
                  width: "28px",
                  height: "28px",
                  borderRadius: "8px",
                  border: "1px solid rgba(168, 152, 132, 0.3)",
                  backgroundColor: "#ffffff",
                  color: "#5d5046",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer"
                }
              },
              createCloseSvg(React)
            )
          )
        ),
        h(
          "div",
          {
            style: {
              flex: 1,
              overflowY: "auto",
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: "8px"
            }
          },
          logs.length === 0
            ? h(
                "div",
                {
                  style: {
                    padding: "36px 12px",
                    textAlign: "center",
                    fontSize: "12px",
                    color: "#9a8b7c"
                  }
                },
                "暂无生图调用记录"
              )
            : logs.map((entry) => {
                const isExpanded = expandedId === entry.id;
                const timeStr = new Date(entry.timestamp).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit"
                });
                return h(
                  "div",
                  {
                    key: entry.id,
                    style: {
                      padding: "10px 12px",
                      borderRadius: "10px",
                      backgroundColor: entry.ok ? "#f6f9f4" : "#fdf5f3",
                      border: entry.ok
                        ? "1px solid rgba(114, 146, 102, 0.28)"
                        : "1px solid rgba(196, 102, 90, 0.3)"
                    }
                  },
                  h(
                    "div",
                    {
                      style: {
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px"
                      }
                    },
                    h(
                      "div",
                      { style: { display: "flex", alignItems: "center", gap: "6px", minWidth: 0 } },
                      h("span", {
                        style: {
                          width: "7px",
                          height: "7px",
                          borderRadius: "50%",
                          backgroundColor: entry.ok ? "#5b8a52" : "#c45346",
                          flexShrink: 0
                        }
                      }),
                      h(
                        "span",
                        {
                          style: {
                            fontSize: "12px",
                            fontWeight: 600,
                            color: "#3a3028",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap"
                          }
                        },
                        `${entry.feature} · ${entry.provider}`
                      )
                    ),
                    h(
                      "span",
                      { style: { fontSize: "11px", color: "#8c7d6e", flexShrink: 0 } },
                      `${timeStr} · ${(entry.durationMs / 1000).toFixed(1)}s`
                    )
                  ),
                  entry.model
                    ? h("div", { style: { fontSize: "11px", color: "#7c6e60", marginTop: "3px" } }, `模型：${entry.model}`)
                    : null,
                  h(
                    "div",
                    { style: { fontSize: "11px", color: entry.ok ? "#4f6d48" : "#9c4036", marginTop: "4px", lineHeight: "1.45" } },
                    entry.diagnosis
                  ),
                  !entry.ok && entry.detail
                    ? h(
                        "div",
                        { style: { marginTop: "6px", display: "flex", gap: "8px" } },
                        h(
                          "button",
                          {
                            type: "button",
                            onClick: () => setExpandedId(isExpanded ? null : entry.id),
                            style: {
                              padding: "2px 8px",
                              fontSize: "11px",
                              borderRadius: "6px",
                              border: "1px solid rgba(168, 152, 132, 0.35)",
                              backgroundColor: "#ffffff",
                              color: "#5d5046",
                              cursor: "pointer"
                            }
                          },
                          isExpanded ? "收起详情" : "查看详情"
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            onClick: () => handleCopy(entry),
                            style: {
                              padding: "2px 8px",
                              fontSize: "11px",
                              borderRadius: "6px",
                              border: "1px solid rgba(168, 152, 132, 0.35)",
                              backgroundColor: "#ffffff",
                              color: "#5d5046",
                              cursor: "pointer"
                            }
                          },
                          copiedId === entry.id ? "已复制" : "复制排障报告"
                        )
                      )
                    : null,
                  isExpanded && entry.detail
                    ? h(
                        "pre",
                        {
                          style: {
                            marginTop: "6px",
                            padding: "8px",
                            fontSize: "10.5px",
                            lineHeight: "1.45",
                            color: "#4a3e35",
                            backgroundColor: "#faf6ee",
                            borderRadius: "8px",
                            border: "1px solid rgba(168, 152, 132, 0.25)",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                            maxHeight: "180px",
                            overflowY: "auto"
                          }
                        },
                        entry.detail
                      )
                    : null
                );
              })
        )
      )
    );
  }

  function renderLogModal(isOpen, onClose) {
    const React = global.React;
    if (!React || !isOpen) return null;
    return React.createElement(ImageGenLogModal, { isOpen, onClose });
  }

  const api = {
    version: "1.0.0",
    ImageGenError,
    createError,
    safeEndpoint,
    redactSensitiveText,
    readErrorResponse,
    getErrorSummary,
    getDiagnosis,
    formatErrorReport,
    getLogs,
    clearLogs,
    recordSuccess,
    recordFailure,
    ImageGenLogModal,
    renderLogModal
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.ImageGenDiagnostics = api;
  }
})(typeof window !== "undefined" ? window : globalThis);

