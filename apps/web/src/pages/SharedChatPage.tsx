import React, { useEffect, useState } from "react";
import { ArrowLeft, Globe } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import type { ConversationDetail } from "@omnichat/shared";
import { OmniChatMark } from "../components/BrandIcons";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { api } from "../lib/api";

export function SharedChatPage() {
  const { token } = useParams<{ token: string }>();
  const [conv, setConv] = useState<Omit<ConversationDetail, "userId"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api
      .getSharedConversation(token)
      .then((res) => setConv(res.conversation))
      .catch((err) => setError(err instanceof Error ? err.message : "Conversation not available."));
  }, [token]);

  return (
    <div className="min-h-full" style={{ background: "var(--bg-main)", color: "var(--text-primary)" }}>
      <header
        className="sticky top-0 z-10 flex h-14 items-center justify-between border-b px-4 backdrop-blur-md"
        style={{ background: "rgba(0,0,0,0.4)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2 font-semibold">
          <OmniChatMark className="h-5 w-5" />
          <span>OmniChat AI</span>
          <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium" style={{ borderColor: "var(--border-default)", color: "var(--text-secondary)" }}>
            <Globe className="h-3 w-3" /> Read-only snapshot
          </span>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-white"
          style={{ background: "var(--accent)" }}
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Open app
        </Link>
      </header>

      <main className="mx-auto max-w-[760px] px-4 py-8">
        {error ? (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center text-sm text-red-300">
            {error}
          </div>
        ) : !conv ? (
          <div className="py-20 text-center text-sm" style={{ color: "var(--text-muted)" }}>
            Loading shared conversation...
          </div>
        ) : (
          <>
            <h1 className="font-display mb-6 text-2xl font-semibold">{conv.title}</h1>
            <div className="space-y-6">
              {conv.messages.map((msg) =>
                msg.role === "user" ? (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      className="max-w-[82%] rounded-2xl px-4 py-2.5 text-[15px] whitespace-pre-wrap"
                      style={{ background: "var(--bg-user-bubble)" }}
                    >
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id}>
                    <MarkdownRenderer content={msg.content} />
                    {(msg.providerName || msg.model) && (
                      <div className="mt-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                        {msg.providerName} · {msg.model}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
