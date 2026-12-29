import React, { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { OmniChatMark, WarmStarburst } from "../components/BrandIcons";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { api } from "../lib/api";
import { useAppStore } from "../store/useAppStore";

type AuthView = "login" | "register" | "forgot" | "reset";

export function AuthPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const resetTokenParam = params.get("resetToken");
  const oauthError = params.get("error");

  const { setAuth, interfaceMode } = useAppStore();
  const [view, setView] = useState<AuthView>(resetTokenParam ? "reset" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState(resetTokenParam || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    oauthError ? "Google sign-in could not be completed. Please try again or use email/password." : null
  );
  const [info, setInfo] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    api
      .authStatus()
      .then((s) => setGoogleEnabled(s.googleEnabled))
      .catch(() => setGoogleEnabled(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (view === "login") {
        const res = await api.login({ email, password });
        await setAuth(res.user, res.settings);
        navigate("/", { replace: true });
      } else if (view === "register") {
        const res = await api.register({ name, email, password });
        await setAuth(res.user, res.settings);
        navigate("/", { replace: true });
      } else if (view === "forgot") {
        const res = await api.forgotPassword(email);
        setInfo(
          res.devResetToken
            ? `${res.message} (Dev token: ${res.devResetToken})`
            : res.message
        );
        if (res.devResetToken) setResetToken(res.devResetToken);
      } else if (view === "reset") {
        const res = await api.resetPassword({ token: resetToken, newPassword: password });
        setInfo(res.message);
        setPassword("");
        setView("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex min-h-full flex-col items-center justify-center px-4 py-10"
      style={{ background: "var(--bg-main)", color: "var(--text-primary)" }}
    >
      <div className="fixed right-4 top-4">
        <ModeSwitcher compact />
      </div>

      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex items-center gap-2.5">
            {interfaceMode === "claude" ? (
              <WarmStarburst className="h-9 w-9" />
            ) : (
              <OmniChatMark className="h-8 w-8" />
            )}
            <span className="font-display text-3xl font-semibold tracking-tight">OmniChat AI</span>
          </div>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            One unified conversation workspace across OpenAI, Anthropic, Gemini, Grok, and custom APIs.
          </p>
        </div>

        <div
          className="rounded-3xl border p-6 shadow-2xl"
          style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
        >
          <div className="mb-5">
            <h1 className="font-display text-xl font-semibold">
              {view === "login"
                ? "Sign in to your workspace"
                : view === "register"
                ? "Create your account"
                : view === "forgot"
                ? "Reset your password"
                : "Set a new password"}
            </h1>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
              Your conversations and encrypted API keys remain isolated to your account.
            </p>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 break-all">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{info}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {view === "register" && (
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Full name
                </label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Sharma"
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2"
                  style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                />
              </div>
            )}

            {view === "reset" && (
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Reset token
                </label>
                <input
                  required
                  type="text"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset token"
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none font-mono-code"
                  style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                />
              </div>
            )}

            {(view === "login" || view === "register" || view === "forgot") && (
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Email address
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                  style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                />
              </div>
            )}

            {(view === "login" || view === "register" || view === "reset") && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                    {view === "reset" ? "New password" : "Password"}
                  </label>
                  {view === "login" && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfo(null);
                        setView("forgot");
                      }}
                      className="text-xs hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                  style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              style={{ background: "var(--accent)" }}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>
                    {view === "login"
                      ? "Sign in"
                      : view === "register"
                      ? "Create account"
                      : view === "forgot"
                      ? "Send reset link"
                      : "Update password"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {(view === "login" || view === "register") && (
            <>
              <div className="my-4 flex items-center gap-3 text-[11px]" style={{ color: "var(--text-muted)" }}>
                <div className="h-px flex-1" style={{ background: "var(--border-subtle)" }} />
                <span>OR</span>
                <div className="h-px flex-1" style={{ background: "var(--border-subtle)" }} />
              </div>

              <button
                type="button"
                disabled={!googleEnabled}
                onClick={() => {
                  window.location.href = "/api/auth/google";
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 hover:bg-white/5"
                style={{ borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                title={
                  googleEnabled
                    ? "Continue with Google"
                    : "Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable Google OAuth"
                }
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z" />
                  <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z" />
                  <path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z" />
                  <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c1-2.9 3.6-4.9 6.8-4.9z" />
                </svg>
                <span>{googleEnabled ? "Continue with Google" : "Google OAuth (configure in .env)"}</span>
              </button>
            </>
          )}

          <div className="mt-5 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
            {view === "login" ? (
              <>
                New to OmniChat AI?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfo(null);
                    setView("register");
                  }}
                  className="font-medium hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfo(null);
                    setView("login");
                  }}
                  className="font-medium hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  Back to sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
