import type { ProviderTestResult } from "@omnichat/shared";
import { joinUrlSafely, validateExternalUrl } from "../security/ssrf.js";
import { AnthropicAdapter } from "./anthropicAdapter.js";
import { GeminiAdapter } from "./geminiAdapter.js";
import {
  buildAuthHeaders,
  getByPath,
  normalizeThrownError,
  parseSseStream,
  safeProviderFetch,
  setByPath,
} from "./http.js";
import { OpenAIAdapter } from "./openaiAdapter.js";
import {
  ProviderAdapterError,
  type AIProviderAdapter,
  type DiscoveredModel,
  type NormalizedChatRequest,
  type NormalizedChatResponse,
  type NormalizedUsage,
  type ProviderRuntimeConfig,
  type ProviderStreamCallbacks,
} from "./types.js";

/**
 * CustomProviderAdapter supports:
 *  - OpenAI-compatible APIs (delegates to OpenAIAdapter)
 *  - Anthropic-compatible APIs (delegates to AnthropicAdapter)
 *  - Gemini-compatible APIs (delegates to GeminiAdapter)
 *  - Custom REST APIs with configurable request/response dot-path mapping
 */
export class CustomProviderAdapter implements AIProviderAdapter {
  private readonly delegate: AIProviderAdapter | null;

  constructor(public readonly config: ProviderRuntimeConfig) {
    if (config.format === "openai") {
      this.delegate = new OpenAIAdapter(config);
    } else if (config.format === "anthropic") {
      this.delegate = new AnthropicAdapter(config);
    } else if (config.format === "gemini") {
      this.delegate = new GeminiAdapter(config);
    } else {
      this.delegate = null;
    }
  }

  initialize(): void {
    if (this.delegate) return this.delegate.initialize();
    const check = this.validateConfig();
    if (!check.valid) {
      throw new ProviderAdapterError("NOT_CONFIGURED", check.errors.join(" "));
    }
  }

  validateConfig(): { valid: boolean; errors: string[] } {
    if (this.delegate) return this.delegate.validateConfig();
    const errors: string[] = [];
    if (!this.config.baseUrl) errors.push("Base URL is required.");
    if (!this.config.chatEndpoint) errors.push("Chat completion endpoint is required.");
    if (this.config.authType !== "none" && !this.config.apiKey) {
      errors.push("API key is required for the selected authentication type.");
    }
    return { valid: errors.length === 0, errors };
  }

  private buildCustomUrl(endpoint: string): string {
    const raw = joinUrlSafely(this.config.baseUrl, endpoint);
    if (this.config.authType === "query_param" && this.config.apiKey) {
      const u = new URL(raw);
      u.searchParams.set(this.config.authHeaderName || "api_key", this.config.apiKey);
      return u.toString();
    }
    return raw;
  }

  async testConnection(): Promise<ProviderTestResult> {
    if (this.delegate) return this.delegate.testConnection();
    const started = Date.now();
    try {
      this.initialize();
      const targetUrl = this.buildCustomUrl(this.config.modelsEndpoint || this.config.chatEndpoint);
      await validateExternalUrl(targetUrl);

      if (this.config.modelsEndpoint) {
        const models = await this.listModels();
        return {
          ok: true,
          status: "connected",
          latencyMs: Date.now() - started,
          message: `Connected to ${this.config.name}. Endpoint reachable (${models.length} model(s) discovered).`,
          discoveredModelsCount: models.length,
        };
      }

      // Without a models endpoint, validate reachability with a lightweight OPTIONS/GET probe
      await safeProviderFetch(targetUrl, {
        method: "GET",
        headers: buildAuthHeaders(this.config),
        timeoutMs: Math.min(this.config.timeoutMs, 15_000),
        maxRetries: 0,
        providerName: this.config.name,
      });

      return {
        ok: true,
        status: "connected",
        latencyMs: Date.now() - started,
        message: `Connected to ${this.config.name}.`,
      };
    } catch (err) {
      const normalized = this.handleProviderError(err);
      return {
        ok: false,
        status: normalized.code === "NOT_CONFIGURED" ? "missing_key" : "error",
        latencyMs: Date.now() - started,
        message: normalized.message,
        errorCode: normalized.code,
      };
    }
  }

