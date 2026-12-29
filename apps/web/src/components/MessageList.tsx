import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  FileText,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Settings,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { PUBLIC_MODEL_NAME, type Message } from "@omnichat/shared";
import { formatNumber, formatUsd } from "../lib/format";
import { useAppStore } from "../store/useAppStore";
import { MarkdownRenderer } from "./MarkdownRenderer";

function MessageActions({
  msg,
  isClaude,
  isLastAssistant,
}: {
  msg: Message;
  isClaude: boolean;
  isLastAssistant: boolean;
}) {
  const { user, updateMessageFeedback, sendMessage, streaming, addToast } = useAppStore();
  const isAdmin = user?.role === "admin";
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);

  const feedback = msg.metadata?.feedback ?? null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(msg.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleSpeak = () => {
    if (!("speechSynthesis" in window)) {
      addToast("Text-to-speech is not supported in this browser.", "warning");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(msg.content);
    utt.onend = () => setSpeaking(false);
    utt.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utt);
  };

  const handleRegenerate = () => {
    if (streaming.isStreaming) return;
    void sendMessage({ content: "", regenerateFromMessageId: msg.id });
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1" style={{ color: "var(--text-muted)" }}>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="rounded-lg p-1.5 transition hover:opacity-100 hover:bg-white/10"
        title="Copy message"
        aria-label="Copy message"
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
      </button>

      {isClaude && (
        <button
          type="button"
          onClick={handleSpeak}
          className="rounded-lg p-1.5 transition hover:opacity-100 hover:bg-white/10"
          title={speaking ? "Stop reading" : "Read aloud"}
        >
          {speaking ? <VolumeX className="h-3.5 w-3.5 text-amber-500" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      )}

      <button
        type="button"
        onClick={() => void updateMessageFeedback(msg.id, feedback === "up" ? null : "up")}
        className={`rounded-lg p-1.5 transition hover:bg-white/10 ${feedback === "up" ? "text-emerald-500" : ""}`}
        title="Good response"
        aria-label="Thumbs up"
      >
        <ThumbsUp className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => void updateMessageFeedback(msg.id, feedback === "down" ? null : "down")}
        className={`rounded-lg p-1.5 transition hover:bg-white/10 ${feedback === "down" ? "text-red-400" : ""}`}
        title="Needs improvement"
        aria-label="Thumbs down"
      >
        <ThumbsDown className="h-3.5 w-3.5" />
      </button>

      {!isClaude && (
        <button
          type="button"
          onClick={handleSpeak}
          className="rounded-lg p-1.5 transition hover:bg-white/10"
          title={speaking ? "Stop reading" : "Read aloud"}
        >
          {speaking ? <VolumeX className="h-3.5 w-3.5 text-amber-500" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      )}

      <button
        type="button"
        onClick={handleRegenerate}
        disabled={streaming.isStreaming}
        className="rounded-lg p-1.5 transition hover:bg-white/10 disabled:opacity-40"
        title={isLastAssistant ? "Regenerate response" : "Regenerate from here"}
        aria-label="Regenerate response"
      >
        <RefreshCw className="h-3.5 w-3.5" />
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setMetaOpen((o) => !o)}
          className="rounded-lg p-1.5 transition hover:bg-white/10"
          title="Message details & token usage"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
        {metaOpen && (
          <div
            className="absolute left-0 top-full z-30 mt-1 w-60 rounded-xl border p-3 text-xs shadow-xl space-y-1.5"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)", color: "var(--text-secondary)" }}
          >
            <div className="font-medium" style={{ color: "var(--text-primary)" }}>
              Response Metadata
            </div>
            {isAdmin ? (
              <>
                <div>Provider: {msg.providerName || "Unknown"}</div>
                <div className="font-mono-code break-all">Model: {msg.model || "Unknown"}</div>
                {msg.metadata?.latencyMs !== undefined && <div>Latency: {msg.metadata.latencyMs} ms</div>}
                {msg.usage && (
                  <>
                    <div>
                      Input tokens: {msg.usage.inputTokens !== null ? formatNumber(msg.usage.inputTokens) : "N/A"}
                    </div>
                    <div>
                      Output tokens: {msg.usage.outputTokens !== null ? formatNumber(msg.usage.outputTokens) : "N/A"}
                    </div>
                    {msg.usage.estimatedCostUsd !== null && (
                      <div>Est. cost: {formatUsd(msg.usage.estimatedCostUsd)}</div>
                    )}
                  </>
                )}
              </>
            ) : (
              <div>Model: {PUBLIC_MODEL_NAME}</div>
            )}
          </div>
        )}
      </div>

      {/* Subtle provider & model badge (normal users only see "Omni 1.0") */}
      {isAdmin ? (
        (msg.providerName || msg.model) && (
          <span
            className="ml-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium"
            style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
          >
            {msg.providerName}
            {msg.model ? ` · ${msg.model}` : ""}
          </span>
        )
      ) : (
        <span
          className="ml-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium"
          style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
        >
          {PUBLIC_MODEL_NAME}
        </span>
      )}
    </div>
  );
}

