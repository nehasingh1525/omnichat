import React, { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { SearchModal } from "./components/SearchModal";
import { ToastContainer } from "./components/ToastContainer";
import { AuthPage } from "./pages/AuthPage";
import { ChatWorkspace } from "./pages/ChatWorkspace";
import { ModelsPage } from "./pages/ModelsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ProviderFormPage } from "./pages/ProviderFormPage";
import { ProvidersPage } from "./pages/ProvidersPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SharedChatPage } from "./pages/SharedChatPage";
import { UsagePage } from "./pages/UsagePage";
import { useAppStore } from "./store/useAppStore";

function Protected({ children }: { children: React.ReactNode }) {
  const { authChecked, user } = useAppStore();
  if (!authChecked) {
    return (
      <div className="flex h-full items-center justify-center text-sm" style={{ background: "var(--bg-main)", color: "var(--text-muted)" }}>
        Loading OmniChat AI...
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { authChecked, user } = useAppStore();
  if (!authChecked) {
    return (
      <div className="flex h-full items-center justify-center text-sm" style={{ background: "var(--bg-main)", color: "var(--text-muted)" }}>
        Loading OmniChat AI...
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  if (user.role !== "admin") return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const bootstrap = useAppStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/share/:token" element={<SharedChatPage />} />
        <Route path="/" element={<Protected><ChatWorkspace /></Protected>} />
        <Route path="/c/:conversationId" element={<Protected><ChatWorkspace /></Protected>} />
        <Route path="/providers" element={<AdminRoute><ProvidersPage /></AdminRoute>} />
        <Route path="/providers/new" element={<AdminRoute><ProviderFormPage /></AdminRoute>} />
        <Route path="/providers/:id/edit" element={<AdminRoute><ProviderFormPage /></AdminRoute>} />
        <Route path="/models" element={<AdminRoute><ModelsPage /></AdminRoute>} />
        <Route path="/usage" element={<AdminRoute><UsagePage /></AdminRoute>} />
        <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
        <Route path="/profile" element={<Protected><ProfilePage /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <SearchModal />
      <ToastContainer />
    </>
  );
}
