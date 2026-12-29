import {
  PUBLIC_MODEL_NAME,
  type ChatStreamEvent,
  type InterfaceMode,
  type Message,
  type MessageMetadata,
  type UserRole,
} from "@omnichat/shared";
import { getDb, nowIso } from "../db/index.js";
import { HttpError } from "../middleware/error.js";
import { createProviderAdapter } from "../providers/registry.js";
import {
  ProviderAdapterError,
  type NormalizedChatMessage,
  type NormalizedImagePart,
} from "../providers/types.js";
import { generateId } from "../security/crypto.js";
import { SsrfError } from "../security/ssrf.js";
import {
  getAttachmentsForUser,
  linkAttachmentsToMessage,
  readAttachmentAsBase64,
} from "./attachmentService.js";
import { ensureUserSettings, getPrimaryAdminId } from "./authService.js";
import {
  createConversation,
  generateTitleFromPrompt,
  getConversationDetail,
  insertMessage,
  maskMessageForPublic,
  updateConversation,
} from "./conversationService.js";
import {
  getModelForProvider,
  getProviderRuntimeConfig,
  listModels,
  listProviders,
} from "./providerService.js";
import { calculateEstimatedCost, recordUsage } from "./usageService.js";

// Active generation controllers for Stop Generation
const activeGenerations = new Map<string, AbortController>();

export function stopGeneration(userId: string, assistantMessageId: string): boolean {
  const key = `${userId}:${assistantMessageId}`;
  const ctrl = activeGenerations.get(key);
  if (!ctrl) return false;
  ctrl.abort(new DOMException("Stopped by user", "AbortError"));
  activeGenerations.delete(key);
  return true;
}

/** Rough token estimate (approx 4 chars per token) for context-window truncation only. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4) + 4;
}

/**
 * Builds provider-independent conversation context honoring maxContextTokens budget.
 * Keeps the most recent messages that fit inside the budget while preserving chronological order.
 */
export function buildContextWindow(
  messages: Message[],
  maxContextTokens: number,
  systemPrompt: string,
  extraImagesByMsgId: Map<string, NormalizedImagePart[]>
): NormalizedChatMessage[] {
  const systemBudget = systemPrompt ? estimateTokens(systemPrompt) : 0;
  let remainingBudget = Math.max(512, maxContextTokens - systemBudget);
  const selected: NormalizedChatMessage[] = [];

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.metadata?.errorCode) continue; // skip failed assistant error stubs
    if (!msg.content && msg.attachments.length === 0) continue;

    let content = msg.content;
    // Append extracted text from document/PDF attachments so ANY provider can read them
    const textDocs = msg.attachments.filter((a) => a.extractedText && a.kind !== "image");
    if (textDocs.length > 0) {
      const blocks = textDocs.map(
        (d) => `\n\n[Attached file: ${d.fileName}]\n${d.extractedText}`
      );
      content = `${content}${blocks.join("")}`;
    }

    const msgCost = estimateTokens(content) + (extraImagesByMsgId.get(msg.id)?.length ?? 0) * 512;
    if (selected.length > 0 && msgCost > remainingBudget) {
      break;
    }
    remainingBudget -= msgCost;
    selected.unshift({
      role: msg.role,
      content,
      images: extraImagesByMsgId.get(msg.id),
    });
  }

  return selected;
}

export interface ChatRequestInput {
  userId: string;
  userRole: UserRole;
  conversationId?: string | null;
  content: string;
  interfaceMode: InterfaceMode;
  providerId?: string | null;
  model?: string | null;
  attachmentIds?: string[];
  thinkingMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  idempotencyKey?: string;
  editMessageId?: string;
  regenerateFromMessageId?: string;
  clientSignal?: AbortSignal;
  emit: (event: ChatStreamEvent) => void;
}

