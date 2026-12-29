import type { Request, Response, NextFunction } from "express";
import type { User, UserRole } from "@omnichat/shared";
import { config } from "../config.js";
import { getDb, nowIso } from "../db/index.js";
import { hashToken } from "../security/crypto.js";

declare global {
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
    }
  }
}

interface SessionUserRow {
  session_id: string;
  expires_at: string;
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatar_url: string | null;
  auth_provider: "local" | "google";
  created_at: string;
  updated_at: string;
}

export function extractSessionToken(req: Request): string | null {
  const fromCookie = req.cookies?.[config.sessionCookieName];
  if (typeof fromCookie === "string" && fromCookie.length > 0) {
    return fromCookie;
  }
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }
  return null;
}

export function attachOptionalUser(req: Request, _res: Response, next: NextFunction): void {
  const token = extractSessionToken(req);
  if (!token) {
    next();
    return;
  }
  const tokenHash = hashToken(token);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at,
              u.id, u.email, u.name, u.role, u.avatar_url, u.auth_provider, u.created_at, u.updated_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as SessionUserRow | undefined;

  if (row && row.expires_at > nowIso()) {
    req.sessionId = row.session_id;
    req.user = {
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
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  attachOptionalUser(req, res, () => {
    if (!req.user) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required. Please sign in to continue.",
        },
      });
      return;
    }
    next();
  });
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== "admin") {
      res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: "Administrator access required for this resource.",
        },
      });
      return;
    }
    next();
  });
}
