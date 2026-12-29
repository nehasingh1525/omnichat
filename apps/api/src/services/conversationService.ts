import {
  PUBLIC_MODEL_NAME,
  type Attachment,
  type Conversation,
  type ConversationDetail,
  type InterfaceMode,
  type Message,
  type MessageMetadata,
  type MessageRole,
} from "@omnichat/shared";
import { getDb, nowIso } from "../db/index.js";
import { HttpError } from "../middleware/error.js";
import { generateId, generateOpaqueToken } from "../security/crypto.js";

export function maskMessageForPublic(msg: Message): Message {
  return {
    ...msg,
    providerId: null,
    providerSlug: "omnichat",
    providerName: "OmniChat",
    model: PUBLIC_MODEL_NAME,
    usage: null,
    metadata: msg.metadata
      ? {
          feedback: msg.metadata.feedback ?? null,
          finishReason: msg.metadata.finishReason,
          thinkingMode: msg.metadata.thinkingMode,
        }
      : null,
  };
}

export function maskConversationForPublic(conv: Conversation): Conversation {
  return {
    ...conv,
    lastProviderId: null,
    lastModel: conv.lastModel ? PUBLIC_MODEL_NAME : null,
  };
}

export function maskConversationDetailForPublic<T extends Omit<ConversationDetail, "userId">>(conv: T): T {
  return {
    ...conv,
    lastProviderId: null,
    lastModel: conv.lastModel ? PUBLIC_MODEL_NAME : null,
    messages: conv.messages.map(maskMessageForPublic),
  };
}

function parseJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function mapAttachmentRow(row: Record<string, unknown>): Attachment {
  return {
    id: row.id as string,
    messageId: (row.message_id as string | null) ?? null,
    conversationId: (row.conversation_id as string | null) ?? null,
    fileName: row.file_name as string,
    mimeType: row.mime_type as string,
    sizeBytes: Number(row.size_bytes),
    kind: row.kind as Attachment["kind"],
    extractedText: (row.extracted_text as string | null) ?? null,
    createdAt: row.created_at as string,
    url: `/api/attachments/${row.id}/file`,
  };
}

function mapConversationRow(row: Record<string, unknown>): Conversation {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    title: row.title as string,
    isPinned: Boolean(row.is_pinned),
    isArchived: Boolean(row.is_archived),
    shareToken: (row.share_token as string | null) ?? null,
    lastInterfaceMode: (row.last_interface_mode as InterfaceMode) ?? "chatgpt",
    lastProviderId: (row.last_provider_id as string | null) ?? null,
    lastModel: (row.last_model as string | null) ?? null,
    messageCount: row.message_count !== undefined ? Number(row.message_count) : undefined,
    preview: (row.preview as string | null) ?? undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    lastMessageAt: row.last_message_at as string,
  };
}

function mapMessageRow(row: Record<string, unknown>, attachments: Attachment[] = []): Message {
  const hasUsage =
    row.input_tokens !== null || row.output_tokens !== null || row.total_tokens !== null;
  return {
    id: row.id as string,
    conversationId: row.conversation_id as string,
    role: row.role as MessageRole,
    content: row.content as string,
    providerId: (row.provider_id as string | null) ?? null,
    providerSlug: (row.provider_slug as string | null) ?? null,
    providerName: (row.provider_name as string | null) ?? null,
    model: (row.model as string | null) ?? null,
    sequence: Number(row.sequence),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    usage: hasUsage
      ? {
          inputTokens: row.input_tokens !== null ? Number(row.input_tokens) : null,
          outputTokens: row.output_tokens !== null ? Number(row.output_tokens) : null,
          totalTokens: row.total_tokens !== null ? Number(row.total_tokens) : null,
          estimatedCostUsd: row.estimated_cost_usd !== null ? Number(row.estimated_cost_usd) : null,
          isEstimated: Boolean(row.is_usage_estimated),
        }
      : null,
    metadata: parseJson<MessageMetadata>(row.metadata_json as string | null),
    attachments,
  };
}

