import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { createRateLimiter } from "../security/rateLimit.js";
import { executeUnifiedChat, stopGeneration } from "../services/chatGateway.js";

const router = Router();
const chatLimiter = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: "chat" });

router.use(requireAuth);

const chatSchema = z.object({
  conversationId: z.string().nullable().optional(),
  content: z.string().max(120_000).default(""),
  interfaceMode: z.enum(["chatgpt", "claude"]).default("chatgpt"),
  providerId: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  attachmentIds: z.array(z.string()).max(10).optional(),
  thinkingMode: z.boolean().optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(1).max(200_000).optional(),
  idempotencyKey: z.string().max(120).optional(),
  editMessageId: z.string().optional(),
  regenerateFromMessageId: z.string().optional(),
});

router.post("/stream", chatLimiter, async (req, res, next) => {
  let body: z.infer<typeof chatSchema>;
  try {
    body = chatSchema.parse(req.body);
    if (!body.regenerateFromMessageId && !body.content.trim() && (!body.attachmentIds || body.attachmentIds.length === 0)) {
      res.status(400).json({
        error: { code: "EMPTY_MESSAGE", message: "Message content or an attachment is required." },
      });
      return;
    }
  } catch (err) {
    next(err);
    return;
  }

  // Configure SSE headers
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const clientAbort = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      clientAbort.abort();
    }
  });

  const emit = (event: unknown) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    }
  };

  try {
    await executeUnifiedChat({
      userId: req.user!.id,
      userRole: req.user!.role,
      ...body,
      clientSignal: clientAbort.signal,
      emit,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process chat request.";
    const code = (err as { code?: string })?.code ?? "CHAT_ERROR";
    emit({ type: "error", code, message, retryable: false });
  } finally {
    if (!res.writableEnded) {
      res.write("data: [DONE]\n\n");
      res.end();
    }
  }
});

router.post("/stop", (req, res, next) => {
  try {
    const schema = z.object({ assistantMessageId: z.string().min(1) });
    const { assistantMessageId } = schema.parse(req.body);
    const stopped = stopGeneration(req.user!.id, assistantMessageId);
    res.json({ ok: true, stopped });
  } catch (err) {
    next(err);
  }
});

export default router;
