import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicAdapter } from "../providers/anthropicAdapter.js";
import { CustomProviderAdapter } from "../providers/customAdapter.js";
import { GeminiAdapter } from "../providers/geminiAdapter.js";
import { GrokAdapter } from "../providers/grokAdapter.js";
import { OpenAIAdapter } from "../providers/openaiAdapter.js";
import type { ProviderRuntimeConfig } from "../providers/types.js";

function makeCfg(overrides: Partial<ProviderRuntimeConfig> = {}): ProviderRuntimeConfig {
  return {
    id: "p1",
    slug: "test",
    name: "Test Provider",
    type: "openai",
    format: "openai",
    baseUrl: "https://8.8.8.8/v1", // public literal IP skips DNS in unit tests
    chatEndpoint: "/chat/completions",
    modelsEndpoint: "/models",
    authType: "bearer",
    authHeaderName: "Authorization",
    httpMethod: "POST",
    apiKey: "test-key-123456",
    customHeaders: {},
    requestMapping: null,
    supportsStreaming: true,
    timeoutMs: 5000,
    maxRetries: 0,
    isEnabled: true,
    ...overrides,
  };
}

function makeSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Provider Adapters (Controlled Mock Fetch)", () => {
  it("OpenAIAdapter streams deltas and captures actual token usage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeSseResponse([
          'data: {"model":"gpt-4o","choices":[{"delta":{"content":"Hello "}}]}\n\n',
          'data: {"model":"gpt-4o","choices":[{"delta":{"content":"world!"},"finish_reason":"stop"}]}\n\n',
          'data: {"model":"gpt-4o","choices":[],"usage":{"prompt_tokens":12,"completion_tokens":5,"total_tokens":17}}\n\n',
          "data: [DONE]\n\n",
        ])
      )
    );

    const adapter = new OpenAIAdapter(makeCfg());
    const deltas: string[] = [];
    const res = await adapter.streamResponse(
      { model: "gpt-4o", messages: [{ role: "user", content: "Hi" }], stream: true },
      { onDelta: (d) => deltas.push(d) }
    );

    expect(deltas.join("")).toBe("Hello world!");
    expect(res.content).toBe("Hello world!");
    expect(res.usage).toEqual({ inputTokens: 12, outputTokens: 5, totalTokens: 17, isEstimated: false });
  });

  it("OpenAIAdapter fails explicitly with NOT_CONFIGURED when API key is missing", async () => {
    const adapter = new OpenAIAdapter(makeCfg({ apiKey: null }));
    await expect(
      adapter.generateResponse({ model: "gpt-4o", messages: [{ role: "user", content: "Hi" }], stream: false })
    ).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });

  it("AnthropicAdapter extracts system prompt, merges consecutive roles, and streams SSE", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeSseResponse([
          'data: {"type":"message_start","message":{"model":"claude-sonnet-4","usage":{"input_tokens":10}}}\n\n',
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Microservices "}}\n\n',
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"explained."}}\n\n',
          'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":6}}\n\n',
        ])
      )
    );

    const adapter = new AnthropicAdapter(
      makeCfg({ type: "anthropic", format: "anthropic", chatEndpoint: "/messages", authType: "x_api_key", authHeaderName: "x-api-key" })
    );

    const reqBody = adapter.normalizeRequest({
      model: "claude-sonnet-4",
      systemPrompt: "Be concise.",
      messages: [
        { role: "user", content: "First" },
        { role: "user", content: "Second" },
        { role: "assistant", content: "Reply" },
      ],
      stream: true,
    });
    expect(reqBody.system).toBe("Be concise.");
    expect((reqBody.messages as unknown[]).length).toBe(2); // consecutive user msgs merged

    const deltas: string[] = [];
    const res = await adapter.streamResponse(
      { model: "claude-sonnet-4", messages: [{ role: "user", content: "Hi" }], stream: true },
      { onDelta: (d) => deltas.push(d) }
    );
    expect(res.content).toBe("Microservices explained.");
    expect(res.usage).toEqual({ inputTokens: 10, outputTokens: 6, totalTokens: 16, isEstimated: false });
  });

  it("GeminiAdapter maps assistant role to model and extracts usageMetadata", async () => {
    const adapter = new GeminiAdapter(
      makeCfg({ type: "gemini", format: "gemini", authType: "query_param" })
    );
    const body = adapter.normalizeRequest({
      model: "gemini-2.5-flash",
      systemPrompt: "Helpful AI",
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
        { role: "user", content: "Continue" },
      ],
      stream: false,
    });
    expect((body.contents as Array<{ role: string }>).map((c) => c.role)).toEqual(["user", "model", "user"]);
    expect(body.systemInstruction).toBeDefined();

    const parsed = adapter.normalizeResponse(
      {
        candidates: [{ content: { parts: [{ text: "Sure!" }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3, totalTokenCount: 12 },
      },
      "gemini-2.5-flash"
    );
    expect(parsed.content).toBe("Sure!");
    expect(parsed.usage.totalTokens).toBe(12);
  });

  it("GrokAdapter preserves reasoning_effort on grok-3-mini", () => {
    const adapter = new GrokAdapter(makeCfg({ type: "grok", format: "openai" }));
    const body = adapter.normalizeRequest({
      model: "grok-3-mini",
      messages: [{ role: "user", content: "Solve x+2=5" }],
      stream: false,
      thinkingMode: true,
    });
    expect(body.reasoning_effort).toBe("high");
  });

  it("CustomProviderAdapter maps non-standard REST request & response paths", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: { reply: "Mapped custom answer" },
          meta: { in: 14, out: 8 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new CustomProviderAdapter(
      makeCfg({
        type: "custom",
        format: "custom",
        chatEndpoint: "/generate",
        supportsStreaming: false,
        requestMapping: {
          messagesPath: "payload.history",
          modelPath: "payload.modelName",
          responsePath: "data.reply",
          inputTokensPath: "meta.in",
          outputTokensPath: "meta.out",
          bodyTemplate: { version: 2 },
        },
      })
    );

    const res = await adapter.generateResponse({
      model: "my-custom-llm",
      messages: [{ role: "user", content: "Hello custom" }],
      stream: false,
    });

    expect(res.content).toBe("Mapped custom answer");
    expect(res.usage).toEqual({ inputTokens: 14, outputTokens: 8, totalTokens: 22, isEstimated: false });
    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sentBody.version).toBe(2);
    expect(sentBody.payload.modelName).toBe("my-custom-llm");
    expect(sentBody.payload.history[0].content).toBe("Hello custom");
  });
});
