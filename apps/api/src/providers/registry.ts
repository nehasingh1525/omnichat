import { AnthropicAdapter } from "./anthropicAdapter.js";
import { CustomProviderAdapter } from "./customAdapter.js";
import { GeminiAdapter } from "./geminiAdapter.js";
import { GrokAdapter } from "./grokAdapter.js";
import { OpenAIAdapter } from "./openaiAdapter.js";
import type { AIProviderAdapter, ProviderRuntimeConfig } from "./types.js";

type AdapterConstructor = new (config: ProviderRuntimeConfig) => AIProviderAdapter;

const adapterFactories = new Map<string, AdapterConstructor>([
  ["openai", OpenAIAdapter],
  ["anthropic", AnthropicAdapter],
  ["gemini", GeminiAdapter],
  ["grok", GrokAdapter],
  ["custom", CustomProviderAdapter],
]);

export function registerProviderAdapter(type: string, ctor: AdapterConstructor): void {
  adapterFactories.set(type, ctor);
}

export function createProviderAdapter(config: ProviderRuntimeConfig): AIProviderAdapter {
  const Ctor = adapterFactories.get(config.type) ?? CustomProviderAdapter;
  return new Ctor(config);
}
