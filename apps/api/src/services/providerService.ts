import type {
  AIModel,
  AIProvider,
  AuthType,
  BuiltInProviderType,
  ConnectionStatus,
  CustomRequestMapping,
  ModelCapabilities,
  ProviderFormat,
  ProviderTestResult,
} from "@omnichat/shared";
import { config } from "../config.js";
import { getDb, nowIso } from "../db/index.js";
import { HttpError } from "../middleware/error.js";
import { DEFAULT_PROVIDERS } from "../providers/defaults.js";
import { createProviderAdapter } from "../providers/registry.js";
import type { ProviderRuntimeConfig } from "../providers/types.js";
import { decryptSecret, encryptSecret, generateId, maskApiKey } from "../security/crypto.js";
import { validateExternalUrl } from "../security/ssrf.js";

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface ProviderJoinRow {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  description: string | null;
  type: BuiltInProviderType;
  format: ProviderFormat;
  base_url: string;
  chat_endpoint: string;
  models_endpoint: string | null;
  auth_type: AuthType;
  auth_header_name: string | null;
  http_method: "POST" | "PUT";
  request_mapping_json: string | null;
  supports_streaming: number;
  timeout_ms: number;
  max_retries: number;
  is_enabled: number;
  is_default: number;
  status: ConnectionStatus;
  last_error: string | null;
  last_tested_at: string | null;
  created_at: string;
  updated_at: string;
  encrypted_api_key: string | null;
  api_key_hint: string | null;
  encrypted_headers_json: string | null;
  header_keys_json: string | null;
}

function getSystemFallbackKey(type: BuiltInProviderType): string | null {
  switch (type) {
    case "openai":
      return config.systemProviderKeys.openai;
    case "anthropic":
      return config.systemProviderKeys.anthropic;
    case "gemini":
      return config.systemProviderKeys.gemini;
    case "grok":
      return config.systemProviderKeys.grok;
    default:
      return null;
  }
}