export function listConversations(
  userId: string,
  opts: { search?: string; archived?: boolean; limit?: number; offset?: number } = {}
): { items: Conversation[]; total: number } {
  const db = getDb();
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const archivedFlag = opts.archived ? 1 : 0;
  const search = opts.search?.trim();

  if (search) {
    const like = `%${search}%`;
    const rows = db
      .prepare(
        `SELECT DISTINCT c.*,
          (SELECT COUNT(*) FROM messages m2 WHERE m2.conversation_id = c.id) AS message_count,
          (SELECT substr(m3.content, 1, 120) FROM messages m3 WHERE m3.conversation_id = c.id ORDER BY m3.sequence DESC LIMIT 1) AS preview
         FROM conversations c
         LEFT JOIN messages m ON m.conversation_id = c.id
         WHERE c.user_id = ? AND c.is_archived = ?
           AND (c.title LIKE ? OR m.content LIKE ?)
         ORDER BY c.is_pinned DESC, c.last_message_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(userId, archivedFlag, like, like, limit, offset) as Array<Record<string, unknown>>;

    const total = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT c.id) AS cnt
           FROM conversations c
           LEFT JOIN messages m ON m.conversation_id = c.id
           WHERE c.user_id = ? AND c.is_archived = ?
             AND (c.title LIKE ? OR m.content LIKE ?)`
        )
        .get(userId, archivedFlag, like, like) as { cnt: number }
    ).cnt;

    return { items: rows.map(mapConversationRow), total };
  }

  const rows = db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM messages m2 WHERE m2.conversation_id = c.id) AS message_count,
        (SELECT substr(m3.content, 1, 120) FROM messages m3 WHERE m3.conversation_id = c.id ORDER BY m3.sequence DESC LIMIT 1) AS preview
       FROM conversations c
       WHERE c.user_id = ? AND c.is_archived = ?
       ORDER BY c.is_pinned DESC, c.last_message_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(userId, archivedFlag, limit, offset) as Array<Record<string, unknown>>;

  const total = (
    db
      .prepare("SELECT COUNT(*) AS cnt FROM conversations WHERE user_id = ? AND is_archived = ?")
      .get(userId, archivedFlag) as { cnt: number }
  ).cnt;

  return { items: rows.map(mapConversationRow), total };
}

export function createConversation(
  userId: string,
  input: {
    title?: string;
    interfaceMode?: InterfaceMode;
    providerId?: string | null;
    model?: string | null;
  } = {}
): Conversation {
  const db = getDb();
  const id = generateId();
  const now = nowIso();
  db.prepare(
    `INSERT INTO conversations (
      id, user_id, title, is_pinned, is_archived, last_interface_mode, last_provider_id, last_model,
      created_at, updated_at, last_message_at
    ) VALUES (?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    input.title?.trim() || "New chat",
    input.interfaceMode ?? "chatgpt",
    input.providerId ?? null,
    input.model ?? null,
    now,
    now,
    now
  );
  const row = db.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as Record<string, unknown>;
  return mapConversationRow(row);
}

export function getConversationDetail(userId: string, conversationId: string): ConversationDetail {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM conversations WHERE id = ? AND user_id = ?")
    .get(conversationId, userId) as Record<string, unknown> | undefined;
  if (!row) {
    throw new HttpError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
  }

  const messageRows = db
    .prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY sequence ASC")
    .all(conversationId) as Array<Record<string, unknown>>;

  const attachmentRows = db
    .prepare("SELECT * FROM attachments WHERE conversation_id = ? AND message_id IS NOT NULL ORDER BY created_at ASC")
    .all(conversationId) as Array<Record<string, unknown>>;

  const attachmentsByMsg = new Map<string, Attachment[]>();
  for (const ar of attachmentRows) {
    const mid = ar.message_id as string;
    const list = attachmentsByMsg.get(mid) ?? [];
    list.push(mapAttachmentRow(ar));
    attachmentsByMsg.set(mid, list);
  }

  return {
    ...mapConversationRow(row),
    messages: messageRows.map((mr) => mapMessageRow(mr, attachmentsByMsg.get(mr.id as string) ?? [])),
  };
}

export function updateConversation(
  userId: string,
  conversationId: string,
  patch: {
    title?: string;
    isPinned?: boolean;
    isArchived?: boolean;
    lastInterfaceMode?: InterfaceMode;
    lastProviderId?: string | null;
    lastModel?: string | null;
  }
): Conversation {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM conversations WHERE id = ? AND user_id = ?")
    .get(conversationId, userId) as Record<string, unknown> | undefined;
  if (!existing) throw new HttpError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");

  db.prepare(
    `UPDATE conversations SET
      title = ?, is_pinned = ?, is_archived = ?, last_interface_mode = ?,
      last_provider_id = ?, last_model = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    patch.title !== undefined ? patch.title.trim().slice(0, 140) || "Untitled chat" : String(existing.title),
    patch.isPinned !== undefined ? (patch.isPinned ? 1 : 0) : Number(existing.is_pinned),
    patch.isArchived !== undefined ? (patch.isArchived ? 1 : 0) : Number(existing.is_archived),
    patch.lastInterfaceMode ?? String(existing.last_interface_mode),
    patch.lastProviderId !== undefined ? patch.lastProviderId : (existing.last_provider_id as string | null),
    patch.lastModel !== undefined ? patch.lastModel : (existing.last_model as string | null),
    nowIso(),
    conversationId,
    userId
  );

  const updated = db.prepare("SELECT * FROM conversations WHERE id = ?").get(conversationId) as Record<string, unknown>;
  return mapConversationRow(updated);
}

