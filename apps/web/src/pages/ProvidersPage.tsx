import React, { useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  Star,
  Trash2,
  Wrench,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { AIProvider } from "@omnichat/shared";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { ExpandSidebarButton, Sidebar } from "../components/Sidebar";
import { api } from "../lib/api";
import { useAppStore } from "../store/useAppStore";

function StatusBadge({ status }: { status: AIProvider["status"] }) {
  const styles: Record<AIProvider["status"], { label: string; cls: string }> = {
    connected: { label: "Connected", cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-400" },
    error: { label: "Error", cls: "border-red-500/30 bg-red-500/15 text-red-400" },
    missing_key: { label: "API Key Needed", cls: "border-amber-500/30 bg-amber-500/15 text-amber-400" },
    untested: { label: "Configured", cls: "border-sky-500/30 bg-sky-500/15 text-sky-400" },
    disabled: { label: "Disabled", cls: "border-neutral-500/30 bg-neutral-500/15 text-neutral-400" },
  };
  const s = styles[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${s.cls}`}>
      {status === "connected" ? <CheckCircle2 className="h-3 w-3" /> : status === "error" || status === "missing_key" ? <AlertCircle className="h-3 w-3" /> : null}
      {s.label}
    </span>
  );
}

export function ProvidersPage() {
  const navigate = useNavigate();
  const { providers, models, loadProvidersAndModels, addToast } = useAppStore();
  const [testingId, setTestingId] = useState<string | null>(null);
  const [quickKeyId, setQuickKeyId] = useState<string | null>(null);
  const [quickKeyVal, setQuickKeyVal] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const { result } = await api.testProvider(id);
      await loadProvidersAndModels();
      addToast(result.message, result.ok ? "success" : "error");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Test failed", "error");
    } finally {
      setTestingId(null);
    }
  };

  const handleSaveKey = async (id: string) => {
    setSavingId(id);
    try {
      await api.updateProvider(id, { apiKey: quickKeyVal.trim() });
      setQuickKeyId(null);
      setQuickKeyVal("");
      await loadProvidersAndModels();
      addToast("API key encrypted and saved", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to save key", "error");
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleEnabled = async (p: AIProvider) => {
    try {
      await api.updateProvider(p.id, { isEnabled: !p.isEnabled });
      await loadProvidersAndModels();
      addToast(`${p.name} ${p.isEnabled ? "disabled" : "enabled"}`, "info");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Update failed", "error");
    }
  };

  const handleSetDefault = async (p: AIProvider) => {
    try {
      await api.updateProvider(p.id, { isDefault: true, isEnabled: true });
      await loadProvidersAndModels();
      addToast(`${p.name} set as default provider`, "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Update failed", "error");
    }
  };

  const handleDelete = async (p: AIProvider) => {
    try {
      await api.deleteProvider(p.id);
      await loadProvidersAndModels();
      addToast(`${p.name} deleted`, "info");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Delete failed", "error");
    }
  };

  const handleDiscover = async (p: AIProvider) => {
    setTestingId(p.id);
    try {
      const res = await api.discoverModels(p.id);
      await loadProvidersAndModels();
      addToast(`Synced ${res.models.length} model(s) for ${p.name}`, "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Model discovery failed", "error");
    } finally {
      setTestingId(null);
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
            <h1 className="font-display text-lg font-semibold">AI Provider Hub</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/providers/new")}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
              style={{ background: "var(--accent)" }}
            >
              <Plus className="h-3.5 w-3.5" /> Add Provider / Custom API
            </button>
            <ModeSwitcher compact />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-semibold">Connected Providers</h2>
                <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                  All API keys are encrypted at rest with AES-256-GCM and never sent back to the browser.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/models")}
                className="rounded-xl border px-3.5 py-2 text-xs font-medium transition hover:bg-white/5"
                style={{ borderColor: "var(--border-default)", color: "var(--text-primary)" }}
              >
                Manage Models ({models.length})
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {providers.map((p) => {
                const modelCount = models.filter((m) => m.providerId === p.id).length;
                return (
                  <div
                    key={p.id}
                    className="flex flex-col justify-between rounded-2xl border p-5 transition"
                    style={{ background: "var(--bg-elevated)", borderColor: p.isDefault ? "var(--accent)" : "var(--border-default)" }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-semibold">{p.name}</h3>
                            {p.isDefault && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                                style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                              >
                                <Star className="h-2.5 w-2.5 fill-current" /> Default
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono-code text-[11px]" style={{ color: "var(--text-muted)" }}>
                            {p.baseUrl}
                          </div>
                        </div>
                        <StatusBadge status={p.status} />
                      </div>

                      {p.description && (
                        <p className="mt-2.5 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                          {p.description}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                        <span className="rounded-md px-2 py-0.5" style={{ background: "var(--bg-pill)" }}>
                          Format: {p.format}
                        </span>
                        <span className="rounded-md px-2 py-0.5" style={{ background: "var(--bg-pill)" }}>
                          Models: {modelCount}
                        </span>
                        <span className="rounded-md px-2 py-0.5" style={{ background: "var(--bg-pill)" }}>
                          Key: {p.hasApiKey ? p.apiKeyHint || "Configured" : p.authType === "none" ? "None" : "Missing"}
                        </span>
                      </div>

                      {p.lastError && (
                        <div className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 p-2.5 text-[11px] text-red-300">
                          {p.lastError}
                        </div>
                      )}

                      {quickKeyId === p.id && (
                        <div className="mt-3 flex gap-2">
                          <input
                            autoFocus
                            type="password"
                            value={quickKeyVal}
                            onChange={(e) => setQuickKeyVal(e.target.value)}
                            placeholder={`Enter ${p.name} API key...`}
                            className="flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none font-mono-code"
                            style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                          />
                          <button
                            type="button"
                            disabled={savingId === p.id || !quickKeyVal.trim()}
                            onClick={() => void handleSaveKey(p.id)}
                            className="rounded-xl px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                            style={{ background: "var(--accent)" }}
                          >
                            {savingId === p.id ? "Saving..." : "Save"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setQuickKeyId(null);
                              setQuickKeyVal("");
                            }}
                            className="rounded-xl border px-2.5 py-1.5 text-xs"
                            style={{ borderColor: "var(--border-default)" }}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickKeyId(quickKeyId === p.id ? null : p.id);
                          setQuickKeyVal("");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-white/5"
                        style={{ borderColor: "var(--border-default)" }}
                      >
                        <KeyRound className="h-3.5 w-3.5" /> {p.hasApiKey ? "Update key" : "Add key"}
                      </button>

                      <button
                        type="button"
                        disabled={testingId === p.id}
                        onClick={() => void handleTest(p.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-white/5 disabled:opacity-50"
                        style={{ borderColor: "var(--border-default)" }}
                      >
                        {testingId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}
                        Test
                      </button>

                      {p.modelsEndpoint && (
                        <button
                          type="button"
                          disabled={testingId === p.id}
                          onClick={() => void handleDiscover(p)}
                          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-white/5 disabled:opacity-50"
                          style={{ borderColor: "var(--border-default)" }}
                          title="Fetch available models from provider API"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Sync
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => navigate(`/providers/${p.id}/edit`)}
                        className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-white/5"
                        style={{ borderColor: "var(--border-default)" }}
                      >
                        <Wrench className="h-3.5 w-3.5" /> Edit
                      </button>

                      {!p.isDefault && (
                        <button
                          type="button"
                          onClick={() => void handleSetDefault(p)}
                          className="rounded-lg border px-2.5 py-1.5 text-xs hover:bg-white/5"
                          style={{ borderColor: "var(--border-default)" }}
                          title="Set as default provider"
                        >
                          Set default
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(p)}
                        className="ml-auto rounded-lg p-1.5 hover:bg-white/10"
                        style={{ color: p.isEnabled ? "#10b981" : "var(--text-muted)" }}
                        title={p.isEnabled ? "Disable provider" : "Enable provider"}
                      >
                        <Power className="h-3.5 w-3.5" />
                      </button>

                      {p.type === "custom" && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(p)}
                          className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/10"
                          title="Delete custom provider"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
