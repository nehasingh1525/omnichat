import React, { useState } from "react";
import { Check, Copy, Globe, Lock, X } from "lucide-react";
import { api } from "../lib/api";
import { useAppStore } from "../store/useAppStore";

export function ShareModal({ conversationId, onClose }: { conversationId: string; onClose: () => void }) {
  const { conversations, loadConversations, addToast } = useAppStore();
  const conv = conversations.find((c) => c.id === conversationId);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl = conv?.shareToken ? `${window.location.origin}/share/${conv.shareToken}` : null;

  const toggle = async (enabled: boolean) => {
    setBusy(true);
    try {
      await api.toggleShare(conversationId, enabled);
      await loadConversations();
      addToast(enabled ? "Share link created" : "Share link revoked", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to update sharing", "error");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-5 shadow-2xl"
        style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">Share conversation</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 opacity-60 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-4 text-sm" style={{ color: "var(--text-secondary)" }}>
          Anyone with a public share link can view a read-only snapshot of this conversation. API keys and private account data are never included.
        </p>

        {shareUrl ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border p-2" style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)" }}>
              <Globe className="h-4 w-4 shrink-0 text-emerald-500" />
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 bg-transparent text-xs outline-none font-mono-code"
              />
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white"
                style={{ background: "var(--accent)" }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void toggle(false)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium text-red-400 transition hover:bg-red-500/10"
              style={{ borderColor: "var(--border-default)" }}
            >
              <Lock className="h-3.5 w-3.5" /> Revoke public link
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void toggle(true)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
            style={{ background: "var(--accent)" }}
          >
            <Globe className="h-4 w-4" />
            {busy ? "Creating link..." : "Create read-only share link"}
          </button>
        )}
      </div>
    </div>
  );
}
