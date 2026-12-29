import React, { useEffect, useState } from "react";
import { ArrowLeft, Loader2, Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import type { AuthType, ProviderFormat } from "@omnichat/shared";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { ExpandSidebarButton, Sidebar } from "../components/Sidebar";
import { api } from "../lib/api";
import { useAppStore } from "../store/useAppStore";

interface HeaderPair {
  key: string;
  value: string;
}

export function ProviderFormPage() {
  const { id } = useParams<{ id?: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { loadProvidersAndModels, addToast } = useAppStore();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<ProviderFormat>("openai");
  const [baseUrl, setBaseUrl] = useState("https://api.example.com/v1");
  const [chatEndpoint, setChatEndpoint] = useState("/chat/completions");
  const [modelsEndpoint, setModelsEndpoint] = useState("/models");
  const [authType, setAuthType] = useState<AuthType>("bearer");
  const [authHeaderName, setAuthHeaderName] = useState("Authorization");
  const [httpMethod, setHttpMethod] = useState<"POST" | "PUT">("POST");
  const [apiKey, setApiKey] = useState("");
  const [initialModel, setInitialModel] = useState("");
  const [supportsStreaming, setSupportsStreaming] = useState(true);
  const [timeoutMs, setTimeoutMs] = useState(60000);
  const [maxRetries, setMaxRetries] = useState(2);
  const [headers, setHeaders] = useState<HeaderPair[]>([]);
  const [hasExistingKey, setHasExistingKey] = useState(false);

  // Custom REST mapping fields
  const [messagesPath, setMessagesPath] = useState("messages");
  const [modelPath, setModelPath] = useState("model");
  const [streamPath, setStreamPath] = useState("stream");
  const [systemPath, setSystemPath] = useState("");
  const [responsePath, setResponsePath] = useState("choices.0.message.content");
  const [streamContentPath, setStreamContentPath] = useState("choices.0.delta.content");
  const [inputTokensPath, setInputTokensPath] = useState("usage.prompt_tokens");
  const [outputTokensPath, setOutputTokensPath] = useState("usage.completion_tokens");
  const [doneSentinel, setDoneSentinel] = useState("[DONE]");
  const [bodyTemplateRaw, setBodyTemplateRaw] = useState("");

  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);

  useEffect(() => {
    if (!id) return;
    api
      .getProvider(id)
      .then(({ provider }) => {
        setName(provider.name);
        setDescription(provider.description || "");
        setFormat(provider.format);
        setBaseUrl(provider.baseUrl);
        setChatEndpoint(provider.chatEndpoint);
        setModelsEndpoint(provider.modelsEndpoint || "");
        setAuthType(provider.authType);
        setAuthHeaderName(provider.authHeaderName || "Authorization");
        setHttpMethod(provider.httpMethod);
        setSupportsStreaming(provider.supportsStreaming);
        setTimeoutMs(provider.timeoutMs);
        setMaxRetries(provider.maxRetries);
        setHasExistingKey(provider.hasApiKey);
        if (provider.requestMapping) {
          setMessagesPath(provider.requestMapping.messagesPath || "messages");
          setModelPath(provider.requestMapping.modelPath || "model");
          setStreamPath(provider.requestMapping.streamPath || "stream");
          setSystemPath(provider.requestMapping.systemPath || "");
          setResponsePath(provider.requestMapping.responsePath || "choices.0.message.content");
          setStreamContentPath(provider.requestMapping.streamContentPath || "choices.0.delta.content");
          setInputTokensPath(provider.requestMapping.inputTokensPath || "usage.prompt_tokens");
          setOutputTokensPath(provider.requestMapping.outputTokensPath || "usage.completion_tokens");
          setDoneSentinel(provider.requestMapping.doneSentinel || "[DONE]");
          if (provider.requestMapping.bodyTemplate) {
            setBodyTemplateRaw(JSON.stringify(provider.requestMapping.bodyTemplate, null, 2));
          }
        }
        setLoading(false);
      })
      .catch((err) => {
        addToast(err instanceof Error ? err.message : "Failed to load provider", "error");
        navigate("/providers");
      });
  }, [id, navigate, addToast]);

  const applyFormatPreset = (nextFormat: ProviderFormat) => {
    setFormat(nextFormat);
    if (nextFormat === "openai") {
      setChatEndpoint("/chat/completions");
      setModelsEndpoint("/models");
      setAuthType("bearer");
      setAuthHeaderName("Authorization");
    } else if (nextFormat === "anthropic") {
      setChatEndpoint("/messages");
      setModelsEndpoint("/models");
      setAuthType("x_api_key");
      setAuthHeaderName("x-api-key");
    } else if (nextFormat === "gemini") {
      setChatEndpoint("/models/{model}:generateContent");
      setModelsEndpoint("/models");
      setAuthType("query_param");
      setAuthHeaderName("x-goog-api-key");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let bodyTemplate: Record<string, unknown> | undefined;
      if (format === "custom" && bodyTemplateRaw.trim()) {
        try {
          bodyTemplate = JSON.parse(bodyTemplateRaw) as Record<string, unknown>;
        } catch {
          addToast("Body template must be valid JSON.", "error");
          setSaving(false);
          return;
        }
      }

      const customHeaders: Record<string, string> = {};
      for (const h of headers) {
        if (h.key.trim() && h.value.trim()) customHeaders[h.key.trim()] = h.value.trim();
      }

      const requestMapping =
        format === "custom"
          ? {
              messagesPath,
              modelPath,
              streamPath,
              systemPath: systemPath || undefined,
              responsePath,
              streamContentPath,
              inputTokensPath,
              outputTokensPath,
              doneSentinel,
              bodyTemplate,
            }
          : null;

      if (isEdit && id) {
        const patch: Record<string, unknown> = {
          name,
          description: description || null,
          format,
          baseUrl,
          chatEndpoint,
          modelsEndpoint: modelsEndpoint || null,
          authType,
          authHeaderName: authHeaderName || null,
          httpMethod,
          supportsStreaming,
          timeoutMs,
          maxRetries,
          requestMapping,
        };
        if (apiKey.trim()) patch.apiKey = apiKey.trim();
        if (Object.keys(customHeaders).length > 0) patch.customHeaders = customHeaders;
        await api.updateProvider(id, patch);
        addToast("Provider configuration updated", "success");
      } else {
        await api.createProvider({
          name,
          description: description || undefined,
          type: "custom",
          format,
          baseUrl,
          chatEndpoint,
          modelsEndpoint: modelsEndpoint || null,
          authType,
          authHeaderName: authHeaderName || null,
          httpMethod,
          apiKey: apiKey.trim() || undefined,
          customHeaders: Object.keys(customHeaders).length > 0 ? customHeaders : undefined,
          requestMapping,
          supportsStreaming,
          timeoutMs,
          maxRetries,
          initialModel: initialModel.trim() || undefined,
        });
        addToast("Custom AI provider added", "success");
      }

      await loadProvidersAndModels();
      navigate("/providers");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to save provider", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full overflow-hidden" style={{ background: "var(--bg-main)" }}>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="flex h-14 shrink-0 items-center justify-between border-b px-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2">
            <ExpandSidebarButton />
            <button
              type="button"
              onClick={() => navigate("/providers")}
              className="rounded-lg p-1.5 hover:bg-white/10"
              aria-label="Back to providers"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="font-display text-lg font-semibold">
              {isEdit ? "Edit Provider" : "Custom API Endpoint Builder"}
            </h1>
          </div>
          <ModeSwitcher compact />
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {loading ? (
            <div className="py-20 text-center text-sm" style={{ color: "var(--text-muted)" }}>
              Loading provider configuration...
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="mx-auto max-w-3xl space-y-6 pb-12">
              <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  SSRF protection is active: internal IP ranges (10.x, 172.16.x, 192.168.x), cloud metadata endpoints (169.254.169.254), and insecure HTTP URLs are blocked server-side. Credentials are encrypted with AES-256-GCM.
                </span>
              </div>

              <div
                className="space-y-4 rounded-2xl border p-5"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
              >
                <h2 className="text-sm font-semibold">General & Endpoint</h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Provider Name *
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. OpenRouter, Together AI, My API"
                      className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      API Format
                    </label>
                    <select
                      value={format}
                      onChange={(e) => applyFormatPreset(e.target.value as ProviderFormat)}
                      className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    >
                      <option value="openai">OpenAI-compatible</option>
                      <option value="anthropic">Anthropic-compatible</option>
                      <option value="gemini">Gemini-compatible</option>
                      <option value="custom">Custom REST JSON Mapping</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                    Description
                  </label>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional notes about this endpoint"
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Base URL *
                    </label>
                    <input
                      required
                      type="url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.example.com/v1"
                      className="w-full rounded-xl border px-3 py-2 text-sm font-mono-code outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      HTTP Method
                    </label>
                    <select
                      value={httpMethod}
                      onChange={(e) => setHttpMethod(e.target.value as "POST" | "PUT")}
                      className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    >
                      <option value="POST">POST</option>
                      <option value="PUT">PUT</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Chat Completion Endpoint *
                    </label>
                    <input
                      required
                      value={chatEndpoint}
                      onChange={(e) => setChatEndpoint(e.target.value)}
                      placeholder="/chat/completions"
                      className="w-full rounded-xl border px-3 py-2 text-sm font-mono-code outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Models Discovery Endpoint
                    </label>
                    <input
                      value={modelsEndpoint}
                      onChange={(e) => setModelsEndpoint(e.target.value)}
                      placeholder="/models (optional)"
                      className="w-full rounded-xl border px-3 py-2 text-sm font-mono-code outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                </div>

                {!isEdit && (
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Initial Model Name
                    </label>
                    <input
                      value={initialModel}
                      onChange={(e) => setInitialModel(e.target.value)}
                      placeholder="e.g. meta-llama/llama-3.3-70b-instruct"
                      className="w-full rounded-xl border px-3 py-2 text-sm font-mono-code outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                )}
              </div>

              <div
                className="space-y-4 rounded-2xl border p-5"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
              >
                <h2 className="text-sm font-semibold">Authentication & Reliability</h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Authentication Type
                    </label>
                    <select
                      value={authType}
                      onChange={(e) => setAuthType(e.target.value as AuthType)}
                      className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    >
                      <option value="bearer">Bearer Token (Authorization: Bearer)</option>
                      <option value="x_api_key">x-api-key Header</option>
                      <option value="api_key_header">Custom API Key Header</option>
                      <option value="query_param">Query Parameter (?key=...)</option>
                      <option value="basic">HTTP Basic Auth</option>
                      <option value="none">No Authentication</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Header / Param Name
                    </label>
                    <input
                      value={authHeaderName}
                      onChange={(e) => setAuthHeaderName(e.target.value)}
                      placeholder="Authorization"
                      className="w-full rounded-xl border px-3 py-2 text-sm font-mono-code outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                    API Key {isEdit && hasExistingKey ? "(leave blank to keep existing encrypted key)" : ""}
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={isEdit && hasExistingKey ? "••••••••••••" : "Enter API key"}
                    className="w-full rounded-xl border px-3 py-2 text-sm font-mono-code outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>

                {/* Custom Headers */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Custom Headers (encrypted in DB)
                    </label>
                    <button
                      type="button"
                      onClick={() => setHeaders((prev) => [...prev, { key: "", value: "" }])}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs"
                      style={{ color: "var(--accent)" }}
                    >
                      <Plus className="h-3.5 w-3.5" /> Add header
                    </button>
                  </div>
                  <div className="space-y-2">
                    {headers.map((h, i) => (
                      <div key={i} className="flex gap-2">
                        <input
                          value={h.key}
                          onChange={(e) => setHeaders((prev) => prev.map((x, idx) => (idx === i ? { ...x, key: e.target.value } : x)))}
                          placeholder="Header name"
                          className="flex-1 rounded-xl border px-3 py-1.5 text-xs font-mono-code outline-none"
                          style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                        />
                        <input
                          type="password"
                          value={h.value}
                          onChange={(e) => setHeaders((prev) => prev.map((x, idx) => (idx === i ? { ...x, value: e.target.value } : x)))}
                          placeholder="Header value"
                          className="flex-1 rounded-xl border px-3 py-1.5 text-xs font-mono-code outline-none"
                          style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                        />
                        <button
                          type="button"
                          onClick={() => setHeaders((prev) => prev.filter((_, idx) => idx !== i))}
                          className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Timeout (ms)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      max={300000}
                      value={timeoutMs}
                      onChange={(e) => setTimeoutMs(Number(e.target.value))}
                      className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Max Retries
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      value={maxRetries}
                      onChange={(e) => setMaxRetries(Number(e.target.value))}
                      className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={supportsStreaming}
                        onChange={(e) => setSupportsStreaming(e.target.checked)}
                        className="h-4 w-4 rounded"
                      />
                      Supports SSE streaming
                    </label>
                  </div>
                </div>
              </div>

              {format === "custom" && (
                <div
                  className="space-y-4 rounded-2xl border p-5"
                  style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
                >
                  <h2 className="text-sm font-semibold">Custom REST Request / Response Mapping</h2>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Configure JSON dot-paths so non-standard AI APIs translate smoothly into OmniChat's normalized chat engine.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      { label: "Request messages path", val: messagesPath, set: setMessagesPath },
                      { label: "Request model path", val: modelPath, set: setModelPath },
                      { label: "Request stream flag path", val: streamPath, set: setStreamPath },
                      { label: "Request system prompt path", val: systemPath, set: setSystemPath, ph: "optional" },
                      { label: "Response text path", val: responsePath, set: setResponsePath },
                      { label: "SSE delta text path", val: streamContentPath, set: setStreamContentPath },
                      { label: "Input tokens path", val: inputTokensPath, set: setInputTokensPath },
                      { label: "Output tokens path", val: outputTokensPath, set: setOutputTokensPath },
                      { label: "SSE done sentinel", val: doneSentinel, set: setDoneSentinel },
                    ].map((f) => (
                      <div key={f.label}>
                        <label className="mb-1 block text-[11px] font-medium" style={{ color: "var(--text-secondary)" }}>
                          {f.label}
                        </label>
                        <input
                          value={f.val}
                          placeholder={f.ph}
                          onChange={(e) => f.set(e.target.value)}
                          className="w-full rounded-xl border px-3 py-1.5 text-xs font-mono-code outline-none"
                          style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                        />
                      </div>
                    ))}
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium" style={{ color: "var(--text-secondary)" }}>
                      Static Request Body Template (optional JSON)
                    </label>
                    <textarea
                      rows={4}
                      value={bodyTemplateRaw}
                      onChange={(e) => setBodyTemplateRaw(e.target.value)}
                      placeholder='{"temperature": 0.7}'
                      className="w-full rounded-xl border px-3 py-2 text-xs font-mono-code outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => navigate("/providers")}
                  className="rounded-xl border px-4 py-2 text-sm font-medium"
                  style={{ borderColor: "var(--border-default)" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
                  style={{ background: "var(--accent)" }}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {isEdit ? "Save changes" : "Create provider"}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
