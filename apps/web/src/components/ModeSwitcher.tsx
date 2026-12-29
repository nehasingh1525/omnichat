import React from "react";
import { Moon, Sun } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export function ModeSwitcher({ compact = false }: { compact?: boolean }) {
  const { interfaceMode, setInterfaceMode, resolvedTheme, setTheme } = useAppStore();

  return (
    <div className="flex items-center gap-1.5">
      <div
        className="inline-flex items-center rounded-full border p-0.5 text-xs font-medium"
        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)" }}
        role="group"
        aria-label="Interface mode switcher"
      >
        <button
          type="button"
          onClick={() => void setInterfaceMode("chatgpt")}
          className={`rounded-full px-2.5 py-1 transition ${compact ? "text-[11px]" : "text-xs"}`}
          style={
            interfaceMode === "chatgpt"
              ? { background: "var(--bg-elevated)", color: "var(--text-primary)", boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }
              : { color: "var(--text-secondary)" }
          }
          title="Switch to ChatGPT-inspired interface (keeps same chat history)"
        >
          ChatGPT
        </button>
        <button
          type="button"
          onClick={() => void setInterfaceMode("claude")}
          className={`rounded-full px-2.5 py-1 transition ${compact ? "text-[11px]" : "text-xs"}`}
          style={
            interfaceMode === "claude"
              ? { background: "var(--bg-elevated)", color: "var(--text-primary)", boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }
              : { color: "var(--text-secondary)" }
          }
          title="Switch to Claude-inspired interface (keeps same chat history)"
        >
          Claude
        </button>
      </div>

      <button
        type="button"
        onClick={() => void setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full border transition hover:opacity-80"
        style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-secondary)" }}
        title={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
        aria-label="Toggle color theme"
      >
        {resolvedTheme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