export function MessageList() {
  const navigate = useNavigate();
  const {
    user,
    interfaceMode,
    messages,
    streaming,
    chatError,
    lastFailedPrompt,
    clearChatError,
    sendMessage,
    loadingMessages,
  } = useAppStore();

  const isClaude = interfaceMode === "claude";
  const isAdmin = user?.role === "admin";
  const endRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: streaming.isStreaming ? "auto" : "smooth" });
  }, [messages.length, streaming.content, chatError]);

  if (loadingMessages) {
    return (
      <div className="flex flex-1 items-center justify-center py-20 text-sm" style={{ color: "var(--text-muted)" }}>
        Loading conversation...
      </div>
    );
  }

  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;

  return (
    <div className="mx-auto w-full max-w-[760px] space-y-6 px-4 py-6 pb-10">
      {messages.map((msg) => {
        if (msg.role === "user") {
          const isEditing = editingId === msg.id;
          return (
            <div key={msg.id} className="group flex flex-col items-end">
              {isEditing ? (
                <div className="w-full max-w-[85%] space-y-2 rounded-2xl border p-3" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
                  <textarea
                    autoFocus
                    rows={3}
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    className="w-full resize-none bg-transparent text-sm outline-none"
                    style={{ color: "var(--text-primary)" }}
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg px-3 py-1.5 text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = editDraft.trim();
                        setEditingId(null);
                        if (next) void sendMessage({ content: next, editMessageId: msg.id });
                      }}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium text-white"
                      style={{ background: "var(--accent)" }}
                    >
                      Save & resend
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {msg.attachments.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap justify-end gap-2">
                      {msg.attachments.map((att) =>
                        att.kind === "image" && att.url ? (
                          <img
                            key={att.id}
                            src={att.url}
                            alt={att.fileName}
                            className="h-32 w-auto rounded-xl border object-cover"
                            style={{ borderColor: "var(--border-default)" }}
                          />
                        ) : (
                          <div
                            key={att.id}
                            className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs"
                            style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-secondary)" }}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>{att.fileName}</span>
                          </div>
                        )
                      )}
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] whitespace-pre-wrap break-words px-4 py-2.5 text-[15px] leading-relaxed ${
                      isClaude ? "rounded-2xl" : "rounded-3xl"
                    }`}
                    style={{ background: "var(--bg-user-bubble)", color: "var(--text-primary)" }}
                  >
                    {msg.content}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(msg.id);
                      setEditDraft(msg.content);
                    }}
                    className="mt-1 rounded-md p-1 opacity-0 transition group-hover:opacity-70 hover:!opacity-100"
                    style={{ color: "var(--text-muted)" }}
                    title="Edit and resend"
                    aria-label="Edit message"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          );
        }

        // Assistant message: clean prose directly on canvas (matching both screenshots 10 & 11!)
        return (
          <div key={msg.id} className="w-full" data-testid="assistant-message">
            {isAdmin && msg.metadata?.fallbackUsed && (
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Fallback used: {msg.metadata.originalProvider} ({msg.metadata.originalModel}) failed → answered by{" "}
                  {msg.providerName} ({msg.model})
                </span>
              </div>
            )}
            <MarkdownRenderer content={msg.content} />
            <MessageActions
              msg={msg}
              isClaude={isClaude}
              isLastAssistant={msg.id === lastAssistantId}
            />
          </div>
        );
      })}

      {/* Live Streaming Response */}
      {streaming.isStreaming && (
        <div className="w-full" data-testid="streaming-message">
          {isAdmin && streaming.fallbackNotice && (
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Switching to fallback: {streaming.fallbackNotice.from} → {streaming.fallbackNotice.to}
              </span>
            </div>
          )}
          {streaming.content ? (
            <MarkdownRenderer content={streaming.content} streaming />
          ) : (
            <div className="flex items-center gap-2 py-2 text-sm" style={{ color: "var(--text-muted)" }}>
              <span
                className="h-2 w-2 rounded-full animate-pulse"
                style={{ background: "var(--accent)" }}
              />
              <span>
                {isAdmin
                  ? `Thinking${streaming.providerName ? ` with ${streaming.providerName}` : ""}${streaming.model ? ` (${streaming.model})` : ""}...`
                  : `Thinking with ${PUBLIC_MODEL_NAME}...`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Actionable Real Provider Error Banner */}
      {chatError && (
        <div
          className="rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-sm"
          role="alert"
          data-testid="chat-error"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div className="flex-1 min-w-0">
              <div className="font-medium text-red-300">
                {isAdmin && (chatError.code === "NOT_CONFIGURED" || chatError.code === "AUTH_ERROR")
                  ? "Provider configuration required"
                  : isAdmin
                  ? `Request failed (${chatError.code})`
                  : "Something went wrong"}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-red-200/90">{chatError.message}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate("/providers")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25"
                  >
                    <Settings className="h-3.5 w-3.5" /> Configure provider
                  </button>
                )}
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      const p = lastFailedPrompt;
                      clearChatError();
                      void sendMessage({ content: p });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition hover:bg-white/10"
                    style={{ borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Retry
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <div ref={endRef} />
    </div>
  );
}