function resolveProviderAndModel(
  configOwnerId: string,
  interfaceMode: InterfaceMode,
  requestedProviderId?: string | null,
  requestedModel?: string | null
): { providerId: string; modelId: string } {
  const settings = ensureUserSettings(configOwnerId);
  const providers = listProviders(configOwnerId);

  let providerId = requestedProviderId || null;
  if (!providerId) {
    providerId =
      interfaceMode === "claude" ? settings.claudeDefaultProviderId : settings.chatgptDefaultProviderId;
  }
  if (!providerId) {
    const def = providers.find((p) => p.isDefault && p.isEnabled) ?? providers.find((p) => p.isEnabled);
    if (!def) {
      throw new HttpError(400, "NO_PROVIDER", "No enabled AI provider is configured. Add or enable one in Providers.");
    }
    providerId = def.id;
  }

  const provider = providers.find((p) => p.id === providerId);
  if (!provider) {
    throw new HttpError(404, "PROVIDER_NOT_FOUND", "Selected AI provider was not found.");
  }
  if (!provider.isEnabled) {
    throw new HttpError(400, "PROVIDER_DISABLED", `${provider.name} is currently disabled. Enable it in Providers.`);
  }

  let modelId = requestedModel?.trim() || null;
  if (!modelId) {
    const modeDefault =
      interfaceMode === "claude" ? settings.claudeDefaultModelId : settings.chatgptDefaultModelId;
    if (modeDefault && providerId === (interfaceMode === "claude" ? settings.claudeDefaultProviderId : settings.chatgptDefaultProviderId)) {
      modelId = modeDefault;
    }
  }
  if (!modelId) {
    const models = listModels(configOwnerId, providerId).filter((m) => m.isEnabled);
    const defModel = models.find((m) => m.isDefault) ?? models[0];
    if (!defModel) {
      throw new HttpError(400, "NO_MODEL", `No enabled models found for ${provider.name}. Add a model in Models.`);
    }
    modelId = defModel.modelId;
  }

  return { providerId, modelId };
}

