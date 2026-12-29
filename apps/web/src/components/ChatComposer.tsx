import React, { useRef, useState } from "react";
import {
  ArrowUp,
  AudioLines,
  Brain,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Square,
  X,
} from "lucide-react";
import type { Attachment } from "@omnichat/shared";
import { api } from "../lib/api";
import { formatBytes } from "../lib/format";
import { useAppStore } from "../store/useAppStore";
import { ProviderModelPicker } from "./ProviderModelPicker";

interface ChatComposerProps {
  emptyState: boolean;
  onAfterSend?: (conversationId: string) => void;
}

export function ChatComposer({ emptyState, onAfterSend }: ChatComposerProps) {
  const {
    interfaceMode,
    activeConversationId,
    streaming,
    sendMessage,
    stopStreaming,
    thinkingMode,
    setThinkingMode,
    composerMode,
    setComposerMode,
    settings,
    addToast,
  } = useAppStore();

  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [listening, setListening] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const isClaude = interfaceMode === "claude";
  const hasContent = text.trim().length > 0 || attachments.length > 0;
  const sendOnEnter = settings?.sendOnEnter ?? true;

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  const handleSubmit = async () => {
    if (streaming.isStreaming) {
      await stopStreaming();
      return;
    }
    if (!hasContent || uploading) return;

    const payloadText = text.trim();
    const attIds = attachments.map((a) => a.id);
    setText("");
    setAttachments([]);
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    const convId = await sendMessage({ content: payloadText, attachmentIds: attIds });
    if (convId && onAfterSend) {
      onAfterSend(convId);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploading(true);
    try {
      for (const file of files) {
        const uploaded = await api.uploadAttachment(file, activeConversationId);
        setAttachments((prev) => [...prev, uploaded]);
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to upload attachment", "error");
    } finally {
      setUploading(false);
    }
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      addToast("Voice dictation is not supported in this browser.", "warning");
      return;
    }

    const rec = new SpeechRec() as {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = "en-US";
    rec.onresult = (ev) => {
      const transcript = Array.from(ev.results)
        .map((r) => r[0].transcript)
        .join(" ");
      setText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      setTimeout(adjustHeight, 10);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const fileChips = attachments.length > 0 && (
    <div className="mb-2 flex flex-wrap gap-2 px-1">
      {attachments.map((att) => (
        <div
          key={att.id}
          className="inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs"
          style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
        >
          {att.kind === "image" ? (
            <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
          ) : (
            <FileText className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span className="max-w-[160px] truncate font-medium">{att.fileName}</span>
          <span style={{ color: "var(--text-muted)" }}>{formatBytes(att.sizeBytes)}</span>
          {att.kind === "pdf" && att.extractedText && (
            <span className="rounded px-1 py-0.5 text-[10px] bg-emerald-500/15 text-emerald-400">PDF parsed</span>
          )}
          <button
            type="button"
            onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
            className="opacity-60 hover:opacity-100"
            aria-label={`Remove ${att.fileName}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );

  // Hidden file input shared by both modes
  const hiddenInput = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      className="hidden"
      accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.sql,.yaml,.yml,.xml"
      onChange={(e) => void handleFileChange(e)}
    />
  );

  // === CLAUDE-INSPIRED COMPOSER ===
  if (isClaude) {
    if (emptyState) {
      return (
        <div className="w-full max-w-[680px]">
          {hiddenInput}
          {fileChips}
          <div
            className="rounded-[20px] border p-3.5 transition"
            style={{
              background: "var(--bg-composer)",
              borderColor: "var(--border-default)",
              boxShadow: "var(--composer-shadow)",
            }}
          >
            <textarea
              ref={textareaRef}
              rows={2}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                adjustHeight();
              }}
              onKeyDown={(e) => {
                if (sendOnEnter && e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder="How can I help you today?"
              className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:opacity-60"
              style={{ color: "var(--text-primary)", minHeight: "52px" }}
              data-testid="chat-input"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:opacity-80"
                  style={{ color: "var(--text-secondary)" }}
                  title="Attach image, PDF, or text file"
                  aria-label="Attach file"
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                </button>

                <div
                  className="inline-flex items-center rounded-lg p-0.5 text-xs font-medium"
                  style={{ background: "var(--bg-pill)", border: "1px solid var(--border-subtle)" }}
                >
                  <button
                    type="button"
                    onClick={() => setComposerMode("chat")}
                    className="rounded-md px-2.5 py-1 transition"
                    style={
                      composerMode === "chat"
                        ? { background: "var(--bg-active)", color: "var(--text-primary)" }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposerMode("work")}
                    className="rounded-md px-2.5 py-1 transition"
                    style={
                      composerMode === "work"
                        ? { background: "var(--bg-active)", color: "var(--text-primary)" }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    Work
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <ProviderModelPicker align="right" direction="up" minimal />
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:opacity-80"
                  style={{ color: listening ? "var(--accent)" : "var(--text-secondary)" }}
                  title={listening ? "Stop voice input" : "Voice input"}
                  aria-label="Voice input"
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={!streaming.isStreaming && !hasContent}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition disabled:opacity-40"
                  style={{
                    background: streaming.isStreaming || hasContent ? "var(--accent)" : "transparent",
                    color: streaming.isStreaming || hasContent ? "#ffffff" : "var(--text-secondary)",
                  }}
                  title={streaming.isStreaming ? "Stop generating" : "Send message"}
                  aria-label={streaming.isStreaming ? "Stop generating" : "Send message"}
                  data-testid="send-button"
                >
                  {streaming.isStreaming ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : hasContent ? (
                    <ArrowUp className="h-4 w-4" />
                  ) : (
                    <AudioLines className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Claude active chat composer (EXACT match to screenshot 11!)
    return (
      <div className="w-full max-w-[740px] mx-auto">
        {hiddenInput}
        {fileChips}
        <div
          className="flex items-end gap-2 rounded-2xl border px-3 py-2 transition"
          style={{
            background: "var(--bg-composer)",
            borderColor: "var(--border-default)",
            boxShadow: "var(--composer-shadow)",
          }}
        >
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
            title="Attach file"
            aria-label="Attach file"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              adjustHeight();
            }}
            onKeyDown={(e) => {
              if (sendOnEnter && e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder="Write a message..."
            className="flex-1 resize-none bg-transparent py-1.5 text-[15px] outline-none placeholder:opacity-60"
            style={{ color: "var(--text-primary)", maxHeight: "180px" }}
            data-testid="chat-input"
          />

          <button
            type="button"
            onClick={toggleVoiceInput}
            className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition hover:opacity-80"
            style={{ color: listening ? "var(--accent)" : "var(--text-secondary)" }}
            title="Voice input"
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!streaming.isStreaming && !hasContent}
            className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition disabled:opacity-40"
            style={{
              background: streaming.isStreaming || hasContent ? "var(--accent)" : "transparent",
              color: streaming.isStreaming || hasContent ? "#ffffff" : "var(--text-secondary)",
            }}
            data-testid="send-button"
          >
            {streaming.isStreaming ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : hasContent ? (
              <ArrowUp className="h-4 w-4" />
            ) : (
              <AudioLines className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between px-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
          <span>OmniChat can make mistakes. Please double-check responses.</span>
          <ProviderModelPicker align="right" direction="up" minimal />
        </div>
      </div>
    );
  }

  // === CHATGPT-INSPIRED PILL COMPOSER (Screenshots 5, 6, 8, 9, 10) ===
  return (
    <div className={`w-full ${emptyState ? "max-w-[700px]" : "max-w-[760px] mx-auto"}`}>
      {hiddenInput}
      {fileChips}
      <div
        className="flex items-end gap-2 rounded-[28px] border px-3 py-2 transition"
        style={{
          background: "var(--bg-composer)",
          borderColor: "var(--border-default)",
          boxShadow: "var(--composer-shadow)",
        }}
      >
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
          title="Attach image, PDF, or text file"
          aria-label="Attach file"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-5 w-5" />}
        </button>

        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            adjustHeight();
          }}
          onKeyDown={(e) => {
            if (sendOnEnter && e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder="Ask anything"
          className="flex-1 resize-none bg-transparent py-2 text-[15px] outline-none placeholder:opacity-60"
          style={{ color: "var(--text-primary)", maxHeight: "200px" }}
          data-testid="chat-input"
        />

        <button
          type="button"
          onClick={() => setThinkingMode(!thinkingMode)}
          className="mb-0.5 hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition"
          style={{
            background: thinkingMode ? "var(--accent-soft)" : "transparent",
            color: thinkingMode ? "var(--accent)" : "var(--text-secondary)",
          }}
          title="Toggle reasoning / Think mode (for models that support it)"
        >
          <Brain className="h-3.5 w-3.5" />
          <span>Think</span>
        </button>

        <button
          type="button"
          onClick={toggleVoiceInput}
          className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:opacity-80"
          style={{ color: listening ? "var(--accent)" : "var(--text-secondary)" }}
          title={listening ? "Stop voice input" : "Voice input"}
          aria-label="Voice input"
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => void handleSubmit()}
          className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition hover:opacity-90"
          style={{ background: "var(--accent)" }}
          title={streaming.isStreaming ? "Stop generating" : hasContent ? "Send message" : "Send"}
          aria-label={streaming.isStreaming ? "Stop generating" : "Send message"}
          data-testid="send-button"
        >
          {streaming.isStreaming ? (
            <Square className="h-3.5 w-3.5 fill-current" />
          ) : hasContent ? (
            <ArrowUp className="h-4 w-4" />
          ) : (
            <AudioLines className="h-4 w-4" />
          )}
        </button>
      </div>

      {!emptyState && (
        <div className="mt-1.5 flex items-center justify-between px-3 text-[11px]" style={{ color: "var(--text-muted)" }}>
          <span>OmniChat can make mistakes. Check important info.</span>
          <ProviderModelPicker align="right" direction="up" minimal />
        </div>
      )}
    </div>
  );
}
