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

const ANTHROPIC_VERSION = "2023-06-01";

export class AnthropicAdapter implements AIProviderAdapter {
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

  private headers(): Record<string, string> {
    const h = buildAuthHeaders(this.config);
    if (!h["anthropic-version"]) {
      h["anthropic-version"] = ANTHROPIC_VERSION;
    }
    return h;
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
      headers: this.headers(),
      timeoutMs: Math.min(this.config.timeoutMs, 20_000),
      maxRetries: 1,
      providerName: this.config.name,
    });
    const json = (await response.json()) as {
      data?: Array<{ id?: string; display_name?: string }>;
    };
    const list = Array.isArray(json.data) ? json.data : [];
    return list
      .filter((m): m is { id: string; display_name?: string } => typeof m.id === "string" && m.id.length > 0)
      .map((m) => ({
        modelId: m.id,
        displayName: m.display_name || m.id,
        capabilities: {
          streaming: this.config.supportsStreaming,
          vision: true,
          documents: true,
          tools: true,
          reasoning: /3-7|sonnet-4|opus-4/i.test(m.id),
        },
      }));
  }

  normalizeRequest(request: NormalizedChatRequest): Record<string, unknown> {
    const systemParts: string[] = [];
    if (request.systemPrompt?.trim()) systemParts.push(request.systemPrompt.trim());

    // Anthropic Messages API requires alternating user/assistant messages and separate system field
    const normalizedMsgs: Array<{ role: "user" | "assistant"; content: Array<Record<string, unknown>> }> = [];

    for (const msg of request.messages) {
      if (msg.role === "system") {
        if (msg.content.trim()) systemParts.push(msg.content.trim());
        continue;
      }
      const role: "user" | "assistant" = msg.role === "assistant" ? "assistant" : "user";
      const contentBlocks: Array<Record<string, unknown>> = [];
      if (msg.images && msg.images.length > 0) {
        for (const img of msg.images) {
          contentBlocks.push({
            type: "image",
            source: { type: "base64", media_type: img.mimeType, data: img.base64Data },
          });
        }
      }
      if (msg.content.length > 0 || contentBlocks.length === 0) {
        contentBlocks.push({ type: "text", text: msg.content });
      }

      const prev = normalizedMsgs[normalizedMsgs.length - 1];
      if (prev && prev.role === role) {
        prev.content.push(...contentBlocks);
      } else {
        normalizedMsgs.push({ role, content: contentBlocks });
      }
    }

    if (normalizedMsgs.length === 0 || normalizedMsgs[0].role !== "user") {
      normalizedMsgs.unshift({ role: "user", content: [{ type: "text", text: "Hello" }] });
    }

    const body: Record<string, unknown> = {
      model: request.model,
      max_tokens: request.maxTokens ?? 4096,
      messages: normalizedMsgs,
      stream: request.stream,
    };

    if (systemParts.length > 0) {
      body.system = systemParts.join("\n\n");
    }
    if (typeof request.temperature === "number" && !request.thinkingMode) {
      body.temperature = request.temperature;
    }
    return body;
  }

  normalizeResponse(raw: unknown, requestedModel: string): NormalizedChatResponse {
    const data = raw as {
      model?: string;
      content?: Array<{ type?: string; text?: string }>;
      stop_reason?: string | null;
    };
    const text = Array.isArray(data.content)
      ? data.content
          .filter((b) => b.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("")
      : "";
    return {
      content: text,
      model: typeof data.model === "string" ? data.model : requestedModel,
      finishReason: data.stop_reason ?? undefined,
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
      headers: this.headers(),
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
      headers: this.headers(),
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
    let inputTokens: number | null = null;
    let outputTokens: number | null = null;

    for await (const sse of parseSseStream(response.body)) {
      if (sse.data === "[DONE]") break;
      let ev: {
        type?: string;
        message?: { model?: string; usage?: { input_tokens?: number; output_tokens?: number } };
        delta?: { type?: string; text?: string; stop_reason?: string };
        usage?: { input_tokens?: number; output_tokens?: number };
        error?: { message?: string };
      };
      try {
        ev = JSON.parse(sse.data);
      } catch {
        continue;
      }
      if (ev.type === "error" || ev.error?.message) {
        throw new ProviderAdapterError("PROVIDER_ERROR", `${this.config.name}: ${ev.error?.message ?? "Stream error"}`);
      }
      if (ev.type === "message_start" && ev.message) {
        if (typeof ev.message.model === "string") resolvedModel = ev.message.model;
        if (typeof ev.message.usage?.input_tokens === "number") {
          inputTokens = ev.message.usage.input_tokens;
        }
      }
      if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) {
        content += ev.delta.text;
        callbacks.onDelta(ev.delta.text);
      }
      if (ev.type === "message_delta") {
        if (ev.delta?.stop_reason) finishReason = ev.delta.stop_reason;
        if (typeof ev.usage?.output_tokens === "number") {
          outputTokens = ev.usage.output_tokens;
        }
      }
    }

    const total = inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null;
    return {
      content,
      model: resolvedModel,
      finishReason,
      usage: { inputTokens, outputTokens, totalTokens: total, isEstimated: false },
    };
  }

  handleProviderError(error: unknown): ProviderAdapterError {
    return normalizeThrownError(error, this.config.name);
  }

  getUsage(raw: unknown): NormalizedUsage {
    const u = (raw as { usage?: { input_tokens?: number; output_tokens?: number } })?.usage;
    if (!u) return { inputTokens: null, outputTokens: null, totalTokens: null, isEstimated: false };
    const input = typeof u.input_tokens === "number" ? u.input_tokens : null;
    const output = typeof u.output_tokens === "number" ? u.output_tokens : null;
    const total = input !== null && output !== null ? input + output : null;
    return { inputTokens: input, outputTokens: output, totalTokens: total, isEstimated: false };
  }
}
