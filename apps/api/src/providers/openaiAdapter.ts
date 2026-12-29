import type { ProviderTestResult } from "@omnichat/shared";
import { joinUrlSafely } from "../security/ssrf.js";
import {
  buildAuthHeaders,
  normalizeThrownError,
  parseSseStream,
  safeProviderFetch,
} from "./http.js";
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

export class OpenAIAdapter implements AIProviderAdapter {
  constructor(public readonly config: ProviderRuntimeConfig) {}

  initialize(): void {
    const check = this.validateConfig();
    if (!check.valid) {
      throw new ProviderAdapterError("NOT_CONFIGURED", check.errors.join(" "));
    }
  }

  validateConfig(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!this.config.baseUrl) errors.push("Base URL is required.");
    if (!this.config.chatEndpoint) errors.push("Chat endpoint is required.");
    if (this.config.authType !== "none" && !this.config.apiKey) {
      errors.push(`${this.config.name} API key is not configured.`);
    }
    return { valid: errors.length === 0, errors };
  }

  async testConnection(): Promise<ProviderTestResult> {
    const started = Date.now();
    try {
      this.initialize();
      const models = await this.listModels();
      return {
        ok: true,
        status: "connected",
        latencyMs: Date.now() - started,
        message: `Connected to ${this.config.name}. Discovered ${models.length} model(s).`,
        discoveredModelsCount: models.length,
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
    this.initialize();
    const url = joinUrlSafely(this.config.baseUrl, this.config.modelsEndpoint || "/models");
    const response = await safeProviderFetch(url, {
      method: "GET",
      headers: buildAuthHeaders(this.config),
      timeoutMs: Math.min(this.config.timeoutMs, 20_000),
      maxRetries: 1,
      providerName: this.config.name,
    });
    const json = (await response.json()) as {
      data?: Array<{ id?: string; owned_by?: string }>;
    };
    const list = Array.isArray(json.data) ? json.data : [];
    return list
      .filter((item): item is { id: string; owned_by?: string } => typeof item.id === "string" && item.id.length > 0)
      .map((item) => ({
        modelId: item.id,
        displayName: item.id,
        description: item.owned_by ? `Owner: ${item.owned_by}` : undefined,
        capabilities: {
          streaming: this.config.supportsStreaming,
          vision: /gpt-4o|gpt-4\.1|vision|4-turbo/i.test(item.id),
          documents: true,
          tools: true,
          reasoning: /^(o1|o3|o4|grok-3)/i.test(item.id),
        },
      }));
  }

  normalizeRequest(request: NormalizedChatRequest): Record<string, unknown> {
    const messages: Array<Record<string, unknown>> = [];
    if (request.systemPrompt?.trim()) {
      messages.push({ role: "system", content: request.systemPrompt.trim() });
    }
    for (const msg of request.messages) {
      if (msg.images && msg.images.length > 0) {
        const parts: Array<Record<string, unknown>> = [];
        if (msg.content) parts.push({ type: "text", text: msg.content });
        for (const img of msg.images) {
          parts.push({
            type: "image_url",
            image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
          });
        }
        messages.push({ role: msg.role, content: parts });
      } else {
        messages.push({ role: msg.role, content: msg.content });
      }
    }

    const body: Record<string, unknown> = {
      model: request.model,
      messages,
      stream: request.stream,
    };

    const isReasoningModel = /^(o1|o3|o4)/i.test(request.model);
    if (request.stream) {
      body.stream_options = { include_usage: true };
    }
    if (typeof request.temperature === "number" && !isReasoningModel) {
      body.temperature = request.temperature;
    }
    if (typeof request.maxTokens === "number") {
      if (isReasoningModel) {
        body.max_completion_tokens = request.maxTokens;
      } else {
        body.max_tokens = request.maxTokens;
      }
    }
    if (request.thinkingMode && isReasoningModel) {
      body.reasoning_effort = "medium";
    }
    return body;
  }

  normalizeResponse(raw: unknown, requestedModel: string): NormalizedChatResponse {
    const data = raw as {
      model?: string;
      choices?: Array<{
        message?: { content?: string | null };
        finish_reason?: string | null;
      }>;
    };
    const content = data?.choices?.[0]?.message?.content ?? "";
    return {
      content: typeof content === "string" ? content : "",
      model: typeof data?.model === "string" ? data.model : requestedModel,
      finishReason: data?.choices?.[0]?.finish_reason ?? undefined,
      usage: this.getUsage(raw),
      raw,
    };
  }

  async generateResponse(request: NormalizedChatRequest): Promise<NormalizedChatResponse> {
    this.initialize();
    const url = joinUrlSafely(this.config.baseUrl, this.config.chatEndpoint);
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
    const json = await response.json();
    return this.normalizeResponse(json, request.model);
  }

  async streamResponse(
    request: NormalizedChatRequest,
    callbacks: ProviderStreamCallbacks
  ): Promise<NormalizedChatResponse> {
    this.initialize();
    const url = joinUrlSafely(this.config.baseUrl, this.config.chatEndpoint);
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

    if (!response.body) {
      throw new ProviderAdapterError("PROVIDER_ERROR", `${this.config.name} returned an empty response stream.`);
    }

    let content = "";
    let resolvedModel = request.model;
    let finishReason: string | undefined;
    let usage: NormalizedUsage = { inputTokens: null, outputTokens: null, totalTokens: null, isEstimated: false };

    for await (const sse of parseSseStream(response.body)) {
      if (sse.data === "[DONE]") break;
      let chunk: {
        model?: string;
        choices?: Array<{
          delta?: { content?: string | null };
          finish_reason?: string | null;
        }>;
        usage?: unknown;
        error?: { message?: string };
      };
      try {
        chunk = JSON.parse(sse.data);
      } catch {
        continue;
      }
      if (chunk.error?.message) {
        throw new ProviderAdapterError("PROVIDER_ERROR", `${this.config.name}: ${chunk.error.message}`);
      }
      if (typeof chunk.model === "string") resolvedModel = chunk.model;
      const delta = chunk.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta.length > 0) {
        content += delta;
        callbacks.onDelta(delta);
      }
      if (chunk.choices?.[0]?.finish_reason) {
        finishReason = chunk.choices[0].finish_reason;
      }
      if (chunk.usage) {
        usage = this.getUsage(chunk);
      }
    }

    return { content, model: resolvedModel, finishReason, usage };
  }

  handleProviderError(error: unknown): ProviderAdapterError {
    return normalizeThrownError(error, this.config.name);
  }

  getUsage(raw: unknown): NormalizedUsage {
    const usage = (raw as { usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } })?.usage;
    if (!usage) {
      return { inputTokens: null, outputTokens: null, totalTokens: null, isEstimated: false };
    }
    const input = typeof usage.prompt_tokens === "number" ? usage.prompt_tokens : null;
    const output = typeof usage.completion_tokens === "number" ? usage.completion_tokens : null;
    const total =
      typeof usage.total_tokens === "number"
        ? usage.total_tokens
        : input !== null && output !== null
        ? input + output
        : null;
    return { inputTokens: input, outputTokens: output, totalTokens: total, isEstimated: false };
  }
}
