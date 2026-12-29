export type UserRole = "admin" | "user";
export const PUBLIC_MODEL_ID = "omni-1.0";
export const PUBLIC_MODEL_NAME = "Omni 1.0";

export type InterfaceMode = "chatgpt" | "claude";
export type ThemeMode = "dark" | "light" | "system";
export type MessageRole = "system" | "user" | "assistant" | "tool";
export type BuiltInProviderType = "openai" | "anthropic" | "gemini" | "grok" | "custom";
export type ProviderFormat = "openai" | "anthropic" | "gemini" | "custom";
export type AuthType = "bearer" | "api_key_header" | "x_api_key" | "query_param" | "basic" | "none";
export type ConnectionStatus = "connected" | "error" | "untested" | "disabled" | "missing_key";

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl: string | null;
  authProvider: "local" | "google";
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  userId: string;
  interfaceMode: InterfaceMode;
  theme: ThemeMode;
  chatgptDefaultProviderId: string | null;
  chatgptDefaultModelId: string | null;
  claudeDefaultProviderId: string | null;
  claudeDefaultModelId: string | null;
  systemPrompt: string;
  maxContextTokens: number;
  enableFallback: boolean;
  fallbackProviderId: string | null;
  fallbackModelId: string | null;
  streamResponses: boolean;
  sendOnEnter: boolean;
  updatedAt: string;
}

export interface Attachment {
  id: string;
  messageId: string | null;
  conversationId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: "image" | "pdf" | "text" | "other";
  extractedText: string | null;
  createdAt: string;
  url?: string;
}

export interface MessageUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  isEstimated: boolean;
}

export interface MessageMetadata {
  fallbackUsed?: boolean;
  originalProvider?: string;
  originalModel?: string;
  fallbackReason?: string;
  thinkingMode?: boolean;
  latencyMs?: number;
  errorCode?: string;
  errorMessage?: string;
  finishReason?: string;
  feedback?: "up" | "down" | null;
}

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  providerId: string | null;
  providerSlug: string | null;
  providerName: string | null;
  model: string | null;
  sequence: number;
  createdAt: string;
  updatedAt: string;
  usage: MessageUsage | null;
  metadata: MessageMetadata | null;
  attachments: Attachment[];
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  isPinned: boolean;
  isArchived: boolean;
  shareToken: string | null;
  lastInterfaceMode: InterfaceMode;
  lastProviderId: string | null;
  lastModel: string | null;
  messageCount?: number;
  preview?: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export interface CustomRequestMapping {
  messagesPath?: string; // default: "messages"
  modelPath?: string; // default: "model"
  streamPath?: string; // default: "stream"
  systemPath?: string; // optional separate system prompt field
  bodyTemplate?: Record<string, unknown>; // extra static fields
  responsePath?: string; // dot path e.g. "choices.0.message.content" or "output.text"
  streamContentPath?: string; // dot path inside SSE JSON chunk e.g. "choices.0.delta.content"
  inputTokensPath?: string;
  outputTokensPath?: string;
  doneSentinel?: string; // e.g. "[DONE]"
}

export interface AIProvider {
  id: string;
  userId: string;
  slug: string; // e.g. "openai", "anthropic", "gemini", "grok", or custom slug
  name: string;
  description: string | null;
  type: BuiltInProviderType;
  format: ProviderFormat;
  baseUrl: string;
  chatEndpoint: string;
  modelsEndpoint: string | null;
  authType: AuthType;
  authHeaderName: string | null;
  httpMethod: "POST" | "PUT";
  customHeadersKeys: string[]; // header names only, never values
  hasApiKey: boolean;
  apiKeyHint: string | null; // masked e.g. "sk-...1a2b"
  requestMapping: CustomRequestMapping | null;
  supportsStreaming: boolean;
  timeoutMs: number;
  maxRetries: number;
  isEnabled: boolean;
  isDefault: boolean;
  status: ConnectionStatus;
  lastError: string | null;
  lastTestedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ModelCapabilities {
  streaming: boolean;
  vision: boolean;
  documents: boolean;
  tools: boolean;
  reasoning: boolean;
}

export interface AIModel {
  id: string;
  providerId: string;
  providerSlug?: string;
  providerName?: string;
  modelId: string; // API identifier e.g. "gpt-4o", "claude-sonnet-4-20250514"
  displayName: string;
  description: string | null;
  contextWindow: number;
  maxOutputTokens: number | null;
  inputCostPer1M: number | null; // USD, null if unknown/unpriced
  outputCostPer1M: number | null;
  capabilities: ModelCapabilities;
  isEnabled: boolean;
  isDefault: boolean;
  isCustom: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UsageSummary {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  successRate: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  hasConfirmedCosts: boolean;
  byProvider: Array<{
    providerSlug: string;
    providerName: string;
    requests: number;
    failedRequests: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  }>;
  byModel: Array<{
    providerName: string;
    model: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  }>;
  daily: Array<{
    date: string;
    requests: number;
    failedRequests: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  }>;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// SSE events emitted by POST /api/chat/stream
export type ChatStreamEvent =
  | { type: "meta"; conversationId: string; userMessage: Message; assistantMessageId: string; providerId: string; providerSlug: string; providerName: string; model: string }
  | { type: "fallback"; fromProvider: string; fromModel: string; toProvider: string; toModel: string; reason: string }
  | { type: "delta"; content: string }
  | { type: "done"; message: Message }
  | { type: "error"; code: string; message: string; retryable: boolean; providerSlug?: string; assistantMessageId?: string };

export interface ProviderTestResult {
  ok: boolean;
  status: ConnectionStatus;
  latencyMs: number;
  message: string;
  discoveredModelsCount?: number;
  errorCode?: string;
}
