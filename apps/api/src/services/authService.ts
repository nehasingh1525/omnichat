import type { User, UserRole, UserSettings } from "@omnichat/shared";
import { config } from "../config.js";
import { getDb, nowIso } from "../db/index.js";
import { HttpError } from "../middleware/error.js";
import {
  generateId,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../security/crypto.js";
import { seedDefaultProvidersForUser } from "./providerService.js";

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  password_hash: string | null;
  avatar_url: string | null;
  auth_provider: "local" | "google";
  google_sub: string | null;
  created_at: string;
  updated_at: string;
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === "admin" ? "admin" : "user",
    avatarUrl: row.avatar_url,
    authProvider: row.auth_provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getPrimaryAdminId(): string | null {
  const row = getDb()
    .prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1")
    .get() as { id: string } | undefined;
  return row?.id ?? null;
}

export function sanitizeSettingsForUser(settings: UserSettings, role: UserRole): UserSettings {
  if (role === "admin") return settings;
  return {
    ...settings,
    chatgptDefaultProviderId: null,
    chatgptDefaultModelId: null,
    claudeDefaultProviderId: null,
    claudeDefaultModelId: null,
    systemPrompt: "",
    maxContextTokens: 0,
    enableFallback: false,
    fallbackProviderId: null,
    fallbackModelId: null,
  };
}

export function ensureUserSettings(userId: string): UserSettings {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM user_settings WHERE user_id = ?")
    .get(userId) as Record<string, unknown> | undefined;

  if (!existing) {
    const now = nowIso();
    db.prepare(
      `INSERT INTO user_settings (user_id, interface_mode, theme, system_prompt, max_context_tokens, enable_fallback, stream_responses, send_on_enter, updated_at)
       VALUES (?, 'chatgpt', 'dark', '', 16000, 0, 1, 1, ?)`
    ).run(userId, now);
    return ensureUserSettings(userId);
  }

  return {
    userId: existing.user_id as string,
    interfaceMode: existing.interface_mode as "chatgpt" | "claude",
    theme: existing.theme as "dark" | "light" | "system",
    chatgptDefaultProviderId: (existing.chatgpt_default_provider_id as string | null) ?? null,
    chatgptDefaultModelId: (existing.chatgpt_default_model_id as string | null) ?? null,
    claudeDefaultProviderId: (existing.claude_default_provider_id as string | null) ?? null,
    claudeDefaultModelId: (existing.claude_default_model_id as string | null) ?? null,
    systemPrompt: (existing.system_prompt as string) ?? "",
    maxContextTokens: Number(existing.max_context_tokens ?? 16000),
    enableFallback: Boolean(existing.enable_fallback),
    fallbackProviderId: (existing.fallback_provider_id as string | null) ?? null,
    fallbackModelId: (existing.fallback_model_id as string | null) ?? null,
    streamResponses: Boolean(existing.stream_responses),
    sendOnEnter: Boolean(existing.send_on_enter),
    updatedAt: existing.updated_at as string,
  };
}

export function updateUserSettings(
  userId: string,
  patch: Partial<Omit<UserSettings, "userId" | "updatedAt">>
): UserSettings {
  const current = ensureUserSettings(userId);
  const now = nowIso();
  const db = getDb();

  db.prepare(
    `UPDATE user_settings SET
      interface_mode = ?,
      theme = ?,
      chatgpt_default_provider_id = ?,
      chatgpt_default_model_id = ?,
      claude_default_provider_id = ?,
      claude_default_model_id = ?,
      system_prompt = ?,
      max_context_tokens = ?,
      enable_fallback = ?,
      fallback_provider_id = ?,
      fallback_model_id = ?,
      stream_responses = ?,
      send_on_enter = ?,
      updated_at = ?
     WHERE user_id = ?`
  ).run(
    patch.interfaceMode ?? current.interfaceMode,
    patch.theme ?? current.theme,
    patch.chatgptDefaultProviderId !== undefined ? patch.chatgptDefaultProviderId : current.chatgptDefaultProviderId,
    patch.chatgptDefaultModelId !== undefined ? patch.chatgptDefaultModelId : current.chatgptDefaultModelId,
    patch.claudeDefaultProviderId !== undefined ? patch.claudeDefaultProviderId : current.claudeDefaultProviderId,
    patch.claudeDefaultModelId !== undefined ? patch.claudeDefaultModelId : current.claudeDefaultModelId,
    patch.systemPrompt !== undefined ? patch.systemPrompt : current.systemPrompt,
    patch.maxContextTokens ?? current.maxContextTokens,
    (patch.enableFallback ?? current.enableFallback) ? 1 : 0,
    patch.fallbackProviderId !== undefined ? patch.fallbackProviderId : current.fallbackProviderId,
    patch.fallbackModelId !== undefined ? patch.fallbackModelId : current.fallbackModelId,
    (patch.streamResponses ?? current.streamResponses) ? 1 : 0,
    (patch.sendOnEnter ?? current.sendOnEnter) ? 1 : 0,
    now,
    userId
  );

  return ensureUserSettings(userId);
}

export function createSession(
  userId: string,
  meta: { userAgent?: string; ipAddress?: string } = {}
): { token: string; expiresAt: Date } {
  const db = getDb();
  const token = generateOpaqueToken(32);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateId(),
    userId,
    tokenHash,
    meta.userAgent?.slice(0, 300) ?? null,
    meta.ipAddress?.slice(0, 64) ?? null,
    expiresAt.toISOString(),
    nowIso()
  );
  return { token, expiresAt };
}

