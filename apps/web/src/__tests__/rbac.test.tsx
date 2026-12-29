import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { PUBLIC_MODEL_NAME } from "@omnichat/shared";
import { ProviderModelPicker } from "../components/ProviderModelPicker";
import { Sidebar } from "../components/Sidebar";
import { SettingsPage } from "../pages/SettingsPage";
import { useAppStore } from "../store/useAppStore";

const baseUser = {
  id: "u1",
  email: "member@example.com",
  name: "Member",
  avatarUrl: null,
  authProvider: "local" as const,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe("Frontend RBAC Visibility & Omni 1.0 Picker", () => {
  it("hides admin navigation, provider settings, and restricts model picker to Omni 1.0 for normal users", async () => {
    const user = userEvent.setup();
    useAppStore.setState({
      user: { ...baseUser, role: "user" },
      interfaceMode: "claude",
      sidebarOpen: true,
      providers: [
        {
          id: "p1",
          userId: "admin",
          slug: "openai",
          name: "OpenAI",
          description: null,
          type: "openai",
          format: "openai",
          baseUrl: "https://api.openai.com/v1",
          chatEndpoint: "/chat/completions",
          modelsEndpoint: "/models",
          authType: "bearer",
          authHeaderName: "Authorization",
          httpMethod: "POST",
          customHeadersKeys: [],
          hasApiKey: true,
          apiKeyHint: "sk-...1234",
          requestMapping: null,
          supportsStreaming: true,
          timeoutMs: 60000,
          maxRetries: 2,
          isEnabled: true,
          isDefault: true,
          status: "connected",
          lastError: null,
          lastTestedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      models: [],
    });

    // Sidebar hides Providers, Models, Custom API, Usage
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>
    );
    expect(screen.queryByRole("button", { name: "Providers" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Models" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Custom API" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usage" })).not.toBeInTheDocument();

    // Model picker only displays Omni 1.0
    render(
      <MemoryRouter>
        <ProviderModelPicker />
      </MemoryRouter>
    );
    await user.click(screen.getByTestId("model-picker-button"));
    expect(screen.getAllByText(PUBLIC_MODEL_NAME).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("OpenAI")).not.toBeInTheDocument();
    expect(screen.queryByText("Manage providers")).not.toBeInTheDocument();

    // Settings hides admin-only sections
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );
    expect(screen.getByText("Interface & Theme")).toBeInTheDocument();
    expect(screen.queryByText("Mode-Specific Provider Associations")).not.toBeInTheDocument();
    expect(screen.queryByText("Context Management & System Prompt")).not.toBeInTheDocument();
    expect(screen.queryByText("Transparent Fallback Provider")).not.toBeInTheDocument();
  });

  it("shows admin navigation and admin settings sections for admin users", () => {
    useAppStore.setState({
      user: { ...baseUser, role: "admin" },
      sidebarOpen: true,
    });

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );
    expect(screen.getByText("Mode-Specific Provider Associations")).toBeInTheDocument();
    expect(screen.getByText("Context Management & System Prompt")).toBeInTheDocument();
    expect(screen.getByText("Transparent Fallback Provider")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Providers" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("button", { name: "Models" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("button", { name: "Custom API" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("button", { name: "Usage" }).length).toBeGreaterThanOrEqual(1);
  });
});
