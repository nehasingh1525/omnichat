import type {
  AuthType,
  BuiltInProviderType,
  CustomRequestMapping,
  MessageRole,
  ModelCapabilities,
  ProviderFormat,
  ProviderTestResult,
} from "@omnichat/shared";

export interface ProviderRuntimeConfig {
  id: string;
  slug: string;
  name: string;
  type: BuiltInProviderType;
  format: ProviderFormat;
  baseUrl: string;
  chatEndpoint: string;
  modelsEndpoint: string | null;
  authType: AuthType;
  authHeaderName: string | null;
  httpMethod: "POST" | "PUT";
  apiKey: string | null;
  customHeaders: Record<string, string>;
  requestMapping: CustomRequestMapping | null;
  supportsStreaming: boolean;
  timeoutMs: number;
  maxRetries: number;
  isEnabled: boolean;
}

export interface NormalizedImagePart {
  mimeType: string;
  base64Data: string;
  fileName?: string;
}

export interface NormalizedChatMessage {
  role: MessageRole;
  content: string;
  images?: NormalizedImagePart[];
}

export interface NormalizedChatRequest {
  model: string;
  messages: NormalizedChatMessage[];
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  stream: boolean;
  thinkingMode?: boolean;
  signal?: AbortSignal;
}

export interface NormalizedUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  isEstimated: boolean;
}

export interface NormalizedChatResponse {
  content: string;
  model: string;
  finishReason?: string;
  usage: NormalizedUsage;
  raw?: unknown;
}

export interface DiscoveredModel {
  modelId: string;
  displayName: string;
  description?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  capabilities?: Partial<ModelCapabilities>;
}

export interface ProviderStreamCallbacks {
  onDelta: (chunk: string) => void;
}

export class ProviderAdapterError extends Error {
  public readonly code:
    | "AUTH_ERROR"
    | "RATE_LIMIT"
    | "TIMEOUT"
    | "INVALID_MODEL"
    | "NETWORK_ERROR"
    | "NOT_CONFIGURED"
    | "SSRF_BLOCKED"
    | "ABORTED"
    | "BAD_REQUEST"
    | "PROVIDER_ERROR"
    | "UNSUPPORTED_CAPABILITY";
  public readonly status?: number;
  public readonly retryable: boolean;

  constructor(
    code: ProviderAdapterError["code"],
    message: string,
    opts: { status?: number; retryable?: boolean } = {}
  ) {
    super(message);
    this.name = "ProviderAdapterError";
    this.code = code;
    this.status = opts.status;
    this.retryable = opts.retryable ?? false;
  }
}

export interface AIProviderAdapter {
  readonly config: ProviderRuntimeConfig;
  initialize(): void;
  validateConfig(): { valid: boolean; errors: string[] };
  testConnection(): Promise<ProviderTestResult>;
  listModels(): Promise<DiscoveredModel[]>;
  normalizeRequest(request: NormalizedChatRequest): Record<string, unknown>;
  normalizeResponse(raw: unknown, requestedModel: string): NormalizedChatResponse;
  generateResponse(request: NormalizedChatRequest): Promise<NormalizedChatResponse>;
  streamResponse(
    request: NormalizedChatRequest,
    callbacks: ProviderStreamCallbacks
  ): Promise<NormalizedChatResponse>;
  handleProviderError(error: unknown): ProviderAdapterError;
  getUsage(raw: unknown): NormalizedUsage;
}
