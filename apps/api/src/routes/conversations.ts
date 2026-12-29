import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import {
  createConversation,
  deleteConversation,
  getConversationDetail,
  listConversations,
  searchMessagesInConversation,
  toggleConversationShare,
  updateConversation,
  updateMessageFeedback,
} from "../services/conversationService.js";

const router = Router();
router.use(requireAuth);

router.get("/", (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const archived = req.query.archived === "true";
  const limit = req.query.limit ? Number(req.query.limit) : 100;
  const offset = req.query.offset ? Number(req.query.offset) : 0;
  const result = listConversations(req.user!.id, { search, archived, limit, offset });
  res.json(result);
});

router.post("/", (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().max(140).optional(),
      interfaceMode: z.enum(["chatgpt", "claude"]).optional(),
      providerId: z.string().nullable().optional(),
      model: z.string().nullable().optional(),
    });
    const body = schema.parse(req.body ?? {});
    const conversation = createConversation(req.user!.id, body);
    res.status(201).json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", (req, res, next) => {
  try {
    const conversation = getConversationDetail(req.user!.id, req.params.id);
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/search", (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const messages = searchMessagesInConversation(req.user!.id, req.params.id, q);
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().min(1).max(140).optional(),
      isPinned: z.boolean().optional(),
      isArchived: z.boolean().optional(),
      lastInterfaceMode: z.enum(["chatgpt", "claude"]).optional(),
      lastProviderId: z.string().nullable().optional(),
      lastModel: z.string().nullable().optional(),
    });
    const patch = schema.parse(req.body);
    const conversation = updateConversation(req.user!.id, req.params.id, patch);
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", (req, res, next) => {
  try {
    deleteConversation(req.user!.id, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/share", (req, res, next) => {
  try {
    const schema = z.object({ enabled: z.boolean() });
    const { enabled } = schema.parse(req.body);
    const conversation = toggleConversationShare(req.user!.id, req.params.id, enabled);
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.patch("/messages/:messageId/feedback", (req, res, next) => {
  try {
    const schema = z.object({ feedback: z.enum(["up", "down"]).nullable() });
    const { feedback } = schema.parse(req.body);
    const message = updateMessageFeedback(req.user!.id, req.params.messageId, feedback);
    res.json({ message });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/export", (req, res, next) => {
  try {
    const format = req.query.format === "md" ? "md" : "json";
    const conv = getConversationDetail(req.user!.id, req.params.id);
    if (format === "md") {
      const lines = [`# ${conv.title}`, "", `Exported from OmniChat AI on ${new Date().toISOString()}`, ""];
      for (const m of conv.messages) {
        const who = m.role === "user" ? "User" : `Assistant (${m.providerName ?? "AI"} · ${m.model ?? ""})`;
        lines.push(`## ${who}`, "", m.content, "");
      }
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="omnichat-${conv.id.slice(0, 8)}.md"`);
      res.send(lines.join("\n"));
      return;
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="omnichat-${conv.id.slice(0, 8)}.json"`);
    res.send(JSON.stringify(conv, null, 2));
  } catch (err) {
    next(err);
  }
});

export default router;
