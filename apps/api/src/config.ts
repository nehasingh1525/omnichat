import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  PUBLIC_APP_URL: z.string().default("http://localhost:5173"),
  DATABASE_PATH: z.string().default("./data/omnichat.sqlite"),
  UPLOAD_DIR: z.string().default("./uploads"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().min(1).max(50).default(10),
  ENCRYPTION_KEY: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  ALLOW_LOCAL_CUSTOM_ENDPOINTS: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z
    .string()
    .default("http://localhost:3001/api/auth/google/callback"),
  ADMIN_EMAIL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  XAI_API_KEY: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;

function resolveEncryptionKey(): Buffer {
  const fromEnv = raw.ENCRYPTION_KEY?.trim();
  if (fromEnv && /^[0-9a-fA-F]{64}$/.test(fromEnv)) {
    return Buffer.from(fromEnv, "hex");
  }
  if (fromEnv && fromEnv.length >= 16) {
    return crypto.createHash("sha256").update(fromEnv).digest();
  }
  if (raw.NODE_ENV === "production") {
    throw new Error(
      "ENCRYPTION_KEY must be set in production (64 hex chars recommended)."
    );
  }
  if (raw.NODE_ENV === "test") {
    return crypto.createHash("sha256").update("omnichat-test-encryption-key-only").digest();
  }
  // Persist a local random dev key so encrypted API keys survive restarts in development
  const keyFile = path.resolve(process.cwd(), "data", ".dev-encryption-key");
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  if (fs.existsSync(keyFile)) {
    const saved = fs.readFileSync(keyFile, "utf8").trim();
    if (/^[0-9a-fA-F]{64}$/.test(saved)) {
      return Buffer.from(saved, "hex");
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, generated.toString("hex"), { mode: 0o600 });
  return generated;
}

export const config = {
  port: raw.PORT,
  nodeEnv: raw.NODE_ENV,
  isProd: raw.NODE_ENV === "production",
  isTest: raw.NODE_ENV === "test",
  corsOrigins: raw.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean),
  publicAppUrl: raw.PUBLIC_APP_URL.replace(/\/+$/, ""),
  databasePath: raw.DATABASE_PATH,
  uploadDir: raw.UPLOAD_DIR,
  maxUploadSizeBytes: raw.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
  encryptionKey: resolveEncryptionKey(),
  sessionCookieName: "omnichat_session",
  sessionTtlDays: 30,
  cookieSecure: raw.COOKIE_SECURE || raw.NODE_ENV === "production",
  allowLocalCustomEndpoints: raw.ALLOW_LOCAL_CUSTOM_ENDPOINTS ?? false,
  adminEmail: raw.ADMIN_EMAIL?.trim().toLowerCase() || null,
  google: {
    clientId: raw.GOOGLE_CLIENT_ID?.trim() || null,
    clientSecret: raw.GOOGLE_CLIENT_SECRET?.trim() || null,
    callbackUrl: raw.GOOGLE_CALLBACK_URL,
    isConfigured: Boolean(raw.GOOGLE_CLIENT_ID?.trim() && raw.GOOGLE_CLIENT_SECRET?.trim()),
  },
  systemProviderKeys: {
    openai: raw.OPENAI_API_KEY?.trim() || null,
    anthropic: raw.ANTHROPIC_API_KEY?.trim() || null,
    gemini: raw.GEMINI_API_KEY?.trim() || null,
    grok: raw.XAI_API_KEY?.trim() || null,
  },
};
