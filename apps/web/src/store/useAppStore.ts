import { create } from "zustand";
import {
  PUBLIC_MODEL_ID,
  PUBLIC_MODEL_NAME,
  type AIModel,
  type AIProvider,
  type Conversation,
  type InterfaceMode,
  type Message,
  type ThemeMode,
  type User,
  type UserSettings,
} from "@omnichat/shared";
import { api } from "../lib/api";

export interface ToastItem {
  id: string;
  type: "info" | "success" | "error" | "warning";
  message: string;
}

export interface StreamingState {
  isStreaming: boolean;
  conversationId: string | null;
  assistantMessageId: string | null;
  content: string;
  providerName: string | null;
  providerSlug: string | null;
  model: string | null;
  fallbackNotice: { from: string; to: string; reason: string } | null;
}

interface ChatErrorState {
  code: string;
  message: string;
  retryable: boolean;
  providerSlug?: string;
}

interface AppState {
  authChecked: boolean;
  user: User | null;
  settings: UserSettings | null;
  interfaceMode: InterfaceMode;
  theme: ThemeMode;
  resolvedTheme: "dark" | "light";
  sidebarOpen: boolean;
  mobileSidebarOpen: boolean;
  searchOpen: boolean;

  // Shared conversation history (single source of truth across ChatGPT & Claude modes)
  conversations: Conversation[];
  archivedConversations: Conversation[];
  activeConversationId: string | null;
  messages: Message[];
  loadingMessages: boolean;

  // Independent AI providers & models
  providers: AIProvider[];
  models: AIModel[];
  selectedProviderId: string | null;
  selectedModelId: string | null;
  thinkingMode: boolean;
  composerMode: "chat" | "work"; // Claude segmented toggle

  streaming: StreamingState;
  chatError: ChatErrorState | null;
  lastFailedPrompt: string | null;
  toasts: ToastItem[];

  // Actions
  bootstrap: () => Promise<void>;
  setAuth: (user: User, settings: UserSettings) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
  setSettings: (settings: UserSettings) => void;

  setInterfaceMode: (mode: InterfaceMode, persist?: boolean) => Promise<void>;
  setTheme: (theme: ThemeMode, persist?: boolean) => Promise<void>;
  setSidebarOpen: (open: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setThinkingMode: (on: boolean) => void;
  setComposerMode: (mode: "chat" | "work") => void;

  loadProvidersAndModels: () => Promise<void>;
  setSelectedProviderAndModel: (providerId: string, modelId: string) => void;

  loadConversations: (search?: string) => Promise<void>;
  selectConversation: (id: string | null) => Promise<void>;
  createNewChat: () => void;
  renameConversation: (id: string, title: string) => Promise<void>;
  togglePinConversation: (id: string) => Promise<void>;
  toggleArchiveConversation: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  updateMessageFeedback: (messageId: string, feedback: "up" | "down" | null) => Promise<void>;

  sendMessage: (opts: {
    content: string;
    attachmentIds?: string[];
    editMessageId?: string;
    regenerateFromMessageId?: string;
  }) => Promise<string | null>;
  stopStreaming: () => Promise<void>;
  clearChatError: () => void;

  addToast: (message: string, type?: ToastItem["type"]) => void;
  removeToast: (id: string) => void;
}

function resolveTheme(theme: ThemeMode): "dark" | "light" {
  if (theme === "system") {
    return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark";
  }
  return theme;
}

function applyDomTheme(mode: InterfaceMode, resolved: "dark" | "light"): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-mode", mode);
    document.documentElement.setAttribute("data-theme", resolved);
  }
}

let activeStreamAbort: AbortController | null = null;

const emptyStreaming: StreamingState = {
  isStreaming: false,
  conversationId: null,
  assistantMessageId: null,
  content: "",
  providerName: null,
  providerSlug: null,
  model: null,
  fallbackNotice: null,
};

