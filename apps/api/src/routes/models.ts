import { Router } from "express";
import { z } from "zod";
import { requireAdmin } from "../middleware/auth.js";
import { createModel, deleteModel, listModels, updateModel } from "../services/providerService.js";

const router = Router();
router.use(requireAdmin);

const capsSchema = z
  .object({
    streaming: z.boolean().optional(),
    vision: z.boolean().optional(),
    documents: z.boolean().optional(),
    tools: z.boolean().optional(),
    reasoning: z.boolean().optional(),
  })
  .optional();

router.get("/", (req, res) => {
  const providerId = typeof req.query.providerId === "string" ? req.query.providerId : undefined;
  const models = listModels(req.user!.id, providerId);
  res.json({ models });
});

router.post("/", (req, res, next) => {
  try {
    const schema = z.object({
      providerId: z.string().min(1),
      modelId: z.string().min(1).max(160),
      displayName: z.string().min(1).max(160),
      description: z.string().max(400).optional(),
      contextWindow: z.number().int().min(512).max(10_000_000).optional(),
      maxOutputTokens: z.number().int().min(64).max(1_000_000).nullable().optional(),
      inputCostPer1M: z.number().min(0).max(1000).nullable().optional(),
      outputCostPer1M: z.number().min(0).max(1000).nullable().optional(),
      capabilities: capsSchema,
      isDefault: z.boolean().optional(),
    });
    const input = schema.parse(req.body);
    const model = createModel(req.user!.id, input);
    res.status(201).json({ model });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", (req, res, next) => {
  try {
    const schema = z.object({
      displayName: z.string().min(1).max(160).optional(),
      description: z.string().max(400).nullable().optional(),
      contextWindow: z.number().int().min(512).max(10_000_000).optional(),
      maxOutputTokens: z.number().int().min(64).max(1_000_000).nullable().optional(),
      inputCostPer1M: z.number().min(0).max(1000).nullable().optional(),
      outputCostPer1M: z.number().min(0).max(1000).nullable().optional(),
      capabilities: capsSchema,
      isEnabled: z.boolean().optional(),
      isDefault: z.boolean().optional(),
    });
    const patch = schema.parse(req.body);
    const model = updateModel(req.user!.id, req.params.id, patch);
    res.json({ model });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", (req, res, next) => {
  try {
    deleteModel(req.user!.id, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