  async listModels(): Promise<DiscoveredModel[]> {
    if (this.delegate) return this.delegate.listModels();
    if (!this.config.modelsEndpoint) return [];
    this.initialize();
    const url = this.buildCustomUrl(this.config.modelsEndpoint);
    const response = await safeProviderFetch(url, {
      method: "GET",
      headers: buildAuthHeaders(this.config),
      timeoutMs: Math.min(this.config.timeoutMs, 20_000),
      maxRetries: 1,
      providerName: this.config.name,
    });
    const json = (await response.json()) as Record<string, unknown>;
    const rawList = Array.isArray(json.data)
      ? json.data
      : Array.isArray(json.models)
      ? json.models
      : Array.isArray(json)
      ? json
      : [];
    return rawList
      .map((item) => {
        if (typeof item === "string") return { modelId: item, displayName: item };
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          const id = (obj.id ?? obj.model ?? obj.name) as string | undefined;
          if (typeof id === "string" && id.length > 0) {
            return {
              modelId: id,
              displayName: typeof obj.display_name === "string" ? obj.display_name : id,
            };
          }
        }
        return null;
      })
      .filter((x): x is DiscoveredModel => x !== null);
  }

  normalizeRequest(request: NormalizedChatRequest): Record<string, unknown> {
    if (this.delegate) return this.delegate.normalizeRequest(request);
    const mapping = this.config.requestMapping ?? {};
    const body: Record<string, unknown> = mapping.bodyTemplate
      ? structuredClone(mapping.bodyTemplate)
      : {};

    const msgs = request.messages.map((m) => ({ role: m.role, content: m.content }));
    if (request.systemPrompt?.trim()) {
      if (mapping.systemPath) {
        setByPath(body, mapping.systemPath, request.systemPrompt.trim());
      } else {
        msgs.unshift({ role: "system", content: request.systemPrompt.trim() });
      }
    }

    setByPath(body, mapping.modelPath || "model", request.model);
    setByPath(body, mapping.messagesPath || "messages", msgs);
    setByPath(body, mapping.streamPath || "stream", request.stream && this.config.supportsStreaming);

    if (typeof request.temperature === "number" && body.temperature === undefined) {
      body.temperature = request.temperature;
    }
    if (typeof request.maxTokens === "number" && body.max_tokens === undefined) {
      body.max_tokens = request.maxTokens;
    }
    return body;
  }

  normalizeResponse(raw: unknown, requestedModel: string): NormalizedChatResponse {
    if (this.delegate) return this.delegate.normalizeResponse(raw, requestedModel);
    const mapping = this.config.requestMapping ?? {};
    const candidatePaths = [
      mapping.responsePath,
      "choices.0.message.content",
      "content.0.text",
      "output.text",
      "response",
      "text",
      "message.content",
      "result",
    ].filter((p): p is string => Boolean(p));

    let content = "";
    for (const p of candidatePaths) {
      const val = getByPath(raw, p);
      if (typeof val === "string") {
        content = val;
        break;
      }
    }

    if (!content && typeof raw === "string") {
      content = raw;
    }

    const modelVal = getByPath(raw, "model");
    return {
      content,
      model: typeof modelVal === "string" ? modelVal : requestedModel,
      usage: this.getUsage(raw),
      raw,
    };
  }

  async generateResponse(request: NormalizedChatRequest): Promise<NormalizedChatResponse> {
    if (this.delegate) return this.delegate.generateResponse(request);
    this.initialize();
    const url = this.buildCustomUrl(this.config.chatEndpoint);
    const payload = this.normalizeRequest({ ...request, stream: false });
    const response = await safeProviderFetch(url, {
      method: this.config.httpMethod,
      headers: buildAuthHeaders(this.config),
      body: JSON.stringify(payload),
      timeoutMs: this.config.timeoutMs,
      maxRetries: this.config.maxRetries,
      signal: request.signal,
      providerName: this.config.name,
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Plain-text response fallback
    }
    return this.normalizeResponse(parsed, request.model);
  }

  async streamResponse(
    request: NormalizedChatRequest,
    callbacks: ProviderStreamCallbacks
  ): Promise<NormalizedChatResponse> {
    if (this.delegate) return this.delegate.streamResponse(request, callbacks);
    if (!this.config.supportsStreaming) {
      const full = await this.generateResponse(request);
      if (full.content) callbacks.onDelta(full.content);
      return full;
    }

    this.initialize();
    const url = this.buildCustomUrl(this.config.chatEndpoint);
    const payload = this.normalizeRequest({ ...request, stream: true });
    const response = await safeProviderFetch(url, {
      method: this.config.httpMethod,
      headers: buildAuthHeaders(this.config),
      body: JSON.stringify(payload),
      timeoutMs: this.config.timeoutMs,
      maxRetries: this.config.maxRetries,
      signal: request.signal,
      providerName: this.config.name,
    });

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream") || !response.body) {
      const text = await response.text();
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // plain text
      }
      const normalized = this.normalizeResponse(parsed, request.model);
      if (normalized.content) callbacks.onDelta(normalized.content);
      return normalized;
    }

    const mapping = this.config.requestMapping ?? {};
    const doneSentinel = mapping.doneSentinel || "[DONE]";
    const deltaPaths = [
      mapping.streamContentPath,
      "choices.0.delta.content",
      "delta.text",
      "delta",
      "text",
      "content",
    ].filter((p): p is string => Boolean(p));

    let content = "";
    let usage: NormalizedUsage = { inputTokens: null, outputTokens: null, totalTokens: null, isEstimated: false };

    for await (const sse of parseSseStream(response.body)) {
      if (sse.data === doneSentinel) break;
      let chunk: unknown;
      try {
        chunk = JSON.parse(sse.data);
      } catch {
        continue;
      }
      for (const p of deltaPaths) {
        const val = getByPath(chunk, p);
        if (typeof val === "string" && val.length > 0) {
          content += val;
          callbacks.onDelta(val);
          break;
        }
      }
      const chunkUsage = this.getUsage(chunk);
      if (chunkUsage.inputTokens !== null || chunkUsage.outputTokens !== null) {
        usage = chunkUsage;
      }
    }

    return { content, model: request.model, usage };
  }

  handleProviderError(error: unknown): ProviderAdapterError {
    if (this.delegate) return this.delegate.handleProviderError(error);
    return normalizeThrownError(error, this.config.name);
  }

  getUsage(raw: unknown): NormalizedUsage {
    if (this.delegate) return this.delegate.getUsage(raw);
    const mapping = this.config.requestMapping ?? {};
    const inVal =
      getByPath(raw, mapping.inputTokensPath) ??
      getByPath(raw, "usage.prompt_tokens") ??
      getByPath(raw, "usage.input_tokens");
    const outVal =
      getByPath(raw, mapping.outputTokensPath) ??
      getByPath(raw, "usage.completion_tokens") ??
      getByPath(raw, "usage.output_tokens");
    const inputTokens = typeof inVal === "number" ? inVal : null;
    const outputTokens = typeof outVal === "number" ? outVal : null;
    const totalTokens =
      inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null;
    return { inputTokens, outputTokens, totalTokens, isEstimated: false };
  }
}
