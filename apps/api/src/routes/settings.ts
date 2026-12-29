import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { ensureUserSettings, updateUserSettings } from "../services/authService.js";

const router = Router();
router.use(requireAuth);

router.get("/", (req, res) => {
  const settings = ensureUserSettings(req.user!.id);
  res.json({ settings });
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
    const settings = updateUserSettings(req.user!.id, patch);
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

export default router;
