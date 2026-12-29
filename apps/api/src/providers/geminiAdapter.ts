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

export class GeminiAdapter implements AIProviderAdapter {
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
    if (this.config.authType !== "none" && !this.config.apiKey) {
      errors.push(`${this.config.name} API key is not configured.`);
    }
    return { valid: errors.length === 0, errors };
  }

  private buildUrl(endpointPath: string, query?: Record<string, string>): string {
    const url = new URL(joinUrlSafely(this.config.baseUrl, endpointPath));
    if (this.config.authType === "query_param" && this.config.apiKey) {
      url.searchParams.set("key", this.config.apiKey);
    }
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        url.searchParams.set(k, v);
      }
    }
    return url.toString();
  }

  private headers(): Record<string, string> {
    const h = buildAuthHeaders(this.config);
    if (this.config.authType === "query_param") {
      // Key goes in query param instead of header
      delete h["x-goog-api-key"];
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
    const url = this.buildUrl(this.config.modelsEndpoint || "/models");
    const response = await safeProviderFetch(url, {
      method: "GET",
      headers: this.headers(),
      timeoutMs: Math.min(this.config.timeoutMs, 20_000),
      maxRetries: 1,
      providerName: this.config.name,
    });
    const json = (await response.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        inputTokenLimit?: number;
        outputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }>;
    };
    const list = Array.isArray(json.models) ? json.models : [];
    return list
      .filter((m) => typeof m.name === "string" && (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent")))
      .map((m) => {
        const modelId = (m.name as string).replace(/^models\//, "");
        return {
          modelId,
          displayName: m.displayName || modelId,
          description: m.description,
          contextWindow: m.inputTokenLimit,
          maxOutputTokens: m.outputTokenLimit,
          capabilities: {
            streaming: true,
            vision: true,
            documents: true,
            tools: true,
            reasoning: /2\.5|3\.|thinking/i.test(modelId),
          },
        };
      });
  }

  normalizeRequest(request: NormalizedChatRequest): Record<string, unknown> {
    const systemParts: string[] = [];
    if (request.systemPrompt?.trim()) systemParts.push(request.systemPrompt.trim());

    const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];
    for (const msg of request.messages) {
      if (msg.role === "system") {
        if (msg.content.trim()) systemParts.push(msg.content.trim());
        continue;
      }
      const role: "user" | "model" = msg.role === "assistant" ? "model" : "user";
      const parts: Array<Record<string, unknown>> = [];
      if (msg.content) parts.push({ text: msg.content });
      if (msg.images) {
        for (const img of msg.images) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64Data } });
        }
      }
      if (parts.length === 0) parts.push({ text: "" });
      const prev = contents[contents.length - 1];
      if (prev && prev.role === role) {
        prev.parts.push(...parts);
      } else {
        contents.push({ role, parts });
      }
    }

    const body: Record<string, unknown> = { contents };
    if (systemParts.length > 0) {
      body.systemInstruction = { parts: [{ text: systemParts.join("\n\n") }] };
    }
    const genCfg: Record<string, unknown> = {};
    if (typeof request.temperature === "number") genCfg.temperature = request.temperature;
    if (typeof request.maxTokens === "number") genCfg.maxOutputTokens = request.maxTokens;
    if (Object.keys(genCfg).length > 0) body.generationConfig = genCfg;
    return body;
  }

  normalizeResponse(raw: unknown, requestedModel: string): NormalizedChatResponse {
    const data = raw as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
      }>;
      modelVersion?: string;
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((p) => p.text ?? "").join("");
    return {
      content: text,
      model: data.modelVersion || requestedModel,
      finishReason: data.candidates?.[0]?.finishReason,
      usage: this.getUsage(raw),
      raw,
    };
  }

  async generateResponse(request: NormalizedChatRequest): Promise<NormalizedChatResponse> {
    this.initialize();
    const model = encodeURIComponent(request.model.replace(/^models\//, ""));
    const url = this.buildUrl(`/models/${model}:generateContent`);
    const payload = this.normalizeRequest({ ...request, stream: false });
    const response = await safeProviderFetch(url, {
      method: "POST",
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
    const model = encodeURIComponent(request.model.replace(/^models\//, ""));
    const url = this.buildUrl(`/models/${model}:streamGenerateContent`, { alt: "sse" });
    const payload = this.normalizeRequest({ ...request, stream: true });
    const response = await safeProviderFetch(url, {
      method: "POST",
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
    let usage: NormalizedUsage = { inputTokens: null, outputTokens: null, totalTokens: null, isEstimated: false };

    for await (const sse of parseSseStream(response.body)) {
      if (sse.data === "[DONE]") break;
      let chunk: unknown;
      try {
        chunk = JSON.parse(sse.data);
      } catch {
        continue;
      }
      const normalized = this.normalizeResponse(chunk, resolvedModel);
      if (normalized.model) resolvedModel = normalized.model;
      if (normalized.content) {
        content += normalized.content;
        callbacks.onDelta(normalized.content);
      }
      if (normalized.finishReason) finishReason = normalized.finishReason;
      if (normalized.usage.inputTokens !== null || normalized.usage.outputTokens !== null) {
        usage = normalized.usage;
      }
    }

    return { content, model: resolvedModel, finishReason, usage };
  }

  handleProviderError(error: unknown): ProviderAdapterError {
    return normalizeThrownError(error, this.config.name);
  }

  getUsage(raw: unknown): NormalizedUsage {
    const meta = (raw as {
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
    })?.usageMetadata;
    if (!meta) return { inputTokens: null, outputTokens: null, totalTokens: null, isEstimated: false };
    const input = typeof meta.promptTokenCount === "number" ? meta.promptTokenCount : null;
    const output = typeof meta.candidatesTokenCount === "number" ? meta.candidatesTokenCount : null;
    const total =
      typeof meta.totalTokenCount === "number"
        ? meta.totalTokenCount
        : input !== null && output !== null
        ? input + output
        : null;
    return { inputTokens: input, outputTokens: output, totalTokens: total, isEstimated: false };
  }
}
