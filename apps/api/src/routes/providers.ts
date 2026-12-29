import { Router } from "express";
import { z } from "zod";
import { requireAdmin } from "../middleware/auth.js";
import {
  createProvider,
  deleteProvider,
  discoverAndSyncModels,
  getProviderById,
  listModels,
  listProviders,
  testProviderConnection,
  updateProvider,
} from "../services/providerService.js";

const router = Router();
router.use(requireAdmin);

const mappingSchema = z
  .object({
    messagesPath: z.string().max(100).optional(),
    modelPath: z.string().max(100).optional(),
    streamPath: z.string().max(100).optional(),
    systemPath: z.string().max(100).optional(),
    bodyTemplate: z.record(z.unknown()).optional(),
    responsePath: z.string().max(120).optional(),
    streamContentPath: z.string().max(120).optional(),
    inputTokensPath: z.string().max(120).optional(),
    outputTokensPath: z.string().max(120).optional(),
    doneSentinel: z.string().max(40).optional(),
  })
  .nullable()
  .optional();

const createSchema = z.object({
  name: z.string().min(1).max(80),
  slug: z.string().max(48).optional(),
  description: z.string().max(400).optional(),
  type: z.enum(["openai", "anthropic", "gemini", "grok", "custom"]).default("custom"),
  format: z.enum(["openai", "anthropic", "gemini", "custom"]).default("openai"),
  baseUrl: z.string().url().max(300),
  chatEndpoint: z.string().min(1).max(200),
  modelsEndpoint: z.string().max(200).nullable().optional(),
  authType: z.enum(["bearer", "api_key_header", "x_api_key", "query_param", "basic", "none"]).default("bearer"),
  authHeaderName: z.string().max(100).nullable().optional(),
  httpMethod: z.enum(["POST", "PUT"]).default("POST"),
  apiKey: z.string().max(500).optional(),
  customHeaders: z.record(z.string().max(500)).optional(),
  requestMapping: mappingSchema,
  supportsStreaming: z.boolean().default(true),
  timeoutMs: z.number().int().min(1000).max(300_000).default(60_000),
  maxRetries: z.number().int().min(0).max(5).default(2),
  isEnabled: z.boolean().default(true),
  isDefault: z.boolean().default(false),
  initialModel: z.string().max(120).optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  description: z.string().max(400).nullable().optional(),
  format: z.enum(["openai", "anthropic", "gemini", "custom"]).optional(),
  baseUrl: z.string().url().max(300).optional(),
  chatEndpoint: z.string().min(1).max(200).optional(),
  modelsEndpoint: z.string().max(200).nullable().optional(),
  authType: z.enum(["bearer", "api_key_header", "x_api_key", "query_param", "basic", "none"]).optional(),
  authHeaderName: z.string().max(100).nullable().optional(),
  httpMethod: z.enum(["POST", "PUT"]).optional(),
  apiKey: z.string().max(500).nullable().optional(),
  customHeaders: z.record(z.string().max(500)).nullable().optional(),
  requestMapping: mappingSchema,
  supportsStreaming: z.boolean().optional(),
  timeoutMs: z.number().int().min(1000).max(300_000).optional(),
  maxRetries: z.number().int().min(0).max(5).optional(),
  isEnabled: z.boolean().optional(),
  isDefault: z.boolean().optional(),
});

router.get("/", (req, res) => {
  const providers = listProviders(req.user!.id);
  const models = listModels(req.user!.id);
  res.json({ providers, models });
});

router.get("/:id", (req, res, next) => {
  try {
    const provider = getProviderById(req.user!.id, req.params.id);
    const models = listModels(req.user!.id, req.params.id);
    res.json({ provider, models });
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    const provider = await createProvider(req.user!.id, input);
    const models = listModels(req.user!.id, provider.id);
    res.status(201).json({ provider, models });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const input = updateSchema.parse(req.body);
    const provider = await updateProvider(req.user!.id, req.params.id, input);
    res.json({ provider });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", (req, res, next) => {
  try {
    deleteProvider(req.user!.id, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/test", async (req, res, next) => {
  try {
    const result = await testProviderConnection(req.user!.id, req.params.id);
    const provider = getProviderById(req.user!.id, req.params.id);
    res.json({ result, provider });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/discover-models", async (req, res, next) => {
  try {
    const models = await discoverAndSyncModels(req.user!.id, req.params.id);
    res.json({ models });
  } catch (err) {
    next(err);
  }
});

export default router;