export function deleteConversation(userId: string, conversationId: string): void {
  const res = getDb()
    .prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?")
    .run(conversationId, userId);
  if (Number(res.changes) === 0) {
    throw new HttpError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");
  }
}

export function toggleConversationShare(userId: string, conversationId: string, enable: boolean): Conversation {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM conversations WHERE id = ? AND user_id = ?")
    .get(conversationId, userId) as Record<string, unknown> | undefined;
  if (!existing) throw new HttpError(404, "CONVERSATION_NOT_FOUND", "Conversation not found.");

  const token = enable ? ((existing.share_token as string | null) ?? generateOpaqueToken(18)) : null;
  db.prepare("UPDATE conversations SET share_token = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(
    token,
    nowIso(),
    conversationId,
    userId
  );
  const updated = db.prepare("SELECT * FROM conversations WHERE id = ?").get(conversationId) as Record<string, unknown>;
  return mapConversationRow(updated);
}

export function getSharedConversationByToken(shareToken: string): Omit<ConversationDetail, "userId"> {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM conversations WHERE share_token = ?")
    .get(shareToken) as Record<string, unknown> | undefined;
  if (!row) {
    throw new HttpError(404, "SHARE_NOT_FOUND", "Shared conversation not found or sharing has been revoked.");
  }

  const messageRows = db
    .prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY sequence ASC")
    .all(row.id as string) as Array<Record<string, unknown>>;

  const mapped = mapConversationRow(row);
  return {
    id: mapped.id,
    title: mapped.title,
    isPinned: false,
    isArchived: false,
    shareToken: mapped.shareToken,
    lastInterfaceMode: mapped.lastInterfaceMode,
    lastProviderId: mapped.lastProviderId,
    lastModel: mapped.lastModel,
    createdAt: mapped.createdAt,
    updatedAt: mapped.updatedAt,
    lastMessageAt: mapped.lastMessageAt,
    messages: messageRows.map((mr) => mapMessageRow(mr, [])),
  };
}

export function getNextSequence(conversationId: string): number {
  const row = getDb()
    .prepare("SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM messages WHERE conversation_id = ?")
    .get(conversationId) as { max_seq: number };
  return Number(row.max_seq) + 1;
}

export function insertMessage(input: {
  id?: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  providerId?: string | null;
  providerSlug?: string | null;
  providerName?: string | null;
  model?: string | null;
  sequence?: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  estimatedCostUsd?: number | null;
  isUsageEstimated?: boolean;
  metadata?: MessageMetadata | null;
  idempotencyKey?: string | null;
}): Message {
  const db = getDb();
  const id = input.id ?? generateId();
  const seq = input.sequence ?? getNextSequence(input.conversationId);
  const now = nowIso();

  db.prepare(
    `INSERT INTO messages (
      id, conversation_id, role, content, provider_id, provider_slug, provider_name, model,
      sequence, input_tokens, output_tokens, total_tokens, estimated_cost_usd, is_usage_estimated,
      metadata_json, idempotency_key, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.conversationId,
    input.role,
    input.content,
    input.providerId ?? null,
    input.providerSlug ?? null,
    input.providerName ?? null,
    input.model ?? null,
    seq,
    input.inputTokens ?? null,
    input.outputTokens ?? null,
    input.totalTokens ?? null,
    input.estimatedCostUsd ?? null,
    input.isUsageEstimated ? 1 : 0,
    input.metadata ? JSON.stringify(input.metadata) : null,
    input.idempotencyKey ?? null,
    now,
    now
  );

  db.prepare("UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?").run(
    now,
    now,
    input.conversationId
  );

  const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as Record<string, unknown>;
  return mapMessageRow(row, []);
}

export function updateMessageFeedback(
  userId: string,
  messageId: string,
  feedback: "up" | "down" | null
): Message {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.* FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = ? AND c.user_id = ?`
    )
    .get(messageId, userId) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, "MESSAGE_NOT_FOUND", "Message not found.");

  const meta = parseJson<MessageMetadata>(row.metadata_json as string | null) ?? {};
  meta.feedback = feedback;
  db.prepare("UPDATE messages SET metadata_json = ?, updated_at = ? WHERE id = ?").run(
    JSON.stringify(meta),
    nowIso(),
    messageId
  );
  const updated = db.prepare("SELECT * FROM messages WHERE id = ?").get(messageId) as Record<string, unknown>;
  return mapMessageRow(updated, []);
}

export function generateTitleFromPrompt(content: string): string {
  const cleaned = content.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New chat";
  if (cleaned.length <= 52) return cleaned;
  return cleaned.slice(0, 49).trimEnd() + "...";
}

export function searchMessagesInConversation(
  userId: string,
  conversationId: string,
  query: string
): Message[] {
  const detail = getConversationDetail(userId, conversationId);
  const q = query.trim().toLowerCase();
  if (!q) return detail.messages;
  return detail.messages.filter((m) => m.content.toLowerCase().includes(q));
}
