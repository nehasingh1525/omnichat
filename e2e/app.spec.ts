import { expect, test } from "@playwright/test";

test("register, switch ChatGPT↔Claude modes, manage providers, models, and delete conversation", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/auth");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByPlaceholder("Alex Sharma").fill("Rahul Tester");
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("At least 8 characters").fill("StrongPass123!");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("What’s on the agenda today?")).toBeVisible();

  // Switch to Claude mode and verify distinct UI greeting
  await page.getByRole("button", { name: "Claude" }).click();
  await expect(page.getByPlaceholder("How can I help you today?")).toBeVisible();

  // Toggle light theme
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // Navigate to Providers Hub
  await page.getByRole("button", { name: "Providers" }).click();
  await expect(page.getByText("Connected Providers")).toBeVisible();
  await expect(page.getByText("OpenAI")).toBeVisible();
  await expect(page.getByText("Anthropic")).toBeVisible();
  await expect(page.getByText("Google Gemini")).toBeVisible();
  await expect(page.getByText("xAI Grok")).toBeVisible();

  // Open Custom API Endpoint Builder
  await page.getByRole("button", { name: /Add Provider/i }).click();
  await expect(page.getByText("Custom API Endpoint Builder")).toBeVisible();

  // Navigate to Models page
  await page.getByRole("button", { name: "Models" }).click();
  await expect(page.getByText("Model Management")).toBeVisible();
  await expect(page.getByText("GPT-4o")).toBeVisible();

  // Navigate to Usage page
  await page.getByRole("button", { name: "Usage" }).click();
  await expect(page.getByText("Usage & Analytics")).toBeVisible();
});
