import React, { useEffect, useState } from "react";
import { Save, Trash2 } from "lucide-react";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { ExpandSidebarButton, Sidebar } from "../components/Sidebar";
import { api } from "../lib/api";
import { formatRelativeDate, getInitials } from "../lib/format";
import { useAppStore } from "../store/useAppStore";

export function ProfilePage() {
  const { user, setUser, addToast } = useAppStore();
  const [name, setName] = useState(user?.name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [sessions, setSessions] = useState<
    Array<{ id: string; userAgent: string | null; ipAddress: string | null; createdAt: string; isCurrent: boolean }>
  >([]);

  const loadSessions = () => {
    api.listSessions().then((r) => setSessions(r.sessions)).catch(() => {});
  };

  useEffect(() => {
    setName(user?.name || "");
    loadSessions();
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.updateProfile({ name });
      setUser(res.user);
      addToast("Profile updated", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to update profile", "error");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      addToast("Password changed successfully", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Password change failed", "error");
    }
  };

  return (
    <div className="flex h-full overflow-hidden" style={{ background: "var(--bg-main)" }}>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="flex h-14 shrink-0 items-center justify-between border-b px-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2">
            <ExpandSidebarButton />
            <h1 className="font-display text-lg font-semibold">Account Profile</h1>
          </div>
          <ModeSwitcher compact />
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-2xl space-y-6 pb-12">
            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="space-y-4 rounded-2xl border p-5"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-full text-base font-semibold text-white"
                  style={{ background: "var(--avatar-bg)" }}
                >
                  {getInitials(user?.name)}
                </div>
                <div>
                  <div className="font-medium">{user?.name}</div>
                  <div className="text-xs" style={{ color: "var(--text-muted)" }}>{user?.email}</div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Display Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                  style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-white"
                style={{ background: "var(--accent)" }}
              >
                <Save className="h-3.5 w-3.5" /> Update profile
              </button>
            </form>

            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="space-y-3 rounded-2xl border p-5"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}
            >
              <h2 className="text-sm font-semibold">Security & Password</h2>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>Current Password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                  style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: "var(--text-secondary)" }}>New Password</label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                  style={{ background: "var(--bg-pill)", borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                />
              </div>
              <button
                type="submit"
                className="rounded-xl border px-4 py-2 text-xs font-medium hover:bg-white/5"
                style={{ borderColor: "var(--border-default)" }}
              >
                Change password
              </button>
            </form>

            <div className="space-y-3 rounded-2xl border p-5" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-default)" }}>
              <h2 className="text-sm font-semibold">Active Sessions</h2>
              <div className="space-y-2">
                {sessions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs" style={{ borderColor: "var(--border-subtle)" }}>
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {s.userAgent || "Browser session"} {s.isCurrent && <span className="text-emerald-400">(Current)</span>}
                      </div>
                      <div style={{ color: "var(--text-muted)" }}>
                        {s.ipAddress || "Unknown IP"} · Signed in {formatRelativeDate(s.createdAt)}
                      </div>
                    </div>
                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.revokeSession(s.id);
                          loadSessions();
                          addToast("Session revoked", "info");
                        }}
                        className="rounded-lg p-1.5 text-red-400 hover:bg-red-500/10"
                        title="Revoke session"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