export async function executeUnifiedChat(input: ChatRequestInput): Promise<void> {
  const db = getDb();
  const isAdmin = input.userRole === "admin";
  const configOwnerId = isAdmin ? input.userId : getPrimaryAdminId();
  if (!configOwnerId) {
    input.emit({
      type: "error",
      code: "NOT_CONFIGURED",
      message: "Omni 1.0 is currently unavailable. Please contact an administrator.",
      retryable: false,
      providerSlug: "omnichat",
    });
    return;
  }

  const settings = ensureUserSettings(configOwnerId);
  const userSettings = isAdmin ? settings : ensureUserSettings(input.userId);
  const resolved = resolveProviderAndModel(
    configOwnerId,
    input.interfaceMode,
    // Normal users can never override the admin-configured provider or model
    isAdmin ? input.providerId : null,
    isAdmin ? input.model : null
  );

  let runtimeCfg = getProviderRuntimeConfig(configOwnerId, resolved.providerId);
  let activeModelId = resolved.modelId;
  let modelSpec = getModelForProvider(configOwnerId, runtimeCfg.id, activeModelId);

  // Create or load shared conversation
  let conversationId = input.conversationId ?? null;
  if (!conversationId) {
    const conv = createConversation(input.userId, {
      title: generateTitleFromPrompt(input.content),
      interfaceMode: input.interfaceMode,
      providerId: runtimeCfg.id,
      model: activeModelId,
    });
    conversationId = conv.id;
  }

  let convDetail = getConversationDetail(input.userId, conversationId);

  // Handle edit-and-resend or regenerate by truncating messages from that point onward
  if (input.editMessageId) {
    const target = convDetail.messages.find((m) => m.id === input.editMessageId && m.role === "user");
    if (!target) {
      throw new HttpError(404, "MESSAGE_NOT_FOUND", "Message to edit was not found.");
    }
    db.prepare("DELETE FROM messages WHERE conversation_id = ? AND sequence >= ?").run(
      conversationId,
      target.sequence
    );
    convDetail = getConversationDetail(input.userId, conversationId);
  } else if (input.regenerateFromMessageId) {
    const target = convDetail.messages.find((m) => m.id === input.regenerateFromMessageId);
    if (!target) {
      throw new HttpError(404, "MESSAGE_NOT_FOUND", "Message to regenerate was not found.");
    }
    const cutSeq = target.role === "assistant" ? target.sequence : target.sequence + 1;
    db.prepare("DELETE FROM messages WHERE conversation_id = ? AND sequence >= ?").run(
      conversationId,
      cutSeq
    );
    convDetail = getConversationDetail(input.userId, conversationId);
  }

  // Validate attachments before mutating messages
  const attachmentIds = input.attachmentIds ?? [];
  const uploadedAttachments = attachmentIds.length > 0 ? getAttachmentsForUser(input.userId, attachmentIds) : [];
  const hasImages = uploadedAttachments.some((a) => a.kind === "image");

  if (hasImages && modelSpec && !modelSpec.capabilities.vision) {
    input.emit({
      type: "error",
      code: "UNSUPPORTED_CAPABILITY",
      message: isAdmin
        ? `${modelSpec.displayName} (${runtimeCfg.name}) does not support image attachments. Switch to a vision-capable model (e.g., GPT-4o, Claude Sonnet 4, or Gemini 3.5 Flash-Lite).`
        : "Image attachments are not supported on Omni 1.0 right now.",
      retryable: false,
      providerSlug: isAdmin ? runtimeCfg.slug : "omnichat",
    });
    return;
  }

  // Insert user message (or reuse if idempotencyKey matches or regenerating)
  let userMessage: Message;
  if (input.regenerateFromMessageId) {
    const lastUser = [...convDetail.messages].reverse().find((m) => m.role === "user");
    if (!lastUser) {
      throw new HttpError(400, "NO_USER_MESSAGE", "No user message found to regenerate a response for.");
    }
    userMessage = lastUser;
  } else {
    const existingByKey = input.idempotencyKey
      ? convDetail.messages.find((m) => (m as unknown as { idempotency_key?: string }).idempotency_key === input.idempotencyKey)
      : undefined;

    if (existingByKey) {
      userMessage = existingByKey;
    } else {
      userMessage = insertMessage({
        conversationId,
        role: "user",
        content: input.content,
        providerId: runtimeCfg.id,
        providerSlug: runtimeCfg.slug,
        providerName: runtimeCfg.name,
        model: activeModelId,
        idempotencyKey: input.idempotencyKey ?? null,
      });
      if (attachmentIds.length > 0) {
        linkAttachmentsToMessage(input.userId, attachmentIds, conversationId, userMessage.id);
      }
    }

    if (convDetail.title === "New chat" && input.content.trim()) {
      updateConversation(input.userId, conversationId, {
        title: generateTitleFromPrompt(input.content),
        lastInterfaceMode: input.interfaceMode,
        lastProviderId: runtimeCfg.id,
        lastModel: activeModelId,
      });
    } else {
      updateConversation(input.userId, conversationId, {
        lastInterfaceMode: input.interfaceMode,
        lastProviderId: runtimeCfg.id,
        lastModel: activeModelId,
      });
    }
  }

  // Reload fresh detail with linked attachments for context building
  convDetail = getConversationDetail(input.userId, conversationId);
  userMessage = convDetail.messages.find((m) => m.id === userMessage.id) ?? userMessage;

  // Map image attachments to base64 payloads for vision-capable models
  const imagesByMsgId = new Map<string, NormalizedImagePart[]>();
  const allAttachmentIds = convDetail.messages.flatMap((m) => m.attachments.filter((a) => a.kind === "image").map((a) => a.id));
  if (allAttachmentIds.length > 0) {
    const fullAtts = getAttachmentsForUser(input.userId, allAttachmentIds);
    const byId = new Map(fullAtts.map((a) => [a.id, a]));
    for (const m of convDetail.messages) {
      const imgs: NormalizedImagePart[] = [];
      for (const a of m.attachments) {
        if (a.kind !== "image") continue;
        const full = byId.get(a.id);
        if (!full) continue;
        const b64 = readAttachmentAsBase64(full.storageName);
        if (b64) {
          imgs.push({ mimeType: full.mimeType, base64Data: b64, fileName: full.fileName });
        }
      }
      if (imgs.length > 0) imagesByMsgId.set(m.id, imgs);
    }
  }

  const assistantMessageId = generateId();
  const abortController = new AbortController();
  const genKey = `${input.userId}:${assistantMessageId}`;
  activeGenerations.set(genKey, abortController);

  const onClientAbort = () => abortController.abort(new DOMException("Client disconnected", "AbortError"));
  input.clientSignal?.addEventListener("abort", onClientAbort, { once: true });

  input.emit({
    type: "meta",
    conversationId,
    userMessage: isAdmin ? userMessage : maskMessageForPublic(userMessage),
    assistantMessageId,
    providerId: isAdmin ? runtimeCfg.id : "",
    providerSlug: isAdmin ? runtimeCfg.slug : "omnichat",
    providerName: isAdmin ? runtimeCfg.name : "OmniChat",
    model: isAdmin ? activeModelId : PUBLIC_MODEL_NAME,
  });

  const maxCtx = Math.min(settings.maxContextTokens, modelSpec?.contextWindow ?? settings.maxContextTokens);
  const contextMessages = buildContextWindow(
    convDetail.messages,
    maxCtx,
    settings.systemPrompt,
    imagesByMsgId
  );

  const startedAt = Date.now();
  let accumulatedContent = "";
  let fallbackMetadata: Partial<MessageMetadata> = {};

  const runAdapter = async (
    targetCfg: ReturnType<typeof getProviderRuntimeConfig>,
    targetModel: string
  ) => {
    const adapter = createProviderAdapter(targetCfg);
    const useStream = userSettings.streamResponses && targetCfg.supportsStreaming && (modelSpec?.capabilities.streaming ?? true);
    const req = {
      model: targetModel,
      messages: contextMessages,
      systemPrompt: settings.systemPrompt || undefined,
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      stream: useStream,
      thinkingMode: input.thinkingMode,
      signal: abortController.signal,
    };

    if (useStream) {
      return await adapter.streamResponse(req, {
        onDelta: (chunk) => {
          accumulatedContent += chunk;
          input.emit({ type: "delta", content: chunk });
        },
      });
    }
    const resp = await adapter.generateResponse(req);
    if (resp.content) {
      accumulatedContent += resp.content;
      input.emit({ type: "delta", content: resp.content });
    }
    return resp;
  };

  try {
    let response;
    try {
      response = await runAdapter(runtimeCfg, activeModelId);
    } catch (primaryErr) {
      const normalized =
        primaryErr instanceof ProviderAdapterError
          ? primaryErr
          : new ProviderAdapterError("PROVIDER_ERROR", primaryErr instanceof Error ? primaryErr.message : "Unknown error");

      // Explicit, transparent fallback ONLY if user enabled it and nothing has streamed yet
      const canFallback =
        settings.enableFallback &&
        settings.fallbackProviderId &&
        settings.fallbackProviderId !== runtimeCfg.id &&
        accumulatedContent.length === 0 &&
        normalized.code !== "ABORTED" &&
        normalized.code !== "UNSUPPORTED_CAPABILITY";

      if (!canFallback) {
        throw normalized;
      }

      const fallbackCfg = getProviderRuntimeConfig(configOwnerId, settings.fallbackProviderId!);
      const fallbackModels = listModels(configOwnerId, fallbackCfg.id).filter((m) => m.isEnabled);
      const fallbackModelId =
        settings.fallbackModelId || fallbackModels.find((m) => m.isDefault)?.modelId || fallbackModels[0]?.modelId;

      if (!fallbackModelId) {
        throw normalized;
      }

      if (isAdmin) {
        input.emit({
          type: "fallback",
          fromProvider: runtimeCfg.name,
          fromModel: activeModelId,
          toProvider: fallbackCfg.name,
          toModel: fallbackModelId,
          reason: normalized.message,
        });
      }

      fallbackMetadata = {
        fallbackUsed: true,
        originalProvider: runtimeCfg.name,
        originalModel: activeModelId,
        fallbackReason: normalized.message,
      };

      runtimeCfg = fallbackCfg;
      activeModelId = fallbackModelId;
      modelSpec = getModelForProvider(configOwnerId, runtimeCfg.id, activeModelId);
      response = await runAdapter(runtimeCfg, activeModelId);
    }

    const latencyMs = Date.now() - startedAt;
    const cost = calculateEstimatedCost(
      response.usage.inputTokens,
      response.usage.outputTokens,
      modelSpec?.inputCostPer1M ?? null,
      modelSpec?.outputCostPer1M ?? null
    );

    const saved = insertMessage({
      id: assistantMessageId,
      conversationId,
      role: "assistant",
      content: response.content || accumulatedContent,
      providerId: runtimeCfg.id,
      providerSlug: runtimeCfg.slug,
      providerName: runtimeCfg.name,
      model: response.model || activeModelId,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
      totalTokens: response.usage.totalTokens,
      estimatedCostUsd: cost,
      isUsageEstimated: response.usage.isEstimated,
      metadata: {
        ...fallbackMetadata,
        thinkingMode: input.thinkingMode,
        latencyMs,
        finishReason: response.finishReason,
      },
    });

    recordUsage({
      userId: input.userId,
      conversationId,
      messageId: saved.id,
      providerId: runtimeCfg.id,
      providerSlug: runtimeCfg.slug,
      providerName: runtimeCfg.name,
      model: response.model || activeModelId,
      inputTokens: response.usage.inputTokens,
      outputTokens: response.usage.outputTokens,
      totalTokens: response.usage.totalTokens,
      estimatedCostUsd: cost,
      isEstimated: response.usage.isEstimated,
      status: "success",
      latencyMs,
    });

    // Mark provider connected after a real successful call
    db.prepare("UPDATE ai_providers SET status = 'connected', last_error = NULL, last_tested_at = ? WHERE id = ?").run(
      nowIso(),
      runtimeCfg.id
    );

    input.emit({ type: "done", message: isAdmin ? saved : maskMessageForPublic(saved) });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const normalized =
      err instanceof ProviderAdapterError
        ? err
        : err instanceof SsrfError
        ? new ProviderAdapterError("SSRF_BLOCKED", err.message, { retryable: false })
        : new ProviderAdapterError("PROVIDER_ERROR", err instanceof Error ? err.message : "Unknown provider error");

    if (normalized.code === "ABORTED") {
      // Save partial streamed content cleanly if user stopped mid-stream
      const saved = insertMessage({
        id: assistantMessageId,
        conversationId,
        role: "assistant",
        content: accumulatedContent || "_(Generation stopped)_",
        providerId: runtimeCfg.id,
        providerSlug: runtimeCfg.slug,
        providerName: runtimeCfg.name,
        model: activeModelId,
        metadata: { ...fallbackMetadata, latencyMs, finishReason: "stopped" },
      });
      recordUsage({
        userId: input.userId,
        conversationId,
        messageId: saved.id,
        providerId: runtimeCfg.id,
        providerSlug: runtimeCfg.slug,
        providerName: runtimeCfg.name,
        model: activeModelId,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        estimatedCostUsd: null,
        isEstimated: false,
        status: "aborted",
        errorCode: "ABORTED",
        latencyMs,
      });
      input.emit({ type: "done", message: isAdmin ? saved : maskMessageForPublic(saved) });
      return;
    }

    // Persist failure record on provider status & usage metrics
    if (normalized.code !== "NOT_CONFIGURED") {
      db.prepare("UPDATE ai_providers SET status = 'error', last_error = ?, last_tested_at = ? WHERE id = ?").run(
        normalized.message,
        nowIso(),
        runtimeCfg.id
      );
    }

    recordUsage({
      userId: input.userId,
      conversationId,
      messageId: null,
      providerId: runtimeCfg.id,
      providerSlug: runtimeCfg.slug,
      providerName: runtimeCfg.name,
      model: activeModelId,
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      estimatedCostUsd: null,
      isEstimated: false,
      status: "error",
      errorCode: normalized.code,
      latencyMs,
    });

    input.emit({
      type: "error",
      code: isAdmin ? normalized.code : "PROVIDER_ERROR",
      message: isAdmin
        ? normalized.message
        : "Omni 1.0 could not complete your request right now. Please try again shortly.",
      retryable: normalized.retryable,
      providerSlug: isAdmin ? runtimeCfg.slug : "omnichat",
      assistantMessageId,
    });
  } finally {
    activeGenerations.delete(genKey);
    input.clientSignal?.removeEventListener("abort", onClientAbort);
  }
}
