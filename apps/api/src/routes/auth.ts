import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";
import { createRateLimiter } from "../security/rateLimit.js";
import { generateOpaqueToken } from "../security/crypto.js";
import {
  changePassword,
  createPasswordResetToken,
  createSession,
  ensureUserSettings,
  findOrCreateGoogleUser,
  listUserSessions,
  loginUser,
  registerUser,
  resetPasswordWithToken,
  revokeSessionById,
  sanitizeSettingsForUser,
  updateProfile,
} from "../services/authService.js";

const router = Router();
const authLimiter = createRateLimiter({ windowMs: 60_000, max: 25, keyPrefix: "auth" });

const registerSchema = z.object({
  email: z.string().email().max(200),
  name: z.string().min(1).max(100),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(128),
});

function setSessionCookie(res: import("express").Response, token: string, expiresAt: Date): void {
  res.cookie(config.sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    expires: expiresAt,
  });
}

router.get("/providers/status", (_req, res) => {
  res.json({
    googleEnabled: config.google.isConfigured,
    allowLocalCustomEndpoints: config.allowLocalCustomEndpoints,
  });
});

router.post("/register", authLimiter, (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const user = registerUser(input);
    const session = createSession(user.id, {
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    setSessionCookie(res, session.token, session.expiresAt);
    const settings = sanitizeSettingsForUser(ensureUserSettings(user.id), user.role);
    res.status(201).json({ user, settings });
  } catch (err) {
    next(err);
  }
});

router.post("/login", authLimiter, (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = loginUser(input);
    const session = createSession(user.id, {
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    setSessionCookie(res, session.token, session.expiresAt);
    const settings = sanitizeSettingsForUser(ensureUserSettings(user.id), user.role);
    res.json({ user, settings });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", requireAuth, (req, res) => {
  if (req.user && req.sessionId) {
    revokeSessionById(req.user.id, req.sessionId);
  }
  res.clearCookie(config.sessionCookieName, { path: "/" });
  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  const settings = sanitizeSettingsForUser(ensureUserSettings(req.user!.id), req.user!.role);
  res.json({ user: req.user, settings });
});

router.patch("/profile", requireAuth, (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(1).max(100).optional(),
      avatarUrl: z.string().url().max(500).nullable().optional(),
    });
    const patch = schema.parse(req.body);
    const user = updateProfile(req.user!.id, patch);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.post("/change-password", requireAuth, authLimiter, (req, res, next) => {
  try {
    const schema = z.object({
      currentPassword: z.string().max(128).default(""),
      newPassword: z.string().min(8).max(128),
    });
    const body = schema.parse(req.body);
    changePassword(req.user!.id, body.currentPassword, body.newPassword);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get("/sessions", requireAuth, (req, res) => {
  const sessions = listUserSessions(req.user!.id, req.sessionId);
  res.json({ sessions });
});

router.delete("/sessions/:id", requireAuth, (req, res) => {
  revokeSessionById(req.user!.id, String(req.params.id));
  res.json({ ok: true });
});

router.post("/forgot-password", authLimiter, (req, res, next) => {
  try {
    const schema = z.object({ email: z.string().email().max(200) });
    const { email } = schema.parse(req.body);
    const { resetToken } = createPasswordResetToken(email);
    // In production send email via SMTP; in dev return preview token notice in server log
    if (resetToken && !config.isProd) {
      console.info(`[Dev Password Reset] ${config.publicAppUrl}/auth?resetToken=${resetToken}`);
    }
    res.json({
      ok: true,
      message: "If an account exists for that email, a password reset link has been generated.",
      ...(resetToken && !config.isProd ? { devResetToken: resetToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/reset-password", authLimiter, (req, res, next) => {
  try {
    const schema = z.object({
      token: z.string().min(10).max(200),
      newPassword: z.string().min(8).max(128),
    });
    const { token, newPassword } = schema.parse(req.body);
    resetPasswordWithToken(token, newPassword);
    res.json({ ok: true, message: "Password updated. Please sign in with your new password." });
  } catch (err) {
    next(err);
  }
});

// Google OAuth 2.0 flow
const oauthStates = new Map<string, number>();

router.get("/google", (_req, res) => {
  if (!config.google.isConfigured) {
    res.status(501).json({
      error: {
        code: "OAUTH_NOT_CONFIGURED",
        message: "Google OAuth is not configured on this server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.",
      },
    });
    return;
  }
  const state = generateOpaqueToken(16);
  oauthStates.set(state, Date.now() + 10 * 60_000);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.google.clientId!);
  url.searchParams.set("redirect_uri", config.google.callbackUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("access_type", "online");
  res.redirect(url.toString());
});

router.get("/google/callback", async (req, res) => {
  try {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const exp = oauthStates.get(state);
    oauthStates.delete(state);

    if (!config.google.isConfigured || !code || !exp || exp < Date.now()) {
      res.redirect(`${config.publicAppUrl}/auth?error=oauth_failed`);
      return;
    }

    const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.google.clientId!,
        client_secret: config.google.clientSecret!,
        redirect_uri: config.google.callbackUrl,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResp.ok) {
      res.redirect(`${config.publicAppUrl}/auth?error=oauth_token`);
      return;
    }
    const tokenData = (await tokenResp.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      res.redirect(`${config.publicAppUrl}/auth?error=oauth_token`);
      return;
    }

    const profileResp = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileResp.ok) {
      res.redirect(`${config.publicAppUrl}/auth?error=oauth_profile`);
      return;
    }
    const profile = (await profileResp.json()) as {
      sub: string;
      email: string;
      name?: string;
      picture?: string;
    };

    const user = findOrCreateGoogleUser({
      sub: profile.sub,
      email: profile.email,
      name: profile.name || profile.email.split("@")[0],
      avatarUrl: profile.picture,
    });

    const session = createSession(user.id, {
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    setSessionCookie(res, session.token, session.expiresAt);
    res.redirect(config.publicAppUrl);
  } catch {
    res.redirect(`${config.publicAppUrl}/auth?error=oauth_failed`);
  }
});

export default router;
