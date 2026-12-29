import dns from "node:dns/promises";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { closeDb, createDatabase, setDbForTesting } from "../db/index.js";

function makeSseStream(text: string, inTok = 15, outTok = 8) {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(enc.encode(`data: {"model":"gpt-4o","choices":[{"delta":{"content":${JSON.stringify(text)}}}]}\n\n`));
        ctrl.enqueue(
          enc.encode(
            `data: {"model":"gpt-4o","choices":[],"usage":{"prompt_tokens":${inTok},"completion_tokens":${outTok},"total_tokens":${inTok + outTok}}}\n\n`
          )
        );
        ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
        ctrl.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } }
  );
}

describe("API Integration: Auth, Isolation, Shared History, Provider Switching, Usage", () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    process.env.NODE_ENV = "test";
    const db = createDatabase(":memory:");
    setDbForTesting(db);
    app = createApp();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closeDb();
  });

  it("enforces auth, isolates users, never leaks API keys, and supports full shared history switching across providers", async () => {
    // 1. Unauthenticated access rejected
    const unauth = await request(app).get("/api/conversations");
    expect(unauth.status).toBe(401);

    // 2. Register User A
    const agentA = request.agent(app);
    const regA = await agentA
      .post("/api/auth/register")
      .send({ name: "Alice", email: "alice@example.com", password: "Password123!" });
    expect(regA.status).toBe(201);
    expect(regA.body.user.email).toBe("alice@example.com");

    // 3. Register User B
    const agentB = request.agent(app);
    const regB = await agentB
      .post("/api/auth/register")
      .send({ name: "Bob", email: "bob@example.com", password: "Password123!" });
    expect(regB.status).toBe(201);

    // 4. List User A providers (seeded with OpenAI, Anthropic, Gemini, Grok)
    const provsA = await agentA.get("/api/providers");
    expect(provsA.status).toBe(200);
    const openai = provsA.body.providers.find((p: { slug: string }) => p.slug === "openai");
    const anthropic = provsA.body.providers.find((p: { slug: string }) => p.slug === "anthropic");
    expect(openai).toBeDefined();
    expect(anthropic).toBeDefined();

    // 5. Save encrypted API keys (never echoed back!)
    const updOpenAI = await agentA
      .patch(`/api/providers/${openai.id}`)
      .send({ apiKey: "sk-openai-secret-9999" });
    expect(updOpenAI.status).toBe(200);
    expect(updOpenAI.body.provider.hasApiKey).toBe(true);
    expect(updOpenAI.body.provider.apiKeyHint).toContain("9999");
    expect(JSON.stringify(updOpenAI.body)).not.toContain("sk-openai-secret-9999");

    await agentA.patch(`/api/providers/${anthropic.id}`).send({ apiKey: "sk-ant-secret-8888" });

    // 6. Send first message in ChatGPT mode using OpenAI (mock DNS lookup for offline sandbox + mock upstream fetch)
    vi.spyOn(dns, "lookup").mockResolvedValue([{ address: "104.18.6.192", family: 4 }] as never);
    const enc = new TextEncoder();
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes("openai.com")) {
        return makeSseStream("Microservices split an app into independent services.", 20, 10);
      }
      if (String(url).includes("anthropic.com")) {
        return new Response(
          new ReadableStream({
            start(ctrl) {
              ctrl.enqueue(enc.encode('data: {"type":"message_start","message":{"model":"claude-sonnet-4-20250514","usage":{"input_tokens":45}}}\n\n'));
              ctrl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Building on the microservices explanation, API gateways handle routing."}}\n\n'));
              ctrl.enqueue(enc.encode('data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":14}}\n\n'));
              ctrl.close();
            },
          }),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const chat1 = await agentA
      .post("/api/chat/stream")
      .send({
        content: "Explain microservices architecture.",
        interfaceMode: "chatgpt",
        providerId: openai.id,
        model: "gpt-4o",
      });
    expect(chat1.status).toBe(200);
    expect(chat1.text).toContain("Microservices split an app into independent services.");

    const convListA = await agentA.get("/api/conversations");
    expect(convListA.body.items).toHaveLength(1);
    const convId = convListA.body.items[0].id;

    // 7. User B cannot view or delete User A's conversation
    const bView = await agentB.get(`/api/conversations/${convId}`);
    expect(bView.status).toBe(404);
    const bDel = await agentB.delete(`/api/conversations/${convId}`);
    expect(bDel.status).toBe(404);

    // 8. Switch to Claude mode AND Anthropic provider in the SAME conversation!
    const chat2 = await agentA
      .post("/api/chat/stream")
      .send({
        conversationId: convId,
        content: "How does an API gateway fit in?",
        interfaceMode: "claude",
        providerId: anthropic.id,
        model: "claude-sonnet-4-20250514",
      });
    expect(chat2.status).toBe(200);
    expect(chat2.text).toContain("API gateways handle routing.");

    // Verify Anthropic actually received the previous OpenAI conversation context!
    const anthropicCallBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(anthropicCallBody.messages).toHaveLength(3); // user, OpenAI assistant, user follow-up
    expect(anthropicCallBody.messages[1].content[0].text).toContain("Microservices split an app");

    // 9. Verify unified conversation keeps both messages with distinct provider metadata
    const detail = await agentA.get(`/api/conversations/${convId}`);
    expect(detail.body.conversation.messages).toHaveLength(4);
    expect(detail.body.conversation.messages[1].providerSlug).toBe("openai");
    expect(detail.body.conversation.messages[3].providerSlug).toBe("anthropic");

    // 10. Verify usage analytics accurately tracked both providers
    const usage = await agentA.get("/api/usage?days=30");
    expect(usage.body.summary.totalRequests).toBe(2);
    expect(usage.body.summary.totalInputTokens).toBe(65);
    expect(usage.body.summary.totalOutputTokens).toBe(24);
    expect(usage.body.summary.byProvider).toHaveLength(2);

    // 11. Verify SSRF protection blocks creating a custom provider pointing to cloud metadata
    const ssrfRes = await agentA.post("/api/providers").send({
      name: "Evil Metadata",
      type: "custom",
      format: "openai",
      baseUrl: "http://169.254.169.254/latest/meta-data",
      chatEndpoint: "/chat/completions",
      authType: "none",
    });
    expect(ssrfRes.status).toBe(400);
    expect(ssrfRes.body.error.code).toBe("SSRF_BLOCKED");

    // 12. Share link & revoke
    const shareOn = await agentA.post(`/api/conversations/${convId}/share`).send({ enabled: true });
    const shareToken = shareOn.body.conversation.shareToken;
    expect(shareToken).toBeTruthy();

    const publicRead = await request(app).get(`/api/share/${shareToken}`);
    expect(publicRead.status).toBe(200);
    expect(publicRead.body.conversation.messages).toHaveLength(4);
    expect(publicRead.body.conversation.userId).toBeUndefined();

    await agentA.post(`/api/conversations/${convId}/share`).send({ enabled: false });
    const revokedRead = await request(app).get(`/api/share/${shareToken}`);
    expect(revokedRead.status).toBe(404);
  });
});
