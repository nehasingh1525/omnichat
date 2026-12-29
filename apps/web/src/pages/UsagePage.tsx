import React, { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Info } from "lucide-react";
import type { UsageSummary } from "@omnichat/shared";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { ExpandSidebarButton, Sidebar } from "../components/Sidebar";
import { api } from "../lib/api";
import { formatNumber, formatUsd } from "../lib/format";

export function UsagePage() {
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getUsage(days)
      .then((res) => setSummary(res.summary))
      .finally(() => setLoading(false));
  }, [days]);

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
            <h1 className="font-display text-lg font-semibold">Usage & Analytics</h1>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="rounded-full border px-3 py-1 text-xs outline-none"
              style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <ModeSwitcher compact />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex items-start gap-2 rounded-2xl border p-3.5 text-xs" style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-secondary)" }}>
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
              <span>
                Token counts come directly from provider API responses whenever available. Estimated costs are calculated from configured per-million token rates and may differ from your confirmed provider billing invoice.
              </span>
            </div>

            {loading || !summary ? (
              <div className="py-16 text-center text-sm" style={{ color: "var(--text-muted)" }}>
                Loading analytics...
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "Total Requests", value: formatNumber(summary.totalRequests), sub: `${summary.failedRequests} failed` },
                    { label: "Success Rate", value: `${summary.successRate}%`, sub: `${summary.successfulRequests} succeeded` },
                    { label: "Total Tokens", value: formatNumber(summary.totalTokens), sub: `${formatNumber(summary.totalInputTokens)} in / ${formatNumber(summary.totalOutputTokens)} out` },
                    { label: "Estimated Cost", value: formatUsd(summary.estimatedCostUsd), sub: "Estimate (not billed)" },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="rounded-2xl border p-4"
                      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
                    >
                      <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>{card.label}</div>
                      <div className="mt-1 font-display text-2xl font-semibold">{card.value}</div>
                      <div className="mt-1 text-[11px]" style={{ color: "var(--text-secondary)" }}>{card.sub}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
                  <h2 className="mb-4 text-sm font-semibold">Daily Token Usage</h2>
                  {summary.daily.length === 0 ? (
                    <div className="py-12 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                      No requests recorded in this period yet.
                    </div>
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={summary.daily}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                          <XAxis dataKey="date" tick={{ fill: "#888", fontSize: 11 }} />
                          <YAxis tick={{ fill: "#888", fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{ background: "#171717", border: "1px solid #333", borderRadius: 12, fontSize: 12 }}
                          />
                          <Bar dataKey="inputTokens" name="Input Tokens" fill="#2563eb" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="outputTokens" name="Output Tokens" fill="#d97757" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
                    <h2 className="mb-3 text-sm font-semibold">By Provider</h2>
                    {summary.byProvider.length === 0 ? (
                      <p className="text-xs" style={{ color: "var(--text-muted)" }}>No provider usage yet.</p>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        {summary.byProvider.map((p) => (
                          <div key={p.providerSlug} className="flex items-center justify-between border-b pb-2 last:border-0" style={{ borderColor: "var(--border-subtle)" }}>
                            <div>
                              <div className="font-medium">{p.providerName}</div>
                              <div style={{ color: "var(--text-muted)" }}>{p.requests} reqs ({p.failedRequests} failed)</div>
                            </div>
                            <div className="text-right font-mono-code">
                              <div>{formatNumber(p.inputTokens + p.outputTokens)} tok</div>
                              <div style={{ color: "var(--text-muted)" }}>{formatUsd(p.estimatedCostUsd)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
                    <h2 className="mb-3 text-sm font-semibold">By Model</h2>
                    {summary.byModel.length === 0 ? (
                      <p className="text-xs" style={{ color: "var(--text-muted)" }}>No model usage yet.</p>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        {summary.byModel.map((m) => (
                          <div key={`${m.providerName}-${m.model}`} className="flex items-center justify-between border-b pb-2 last:border-0" style={{ borderColor: "var(--border-subtle)" }}>
                            <div className="min-w-0 pr-2">
                              <div className="font-mono-code font-medium truncate">{m.model}</div>
                              <div style={{ color: "var(--text-muted)" }}>{m.providerName} · {m.requests} reqs</div>
                            </div>
                            <div className="text-right font-mono-code shrink-0">
                              <div>{formatNumber(m.inputTokens + m.outputTokens)} tok</div>
                              <div style={{ color: "var(--text-muted)" }}>{formatUsd(m.estimatedCostUsd)}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
