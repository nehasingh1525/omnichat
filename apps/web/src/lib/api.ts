import type {
  AIModel,
  AIProvider,
  ApiErrorResponse,
  Attachment,
  ChatStreamEvent,
  Conversation,
  ConversationDetail,
  CustomRequestMapping,
  InterfaceMode,
  Message,
  ModelCapabilities,
  ProviderTestResult,
  UsageSummary,
  User,
  UserSettings,
} from "@omnichat/shared";

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !(init.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });

  if (!res.ok) {
    let errData: ApiErrorResponse | null = null;
    try {
      errData = (await res.json()) as ApiErrorResponse;
    } catch {
      errData = null;
    }
    throw new ApiError(
      res.status,
      errData?.error?.code ?? `HTTP_${res.status}`,
      errData?.error?.message ?? `Request failed (${res.status})`,
      errData?.error?.details
    );
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  // Auth
  authStatus: () => request<{ googleEnabled: boolean; allowLocalCustomEndpoints: boolean }>("/api/auth/providers/status"),
  me: () => request<{ user: User; settings: UserSettings }>("/api/auth/me"),
  register: (body: { email: string; name: string; password: string }) =>
    request<{ user: User; settings: UserSettings }>("/api/auth/register", { method: "POST", body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    request<{ user: User; settings: UserSettings }>("/api/auth/login", { method: "POST", body: JSON.stringify(body) }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  updateProfile: (body: { name?: string; avatarUrl?: string | null }) =>
    request<{ user: User }>("/api/auth/profile", { method: "PATCH", body: JSON.stringify(body) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>("/api/auth/change-password", { method: "POST", body: JSON.stringify(body) }),
  listSessions: () =>
    request<{
      sessions: Array<{
        id: string;
        userAgent: string | null;
        ipAddress: string | null;
        expiresAt: string;
        createdAt: string;
        isCurrent: boolean;
      }>;
    }>("/api/auth/sessions"),
  revokeSession: (id: string) => request<{ ok: boolean }>(`/api/auth/sessions/${id}`, { method: "DELETE" }),
  forgotPassword: (email: string) =>
    request<{ ok: boolean; message: string; devResetToken?: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  resetPassword: (body: { token: string; newPassword: string }) =>
    request<{ ok: boolean; message: string }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Settings
  getSettings: () => request<{ settings: UserSettings }>("/api/settings"),
  updateSettings: (patch: Partial<Omit<UserSettings, "userId" | "updatedAt">>) =>
    request<{ settings: UserSettings }>("/api/settings", { method: "PATCH", body: JSON.stringify(patch) }),

  // Conversations (unified shared history)
  listConversations: (opts?: { search?: string; archived?: boolean }) => {
    const params = new URLSearchParams();
    if (opts?.search) params.set("search", opts.search);
    if (opts?.archived) params.set("archived", "true");
    const qs = params.toString();
    return request<{ items: Conversation[]; total: number }>(`/api/conversations${qs ? `?${qs}` : ""}`);
  },
  createConversation: (body: { title?: string; interfaceMode?: InterfaceMode; providerId?: string | null; model?: string | null }) =>
    request<{ conversation: Conversation }>("/api/conversations", { method: "POST", body: JSON.stringify(body) }),
  getConversation: (id: string) => request<{ conversation: ConversationDetail }>(`/api/conversations/${id}`),
  updateConversation: (
    id: string,
    patch: { title?: string; isPinned?: boolean; isArchived?: boolean; lastInterfaceMode?: InterfaceMode; lastProviderId?: string | null; lastModel?: string | null }
  ) => request<{ conversation: Conversation }>(`/api/conversations/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteConversation: (id: string) => request<{ ok: boolean }>(`/api/conversations/${id}`, { method: "DELETE" }),
  toggleShare: (id: string, enabled: boolean) =>
    request<{ conversation: Conversation }>(`/api/conversations/${id}/share`, { method: "POST", body: JSON.stringify({ enabled }) }),
  searchInConversation: (id: string, q: string) =>
    request<{ messages: Message[] }>(`/api/conversations/${id}/search?q=${encodeURIComponent(q)}`),
  setMessageFeedback: (messageId: string, feedback: "up" | "down" | null) =>
    request<{ message: Message }>(`/api/conversations/messages/${messageId}/feedback`, {
      method: "PATCH",
      body: JSON.stringify({ feedback }),
    }),
  getSharedConversation: (token: string) =>
    request<{ conversation: Omit<ConversationDetail, "userId"> }>(`/api/share/${encodeURIComponent(token)}`),

  // Providers & Models
  listProviders: () => request<{ providers: AIProvider[]; models: AIModel[] }>("/api/providers"),
  getProvider: (id: string) => request<{ provider: AIProvider; models: AIModel[] }>(`/api/providers/${id}`),
  createProvider: (body: {
    name: string;
    slug?: string;
    description?: string;
    type: AIProvider["type"];
    format: AIProvider["format"];
    baseUrl: string;
    chatEndpoint: string;
    modelsEndpoint?: string | null;
    authType: AIProvider["authType"];
    authHeaderName?: string | null;
    httpMethod?: "POST" | "PUT";
    apiKey?: string;
    customHeaders?: Record<string, string>;
    requestMapping?: CustomRequestMapping | null;
    supportsStreaming?: boolean;
    timeoutMs?: number;
    maxRetries?: number;
    isEnabled?: boolean;
    isDefault?: boolean;
    initialModel?: string;
  }) => request<{ provider: AIProvider; models: AIModel[] }>("/api/providers", { method: "POST", body: JSON.stringify(body) }),
  updateProvider: (id: string, body: Record<string, unknown>) =>
    request<{ provider: AIProvider }>(`/api/providers/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteProvider: (id: string) => request<{ ok: boolean }>(`/api/providers/${id}`, { method: "DELETE" }),
  testProvider: (id: string) =>
    request<{ result: ProviderTestResult; provider: AIProvider }>(`/api/providers/${id}/test`, { method: "POST" }),
  discoverModels: (id: string) =>
    request<{ models: AIModel[] }>(`/api/providers/${id}/discover-models`, { method: "POST" }),

  listModels: (providerId?: string) =>
    request<{ models: AIModel[] }>(`/api/models${providerId ? `?providerId=${encodeURIComponent(providerId)}` : ""}`),
  createModel: (body: {
    providerId: string;
    modelId: string;
    displayName: string;
    description?: string;
    contextWindow?: number;
    maxOutputTokens?: number | null;
    inputCostPer1M?: number | null;
    outputCostPer1M?: number | null;
    capabilities?: Partial<ModelCapabilities>;
    isDefault?: boolean;
  }) => request<{ model: AIModel }>("/api/models", { method: "POST", body: JSON.stringify(body) }),
  updateModel: (id: string, body: Record<string, unknown>) =>
    request<{ model: AIModel }>(`/api/models/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteModel: (id: string) => request<{ ok: boolean }>(`/api/models/${id}`, { method: "DELETE" }),

  // Attachments
  uploadAttachment: async (file: File, conversationId?: string | null): Promise<Attachment> => {
    const form = new FormData();
    form.append("file", file);
    if (conversationId) form.append("conversationId", conversationId);
    const resp = await request<{ attachment: Attachment }>("/api/attachments", { method: "POST", body: form });
    return resp.attachment;
  },

  // Usage
  getUsage: (days = 30) => request<{ summary: UsageSummary }>(`/api/usage?days=${days}`),

  // Chat stop
  stopGeneration: (assistantMessageId: string) =>
    request<{ ok: boolean; stopped: boolean }>("/api/chat/stop", {
      method: "POST",
      body: JSON.stringify({ assistantMessageId }),
    }),

  // Chat SSE stream
  streamChat: async (
    payload: {
      conversationId?: string | null;
      content: string;
      interfaceMode: InterfaceMode;
      providerId?: string | null;
      model?: string | null;
      attachmentIds?: string[];
      thinkingMode?: boolean;
      idempotencyKey?: string;
      editMessageId?: string;
      regenerateFromMessageId?: string;
    },
    onEvent: (event: ChatStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> => {
    const res = await fetch(`${BASE}/api/chat/stream`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      let msg = `Chat request failed (${res.status})`;
      let code = `HTTP_${res.status}`;
      try {
        const err = (await res.json()) as ApiErrorResponse;
        msg = err.error?.message || msg;
        code = err.error?.code || code;
      } catch {
        // ignore
      }
      onEvent({ type: "error", code, message: msg, retryable: res.status >= 500 || res.status === 429 });
      return;
    }

    if (!res.body) {
      onEvent({ type: "error", code: "EMPTY_STREAM", message: "Server returned an empty stream.", retryable: true });
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? "";
        for (const block of blocks) {
          for (const line of block.split(/\r?\n/)) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw || raw === "[DONE]") continue;
            try {
              onEvent(JSON.parse(raw) as ChatStreamEvent);
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  },
};

export function exportConversationUrl(conversationId: string, format: "md" | "json"): string {
  return `${BASE}/api/conversations/${conversationId}/export?format=${format}`;
}
