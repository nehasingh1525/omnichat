import React, { useEffect, useState } from "react";
import { Save } from "lucide-react";
import type { InterfaceMode, ThemeMode } from "@omnichat/shared";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { ExpandSidebarButton, Sidebar } from "../components/Sidebar";
import { api } from "../lib/api";
import { useAppStore } from "../store/useAppStore";

export function SettingsPage() {
  const { user, settings, providers, models, setSettings, addToast } = useAppStore();
  const isAdmin = user?.role === "admin";

  const [interfaceMode, setInterfaceMode] = useState<InterfaceMode>(settings?.interfaceMode ?? "chatgpt");
  const [theme, setTheme] = useState<ThemeMode>(settings?.theme ?? "dark");
  const [chatgptProviderId, setChatgptProviderId] = useState(settings?.chatgptDefaultProviderId ?? "");
  const [chatgptModelId, setChatgptModelId] = useState(settings?.chatgptDefaultModelId ?? "");
  const [claudeProviderId, setClaudeProviderId] = useState(settings?.claudeDefaultProviderId ?? "");
  const [claudeModelId, setClaudeModelId] = useState(settings?.claudeDefaultModelId ?? "");
  const [systemPrompt, setSystemPrompt] = useState(settings?.systemPrompt ?? "");
  const [maxContextTokens, setMaxContextTokens] = useState(settings?.maxContextTokens ?? 16000);
  const [enableFallback, setEnableFallback] = useState(settings?.enableFallback ?? false);
  const [fallbackProviderId, setFallbackProviderId] = useState(settings?.fallbackProviderId ?? "");
  const [fallbackModelId, setFallbackModelId] = useState(settings?.fallbackModelId ?? "");
  const [streamResponses, setStreamResponses] = useState(settings?.streamResponses ?? true);
  const [sendOnEnter, setSendOnEnter] = useState(settings?.sendOnEnter ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setInterfaceMode(settings.interfaceMode);
    setTheme(settings.theme);
    setChatgptProviderId(settings.chatgptDefaultProviderId ?? "");
    setChatgptModelId(settings.chatgptDefaultModelId ?? "");
    setClaudeProviderId(settings.claudeDefaultProviderId ?? "");
    setClaudeModelId(settings.claudeDefaultModelId ?? "");
    setSystemPrompt(settings.systemPrompt);
    setMaxContextTokens(settings.maxContextTokens);
    setEnableFallback(settings.enableFallback);
    setFallbackProviderId(settings.fallbackProviderId ?? "");
    setFallbackModelId(settings.fallbackModelId ?? "");
    setStreamResponses(settings.streamResponses);
    setSendOnEnter(settings.sendOnEnter);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = isAdmin
        ? {
            interfaceMode,
            theme,
            chatgptDefaultProviderId: chatgptProviderId || null,
            chatgptDefaultModelId: chatgptModelId || null,
            claudeDefaultProviderId: claudeProviderId || null,
            claudeDefaultModelId: claudeModelId || null,
            systemPrompt,
            maxContextTokens,
            enableFallback,
            fallbackProviderId: fallbackProviderId || null,
            fallbackModelId: fallbackModelId || null,
            streamResponses,
            sendOnEnter,
          }
        : {
            interfaceMode,
            theme,
            streamResponses,
            sendOnEnter,
          };
      const res = await api.updateSettings(payload);
      setSettings(res.settings);
      addToast("Settings saved", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to save settings", "error");
    } finally {
      setSaving(false);
    }
  };

  const modelsFor = (pid: string) => models.filter((m) => m.providerId === pid && m.isEnabled);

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
            <h1 className="font-display text-lg font-semibold">Application Settings</h1>
          </div>
          <ModeSwitcher compact />
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <form onSubmit={(e) => void handleSave(e)} className="mx-auto max-w-3xl space-y-6 pb-12">
            <div className="space-y-4 rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
              <h2 className="text-sm font-semibold">Interface & Theme</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Default Interface Mode</label>
                  <select
                    value={interfaceMode}
                    onChange={(e) => setInterfaceMode(e.target.value as InterfaceMode)}
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  >
                    <option value="chatgpt">ChatGPT-inspired workspace</option>
                    <option value="claude">Claude-inspired workspace</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Color Theme</label>
                  <select
                    value={theme}
                    onChange={(e) => setTheme(e.target.value as ThemeMode)}
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  >
                    <option value="dark">Dark</option>
                    <option value="light">Light</option>
                    <option value="system">System</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-6 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={streamResponses} onChange={(e) => setStreamResponses(e.target.checked)} />
                  Stream AI responses in real time (SSE)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={sendOnEnter} onChange={(e) => setSendOnEnter(e.target.checked)} />
                  Press Enter to send (Shift+Enter for newline)
                </label>
              </div>
            </div>

            {isAdmin && (
              <>
                <div className="space-y-4 rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
                  <h2 className="text-sm font-semibold">Mode-Specific Provider Associations</h2>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Interface modes are decoupled from AI APIs. Optionally assign a preferred default provider and model when switching between ChatGPT and Claude modes.
                  </p>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>ChatGPT Mode Default Provider</label>
                      <select
                        value={chatgptProviderId}
                        onChange={(e) => {
                          setChatgptProviderId(e.target.value);
                          setChatgptModelId("");
                        }}
                        className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                      >
                        <option value="">Use global default</option>
                        {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>ChatGPT Mode Default Model</label>
                      <select
                        value={chatgptModelId}
                        onChange={(e) => setChatgptModelId(e.target.value)}
                        disabled={!chatgptProviderId}
                        className="w-full rounded-xl border px-3 py-2 text-sm outline-none disabled:opacity-50"
                        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                      >
                        <option value="">Provider default</option>
                        {modelsFor(chatgptProviderId).map((m) => <option key={m.id} value={m.modelId}>{m.displayName}</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Claude Mode Default Provider</label>
                      <select
                        value={claudeProviderId}
                        onChange={(e) => {
                          setClaudeProviderId(e.target.value);
                          setClaudeModelId("");
                        }}
                        className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                      >
                        <option value="">Use global default</option>
                        {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Claude Mode Default Model</label>
                      <select
                        value={claudeModelId}
                        onChange={(e) => setClaudeModelId(e.target.value)}
                        disabled={!claudeProviderId}
                        className="w-full rounded-xl border px-3 py-2 text-sm outline-none disabled:opacity-50"
                        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                      >
                        <option value="">Provider default</option>
                        {modelsFor(claudeProviderId).map((m) => <option key={m.id} value={m.modelId}>{m.displayName}</option>)}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
                  <h2 className="text-sm font-semibold">Context Management & System Prompt</h2>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Global System Prompt (optional)</label>
                    <textarea
                      rows={3}
                      value={systemPrompt}
                      onChange={(e) => setSystemPrompt(e.target.value)}
                      placeholder="Optional instructions prepended to conversations across all providers..."
                      className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Max Context Token Budget</label>
                    <input
                      type="number"
                      min={1024}
                      max={1000000}
                      value={maxContextTokens}
                      onChange={(e) => setMaxContextTokens(Number(e.target.value))}
                      className="w-48 rounded-xl border px-3 py-2 text-sm outline-none"
                      style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                    />
                  </div>
                </div>

                <div className="space-y-4 rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Transparent Fallback Provider</h2>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                      <input type="checkbox" checked={enableFallback} onChange={(e) => setEnableFallback(e.target.checked)} />
                      Enable fallback
                    </label>
                  </div>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    If the selected provider fails before streaming starts, OmniChat can retry using this backup provider and display an explicit banner in the message. Fallback is never silent.
                  </p>
                  {enableFallback && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <select
                        value={fallbackProviderId}
                        onChange={(e) => {
                          setFallbackProviderId(e.target.value);
                          setFallbackModelId("");
                        }}
                        className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                      >
                        <option value="">Select backup provider</option>
                        {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                      <select
                        value={fallbackModelId}
                        onChange={(e) => setFallbackModelId(e.target.value)}
                        disabled={!fallbackProviderId}
                        className="w-full rounded-xl border px-3 py-2 text-sm outline-none disabled:opacity-50"
                        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                      >
                        <option value="">Provider default</option>
                        {modelsFor(fallbackProviderId).map((m) => <option key={m.id} value={m.modelId}>{m.displayName}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
                style={{ background: "var(--accent)" }}
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save settings"}
              </button>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
