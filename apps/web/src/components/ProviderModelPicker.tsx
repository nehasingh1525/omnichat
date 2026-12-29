import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Eye, Settings, Sparkles, AlertCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { PUBLIC_MODEL_ID, PUBLIC_MODEL_NAME } from "@omnichat/shared";
import { useAppStore } from "../store/useAppStore";

export function ProviderModelPicker({
  align = "right",
  direction = "up",
  minimal = false,
}: {
  align?: "left" | "right";
  direction?: "up" | "down";
  minimal?: boolean;
}) {
  const navigate = useNavigate();
  const { user, providers, models, selectedProviderId, selectedModelId, setSelectedProviderAndModel } = useAppStore();
  const isAdmin = user?.role === "admin";
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Normal users only ever see and select "Omni 1.0" across both ChatGPT and Claude interfaces
  if (!isAdmin) {
    return (
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition hover:opacity-90 ${
            minimal ? "" : "border"
          }`}
          style={{
            color: "var(--text-primary)",
            borderColor: minimal ? "transparent" : "var(--border-subtle)",
            background: minimal ? "transparent" : "var(--bg-pill)",
          }}
          aria-haspopup="listbox"
          aria-expanded={open}
          data-testid="model-picker-button"
        >
          <span className="font-medium whitespace-nowrap">{PUBLIC_MODEL_NAME}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </button>

        {open && (
          <div
            className={`absolute z-50 w-60 overflow-hidden rounded-2xl border shadow-2xl ${
              direction === "up" ? "bottom-full mb-2" : "top-full mt-2"
            } ${align === "right" ? "right-0" : "left-0"}`}
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
            role="listbox"
          >
            <div className="p-1.5">
              <div
                className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                OmniChat
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left"
                style={{ background: "var(--bg-active)", color: "var(--text-primary)" }}
              >
                <div className="min-w-0 pr-2">
                  <div className="text-sm font-medium">{PUBLIC_MODEL_NAME}</div>
                  <div className="text-[11px] font-mono-code" style={{ color: "var(--text-muted)" }}>
                    {PUBLIC_MODEL_ID}
                  </div>
                </div>
                <Check className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const enabledProviders = providers.filter((p) => p.isEnabled);
  const activeProvider = providers.find((p) => p.id === selectedProviderId);
  const activeModel = models.find((m) => m.providerId === selectedProviderId && m.modelId === selectedModelId);

  const label = activeModel?.displayName || selectedModelId || "Select model";
  const subLabel = activeProvider?.name || "";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition hover:opacity-90 ${
          minimal ? "" : "border"
        }`}
        style={{
          color: "var(--text-primary)",
          borderColor: minimal ? "transparent" : "var(--border-subtle)",
          background: minimal ? "transparent" : "var(--bg-pill)",
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="model-picker-button"
      >
        <span className="font-medium whitespace-nowrap">{label}</span>
        {subLabel && (
          <span className="hidden sm:inline whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
            {subLabel}
          </span>
        )}
        {activeProvider && !activeProvider.hasApiKey && activeProvider.authType !== "none" && (
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="API key not configured" />
        )}
        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
      </button>

      {open && (
        <div
          className={`absolute z-50 w-72 overflow-hidden rounded-2xl border shadow-2xl ${
            direction === "up" ? "bottom-full mb-2" : "top-full mt-2"
          } ${align === "right" ? "right-0" : "left-0"}`}
          style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
          role="listbox"
        >
          <div className="max-h-80 overflow-y-auto p-1.5">
            {enabledProviders.length === 0 ? (
              <div className="p-4 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
                No providers enabled yet.
              </div>
            ) : (
              enabledProviders.map((provider) => {
                const pModels = models.filter((m) => m.providerId === provider.id && m.isEnabled);
                const needsKey = !provider.hasApiKey && provider.authType !== "none";
                return (
                  <div key={provider.id} className="mb-1.5 last:mb-0">
                    <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                      <span>{provider.name}</span>
                      {needsKey ? (
                        <span className="inline-flex items-center gap-1 font-normal normal-case text-amber-500">
                          <AlertCircle className="h-3 w-3" /> No key
                        </span>
                      ) : provider.status === "connected" ? (
                        <span className="font-normal normal-case text-emerald-500">Ready</span>
                      ) : null}
                    </div>
                    {pModels.length === 0 ? (
                      <div className="px-2.5 py-1 text-xs italic" style={{ color: "var(--text-muted)" }}>
                        No enabled models
                      </div>
                    ) : (
                      pModels.map((model) => {
                        const isSelected =
                          provider.id === selectedProviderId && model.modelId === selectedModelId;
                        return (
                          <button
                            key={model.id}
                            type="button"
                            onClick={() => {
                              setSelectedProviderAndModel(provider.id, model.modelId);
                              setOpen(false);
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition"
                            style={{
                              background: isSelected ? "var(--bg-active)" : "transparent",
                              color: "var(--text-primary)",
                            }}
                            onMouseEnter={(e) => {
                              if (!isSelected) e.currentTarget.style.background = "var(--bg-hover)";
                            }}
                            onMouseLeave={(e) => {
                              if (!isSelected) e.currentTarget.style.background = "transparent";
                            }}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="flex items-center gap-1.5 text-sm font-medium truncate">
                                <span>{model.displayName}</span>
                                {model.capabilities.vision && (
                                  <span title="Supports vision/images">
                                    <Eye className="h-3 w-3 opacity-60" />
                                  </span>
                                )}
                                {model.capabilities.reasoning && (
                                  <span title="Reasoning model">
                                    <Sparkles className="h-3 w-3 opacity-60" />
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] truncate font-mono-code" style={{ color: "var(--text-muted)" }}>
                                {model.modelId}
                              </div>
                            </div>
                            {isSelected && <Check className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />}
                          </button>
                        );
                      })
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div
            className="flex items-center justify-between border-t px-2.5 py-2 text-xs"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/providers");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 transition hover:opacity-80"
              style={{ color: "var(--text-secondary)" }}
            >
              <Settings className="h-3.5 w-3.5" />
              Manage providers
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/models");
              }}
              className="rounded-lg px-2 py-1 transition hover:opacity-80"
              style={{ color: "var(--accent)" }}
            >
              All models
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
