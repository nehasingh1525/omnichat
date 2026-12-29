import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ModeSwitcher } from "../components/ModeSwitcher";
import { useAppStore } from "../store/useAppStore";

vi.mock("../lib/api", () => ({
  api: {
    updateSettings: vi.fn().mockResolvedValue({ settings: null }),
  },
}));

describe("ModeSwitcher & Shared State Decoupling", () => {
  it("switches between ChatGPT and Claude interface modes without clearing the active conversation or messages", async () => {
    const user = userEvent.setup();
    useAppStore.setState({
      interfaceMode: "chatgpt",
      resolvedTheme: "dark",
      activeConversationId: "conv-123",
      messages: [
        {
          id: "m1",
          conversationId: "conv-123",
          role: "user",
          content: "Explain microservices architecture.",
          providerId: "p1",
          providerSlug: "openai",
          providerName: "OpenAI",
          model: "gpt-4o",
          sequence: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          usage: null,
          metadata: null,
          attachments: [],
        },
      ],
      selectedProviderId: "p1",
      selectedModelId: "gpt-4o",
    });

    render(<ModeSwitcher />);

    await user.click(screen.getByRole("button", { name: "Claude" }));
    expect(useAppStore.getState().interfaceMode).toBe("claude");
    expect(document.documentElement.getAttribute("data-mode")).toBe("claude");
    // Shared conversation MUST persist across mode switch!
    expect(useAppStore.getState().activeConversationId).toBe("conv-123");
    expect(useAppStore.getState().messages).toHaveLength(1);
    expect(useAppStore.getState().selectedProviderId).toBe("p1");

    await user.click(screen.getByRole("button", { name: "ChatGPT" }));
    expect(useAppStore.getState().interfaceMode).toBe("chatgpt");
    expect(document.documentElement.getAttribute("data-mode")).toBe("chatgpt");
    expect(useAppStore.getState().activeConversationId).toBe("conv-123");

    await user.click(screen.getByRole("button", { name: "Toggle color theme" }));
    expect(useAppStore.getState().resolvedTheme).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});
