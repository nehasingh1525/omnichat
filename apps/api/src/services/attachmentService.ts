import fs from "node:fs";
import path from "node:path";
import type { Attachment } from "@omnichat/shared";
import { config } from "../config.js";
import { getDb, nowIso } from "../db/index.js";
import { HttpError } from "../middleware/error.js";
import { generateId } from "../security/crypto.js";
import { mapAttachmentRow } from "./conversationService.js";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "text/javascript",
  "application/javascript",
  "text/typescript",
  "text/html",
  "text/css",
]);

function detectKind(mimeType: string, fileName: string): Attachment["kind"] {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "application/pdf" || fileName.toLowerCase().endsWith(".pdf")) return "pdf";
  if (
    mimeType.startsWith("text/") ||
    mimeType === "application/json" ||
    /\.(md|txt|csv|json|ts|tsx|js|jsx|py|go|rs|java|yaml|yml|xml|sql|sh|log)$/i.test(fileName)
  ) {
    return "text";
  }
  return "other";
}

function getUploadDir(): string {
  const resolved = path.resolve(config.uploadDir);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export async function saveUploadedAttachment(
  userId: string,
  file: Express.Multer.File,
  conversationId?: string | null
): Promise<Attachment> {
  const safeName = path.basename(file.originalname || "file").replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  const kind = detectKind(file.mimetype, safeName);

  if (kind === "other" && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
    throw new HttpError(
      400,
      "UNSUPPORTED_FILE_TYPE",
      `Unsupported file type (${file.mimetype}). Allowed: PNG, JPEG, WebP, GIF, PDF, TXT, Markdown, CSV, JSON, and code files.`
    );
  }

  let extractedText: string | null = null;
  if (kind === "pdf") {
    try {
      // Import pdf-parse implementation directly to avoid its debug file load in ESM
      const pdfParseModule = await import("pdf-parse/lib/pdf-parse.js");
      const pdfParse = (pdfParseModule.default ?? pdfParseModule) as (buf: Buffer) => Promise<{ text: string }>;
      const parsed = await pdfParse(file.buffer);
      extractedText = (parsed.text || "").trim().slice(0, 120_000);
    } catch {
      extractedText = null;
    }
  } else if (kind === "text") {
    extractedText = file.buffer.toString("utf8").slice(0, 120_000);
  }

  const id = generateId();
  const ext = path.extname(safeName).toLowerCase().replace(/[^a-z0-9.]/g, "").slice(0, 10);
  const storageName = `${id}${ext}`;
  const fullPath = path.join(getUploadDir(), storageName);
  fs.writeFileSync(fullPath, file.buffer);

  const db = getDb();
  db.prepare(
    `INSERT INTO attachments (
      id, user_id, conversation_id, message_id, file_name, storage_name, mime_type, size_bytes, kind, extracted_text, created_at
    ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    conversationId ?? null,
    safeName,
    storageName,
    file.mimetype,
    file.size,
    kind,
    extractedText,
    nowIso()
  );

  const row = db.prepare("SELECT * FROM attachments WHERE id = ?").get(id) as Record<string, unknown>;
  return mapAttachmentRow(row);
}

export function getAttachmentsForUser(userId: string, attachmentIds: string[]): Array<Attachment & { storageName: string }> {
  if (attachmentIds.length === 0) return [];
  const db = getDb();
  const placeholders = attachmentIds.map(() => "?").join(",");
  const rows = db
    .prepare(`SELECT * FROM attachments WHERE user_id = ? AND id IN (${placeholders})`)
    .all(userId, ...attachmentIds) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    ...mapAttachmentRow(r),
    storageName: r.storage_name as string,
  }));
}

export function linkAttachmentsToMessage(
  userId: string,
  attachmentIds: string[],
  conversationId: string,
  messageId: string
): void {
  if (attachmentIds.length === 0) return;
  const db = getDb();
  const stmt = db.prepare(
    `UPDATE attachments SET conversation_id = ?, message_id = ? WHERE id = ? AND user_id = ?`
  );
  for (const id of attachmentIds) {
    stmt.run(conversationId, messageId, id, userId);
  }
}

export function readAttachmentFile(
  userId: string,
  attachmentId: string
): { filePath: string; mimeType: string; fileName: string } {
  const row = getDb()
    .prepare("SELECT * FROM attachments WHERE id = ? AND user_id = ?")
    .get(attachmentId, userId) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found.");

  const uploadDir = getUploadDir();
  const storageName = path.basename(row.storage_name as string);
  const fullPath = path.resolve(uploadDir, storageName);
  if (!fullPath.startsWith(uploadDir)) {
    throw new HttpError(403, "FORBIDDEN", "Invalid attachment path.");
  }
  if (!fs.existsSync(fullPath)) {
    throw new HttpError(404, "FILE_MISSING", "Attachment file no longer exists on disk.");
  }
  return {
    filePath: fullPath,
    mimeType: row.mime_type as string,
    fileName: row.file_name as string,
  };
}

export function readAttachmentAsBase64(storageName: string): string | null {
  const uploadDir = getUploadDir();
  const fullPath = path.resolve(uploadDir, path.basename(storageName));
  if (!fullPath.startsWith(uploadDir) || !fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath).toString("base64");
}
