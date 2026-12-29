import React, { useState } from "react";
import { Eye, FileText, Plus, Power, RefreshCw, Sparkles, Star, Trash2, Wrench, Zap } from "lucide-react";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { ExpandSidebarButton, Sidebar } from "../components/Sidebar";
import { api } from "../lib/api";
import { formatNumber } from "../lib/format";
import { useAppStore } from "../store/useAppStore";

export function ModelsPage() {
  const { providers, models, loadProvidersAndModels, addToast } = useAppStore();
  const [filterProvider, setFilterProvider] = useState<string>("all");
  const [showAdd, setShowAdd] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [providerId, setProviderId] = useState(providers[0]?.id || "");
  const [modelId, setModelId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [contextWindow, setContextWindow] = useState(128000);
  const [inputCost, setInputCost] = useState("");
  const [outputCost, setOutputCost] = useState("");
  const [vision, setVision] = useState(false);
  const [reasoning, setReasoning] = useState(false);
  const [streaming, setStreaming] = useState(true);

  const filtered = filterProvider === "all" ? models : models.filter((m) => m.providerId === filterProvider);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createModel({
        providerId: providerId || providers[0]?.id,
        modelId,
        displayName: displayName || modelId,
        contextWindow,
        inputCostPer1M: inputCost ? Number(inputCost) : null,
        outputCostPer1M: outputCost ? Number(outputCost) : null,
        capabilities: { vision, reasoning, streaming, documents: true, tools: false },
      });
      setModelId("");
      setDisplayName("");
      setShowAdd(false);
      await loadProvidersAndModels();
      addToast("Custom model added", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to add model", "error");
    }
  };

  const handleDiscover = async () => {
    if (filterProvider === "all") return;
    setSyncing(true);
    try {
      await api.discoverModels(filterProvider);
      await loadProvidersAndModels();
      addToast("Models synced from provider", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Model discovery failed", "error");
    } finally {
      setSyncing(false);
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
            <h1 className="font-display text-lg font-semibold">Model Management</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdd((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white"
              style={{ background: "var(--accent)" }}
            >
              <Plus className="h-3.5 w-3.5" /> Add Model
            </button>
            <ModeSwitcher compact />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-5xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterProvider("all")}
                  className="rounded-full border px-3 py-1 text-xs font-medium"
                  style={
                    filterProvider === "all"
                      ? { background: "var(--accent)", borderColor: "var(--accent)", color: "#fff" }
                      : { borderColor: "var(--border-default)", color: "var(--text-secondary)" }
                  }
                >
                  All ({models.length})
                </button>
                {providers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setFilterProvider(p.id)}
                    className="rounded-full border px-3 py-1 text-xs font-medium"
                    style={
                      filterProvider === p.id
                        ? { background: "var(--accent)", borderColor: "var(--accent)", color: "#fff" }
                        : { borderColor: "var(--border-default)", color: "var(--text-secondary)" }
                    }
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              {filterProvider !== "all" && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleDiscover()}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium hover:bg-white/5 disabled:opacity-50"
                  style={{ borderColor: "var(--border-default)" }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} /> Discover from API
                </button>
              )}
            </div>

            {showAdd && (
              <form
                onSubmit={(e) => void handleAdd(e)}
                className="grid gap-3 rounded-2xl border p-5 sm:grid-cols-2"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
              >
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Provider</label>
                  <select
                    value={providerId || providers[0]?.id || ""}
                    onChange={(e) => setProviderId(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Model ID *</label>
                  <input
                    required
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    placeholder="e.g. gpt-4o-2024-11-20"
                    className="w-full rounded-xl border px-3 py-2 text-sm font-mono-code outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Display Name</label>
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Friendly name"
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Context Window (tokens)</label>
                  <input
                    type="number"
                    value={contextWindow}
                    onChange={(e) => setContextWindow(Number(e.target.value))}
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Input Cost ($/1M tokens, optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={inputCost}
                    onChange={(e) => setInputCost(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Output Cost ($/1M tokens, optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={outputCost}
                    onChange={(e) => setOutputCost(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                    style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 sm:col-span-2 text-xs">
                  <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={streaming} onChange={(e) => setStreaming(e.target.checked)} /> Streaming</label>
                  <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={vision} onChange={(e) => setVision(e.target.checked)} /> Vision / Images</label>
                  <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={reasoning} onChange={(e) => setReasoning(e.target.checked)} /> Reasoning</label>
                </div>
                <div className="flex justify-end gap-2 sm:col-span-2">
                  <button type="button" onClick={() => setShowAdd(false)} className="rounded-xl border px-3 py-1.5 text-xs" style={{ borderColor: "var(--border-default)" }}>Cancel</button>
                  <button type="submit" className="rounded-xl px-4 py-1.5 text-xs font-medium text-white" style={{ background: "var(--accent)" }}>Save model</button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto rounded-2xl border" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-4 py-3 font-medium">Provider</th>
                    <th className="px-4 py-3 font-medium">Context</th>
                    <th className="px-4 py-3 font-medium">Capabilities</th>
                    <th className="px-4 py-3 font-medium">Est. $/1M (In/Out)</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => (
                    <tr key={m.id} className="border-b last:border-0" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-medium" style={{ color: "var(--text-primary)" }}>
                          {m.displayName}
                          {m.isDefault && <Star className="h-3 w-3 fill-amber-400 text-amber-400" />}
                        </div>
                        <div className="font-mono-code text-[11px]" style={{ color: "var(--text-muted)" }}>{m.modelId}</div>
                      </td>
                      <td className="px-4 py-3" style={{ color: "var(--text-secondary)" }}>{m.providerName}</td>
                      <td className="px-4 py-3 font-mono-code" style={{ color: "var(--text-secondary)" }}>{formatNumber(m.contextWindow)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {m.capabilities.streaming && <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px]" style={{ background: "var(--bg-pill)" }}><Zap className="h-2.5 w-2.5" /> Stream</span>}
                          {m.capabilities.vision && <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px]" style={{ background: "var(--bg-pill)" }}><Eye className="h-2.5 w-2.5" /> Vision</span>}
                          {m.capabilities.documents && <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px]" style={{ background: "var(--bg-pill)" }}><FileText className="h-2.5 w-2.5" /> Docs</span>}
                          {m.capabilities.tools && <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px]" style={{ background: "var(--bg-pill)" }}><Wrench className="h-2.5 w-2.5" /> Tools</span>}
                          {m.capabilities.reasoning && <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px]" style={{ background: "var(--bg-pill)" }}><Sparkles className="h-2.5 w-2.5" /> Reason</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-code" style={{ color: "var(--text-secondary)" }}>
                        {m.inputCostPer1M !== null ? `$${m.inputCostPer1M}` : "—"} / {m.outputCostPer1M !== null ? `$${m.outputCostPer1M}` : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {!m.isDefault && (
                            <button
                              type="button"
                              onClick={async () => {
                                await api.updateModel(m.id, { isDefault: true, isEnabled: true });
                                await loadProvidersAndModels();
                              }}
                              className="rounded-lg border px-2 py-1 text-[11px] hover:bg-white/5"
                              style={{ borderColor: "var(--border-default)" }}
                            >
                              Default
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await api.updateModel(m.id, { isEnabled: !m.isEnabled });
                              await loadProvidersAndModels();
                            }}
                            className="rounded-lg p-1.5 hover:bg-white/10"
                            style={{ color: m.isEnabled ? "#10b981" : "var(--text-muted)" }}
                            title={m.isEnabled ? "Disable model" : "Enable model"}
                          >
                            <Power className="h-3.5 w-3.5" />
                          </button>
                          {m.isCustom && (
                            <button
                              type="button"
                              onClick={async () => {
                                await api.deleteModel(m.id);
                                await loadProvidersAndModels();
                              }}
                              className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/10"
                              title="Delete custom model"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
