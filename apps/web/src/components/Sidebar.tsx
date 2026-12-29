import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  BarChart3,
  Cpu,
  Edit3,
  KeyRound,
  Layers,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Plus,
  Plug,
  Search,
  Settings,
  SlidersHorizontal,
  SquarePen,
  Trash2,
  User as UserIcon,
  Wrench,
  X,
  ChevronDown,
  ChevronRight,
  Moon,
  Sun,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import type { Conversation } from "@omnichat/shared";
import { getInitials } from "../lib/format";
import { useAppStore } from "../store/useAppStore";
import { OmniChatMark } from "./BrandIcons";

function ConversationItem({
  conv,
  active,
  isClaude,
  onSelect,
}: {
  conv: Conversation;
  active: boolean;
  isClaude: boolean;
  onSelect: (id: string) => void;
}) {
  const { renameConversation, togglePinConversation, toggleArchiveConversation, deleteConversation } = useAppStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(conv.title);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const commitRename = async () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== conv.title) {
      await renameConversation(conv.id, trimmed);
    } else {
      setDraft(conv.title);
    }
  };

  if (editing) {
    return (
      <div className="px-2 py-1">
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commitRename()}
          onKeyDown={(e) => {
            if (e.key === "Enter") void commitRename();
            if (e.key === "Escape") {
              setDraft(conv.title);
              setEditing(false);
            }
          }}
          className="w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none"
          style={{ background: "var(--bg-elevated)", borderColor: "var(--accent)", color: "var(--text-primary)" }}
        />
      </div>
    );
  }

  return (
    <div
      className="group relative flex items-center rounded-xl px-2.5 py-2 text-sm transition cursor-pointer"
      style={{
        background: active ? "var(--bg-active)" : "transparent",
        color: active ? "var(--text-primary)" : "var(--text-secondary)",
      }}
      onClick={() => onSelect(conv.id)}
      onMouseEnter={(e) => {
        if (!active) e.currentTarget.style.background = "var(--bg-hover)";
      }}
      onMouseLeave={(e) => {
        if (!active) e.currentTarget.style.background = "transparent";
      }}
    >
      {isClaude && (
        <span
          className="mr-2.5 h-1.5 w-1.5 shrink-0 rounded-full border"
          style={{
            borderColor: active ? "var(--accent)" : "var(--text-muted)",
            background: active ? "var(--accent)" : "transparent",
          }}
        />
      )}
      <span className="flex-1 truncate font-normal">{conv.title}</span>

      <div ref={menuRef} className="relative ml-1" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          className={`rounded-md p-1 transition ${
            menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100"
          }`}
          style={{ color: "var(--text-secondary)" }}
          aria-label="Conversation options"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>

        {menuOpen && (
          <div
            className="absolute right-0 top-full z-50 mt-1 w-44 rounded-xl border p-1 shadow-xl"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
          >
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setDraft(conv.title);
                setEditing(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/10"
              style={{ color: "var(--text-primary)" }}
            >
              <Edit3 className="h-3.5 w-3.5 opacity-70" /> Rename
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                void togglePinConversation(conv.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/10"
              style={{ color: "var(--text-primary)" }}
            >
              {conv.isPinned ? <PinOff className="h-3.5 w-3.5 opacity-70" /> : <Pin className="h-3.5 w-3.5 opacity-70" />}
              {conv.isPinned ? "Unpin" : "Pin"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                void toggleArchiveConversation(conv.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-white/10"
              style={{ color: "var(--text-primary)" }}
            >
              <Archive className="h-3.5 w-3.5 opacity-70" /> {conv.isArchived ? "Unarchive" : "Archive"}
            </button>
            <div className="my-1 border-t" style={{ borderColor: "var(--border-subtle)" }} />
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                void deleteConversation(conv.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function UserPopoverMenu({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { user, resolvedTheme, setTheme, interfaceMode, setInterfaceMode, logout } = useAppStore();
  const isAdmin = user?.role === "admin";

  const go = (path: string) => {
    onClose();
    navigate(path);
  };

  return (
    <div
      className="absolute bottom-full left-2 right-2 z-50 mb-2 overflow-hidden rounded-2xl border p-1.5 shadow-2xl"
      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
    >
      <div className="px-3 py-2 text-xs truncate" style={{ color: "var(--text-muted)" }}>
        {user?.email}
      </div>

      <button
        type="button"
        onClick={() => go("/settings")}
        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition hover:opacity-90"
        style={{ color: "var(--text-primary)" }}
        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
      >
        <span className="flex items-center gap-2.5">
          <Settings className="h-4 w-4 opacity-70" /> Settings
        </span>
        <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>Ctrl+Shift+,</span>
      </button>

      <button
        type="button"
        onClick={() => void setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition"
        style={{ color: "var(--text-primary)" }}
        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
      >
        <span className="flex items-center gap-2.5">
          {resolvedTheme === "dark" ? <Sun className="h-4 w-4 opacity-70" /> : <Moon className="h-4 w-4 opacity-70" />}
          {resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => void setInterfaceMode(interfaceMode === "chatgpt" ? "claude" : "chatgpt")}
        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition"
        style={{ color: "var(--text-primary)" }}
        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
      >
        <span className="flex items-center gap-2.5">
          <Layers className="h-4 w-4 opacity-70" />
          Switch to {interfaceMode === "chatgpt" ? "Claude" : "ChatGPT"} UI
        </span>
      </button>

      <button
        type="button"
        onClick={() => go("/profile")}
        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition"
        style={{ color: "var(--text-primary)" }}
        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
        onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
      >
        <span className="flex items-center gap-2.5">
          <UserIcon className="h-4 w-4 opacity-70" /> Profile
        </span>
        <ChevronRight className="h-3.5 w-3.5 opacity-50" />
      </button>

      {isAdmin && (
        <>
          <div className="my-1 border-t" style={{ borderColor: "var(--border-subtle)" }} />

          <button
            type="button"
            onClick={() => go("/providers")}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition"
            style={{ color: "var(--text-primary)" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <KeyRound className="h-4 w-4 opacity-70" /> API Keys & Providers
          </button>

          <button
            type="button"
            onClick={() => go("/usage")}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition"
            style={{ color: "var(--text-primary)" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <BarChart3 className="h-4 w-4 opacity-70" /> Usage Analytics
          </button>
        </>
      )}

      <div className="my-1 border-t" style={{ borderColor: "var(--border-subtle)" }} />

      <button
        type="button"
        onClick={() => {
          onClose();
          void logout().then(() => navigate("/auth"));
        }}
        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition hover:bg-red-500/10 text-red-400"
      >
        <LogOut className="h-4 w-4" /> Log out
      </button>
    </div>
  );
}

export function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    interfaceMode,
    sidebarOpen,
    setSidebarOpen,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    setSearchOpen,
    conversations,
    archivedConversations,
    activeConversationId,
    selectConversation,
    createNewChat,
    user,
  } = useAppStore();

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const isClaude = interfaceMode === "claude";
  const isAdmin = user?.role === "admin";
  const pinned = conversations.filter((c) => c.isPinned);
  const unpinned = conversations.filter((c) => !c.isPinned);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const handleNewChat = () => {
    createNewChat();
    navigate("/");
  };

  const handleSelectConv = (id: string) => {
    void selectConversation(id);
    navigate(`/c/${id}`);
  };

  const navItems = isAdmin
    ? [
        { label: "Providers", path: "/providers", icon: Plug },
        { label: "Models", path: "/models", icon: Cpu },
        { label: "Custom API", path: "/providers/new", icon: Wrench },
        { label: "Usage", path: "/usage", icon: BarChart3 },
      ]
    : [];

  // Collapsed desktop rail in ChatGPT mode (exact match to screenshots 5, 8, 10)
  const renderCollapsedRail = () => {
    if (isClaude) return null; // Claude hides sidebar cleanly and shows toggle button in header (screenshot 1)
    return (
      <aside
        className="hidden md:flex w-[56px] shrink-0 flex-col items-center justify-between border-r py-3 select-none"
        style={{ background: "var(--bg-sidebar)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:opacity-80"
            style={{ color: "var(--text-primary)" }}
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <OmniChatMark className="h-6 w-6" />
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="mt-1 flex h-9 w-9 items-center justify-center rounded-full border transition hover:opacity-90"
            style={{ background: "var(--bg-active)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
            title="New chat"
            aria-label="New chat"
          >
            <SquarePen className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
            title="Search (Ctrl+K)"
            aria-label="Search conversations"
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSidebarOpen(true);
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:opacity-80"
            style={{ color: "var(--text-secondary)" }}
            title="Pinned chats"
          >
            <Pin className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:opacity-80"
            style={{ color: location.pathname === "/" || location.pathname.startsWith("/c/") ? "var(--text-primary)" : "var(--text-secondary)" }}
            title="Chats"
          >
            <MessageSquare className="h-4 w-4" />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate("/providers")}
              className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:opacity-80"
              style={{ color: location.pathname.startsWith("/providers") ? "var(--text-primary)" : "var(--text-secondary)" }}
              title="Providers"
            >
              <Plug className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setSidebarOpen(true);
            setUserMenuOpen(true);
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white transition hover:opacity-90"
          style={{ background: "var(--avatar-bg)" }}
          title={user?.name || "Account"}
        >
          {getInitials(user?.name)}
        </button>
      </aside>
    );
  };

  const sidebarContent = (
    <div
      className="flex h-full w-[264px] flex-col border-r select-none"
      style={{ background: "var(--bg-sidebar)", borderColor: "var(--border-subtle)" }}
    >
      {/* Top header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-3.5">
        {isClaude ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                setMobileSidebarOpen(false);
              }}
              className="rounded-lg p-1.5 transition hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              className="font-display text-xl font-medium tracking-tight"
              style={{ color: "var(--text-primary)" }}
            >
              OmniChat
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={handleNewChat}
              className="flex items-center gap-2 font-semibold tracking-tight text-base"
              style={{ color: "var(--text-primary)" }}
            >
              <OmniChatMark className="h-5 w-5" />
              <span>OmniChat</span>
            </button>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="rounded-lg p-1.5 transition hover:opacity-80"
                style={{ color: "var(--text-secondary)" }}
                title="Search (Ctrl+K)"
                aria-label="Search conversations"
              >
                <Search className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setMobileSidebarOpen(false);
                }}
                className="rounded-lg p-1.5 transition hover:opacity-80"
                style={{ color: "var(--text-secondary)" }}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Primary actions */}
      <div className="px-2.5 space-y-0.5">
        <button
          type="button"
          onClick={handleNewChat}
          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
            isClaude ? "border" : ""
          }`}
          style={{
            background: "var(--bg-active)",
            color: "var(--text-primary)",
            borderColor: isClaude ? "var(--border-default)" : "transparent",
          }}
        >
          {isClaude ? <Plus className="h-4 w-4" /> : <SquarePen className="h-4 w-4" />}
          <span>{isClaude ? "New" : "New chat"}</span>
        </button>

        {isClaude && (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition"
            style={{ color: "var(--text-secondary)" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Search className="h-4 w-4" />
            <span>Search</span>
          </button>
        )}

        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.path === "/providers"
              ? location.pathname === "/providers" || (location.pathname.startsWith("/providers/") && location.pathname !== "/providers/new")
              : location.pathname === item.path;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => {
                setMobileSidebarOpen(false);
                navigate(item.path);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition"
              style={{
                background: active ? "var(--bg-active)" : "transparent",
                color: active ? "var(--text-primary)" : "var(--text-secondary)",
              }}
              onMouseEnter={(e) => {
                if (!active) e.currentTarget.style.background = "var(--bg-hover)";
              }}
              onMouseLeave={(e) => {
                if (!active) e.currentTarget.style.background = "transparent";
              }}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Shared Conversation History */}
      <div className="mt-4 flex-1 overflow-y-auto px-2.5 pb-3">
        {isClaude ? (
          <div className="mb-1.5 flex items-center justify-between px-2.5">
            <button
              type="button"
              onClick={() => setShowArchived((a) => !a)}
              className="inline-flex items-center gap-1 text-xs font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              <span>{showArchived ? "Archived chats" : "Chats and tasks"}</span>
              <ChevronDown className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setShowArchived((a) => !a)}
              className="rounded p-1 hover:opacity-80"
              style={{ color: "var(--text-muted)" }}
              title={showArchived ? "Show active chats" : "Show archived chats"}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {showArchived ? (
          archivedConversations.length === 0 ? (
            <div className="px-3 py-4 text-xs" style={{ color: "var(--text-muted)" }}>
              No archived conversations.
            </div>
          ) : (
            <div className="space-y-0.5">
              {archivedConversations.map((c) => (
                <ConversationItem
                  key={c.id}
                  conv={c}
                  active={c.id === activeConversationId}
                  isClaude={isClaude}
                  onSelect={handleSelectConv}
                />
              ))}
            </div>
          )
        ) : (
          <>
            {pinned.length > 0 && (
              <div className="mb-3">
                {!isClaude && (
                  <div className="mb-1 px-2.5 text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                    Pinned
                  </div>
                )}
                <div className="space-y-0.5">
                  {pinned.map((c) => (
                    <ConversationItem
                      key={c.id}
                      conv={c}
                      active={c.id === activeConversationId}
                      isClaude={isClaude}
                      onSelect={handleSelectConv}
                    />
                  ))}
                </div>
              </div>
            )}

            <div>
              {!isClaude && (
                <div className="mb-1 flex items-center justify-between px-2.5">
                  <span className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                    Recent
                  </span>
                  {archivedConversations.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowArchived(true)}
                      className="text-[10px] hover:underline"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Archived ({archivedConversations.length})
                    </button>
                  )}
                </div>
              )}

              {unpinned.length === 0 && pinned.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                  Your unified chat history across all providers will appear here.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {unpinned.map((c) => (
                    <ConversationItem
                      key={c.id}
                      conv={c}
                      active={c.id === activeConversationId}
                      isClaude={isClaude}
                      onSelect={handleSelectConv}
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom User Card with Popover */}
      <div
        ref={userMenuRef}
        className="relative shrink-0 border-t p-2.5"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {userMenuOpen && <UserPopoverMenu onClose={() => setUserMenuOpen(false)} />}

        <button
          type="button"
          onClick={() => setUserMenuOpen((o) => !o)}
          className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition"
          onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
        >
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
            style={{ background: "var(--avatar-bg)" }}
          >
            {getInitials(user?.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-sm font-medium truncate" style={{ color: "var(--text-primary)" }}>
              <span className="truncate">{user?.name || "Account"}</span>
              {isClaude && (
                <span className="text-[11px] font-normal" style={{ color: "var(--text-muted)" }}>
                  · {isAdmin ? "Admin" : "Omni"}
                </span>
              )}
            </div>
            {!isClaude && (
              <div className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
                {isAdmin ? "Administrator" : "Omni 1.0"}
              </div>
            )}
          </div>
          <ChevronDown className="h-3.5 w-3.5 opacity-50" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <div className="hidden md:flex h-full shrink-0">
        {sidebarOpen ? sidebarContent : renderCollapsedRail()}
      </div>

      {/* Mobile Drawer */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-[80] flex md:hidden bg-black/60 backdrop-blur-xs"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <div className="relative h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="absolute right-[-44px] top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Export helper button hook for collapsed Claude header */}
    </>
  );
}

export function ExpandSidebarButton() {
  const { sidebarOpen, setSidebarOpen, setMobileSidebarOpen } = useAppStore();
  return (
    <>
      {/* Mobile always shows hamburger/panel toggle */}
      <button
        type="button"
        onClick={() => setMobileSidebarOpen(true)}
        className="md:hidden rounded-lg p-1.5 transition hover:opacity-80"
        style={{ color: "var(--text-secondary)" }}
        aria-label="Open sidebar"
      >
        <PanelLeftOpen className="h-4 w-4" />
      </button>
      {/* Desktop shows expand button when sidebar is collapsed */}
      {!sidebarOpen && (
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="hidden md:inline-flex rounded-lg p-1.5 transition hover:opacity-80"
          style={{ color: "var(--text-secondary)" }}
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      )}
    </>
  );
}
