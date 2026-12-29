import type { UsageSummary } from "@omnichat/shared";
import { getDb, nowIso } from "../db/index.js";
import { generateId } from "../security/crypto.js";

export function calculateEstimatedCost(
  inputTokens: number | null,
  outputTokens: number | null,
  inputCostPer1M: number | null,
  outputCostPer1M: number | null
): number | null {
  if (inputCostPer1M === null && outputCostPer1M === null) return null;
  const inCost = inputTokens !== null && inputCostPer1M !== null ? (inputTokens / 1_000_000) * inputCostPer1M : 0;
  const outCost = outputTokens !== null && outputCostPer1M !== null ? (outputTokens / 1_000_000) * outputCostPer1M : 0;
  if (inputTokens === null && outputTokens === null) return null;
  return Number((inCost + outCost).toFixed(6));
}

export function recordUsage(entry: {
  userId: string;
  conversationId?: string | null;
  messageId?: string | null;
  providerId?: string | null;
  providerSlug: string;
  providerName: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  isEstimated: boolean;
  status: "success" | "error" | "aborted";
  errorCode?: string | null;
  latencyMs?: number | null;
}): void {
  getDb()
    .prepare(
      `INSERT INTO usage_records (
        id, user_id, conversation_id, message_id, provider_id, provider_slug, provider_name,
        model, input_tokens, output_tokens, total_tokens, estimated_cost_usd, is_estimated,
        status, error_code, latency_ms, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      generateId(),
      entry.userId,
      entry.conversationId ?? null,
      entry.messageId ?? null,
      entry.providerId ?? null,
      entry.providerSlug,
      entry.providerName,
      entry.model,
      entry.inputTokens,
      entry.outputTokens,
      entry.totalTokens,
      entry.estimatedCostUsd,
      entry.isEstimated ? 1 : 0,
      entry.status,
      entry.errorCode ?? null,
      entry.latencyMs ?? null,
      nowIso()
    );
}

export function getUsageSummary(userId: string, days = 30): UsageSummary {
  const db = getDb();
  const clampedDays = Math.min(Math.max(days, 1), 365);
  const sinceIso = new Date(Date.now() - clampedDays * 24 * 60 * 60 * 1000).toISOString();

  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS total_requests,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) AS successful_requests,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS failed_requests,
        COALESCE(SUM(input_tokens), 0) AS total_input_tokens,
        COALESCE(SUM(output_tokens), 0) AS total_output_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(estimated_cost_usd), 0) AS estimated_cost_usd
       FROM usage_records
       WHERE user_id = ? AND created_at >= ?`
    )
    .get(userId, sinceIso) as Record<string, number>;

  const totalRequests = Number(totals.total_requests ?? 0);
  const successfulRequests = Number(totals.successful_requests ?? 0);
  const failedRequests = Number(totals.failed_requests ?? 0);
  const totalInputTokens = Number(totals.total_input_tokens ?? 0);
  const totalOutputTokens = Number(totals.total_output_tokens ?? 0);
  const totalTokens = Number(totals.total_tokens ?? totalInputTokens + totalOutputTokens);
  const estimatedCostUsd = Number((totals.estimated_cost_usd ?? 0).toFixed(6));

  const byProviderRows = db
    .prepare(
      `SELECT
        provider_slug, provider_name,
        COUNT(*) AS requests,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS failed_requests,
        COALESCE(SUM(input_tokens), 0) AS input_tokens,
        COALESCE(SUM(output_tokens), 0) AS output_tokens,
        COALESCE(SUM(estimated_cost_usd), 0) AS estimated_cost_usd
       FROM usage_records
       WHERE user_id = ? AND created_at >= ?
       GROUP BY provider_slug, provider_name
       ORDER BY requests DESC`
    )
    .all(userId, sinceIso) as Array<Record<string, unknown>>;

  const byModelRows = db
    .prepare(
      `SELECT
        provider_name, model,
        COUNT(*) AS requests,
        COALESCE(SUM(input_tokens), 0) AS input_tokens,
        COALESCE(SUM(output_tokens), 0) AS output_tokens,
        COALESCE(SUM(estimated_cost_usd), 0) AS estimated_cost_usd
       FROM usage_records
       WHERE user_id = ? AND created_at >= ?
       GROUP BY provider_name, model
       ORDER BY requests DESC
       LIMIT 30`
    )
    .all(userId, sinceIso) as Array<Record<string, unknown>>;

  const dailyRows = db
    .prepare(
      `SELECT
        substr(created_at, 1, 10) AS date,
        COUNT(*) AS requests,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS failed_requests,
        COALESCE(SUM(input_tokens), 0) AS input_tokens,
        COALESCE(SUM(output_tokens), 0) AS output_tokens,
        COALESCE(SUM(estimated_cost_usd), 0) AS estimated_cost_usd
       FROM usage_records
       WHERE user_id = ? AND created_at >= ?
       GROUP BY substr(created_at, 1, 10)
       ORDER BY date ASC`
    )
    .all(userId, sinceIso) as Array<Record<string, unknown>>;

  return {
    totalRequests,
    successfulRequests,
    failedRequests,
    successRate: totalRequests > 0 ? Number(((successfulRequests / totalRequests) * 100).toFixed(1)) : 0,
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    estimatedCostUsd,
    hasConfirmedCosts: false, // Provider APIs report tokens; billing amounts are estimates from model rates
    byProvider: byProviderRows.map((r) => ({
      providerSlug: r.provider_slug as string,
      providerName: r.provider_name as string,
      requests: Number(r.requests),
      failedRequests: Number(r.failed_requests),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      estimatedCostUsd: Number(Number(r.estimated_cost_usd).toFixed(6)),
    })),
    byModel: byModelRows.map((r) => ({
      providerName: r.provider_name as string,
      model: r.model as string,
      requests: Number(r.requests),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      estimatedCostUsd: Number(Number(r.estimated_cost_usd).toFixed(6)),
    })),
    daily: dailyRows.map((r) => ({
      date: r.date as string,
      requests: Number(r.requests),
      failedRequests: Number(r.failed_requests),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      estimatedCostUsd: Number(Number(r.estimated_cost_usd).toFixed(6)),
    })),
  };
}