function pickDefaultSelection(
  mode: InterfaceMode,
  settings: UserSettings | null,
  providers: AIProvider[],
  models: AIModel[]
): { providerId: string | null; modelId: string | null } {
  const prefProvider = mode === "claude" ? settings?.claudeDefaultProviderId : settings?.chatgptDefaultProviderId;
  const prefModel = mode === "claude" ? settings?.claudeDefaultModelId : settings?.chatgptDefaultModelId;

  const enabledProviders = providers.filter((p) => p.isEnabled);
  const chosenProvider =
    enabledProviders.find((p) => p.id === prefProvider) ??
    enabledProviders.find((p) => p.isDefault) ??
    enabledProviders[0] ??
    null;

  if (!chosenProvider) return { providerId: null, modelId: null };

  const providerModels = models.filter((m) => m.providerId === chosenProvider.id && m.isEnabled);
  const chosenModel =
    (chosenProvider.id === prefProvider && prefModel
      ? providerModels.find((m) => m.modelId === prefModel)
      : undefined) ??
    providerModels.find((m) => m.isDefault) ??
    providerModels[0] ??
    null;

  return {
    providerId: chosenProvider.id,
    modelId: chosenModel?.modelId ?? null,
  };
}

export const useAppStore = create<AppState>((set, get) => ({
  authChecked: false,
  user: null,
  settings: null,
  interfaceMode: "chatgpt",
  theme: "dark",
  resolvedTheme: "dark",
  sidebarOpen: true,
  mobileSidebarOpen: false,
  searchOpen: false,

  conversations: [],
  archivedConversations: [],
  activeConversationId: null,
  messages: [],
  loadingMessages: false,

  providers: [],
  models: [],
  selectedProviderId: null,
  selectedModelId: null,
  thinkingMode: false,
  composerMode: "chat",

  streaming: emptyStreaming,
  chatError: null,
  lastFailedPrompt: null,
  toasts: [],

  bootstrap: async () => {
    try {
      const { user, settings } = await api.me();
      const mode = settings.interfaceMode;
      const resolved = resolveTheme(settings.theme);
      applyDomTheme(mode, resolved);
      set({
        user,
        settings,
        interfaceMode: mode,
        theme: settings.theme,
        resolvedTheme: resolved,
        authChecked: true,
      });
      await Promise.all([get().loadProvidersAndModels(), get().loadConversations()]);
    } catch {
      const savedMode = (localStorage.getItem("omnichat_mode") as InterfaceMode) || "chatgpt";
      const savedTheme = (localStorage.getItem("omnichat_theme") as ThemeMode) || "dark";
      const resolved = resolveTheme(savedTheme);
      applyDomTheme(savedMode, resolved);
      set({
        user: null,
        settings: null,
        interfaceMode: savedMode,
        theme: savedTheme,
        resolvedTheme: resolved,
        authChecked: true,
      });
    }
  },

  setAuth: async (user, settings) => {
    const resolved = resolveTheme(settings.theme);
    applyDomTheme(settings.interfaceMode, resolved);
    set({
      user,
      settings,
      interfaceMode: settings.interfaceMode,
      theme: settings.theme,
      resolvedTheme: resolved,
      authChecked: true,
    });
    await Promise.all([get().loadProvidersAndModels(), get().loadConversations()]);
  },

  logout: async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    set({
      user: null,
      settings: null,
      conversations: [],
      archivedConversations: [],
      activeConversationId: null,
      messages: [],
      providers: [],
      models: [],
      selectedProviderId: null,
      selectedModelId: null,
      streaming: emptyStreaming,
      chatError: null,
    });
  },

  setUser: (user) => set({ user }),
  setSettings: (settings) => {
    const resolved = resolveTheme(settings.theme);
    applyDomTheme(settings.interfaceMode, resolved);
    set({ settings, interfaceMode: settings.interfaceMode, theme: settings.theme, resolvedTheme: resolved });
  },

  setInterfaceMode: async (mode, persist = true) => {
    const { resolvedTheme, user, settings, providers, models } = get();
    applyDomTheme(mode, resolvedTheme);
    localStorage.setItem("omnichat_mode", mode);

    // Switch default provider/model ONLY if user configured a mode-specific preference
    const modePrefProvider = mode === "claude" ? settings?.claudeDefaultProviderId : settings?.chatgptDefaultProviderId;
    const modePrefModel = mode === "claude" ? settings?.claudeDefaultModelId : settings?.chatgptDefaultModelId;
    const nextPatch: Partial<AppState> = { interfaceMode: mode };
    if (modePrefProvider) {
      const p = providers.find((x) => x.id === modePrefProvider && x.isEnabled);
      if (p) {
        nextPatch.selectedProviderId = p.id;
        const m = models.find((x) => x.providerId === p.id && x.modelId === modePrefModel && x.isEnabled);
        nextPatch.selectedModelId = m?.modelId ?? models.find((x) => x.providerId === p.id && x.isEnabled)?.modelId ?? null;
      }
    }
    // IMPORTANT: Do NOT clear activeConversationId or messages! Shared history persists seamlessly.
    set(nextPatch);

    if (persist && user) {
      try {
        const res = await api.updateSettings({ interfaceMode: mode });
        set({ settings: res.settings });
      } catch {
        // non-blocking
      }
    }
  },

  setTheme: async (theme, persist = true) => {
    const { interfaceMode, user } = get();
    const resolved = resolveTheme(theme);
    applyDomTheme(interfaceMode, resolved);
    localStorage.setItem("omnichat_theme", theme);
    set({ theme, resolvedTheme: resolved });

    if (persist && user) {
      try {
        const res = await api.updateSettings({ theme });
        set({ settings: res.settings });
      } catch {
        // non-blocking
      }
    }
  },

  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
  setSearchOpen: (open) => set({ searchOpen: open }),
  setThinkingMode: (on) => set({ thinkingMode: on }),
  setComposerMode: (mode) => set({ composerMode: mode }),

  loadProvidersAndModels: async () => {
    const user = get().user;
    if (!user || user.role !== "admin") {
      set({
        providers: [],
        models: [],
        selectedProviderId: null,
        selectedModelId: PUBLIC_MODEL_ID,
      });
      return;
    }

    const { providers, models } = await api.listProviders();
    const current = get();
    let nextProviderId = current.selectedProviderId;
    let nextModelId = current.selectedModelId;

    const validProvider = providers.find((p) => p.id === nextProviderId && p.isEnabled);
    const validModel = models.find((m) => m.providerId === nextProviderId && m.modelId === nextModelId && m.isEnabled);

    if (!validProvider || !validModel) {
      const picked = pickDefaultSelection(current.interfaceMode, current.settings, providers, models);
      nextProviderId = picked.providerId;
      nextModelId = picked.modelId;
    }

    set({
      providers,
      models,
      selectedProviderId: nextProviderId,
      selectedModelId: nextModelId,
    });
  },

  setSelectedProviderAndModel: (providerId, modelId) => {
    set({ selectedProviderId: providerId, selectedModelId: modelId, chatError: null });
  },

  loadConversations: async (search) => {
    const [active, archived] = await Promise.all([
      api.listConversations({ search, archived: false }),
      api.listConversations({ archived: true }),
    ]);
    set({ conversations: active.items, archivedConversations: archived.items });
  },

  selectConversation: async (id) => {
    if (!id) {
      set({ activeConversationId: null, messages: [], chatError: null, loadingMessages: false });
      return;
    }
    set({ activeConversationId: id, loadingMessages: true, chatError: null, mobileSidebarOpen: false });
    try {
      const { conversation } = await api.getConversation(id);
      set({ messages: conversation.messages, loadingMessages: false });
    } catch (err) {
      set({ loadingMessages: false });
      get().addToast(err instanceof Error ? err.message : "Failed to load conversation", "error");
    }
  },

  createNewChat: () => {
    if (get().streaming.isStreaming) {
      void get().stopStreaming();
    }
    set({
      activeConversationId: null,
      messages: [],
      chatError: null,
      lastFailedPrompt: null,
      mobileSidebarOpen: false,
    });
  },

  renameConversation: async (id, title) => {
    const { conversation } = await api.updateConversation(id, { title });
    set((s) => ({
      conversations: s.conversations.map((c) => (c.id === id ? { ...c, title: conversation.title } : c)),
    }));
  },

  togglePinConversation: async (id) => {
    const conv = get().conversations.find((c) => c.id === id);
    if (!conv) return;
    await api.updateConversation(id, { isPinned: !conv.isPinned });
    await get().loadConversations();
  },

  toggleArchiveConversation: async (id) => {
    const conv =
      get().conversations.find((c) => c.id === id) ?? get().archivedConversations.find((c) => c.id === id);
    if (!conv) return;
    await api.updateConversation(id, { isArchived: !conv.isArchived });
    if (get().activeConversationId === id && !conv.isArchived) {
      set({ activeConversationId: null, messages: [] });
    }
    await get().loadConversations();
    get().addToast(conv.isArchived ? "Conversation restored" : "Conversation archived", "info");
  },

  deleteConversation: async (id) => {
    await api.deleteConversation(id);
    if (get().activeConversationId === id) {
      set({ activeConversationId: null, messages: [] });
    }
    await get().loadConversations();
    get().addToast("Conversation deleted", "info");
  },

  updateMessageFeedback: async (messageId, feedback) => {
    const { message } = await api.setMessageFeedback(messageId, feedback);
    set((s) => ({
      messages: s.messages.map((m) => (m.id === messageId ? { ...m, metadata: message.metadata } : m)),
    }));
  },

  sendMessage: async ({ content, attachmentIds = [], editMessageId, regenerateFromMessageId }) => {
    const state = get();
    if (state.streaming.isStreaming) return state.activeConversationId;

    activeStreamAbort = new AbortController();
    let resolvedConvId = state.activeConversationId;

    set({
      chatError: null,
      lastFailedPrompt: content || null,
      streaming: {
        ...emptyStreaming,
        isStreaming: true,
        conversationId: state.activeConversationId,
      },
    });

    const isAdmin = state.user?.role === "admin";
    try {
      await api.streamChat(
        {
          conversationId: state.activeConversationId,
          content,
          interfaceMode: state.interfaceMode,
          providerId: isAdmin ? state.selectedProviderId : null,
          model: isAdmin ? state.selectedModelId : PUBLIC_MODEL_ID,
          attachmentIds,
          thinkingMode: state.thinkingMode,
          idempotencyKey: crypto.randomUUID(),
          editMessageId,
          regenerateFromMessageId,
        },
        (event) => {
          if (event.type === "meta") {
            resolvedConvId = event.conversationId;
            set((s) => {
              let nextMsgs = s.messages;
              if (editMessageId) {
                const idx = nextMsgs.findIndex((m) => m.id === editMessageId);
                if (idx >= 0) nextMsgs = nextMsgs.slice(0, idx);
              } else if (regenerateFromMessageId) {
                const idx = nextMsgs.findIndex((m) => m.id === regenerateFromMessageId);
                if (idx >= 0) {
                  const target = nextMsgs[idx];
                  nextMsgs = nextMsgs.slice(0, target.role === "assistant" ? idx : idx + 1);
                }
              }
              const exists = nextMsgs.some((m) => m.id === event.userMessage.id);
              const updatedMsgs = exists ? nextMsgs : [...nextMsgs, event.userMessage];
              return {
                activeConversationId: event.conversationId,
                messages: updatedMsgs,
                streaming: {
                  ...s.streaming,
                  isStreaming: true,
                  conversationId: event.conversationId,
                  assistantMessageId: event.assistantMessageId,
                  providerName: isAdmin ? event.providerName : "OmniChat",
                  providerSlug: isAdmin ? event.providerSlug : "omnichat",
                  model: isAdmin ? event.model : PUBLIC_MODEL_NAME,
                },
              };
            });
          } else if (event.type === "fallback") {
            set((s) => ({
              streaming: {
                ...s.streaming,
                providerName: event.toProvider,
                model: event.toModel,
                fallbackNotice: {
                  from: `${event.fromProvider} (${event.fromModel})`,
                  to: `${event.toProvider} (${event.toModel})`,
                  reason: event.reason,
                },
              },
            }));
          } else if (event.type === "delta") {
            set((s) => ({
              streaming: {
                ...s.streaming,
                content: s.streaming.content + event.content,
              },
            }));
          } else if (event.type === "done") {
            set((s) => ({
              messages: [...s.messages, event.message],
              streaming: emptyStreaming,
              lastFailedPrompt: null,
            }));
            void get().loadConversations();
          } else if (event.type === "error") {
            set({
              streaming: emptyStreaming,
              chatError: {
                code: event.code,
                message: event.message,
                retryable: event.retryable,
                providerSlug: event.providerSlug,
              },
            });
            void get().loadConversations();
          }
        },
        activeStreamAbort.signal
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        set({
          streaming: emptyStreaming,
          chatError: {
            code: "NETWORK_ERROR",
            message: err instanceof Error ? err.message : "Network error while streaming response.",
            retryable: true,
          },
        });
      }
    } finally {
      activeStreamAbort = null;
      if (get().streaming.isStreaming) {
        set({ streaming: emptyStreaming });
      }
    }
    return resolvedConvId;
  },

  stopStreaming: async () => {
    const assistantId = get().streaming.assistantMessageId;
    if (assistantId) {
      try {
        await api.stopGeneration(assistantId);
      } catch {
        // ignore
      }
    }
    activeStreamAbort?.abort();
    activeStreamAbort = null;
  },

  clearChatError: () => set({ chatError: null }),

  addToast: (message, type = "info") => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts, { id, type, message }] }));
    setTimeout(() => get().removeToast(id), 4000);
  },

  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
