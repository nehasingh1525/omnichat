import React, { useEffect, useState } from "react";
import { MessageSquare, Pin, Search, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { Conversation } from "@omnichat/shared";
import { api } from "../lib/api";
import { formatRelativeDate } from "../lib/format";
import { useAppStore } from "../store/useAppStore";

export function SearchModal() {
  const navigate = useNavigate();
  const { searchOpen, setSearchOpen, conversations, selectConversation } = useAppStore();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Conversation[]>(conversations);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(!searchOpen);
      } else if (e.key === "Escape" && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen, setSearchOpen]);

  useEffect(() => {
    if (!searchOpen) {
      setQuery("");
      return;
    }
    if (!query.trim()) {
      setResults(conversations);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.listConversations({ search: query.trim() });
        setResults(res.items);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, searchOpen, conversations]);

  if (!searchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/60 p-4 pt-[12vh] backdrop-blur-sm"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl"
        style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-3 border-b px-4 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: "var(--text-muted)" }} />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations and messages..."
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            className="rounded-lg p-1 opacity-60 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {loading ? (
            <div className="p-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
              Searching...
            </div>
          ) : results.length === 0 ? (
            <div className="p-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
              No matching conversations found.
            </div>
          ) : (
            results.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  void selectConversation(conv.id);
                  navigate(`/c/${conv.id}`);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition"
                onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-hover)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <MessageSquare className="h-4 w-4 shrink-0 opacity-60" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium truncate">
                    {conv.isPinned && <Pin className="h-3 w-3 shrink-0" style={{ color: "var(--accent)" }} />}
                    <span className="truncate">{conv.title}</span>
                  </div>
                  {conv.preview && (
                    <div className="text-xs truncate" style={{ color: "var(--text-muted)" }}>
                      {conv.preview}
                    </div>
                  )}
                </div>
                <span className="text-[11px] shrink-0" style={{ color: "var(--text-muted)" }}>
                  {formatRelativeDate(conv.lastMessageAt)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
