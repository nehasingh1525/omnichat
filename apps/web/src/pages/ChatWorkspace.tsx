import React, { useEffect, useState } from "react";
import {
  Download,
  MoreHorizontal,
  Search,
  Share,
  X,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { PUBLIC_MODEL_NAME } from "@omnichat/shared";
import { ChatComposer } from "../components/ChatComposer";
import { WarmStarburst } from "../components/BrandIcons";
import { MessageList } from "../components/MessageList";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { ProviderModelPicker } from "../components/ProviderModelPicker";
import { ShareModal } from "../components/ShareModal";
import { ExpandSidebarButton, Sidebar } from "../components/Sidebar";
import { exportConversationUrl } from "../lib/api";
import { getGreeting } from "../lib/format";
import { useAppStore } from "../store/useAppStore";

export function ChatWorkspace() {
  const { conversationId: urlConvId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const {
    user,
    interfaceMode,
    resolvedTheme,
    conversations,
    activeConversationId,
    messages,
    streaming,
    selectConversation,
    providers,
    selectedProviderId,
    selectedModelId,
    models,
  } = useAppStore();

  const [shareOpen, setShareOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [pillDismissed, setPillDismissed] = useState(false);

  const isClaude = interfaceMode === "claude";
  const isAdmin = user?.role === "admin";
  const isEmpty = messages.length === 0 && !streaming.isStreaming && !activeConversationId;
  const activeConv = conversations.find((c) => c.id === activeConversationId);
  const activeProvider = providers.find((p) => p.id === selectedProviderId);
  const activeModel = models.find((m) => m.providerId === selectedProviderId && m.modelId === selectedModelId);

  useEffect(() => {
    if (urlConvId && urlConvId !== activeConversationId) {
      void selectConversation(urlConvId);
    } else if (!urlConvId && activeConversationId && !streaming.isStreaming && messages.length === 0) {
      void selectConversation(null);
    }
  }, [urlConvId]);

  // Global shortcut: Ctrl+Shift+, opens Settings (matches Claude popover shortcut!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === ",") {
        e.preventDefault();
        navigate("/settings");
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && activeConversationId) {
        // Keep browser find unless user triggers our button
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, activeConversationId]);

  const inChatMatches = inChatQuery.trim()
    ? messages.filter((m) => m.content.toLowerCase().includes(inChatQuery.trim().toLowerCase()))
    : [];

  return (
    <div className="flex h-full w-full overflow-hidden" style={{ background: "var(--bg-main)" }}>
      <Sidebar />

      <div className="relative flex min-w-0 flex-1 flex-col h-full">
        {/* Top Bar */}
        <header
          className={`flex h-14 shrink-0 items-center justify-between gap-2 px-3 sm:px-4 ${
            !isEmpty ? "border-b" : ""
          }`}
          style={{ borderColor: !isEmpty ? "var(--border-subtle)" : "transparent" }}
        >
          {/* Left: Sidebar expand + Title / Model picker */}
          <div className="flex min-w-0 items-center gap-2">
            <ExpandSidebarButton />

            {!isEmpty && activeConv ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <h1
                  className="truncate text-sm font-medium max-w-[160px] sm:max-w-[280px]"
                  style={{ color: "var(--text-primary)" }}
                >
                  {activeConv.title}
                </h1>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMoreMenuOpen((o) => !o)}
                    className="rounded-lg p-1 hover:opacity-80"
                    style={{ color: "var(--text-secondary)" }}
                    aria-label="Chat options"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                  {moreMenuOpen && (
                    <div
                      className="absolute left-0 top-full z-40 mt-1 w-48 rounded-xl border p-1 shadow-xl"
                      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
                      onMouseLeave={() => setMoreMenuOpen(false)}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setInChatSearchOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/10"
                      >
                        <Search className="h-3.5 w-3.5" /> Search in chat
                      </button>
                      <a
                        href={exportConversationUrl(activeConv.id, "md")}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/10"
                        onClick={() => setMoreMenuOpen(false)}
                      >
                        <Download className="h-3.5 w-3.5" /> Export Markdown
                      </a>
                      <a
                        href={exportConversationUrl(activeConv.id, "json")}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/10"
                        onClick={() => setMoreMenuOpen(false)}
                      >
                        <Download className="h-3.5 w-3.5" /> Export JSON
                      </a>
                    </div>
                  )}
                </div>
              </div>
            ) : !isClaude ? (
              <div className="hidden sm:block">
                <ProviderModelPicker align="left" direction="down" />
              </div>
            ) : null}
          </div>

          {/* Center: subtle status pill matching Claude reference screenshot */}
          {isClaude && !pillDismissed && (
            <div
              className="hidden lg:inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs"
              style={{ background: "var(--bg-pill)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
            >
              {isAdmin ? (
                <>
                  <span>
                    {activeProvider?.hasApiKey
                      ? `${activeProvider.name} · ${activeModel?.displayName ?? selectedModelId ?? ""}`
                      : "Provider key needed"}
                  </span>
                  <span style={{ color: "var(--text-muted)" }}>·</span>
                  <button
                    type="button"
                    onClick={() => navigate("/providers")}
                    className="underline underline-offset-2 hover:opacity-80"
                    style={{ color: "#60a5fa" }}
                  >
                    {activeProvider?.hasApiKey ? "Manage" : "Configure"}
                  </button>
                </>
              ) : (
                <span>{PUBLIC_MODEL_NAME}</span>
              )}
              {!isEmpty && (
                <button
                  type="button"
                  onClick={() => setPillDismissed(true)}
                  className="ml-0.5 opacity-60 hover:opacity-100"
                  aria-label="Dismiss pill"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {/* Right: Share + Mode Switcher (ChatGPT ↔ Claude) + Theme toggle */}
          <div className="flex items-center gap-2">
            {!isEmpty && activeConv && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition hover:opacity-90"
                style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
              >
                <Share className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Share</span>
              </button>
            )}
            <ModeSwitcher compact />
          </div>
        </header>

        {/* Optional in-conversation search bar */}
        {inChatSearchOpen && !isEmpty && (
          <div
            className="flex items-center justify-between gap-3 border-b px-4 py-2 text-xs"
            style={{ background: "var(--bg-pill)", borderColor: "var(--border-subtle)" }}
          >
            <div className="flex flex-1 items-center gap-2">
              <Search className="h-3.5 w-3.5 opacity-60" />
              <input
                autoFocus
                type="text"
                value={inChatQuery}
                onChange={(e) => setInChatQuery(e.target.value)}
                placeholder="Find text in this conversation..."
                className="flex-1 bg-transparent outline-none"
                style={{ color: "var(--text-primary)" }}
              />
              {inChatQuery.trim() && (
                <span style={{ color: "var(--text-muted)" }}>
                  {inChatMatches.length} matching message{inChatMatches.length === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setInChatSearchOpen(false);
                setInChatQuery("");
              }}
              className="opacity-60 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Main Canvas */}
        {isEmpty ? (
          <main className="flex flex-1 flex-col items-center justify-center px-4 pb-16">
            {isClaude ? (
              <>
                <div className="mb-7 flex items-center justify-center gap-3.5 text-center">
                  <WarmStarburst className="h-9 w-9 shrink-0" />
                  <h2
                    className="font-display text-3xl sm:text-[40px] font-normal tracking-tight"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {getGreeting(user?.name)}
                  </h2>
                </div>
                <ChatComposer
                  emptyState
                  onAfterSend={(id) => navigate(`/c/${id}`, { replace: true })}
                />
              </>
            ) : (
              <>
                <h2
                  className="mb-7 text-center text-2xl sm:text-[32px] font-medium tracking-tight"
                  style={{ color: "var(--text-primary)" }}
                >
                  {resolvedTheme === "light" ? "Where should we begin?" : "What’s on the agenda today?"}
                </h2>
                <ChatComposer
                  emptyState
                  onAfterSend={(id) => navigate(`/c/${id}`, { replace: true })}
                />
                <div className="mt-4 sm:hidden">
                  <ProviderModelPicker align="left" direction="up" />
                </div>
              </>
            )}

            {/* Quick action banner if currently selected provider needs an API key (Admin only) */}
            {isAdmin && activeProvider && !activeProvider.hasApiKey && activeProvider.authType !== "none" && (
              <div
                className="mt-6 flex flex-wrap items-center justify-center gap-2 rounded-full border px-4 py-1.5 text-xs"
                style={{ background: "var(--bg-pill)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
              >
                <span>
                  Add your <strong style={{ color: "var(--text-primary)" }}>{activeProvider.name}</strong> API key to start chatting.
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/providers")}
                  className="font-medium underline underline-offset-2"
                  style={{ color: "var(--accent)" }}
                >
                  Open Providers
                </button>
              </div>
            )}
          </main>
        ) : (
          <>
            <main className="flex-1 overflow-y-auto">
              <MessageList />
            </main>
            <footer className="shrink-0 px-4 pb-3 pt-2" style={{ background: "var(--bg-main)" }}>
              <ChatComposer emptyState={false} />
            </footer>
          </>
        )}
      </div>

      {shareOpen && activeConversationId && (
        <ShareModal conversationId={activeConversationId} onClose={() => setShareOpen(false)} />
      )}
    </div>
  );
}
