import dns from "node:dns/promises";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_MODEL_NAME } from "@omnichat/shared";
import { createApp } from "../app.js";
import { closeDb, createDatabase, setDbForTesting } from "../db/index.js";

function makeOpenAiSse(text: string, inTok = 11, outTok = 7) {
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

describe("RBAC: Admin Access Control & Omni 1.0 Masking", () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    process.env.NODE_ENV = "test";
    setDbForTesting(createDatabase(":memory:"));
    app = createApp();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closeDb();
  });

  it("enforces admin-only routes, masks settings, routes normal users through admin provider, and exposes only Omni 1.0", async () => {
    // 1. First registered user is admin
    const admin = request.agent(app);
    const regAdmin = await admin
      .post("/api/auth/register")
      .send({ name: "Admin User", email: "admin@example.com", password: "Password123!" });
    expect(regAdmin.status).toBe(201);
    expect(regAdmin.body.user.role).toBe("admin");

    // 2. Second registered user is normal user (even if attempting to pass role: 'admin')
    const normal = request.agent(app);
    const regUser = await normal
      .post("/api/auth/register")
      .send({ name: "Normal User", email: "member@example.com", password: "Password123!", role: "admin" });
    expect(regUser.status).toBe(201);
    expect(regUser.body.user.role).toBe("user");

    // 3. Normal user gets 403 on all admin-only endpoints
    expect((await normal.get("/api/providers")).status).toBe(403);
    expect((await normal.post("/api/providers").send({ name: "Hack" })).status).toBe(403);
    expect((await normal.get("/api/models")).status).toBe(403);
    expect((await normal.get("/api/usage")).status).toBe(403);
    expect(
      (await normal.patch("/api/settings").send({ systemPrompt: "override" })).status
    ).toBe(403);
    expect(
      (await normal.patch("/api/settings").send({ enableFallback: true })).status
    ).toBe(403);
    expect(
      (await normal.patch("/api/settings").send({ maxContextTokens: 99999 })).status
    ).toBe(403);
    expect(
      (await normal.patch("/api/settings").send({ chatgptDefaultProviderId: "p1" })).status
    ).toBe(403);

    // 4. Normal user CAN update safe UI preferences and gets sanitized settings
    const safePatch = await normal
      .patch("/api/settings")
      .send({ interfaceMode: "claude", theme: "light" });
    expect(safePatch.status).toBe(200);
    expect(safePatch.body.settings.interfaceMode).toBe("claude");
    expect(safePatch.body.settings.systemPrompt).toBe("");
    expect(safePatch.body.settings.maxContextTokens).toBe(0);
    expect(safePatch.body.settings.enableFallback).toBe(false);

    // 5. Admin configures OpenAI provider + secret system prompt
    const adminProviders = await admin.get("/api/providers");
    expect(adminProviders.status).toBe(200);
    const openai = adminProviders.body.providers.find((p: { slug: string }) => p.slug === "openai");
    const anthropic = adminProviders.body.providers.find((p: { slug: string }) => p.slug === "anthropic");
    await admin.patch(`/api/providers/${openai.id}`).send({ apiKey: "sk-admin-real-key-1234" });
    await admin.patch("/api/settings").send({ systemPrompt: "Top secret admin instruction" });

    // Confirm normal user GET /api/settings does NOT leak admin's systemPrompt
    const userGetSettings = await normal.get("/api/settings");
    expect(userGetSettings.body.settings.systemPrompt).toBe("");

    // 6. Normal user chats in Claude mode trying to spoof Anthropic provider/model
    vi.spyOn(dns, "lookup").mockResolvedValue([{ address: "104.18.6.192", family: 4 }] as never);
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      expect(String(url)).toContain("openai.com"); // spoofed anthropic ignored!
      return makeOpenAiSse("Hello from admin backend!", 15, 9);
    });
    vi.stubGlobal("fetch", fetchMock);

    const streamRes = await normal.post("/api/chat/stream").send({
      content: "Hi there!",
      interfaceMode: "claude",
      providerId: anthropic.id, // spoof attempt
      model: "claude-sonnet-4-20250514", // spoof attempt
    });
    expect(streamRes.status).toBe(200);
    expect(streamRes.text).toContain("Hello from admin backend!");
    expect(streamRes.text).toContain(PUBLIC_MODEL_NAME);
    expect(streamRes.text).not.toContain("gpt-4o");
    expect(streamRes.text).not.toContain("OpenAI");
    expect(streamRes.text).not.toContain("openai");

    // Verify upstream received admin's systemPrompt
    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sentBody.messages[0].content).toContain("Top secret admin instruction");

    // 7. Conversation detail for normal user masks provider & model to Omni 1.0
    const userConvs = await normal.get("/api/conversations");
    const convId = userConvs.body.items[0].id;
    const convDetail = await normal.get(`/api/conversations/${convId}`);
    expect(convDetail.body.conversation.lastModel).toBe(PUBLIC_MODEL_NAME);
    const assistantMsg = convDetail.body.conversation.messages[1];
    expect(assistantMsg.providerName).toBe("OmniChat");
    expect(assistantMsg.model).toBe(PUBLIC_MODEL_NAME);
    expect(assistantMsg.usage).toBeNull();

    // 8. Admin usage analytics includes normal user's real backend usage
    const adminUsage = await admin.get("/api/usage?days=30");
    expect(adminUsage.status).toBe(200);
    expect(adminUsage.body.summary.totalRequests).toBe(1);
    expect(adminUsage.body.summary.totalInputTokens).toBe(15);
    expect(adminUsage.body.summary.totalOutputTokens).toBe(9);
    expect(adminUsage.body.summary.byProvider[0].providerSlug).toBe("openai");
  });
});