export function revokeSessionById(userId: string, sessionId: string): void {
  getDb().prepare("DELETE FROM sessions WHERE id = ? AND user_id = ?").run(sessionId, userId);
}

export function listUserSessions(userId: string, currentSessionId?: string) {
  const rows = getDb()
    .prepare(
      `SELECT id, user_agent, ip_address, expires_at, created_at
       FROM sessions
       WHERE user_id = ? AND expires_at > ?
       ORDER BY created_at DESC`
    )
    .all(userId, nowIso()) as Array<{
    id: string;
    user_agent: string | null;
    ip_address: string | null;
    expires_at: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    userAgent: r.user_agent,
    ipAddress: r.ip_address,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
    isCurrent: r.id === currentSessionId,
  }));
}

export function registerUser(input: { email: string; name: string; password: string }): User {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    throw new HttpError(409, "EMAIL_EXISTS", "An account with this email already exists.");
  }

  const id = generateId();
  const now = nowIso();
  const passwordHash = hashPassword(input.password);
  const totalUsers = (db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number }).cnt;
  const role: UserRole =
    totalUsers === 0 || (config.adminEmail && email === config.adminEmail) ? "admin" : "user";

  db.prepare(
    `INSERT INTO users (id, email, name, role, password_hash, auth_provider, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'local', ?, ?)`
  ).run(id, email, input.name.trim(), role, passwordHash, now, now);

  if (role === "admin") {
    seedDefaultProvidersForUser(id);
  }
  ensureUserSettings(id);

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow;
  return mapUser(row);
}

export function loginUser(input: { email: string; password: string }): User {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as unknown as UserRow | undefined;
  if (!row || !row.password_hash || !verifyPassword(input.password, row.password_hash)) {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  }
  return mapUser(row);
}

export function findOrCreateGoogleUser(profile: {
  sub: string;
  email: string;
  name: string;
  avatarUrl?: string;
}): User {
  const db = getDb();
  const bySub = db.prepare("SELECT * FROM users WHERE google_sub = ?").get(profile.sub) as unknown as UserRow | undefined;
  if (bySub) return mapUser(bySub);

  const email = profile.email.trim().toLowerCase();
  const byEmail = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as unknown as UserRow | undefined;
  const now = nowIso();
  if (byEmail) {
    db.prepare("UPDATE users SET google_sub = ?, avatar_url = COALESCE(avatar_url, ?), updated_at = ? WHERE id = ?").run(
      profile.sub,
      profile.avatarUrl ?? null,
      now,
      byEmail.id
    );
    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(byEmail.id) as unknown as UserRow;
    return mapUser(updated);
  }

  const id = generateId();
  const totalUsers = (db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number }).cnt;
  const role: UserRole =
    totalUsers === 0 || (config.adminEmail && email === config.adminEmail) ? "admin" : "user";
  db.prepare(
    `INSERT INTO users (id, email, name, role, avatar_url, auth_provider, google_sub, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'google', ?, ?, ?)`
  ).run(id, email, profile.name.trim() || email.split("@")[0], role, profile.avatarUrl ?? null, profile.sub, now, now);

  if (role === "admin") {
    seedDefaultProvidersForUser(id);
  }
  ensureUserSettings(id);

  const created = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow;
  return mapUser(created);
}

export function updateProfile(userId: string, patch: { name?: string; avatarUrl?: string | null }): User {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as UserRow | undefined;
  if (!row) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  const now = nowIso();
  db.prepare("UPDATE users SET name = ?, avatar_url = ?, updated_at = ? WHERE id = ?").run(
    patch.name !== undefined ? patch.name.trim() : row.name,
    patch.avatarUrl !== undefined ? patch.avatarUrl : row.avatar_url,
    now,
    userId
  );
  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as UserRow;
  return mapUser(updated);
}

export function changePassword(userId: string, currentPassword: string, newPassword: string): void {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as UserRow | undefined;
  if (!row) throw new HttpError(404, "USER_NOT_FOUND", "User not found.");
  if (row.password_hash && !verifyPassword(currentPassword, row.password_hash)) {
    throw new HttpError(400, "INVALID_PASSWORD", "Current password is incorrect.");
  }
  const newHash = hashPassword(newPassword);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(newHash, nowIso(), userId);
}

export function createPasswordResetToken(emailInput: string): { resetToken?: string } {
  const db = getDb();
  const email = emailInput.trim().toLowerCase();
  const row = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
  if (!row) return {};

  const token = generateOpaqueToken(24);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(generateId(), row.id, tokenHash, expiresAt, nowIso());

  return { resetToken: token };
}

export function resetPasswordWithToken(token: string, newPassword: string): void {
  const db = getDb();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?`
    )
    .get(tokenHash) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;

  if (!row || row.used_at || row.expires_at < nowIso()) {
    throw new HttpError(400, "INVALID_RESET_TOKEN", "This password reset link is invalid or has expired.");
  }

  const now = nowIso();
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
      hashPassword(newPassword),
      now,
      row.user_id
    );
    db.prepare("UPDATE password_reset_tokens SET used_at = ? WHERE id = ?").run(now, row.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
