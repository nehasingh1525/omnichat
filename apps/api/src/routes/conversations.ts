import { Router } from "express";
import { z } from "zod";
import { PUBLIC_MODEL_NAME } from "@omnichat/shared";
import { requireAuth } from "../middleware/auth.js";
import {
  createConversation,
  deleteConversation,
  getConversationDetail,
  listConversations,
  maskConversationDetailForPublic,
  maskConversationForPublic,
  maskMessageForPublic,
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
  const isAdmin = req.user!.role === "admin";
  res.json({
    items: isAdmin ? result.items : result.items.map(maskConversationForPublic),
    total: result.total,
  });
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
    const isAdmin = req.user!.role === "admin";
    const conversation = createConversation(req.user!.id, {
      ...body,
      providerId: isAdmin ? body.providerId : null,
      model: isAdmin ? body.model : null,
    });
    res.status(201).json({ conversation: isAdmin ? conversation : maskConversationForPublic(conversation) });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", (req, res, next) => {
  try {
    const conversation = getConversationDetail(req.user!.id, req.params.id);
    const isAdmin = req.user!.role === "admin";
    res.json({ conversation: isAdmin ? conversation : maskConversationDetailForPublic(conversation) });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/search", (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const messages = searchMessagesInConversation(req.user!.id, req.params.id, q);
    const isAdmin = req.user!.role === "admin";
    res.json({ messages: isAdmin ? messages : messages.map(maskMessageForPublic) });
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
    const isAdmin = req.user!.role === "admin";
    const conversation = updateConversation(
      req.user!.id,
      req.params.id,
      isAdmin ? patch : { title: patch.title, isPinned: patch.isPinned, isArchived: patch.isArchived, lastInterfaceMode: patch.lastInterfaceMode }
    );
    res.json({ conversation: isAdmin ? conversation : maskConversationForPublic(conversation) });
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
    const isAdmin = req.user!.role === "admin";
    res.json({ conversation: isAdmin ? conversation : maskConversationForPublic(conversation) });
  } catch (err) {
    next(err);
  }
});

router.patch("/messages/:messageId/feedback", (req, res, next) => {
  try {
    const schema = z.object({ feedback: z.enum(["up", "down"]).nullable() });
    const { feedback } = schema.parse(req.body);
    const message = updateMessageFeedback(req.user!.id, req.params.messageId, feedback);
    const isAdmin = req.user!.role === "admin";
    res.json({ message: isAdmin ? message : maskMessageForPublic(message) });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/export", (req, res, next) => {
  try {
    const format = req.query.format === "md" ? "md" : "json";
    const isAdmin = req.user!.role === "admin";
    const rawConv = getConversationDetail(req.user!.id, req.params.id);
    const conv = isAdmin ? rawConv : maskConversationDetailForPublic(rawConv);
    if (format === "md") {
      const lines = [`# ${conv.title}`, "", `Exported from OmniChat AI on ${new Date().toISOString()}`, ""];
      for (const m of conv.messages) {
        const who = m.role === "user" ? "User" : isAdmin ? `Assistant (${m.providerName ?? "AI"} · ${m.model ?? ""})` : `Assistant (${PUBLIC_MODEL_NAME})`;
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
