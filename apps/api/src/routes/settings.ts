import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import {
  ensureUserSettings,
  sanitizeSettingsForUser,
  updateUserSettings,
} from "../services/authService.js";

const router = Router();
router.use(requireAuth);

const ADMIN_ONLY_KEYS = [
  "chatgptDefaultProviderId",
  "chatgptDefaultModelId",
  "claudeDefaultProviderId",
  "claudeDefaultModelId",
  "systemPrompt",
  "maxContextTokens",
  "enableFallback",
  "fallbackProviderId",
  "fallbackModelId",
] as const;

router.get("/", (req, res) => {
  const settings = ensureUserSettings(req.user!.id);
  res.json({ settings: sanitizeSettingsForUser(settings, req.user!.role) });
});

router.patch("/", (req, res, next) => {
  try {
    const schema = z.object({
      interfaceMode: z.enum(["chatgpt", "claude"]).optional(),
      theme: z.enum(["dark", "light", "system"]).optional(),
      chatgptDefaultProviderId: z.string().nullable().optional(),
      chatgptDefaultModelId: z.string().nullable().optional(),
      claudeDefaultProviderId: z.string().nullable().optional(),
      claudeDefaultModelId: z.string().nullable().optional(),
      systemPrompt: z.string().max(8000).optional(),
      maxContextTokens: z.number().int().min(1024).max(1_000_000).optional(),
      enableFallback: z.boolean().optional(),
      fallbackProviderId: z.string().nullable().optional(),
      fallbackModelId: z.string().nullable().optional(),
      streamResponses: z.boolean().optional(),
      sendOnEnter: z.boolean().optional(),
    });
    const patch = schema.parse(req.body);

    if (req.user!.role !== "admin") {
      const attemptedAdminKey = ADMIN_ONLY_KEYS.find((k) => k in patch && patch[k] !== undefined);
      if (attemptedAdminKey) {
        throw new HttpError(
          403,
          "FORBIDDEN",
          "Only administrators can modify provider, context, or fallback settings."
        );
      }
    }

    const settings = updateUserSettings(req.user!.id, patch);
    res.json({ settings: sanitizeSettingsForUser(settings, req.user!.role) });
  } catch (err) {
    next(err);
  }
});

export default router;