function mapProvider(row: ProviderJoinRow): AIProvider {
  const sysKey = getSystemFallbackKey(row.type);
  const hasApiKey = Boolean(row.encrypted_api_key || sysKey);
  const apiKeyHint = row.api_key_hint || (sysKey ? `env:...${sysKey.slice(-4)}` : null);
  return {
    id: row.id,
    userId: row.user_id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    type: row.type,
    format: row.format,
    baseUrl: row.base_url,
    chatEndpoint: row.chat_endpoint,
    modelsEndpoint: row.models_endpoint,
    authType: row.auth_type,
    authHeaderName: row.auth_header_name,
    httpMethod: row.http_method,
    customHeadersKeys: parseJson<string[]>(row.header_keys_json, []),
    hasApiKey,
    apiKeyHint,
    requestMapping: parseJson<CustomRequestMapping | null>(row.request_mapping_json, null),
    supportsStreaming: Boolean(row.supports_streaming),
    timeoutMs: Number(row.timeout_ms),
    maxRetries: Number(row.max_retries),
    isEnabled: Boolean(row.is_enabled),
    isDefault: Boolean(row.is_default),
    status: row.is_enabled
      ? row.status === "missing_key" && hasApiKey
        ? "untested"
        : row.status
      : "disabled",
    lastError: row.last_error,
    lastTestedAt: row.last_tested_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapModel(row: Record<string, unknown>): AIModel {
  return {
    id: row.id as string,
    providerId: row.provider_id as string,
    providerSlug: row.provider_slug as string | undefined,
    providerName: row.provider_name as string | undefined,
    modelId: row.model_id as string,
    displayName: row.display_name as string,
    description: (row.description as string | null) ?? null,
    contextWindow: Number(row.context_window ?? 128000),
    maxOutputTokens: row.max_output_tokens !== null && row.max_output_tokens !== undefined ? Number(row.max_output_tokens) : null,
    inputCostPer1M: row.input_cost_per_1m !== null && row.input_cost_per_1m !== undefined ? Number(row.input_cost_per_1m) : null,
    outputCostPer1M: row.output_cost_per_1m !== null && row.output_cost_per_1m !== undefined ? Number(row.output_cost_per_1m) : null,
    capabilities: parseJson<ModelCapabilities>(row.capabilities_json as string | null, {
      streaming: true,
      vision: false,
      documents: true,
      tools: false,
      reasoning: false,
    }),
    isEnabled: Boolean(row.is_enabled),
    isDefault: Boolean(row.is_default),
    isCustom: Boolean(row.is_custom),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function seedDefaultProvidersForUser(userId: string): void {
  const db = getDb();
  const existingCount = (
    db.prepare("SELECT COUNT(*) AS cnt FROM ai_providers WHERE user_id = ?").get(userId) as { cnt: number }
  ).cnt;
  if (existingCount > 0) return;

  const now = nowIso();
  for (const seed of DEFAULT_PROVIDERS) {
    const providerId = generateId();
    const hasSysKey = Boolean(getSystemFallbackKey(seed.type));
    db.prepare(
      `INSERT INTO ai_providers (
        id, user_id, slug, name, description, type, format, base_url, chat_endpoint, models_endpoint,
        auth_type, auth_header_name, http_method, supports_streaming, timeout_ms, max_retries,
        is_enabled, is_default, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POST', 1, 60000, 2, 1, ?, ?, ?, ?)`
    ).run(
      providerId,
      userId,
      seed.slug,
      seed.name,
      seed.description,
      seed.type,
      seed.format,
      seed.baseUrl,
      seed.chatEndpoint,
      seed.modelsEndpoint,
      seed.authType,
      seed.authHeaderName,
      seed.isDefault ? 1 : 0,
      hasSysKey ? "untested" : "missing_key",
      now,
      now
    );

    db.prepare(
      `INSERT INTO provider_credentials (provider_id, header_keys_json, updated_at) VALUES (?, '[]', ?)`
    ).run(providerId, now);

    db.prepare(
      `INSERT INTO provider_configurations (provider_id, extra_config_json, updated_at) VALUES (?, '{}', ?)`
    ).run(providerId, now);

    for (const model of seed.models) {
      db.prepare(
        `INSERT INTO ai_models (
          id, provider_id, model_id, display_name, description, context_window, max_output_tokens,
          input_cost_per_1m, output_cost_per_1m, capabilities_json, is_enabled, is_default, is_custom,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?)`
      ).run(
        generateId(),
        providerId,
        model.modelId,
        model.displayName,
        model.description,
        model.contextWindow,
        model.maxOutputTokens,
        model.inputCostPer1M,
        model.outputCostPer1M,
        JSON.stringify(model.capabilities),
        model.isDefault ? 1 : 0,
        now,
        now
      );
    }
  }
}

export function listProviders(userId: string): AIProvider[] {
  const rows = getDb()
    .prepare(
      `SELECT p.*, c.encrypted_api_key, c.api_key_hint, c.encrypted_headers_json, c.header_keys_json
       FROM ai_providers p
       LEFT JOIN provider_credentials c ON c.provider_id = p.id
       WHERE p.user_id = ?
       ORDER BY p.is_default DESC, p.created_at ASC`
    )
    .all(userId) as unknown as ProviderJoinRow[];
  return rows.map(mapProvider);
}

export function getProviderById(userId: string, providerId: string): AIProvider {
  const row = getDb()
    .prepare(
      `SELECT p.*, c.encrypted_api_key, c.api_key_hint, c.encrypted_headers_json, c.header_keys_json
       FROM ai_providers p
       LEFT JOIN provider_credentials c ON c.provider_id = p.id
       WHERE p.user_id = ? AND p.id = ?`
    )
    .get(userId, providerId) as unknown as ProviderJoinRow | undefined;
  if (!row) {
    throw new HttpError(404, "PROVIDER_NOT_FOUND", "AI provider not found.");
  }
  return mapProvider(row);
}

export function getProviderRuntimeConfig(userId: string, providerId: string): ProviderRuntimeConfig {
  const row = getDb()
    .prepare(
      `SELECT p.*, c.encrypted_api_key, c.api_key_hint, c.encrypted_headers_json, c.header_keys_json
       FROM ai_providers p
       LEFT JOIN provider_credentials c ON c.provider_id = p.id
       WHERE p.user_id = ? AND p.id = ?`
    )
    .get(userId, providerId) as unknown as ProviderJoinRow | undefined;
  if (!row) {
    throw new HttpError(404, "PROVIDER_NOT_FOUND", "AI provider not found.");
  }

  let apiKey: string | null = null;
  if (row.encrypted_api_key) {
    try {
      apiKey = decryptSecret(row.encrypted_api_key);
    } catch {
      throw new HttpError(500, "CREDENTIAL_DECRYPT_FAILED", "Stored API key could not be decrypted. Please re-enter it in Provider Settings.");
    }
  } else {
    apiKey = getSystemFallbackKey(row.type);
  }

  let customHeaders: Record<string, string> = {};
  if (row.encrypted_headers_json) {
    try {
      customHeaders = parseJson<Record<string, string>>(decryptSecret(row.encrypted_headers_json), {});
    } catch {
      customHeaders = {};
    }
  }

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    format: row.format,
    baseUrl: row.base_url,
    chatEndpoint: row.chat_endpoint,
    modelsEndpoint: row.models_endpoint,
    authType: row.auth_type,
    authHeaderName: row.auth_header_name,
    httpMethod: row.http_method,
    apiKey,
    customHeaders,
    requestMapping: parseJson<CustomRequestMapping | null>(row.request_mapping_json, null),
    supportsStreaming: Boolean(row.supports_streaming),
    timeoutMs: Number(row.timeout_ms),
    maxRetries: Number(row.max_retries),
    isEnabled: Boolean(row.is_enabled),
  };
}

export interface CreateProviderInput {
  name: string;
  slug?: string;
  description?: string;
  type: BuiltInProviderType;
  format: ProviderFormat;
  baseUrl: string;
  chatEndpoint: string;
  modelsEndpoint?: string | null;
  authType: AuthType;
  authHeaderName?: string | null;
  httpMethod?: "POST" | "PUT";
  apiKey?: string;
  customHeaders?: Record<string, string>;
  requestMapping?: CustomRequestMapping | null;
  supportsStreaming?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  isEnabled?: boolean;
  isDefault?: boolean;
  initialModel?: string;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "custom-provider";
}

export async function createProvider(userId: string, input: CreateProviderInput): Promise<AIProvider> {
  // Validate base URL against SSRF policy on creation
  await validateExternalUrl(input.baseUrl);

  const db = getDb();
  let slug = input.slug ? slugify(input.slug) : slugify(input.name);
  const exists = db.prepare("SELECT id FROM ai_providers WHERE user_id = ? AND slug = ?").get(userId, slug);
  if (exists) {
    slug = `${slug}-${generateId().slice(0, 6)}`;
  }

  const id = generateId();
  const now = nowIso();
  const hasKey = Boolean(input.apiKey?.trim());
  const status: ConnectionStatus =
    input.isEnabled === false
      ? "disabled"
      : input.authType === "none" || hasKey
      ? "untested"
      : "missing_key";

  db.exec("BEGIN");
  try {
    if (input.isDefault) {
      db.prepare("UPDATE ai_providers SET is_default = 0 WHERE user_id = ?").run(userId);
    }

    db.prepare(
      `INSERT INTO ai_providers (
        id, user_id, slug, name, description, type, format, base_url, chat_endpoint, models_endpoint,
        auth_type, auth_header_name, http_method, request_mapping_json, supports_streaming,
        timeout_ms, max_retries, is_enabled, is_default, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      userId,
      slug,
      input.name.trim(),
      input.description?.trim() ?? null,
      input.type,
      input.format,
      input.baseUrl.replace(/\/+$/, ""),
      input.chatEndpoint.trim(),
      input.modelsEndpoint?.trim() || null,
      input.authType,
      input.authHeaderName?.trim() || null,
      input.httpMethod ?? "POST",
      input.requestMapping ? JSON.stringify(input.requestMapping) : null,
      input.supportsStreaming === false ? 0 : 1,
      input.timeoutMs ?? 60000,
      input.maxRetries ?? 2,
      input.isEnabled === false ? 0 : 1,
      input.isDefault ? 1 : 0,
      status,
      now,
      now
    );

    const encKey = hasKey ? encryptSecret(input.apiKey!.trim()) : null;
    const hint = hasKey ? maskApiKey(input.apiKey!.trim()) : null;
    const headerEntries = Object.entries(input.customHeaders ?? {}).filter(
      ([k, v]) => k.trim().length > 0 && v.trim().length > 0
    );
    const encHeaders = headerEntries.length > 0 ? encryptSecret(JSON.stringify(Object.fromEntries(headerEntries))) : null;
    const headerKeys = headerEntries.map(([k]) => k);

    db.prepare(
      `INSERT INTO provider_credentials (provider_id, encrypted_api_key, api_key_hint, encrypted_headers_json, header_keys_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, encKey, hint, encHeaders, JSON.stringify(headerKeys), now);

    db.prepare(
      `INSERT INTO provider_configurations (provider_id, extra_config_json, updated_at) VALUES (?, '{}', ?)`
    ).run(id, now);

    if (input.initialModel?.trim()) {
      db.prepare(
        `INSERT INTO ai_models (
          id, provider_id, model_id, display_name, description, context_window, capabilities_json,
          is_enabled, is_default, is_custom, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 128000, ?, 1, 1, 1, ?, ?)`
      ).run(
        generateId(),
        id,
        input.initialModel.trim(),
        input.initialModel.trim(),
        `Custom model on ${input.name.trim()}`,
        JSON.stringify({
          streaming: input.supportsStreaming !== false,
          vision: false,
          documents: true,
          tools: false,
          reasoning: false,
        }),
        now,
        now
      );
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getProviderById(userId, id);
}

export interface UpdateProviderInput {
  name?: string;
  description?: string | null;
  format?: ProviderFormat;
  baseUrl?: string;
  chatEndpoint?: string;
  modelsEndpoint?: string | null;
  authType?: AuthType;
  authHeaderName?: string | null;
  httpMethod?: "POST" | "PUT";
  apiKey?: string | null; // undefined = unchanged, null/"" = clear
  customHeaders?: Record<string, string> | null;
  requestMapping?: CustomRequestMapping | null;
  supportsStreaming?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  isEnabled?: boolean;
  isDefault?: boolean;
}

export async function updateProvider(
  userId: string,
  providerId: string,
  input: UpdateProviderInput
): Promise<AIProvider> {
  const existing = getProviderById(userId, providerId);
  if (input.baseUrl !== undefined) {
    await validateExternalUrl(input.baseUrl);
  }

  const db = getDb();
  const now = nowIso();
  const nextAuthType = input.authType ?? existing.authType;
  const nextEnabled = input.isEnabled ?? existing.isEnabled;

  db.exec("BEGIN");
  try {
    if (input.isDefault === true) {
      db.prepare("UPDATE ai_providers SET is_default = 0 WHERE user_id = ?").run(userId);
    }

    // Update credentials if provided
    let hasKeyAfter = existing.hasApiKey;
    if (input.apiKey !== undefined) {
      if (input.apiKey === null || input.apiKey.trim() === "") {
        db.prepare(
          `UPDATE provider_credentials SET encrypted_api_key = NULL, api_key_hint = NULL, updated_at = ? WHERE provider_id = ?`
        ).run(now, providerId);
        hasKeyAfter = Boolean(getSystemFallbackKey(existing.type));
      } else {
        const clean = input.apiKey.trim();
        db.prepare(
          `UPDATE provider_credentials SET encrypted_api_key = ?, api_key_hint = ?, updated_at = ? WHERE provider_id = ?`
        ).run(encryptSecret(clean), maskApiKey(clean), now, providerId);
        hasKeyAfter = true;
      }
    }

    if (input.customHeaders !== undefined) {
      if (input.customHeaders === null || Object.keys(input.customHeaders).length === 0) {
        db.prepare(
          `UPDATE provider_credentials SET encrypted_headers_json = NULL, header_keys_json = '[]', updated_at = ? WHERE provider_id = ?`
        ).run(now, providerId);
      } else {
        const entries = Object.entries(input.customHeaders).filter(([k, v]) => k.trim() && v.trim());
        db.prepare(
          `UPDATE provider_credentials SET encrypted_headers_json = ?, header_keys_json = ?, updated_at = ? WHERE provider_id = ?`
        ).run(
          encryptSecret(JSON.stringify(Object.fromEntries(entries))),
          JSON.stringify(entries.map(([k]) => k)),
          now,
          providerId
        );
      }
    }

    let nextStatus = existing.status;
    if (!nextEnabled) nextStatus = "disabled";
    else if (nextAuthType !== "none" && !hasKeyAfter) nextStatus = "missing_key";
    else if (input.apiKey !== undefined || input.baseUrl !== undefined) nextStatus = "untested";
    else if (existing.status === "disabled") nextStatus = hasKeyAfter || nextAuthType === "none" ? "untested" : "missing_key";

    db.prepare(
      `UPDATE ai_providers SET
        name = ?, description = ?, format = ?, base_url = ?, chat_endpoint = ?, models_endpoint = ?,
        auth_type = ?, auth_header_name = ?, http_method = ?, request_mapping_json = ?,
        supports_streaming = ?, timeout_ms = ?, max_retries = ?, is_enabled = ?, is_default = ?,
        status = ?, last_error = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      input.name?.trim() ?? existing.name,
      input.description !== undefined ? input.description : existing.description,
      input.format ?? existing.format,
      input.baseUrl !== undefined ? input.baseUrl.replace(/\/+$/, "") : existing.baseUrl,
      input.chatEndpoint?.trim() ?? existing.chatEndpoint,
      input.modelsEndpoint !== undefined ? input.modelsEndpoint?.trim() || null : existing.modelsEndpoint,
      nextAuthType,
      input.authHeaderName !== undefined ? input.authHeaderName?.trim() || null : existing.authHeaderName,
      input.httpMethod ?? existing.httpMethod,
      input.requestMapping !== undefined
        ? input.requestMapping
          ? JSON.stringify(input.requestMapping)
          : null
        : existing.requestMapping
        ? JSON.stringify(existing.requestMapping)
        : null,
      (input.supportsStreaming ?? existing.supportsStreaming) ? 1 : 0,
      input.timeoutMs ?? existing.timeoutMs,
      input.maxRetries ?? existing.maxRetries,
      nextEnabled ? 1 : 0,
      (input.isDefault ?? existing.isDefault) ? 1 : 0,
      nextStatus,
      nextStatus === "untested" ? null : existing.lastError,
      now,
      providerId,
      userId
    );

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getProviderById(userId, providerId);
}

export function deleteProvider(userId: string, providerId: string): void {
  const existing = getProviderById(userId, providerId);
  const db = getDb();
  db.prepare("DELETE FROM ai_providers WHERE id = ? AND user_id = ?").run(providerId, userId);
  if (existing.isDefault) {
    const next = db
      .prepare("SELECT id FROM ai_providers WHERE user_id = ? ORDER BY is_enabled DESC, created_at ASC LIMIT 1")
      .get(userId) as { id: string } | undefined;
    if (next) {
      db.prepare("UPDATE ai_providers SET is_default = 1 WHERE id = ?").run(next.id);
    }
  }
}

export async function testProviderConnection(userId: string, providerId: string): Promise<ProviderTestResult> {
  const runtime = getProviderRuntimeConfig(userId, providerId);
  const adapter = createProviderAdapter(runtime);
  const result = await adapter.testConnection();

  getDb()
    .prepare(
      `UPDATE ai_providers SET status = ?, last_error = ?, last_tested_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`
    )
    .run(
      result.status,
      result.ok ? null : result.message,
      nowIso(),
      nowIso(),
      providerId,
      userId
    );

  return result;
}

export async function discoverAndSyncModels(userId: string, providerId: string): Promise<AIModel[]> {
  const runtime = getProviderRuntimeConfig(userId, providerId);
  const adapter = createProviderAdapter(runtime);
  const discovered = await adapter.listModels();

  const db = getDb();
  const now = nowIso();
  for (const dm of discovered) {
    const existing = db
      .prepare("SELECT id FROM ai_models WHERE provider_id = ? AND model_id = ?")
      .get(providerId, dm.modelId);
    if (existing) continue;

    db.prepare(
      `INSERT INTO ai_models (
        id, provider_id, model_id, display_name, description, context_window, max_output_tokens,
        capabilities_json, is_enabled, is_default, is_custom, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?)`
    ).run(
      generateId(),
      providerId,
      dm.modelId,
      dm.displayName || dm.modelId,
      dm.description ?? null,
      dm.contextWindow ?? 128000,
      dm.maxOutputTokens ?? null,
      JSON.stringify({
        streaming: dm.capabilities?.streaming ?? runtime.supportsStreaming,
        vision: dm.capabilities?.vision ?? false,
        documents: dm.capabilities?.documents ?? true,
        tools: dm.capabilities?.tools ?? false,
        reasoning: dm.capabilities?.reasoning ?? false,
      }),
      now,
      now
    );
  }

  return listModels(userId, providerId);
}

export function listModels(userId: string, providerId?: string): AIModel[] {
  const db = getDb();
  if (providerId) {
    const rows = db
      .prepare(
        `SELECT m.*, p.slug AS provider_slug, p.name AS provider_name
         FROM ai_models m
         JOIN ai_providers p ON p.id = m.provider_id
         WHERE p.user_id = ? AND m.provider_id = ?
         ORDER BY m.is_default DESC, m.display_name ASC`
      )
      .all(userId, providerId) as Array<Record<string, unknown>>;
    return rows.map(mapModel);
  }
  const rows = db
    .prepare(
      `SELECT m.*, p.slug AS provider_slug, p.name AS provider_name
       FROM ai_models m
       JOIN ai_providers p ON p.id = m.provider_id
       WHERE p.user_id = ?
       ORDER BY p.is_default DESC, m.is_default DESC, p.name ASC, m.display_name ASC`
    )
    .all(userId) as Array<Record<string, unknown>>;
  return rows.map(mapModel);
}

export function createModel(
  userId: string,
  input: {
    providerId: string;
    modelId: string;
    displayName: string;
    description?: string;
    contextWindow?: number;
    maxOutputTokens?: number | null;
    inputCostPer1M?: number | null;
    outputCostPer1M?: number | null;
    capabilities?: Partial<ModelCapabilities>;
    isDefault?: boolean;
  }
): AIModel {
  // Ensure provider belongs to user
  getProviderById(userId, input.providerId);
  const db = getDb();
  const exists = db
    .prepare("SELECT id FROM ai_models WHERE provider_id = ? AND model_id = ?")
    .get(input.providerId, input.modelId.trim());
  if (exists) {
    throw new HttpError(409, "MODEL_EXISTS", "This model ID already exists for the selected provider.");
  }

  const id = generateId();
  const now = nowIso();
  if (input.isDefault) {
    db.prepare("UPDATE ai_models SET is_default = 0 WHERE provider_id = ?").run(input.providerId);
  }
  db.prepare(
    `INSERT INTO ai_models (
      id, provider_id, model_id, display_name, description, context_window, max_output_tokens,
      input_cost_per_1m, output_cost_per_1m, capabilities_json, is_enabled, is_default, is_custom,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)`
  ).run(
    id,
    input.providerId,
    input.modelId.trim(),
    input.displayName.trim(),
    input.description?.trim() ?? null,
    input.contextWindow ?? 128000,
    input.maxOutputTokens ?? null,
    input.inputCostPer1M ?? null,
    input.outputCostPer1M ?? null,
    JSON.stringify({
      streaming: input.capabilities?.streaming ?? true,
      vision: input.capabilities?.vision ?? false,
      documents: input.capabilities?.documents ?? true,
      tools: input.capabilities?.tools ?? false,
      reasoning: input.capabilities?.reasoning ?? false,
    }),
    input.isDefault ? 1 : 0,
    now,
    now
  );

  const row = db
    .prepare(
      `SELECT m.*, p.slug AS provider_slug, p.name AS provider_name
       FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = ?`
    )
    .get(id) as Record<string, unknown>;
  return mapModel(row);
}

export function updateModel(
  userId: string,
  modelRecordId: string,
  patch: {
    displayName?: string;
    description?: string | null;
    contextWindow?: number;
    maxOutputTokens?: number | null;
    inputCostPer1M?: number | null;
    outputCostPer1M?: number | null;
    capabilities?: Partial<ModelCapabilities>;
    isEnabled?: boolean;
    isDefault?: boolean;
  }
): AIModel {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*, p.user_id, p.slug AS provider_slug, p.name AS provider_name
       FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
       WHERE m.id = ? AND p.user_id = ?`
    )
    .get(modelRecordId, userId) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, "MODEL_NOT_FOUND", "Model not found.");

  const current = mapModel(row);
  if (patch.isDefault === true) {
    db.prepare("UPDATE ai_models SET is_default = 0 WHERE provider_id = ?").run(current.providerId);
  }
  const mergedCaps: ModelCapabilities = { ...current.capabilities, ...(patch.capabilities ?? {}) };
  db.prepare(
    `UPDATE ai_models SET
      display_name = ?, description = ?, context_window = ?, max_output_tokens = ?,
      input_cost_per_1m = ?, output_cost_per_1m = ?, capabilities_json = ?,
      is_enabled = ?, is_default = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    patch.displayName?.trim() ?? current.displayName,
    patch.description !== undefined ? patch.description : current.description,
    patch.contextWindow ?? current.contextWindow,
    patch.maxOutputTokens !== undefined ? patch.maxOutputTokens : current.maxOutputTokens,
    patch.inputCostPer1M !== undefined ? patch.inputCostPer1M : current.inputCostPer1M,
    patch.outputCostPer1M !== undefined ? patch.outputCostPer1M : current.outputCostPer1M,
    JSON.stringify(mergedCaps),
    (patch.isEnabled ?? current.isEnabled) ? 1 : 0,
    (patch.isDefault ?? current.isDefault) ? 1 : 0,
    nowIso(),
    modelRecordId
  );

  const updated = db
    .prepare(
      `SELECT m.*, p.slug AS provider_slug, p.name AS provider_name
       FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = ?`
    )
    .get(modelRecordId) as Record<string, unknown>;
  return mapModel(updated);
}

export function deleteModel(userId: string, modelRecordId: string): void {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.id FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = ? AND p.user_id = ?`
    )
    .get(modelRecordId, userId);
  if (!row) throw new HttpError(404, "MODEL_NOT_FOUND", "Model not found.");
  db.prepare("DELETE FROM ai_models WHERE id = ?").run(modelRecordId);
}

export function getModelForProvider(userId: string, providerId: string, modelIdentifier: string): AIModel | null {
  const row = getDb()
    .prepare(
      `SELECT m.*, p.slug AS provider_slug, p.name AS provider_name
       FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
       WHERE p.user_id = ? AND m.provider_id = ? AND (m.model_id = ? OR m.id = ?)
       LIMIT 1`
    )
    .get(userId, providerId, modelIdentifier, modelIdentifier) as Record<string, unknown> | undefined;
  return row ? mapModel(row) : null;
}
