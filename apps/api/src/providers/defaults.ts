import type {
  AuthType,
  BuiltInProviderType,
  ModelCapabilities,
  ProviderFormat,
} from "@omnichat/shared";

export interface DefaultModelSeed {
  modelId: string;
  displayName: string;
  description: string;
  contextWindow: number;
  maxOutputTokens: number | null;
  inputCostPer1M: number | null;
  outputCostPer1M: number | null;
  capabilities: ModelCapabilities;
  isDefault?: boolean;
}

export interface DefaultProviderSeed {
  slug: string;
  name: string;
  description: string;
  type: BuiltInProviderType;
  format: ProviderFormat;
  baseUrl: string;
  chatEndpoint: string;
  modelsEndpoint: string | null;
  authType: AuthType;
  authHeaderName: string | null;
  isDefault: boolean;
  models: DefaultModelSeed[];
}

export const DEFAULT_PROVIDERS: DefaultProviderSeed[] = [
  {
    slug: "openai",
    name: "OpenAI",
    description: "GPT-4o, GPT-4.1, and o-series reasoning models via OpenAI API.",
    type: "openai",
    format: "openai",
    baseUrl: "https://api.openai.com/v1",
    chatEndpoint: "/chat/completions",
    modelsEndpoint: "/models",
    authType: "bearer",
    authHeaderName: "Authorization",
    isDefault: true,
    models: [
      {
        modelId: "gpt-4o",
        displayName: "GPT-4o",
        description: "Flagship multimodal model for general tasks and code.",
        contextWindow: 128000,
        maxOutputTokens: 16384,
        inputCostPer1M: 2.5,
        outputCostPer1M: 10,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: false },
        isDefault: true,
      },
      {
        modelId: "gpt-4o-mini",
        displayName: "GPT-4o mini",
        description: "Fast, cost-effective multimodal model.",
        contextWindow: 128000,
        maxOutputTokens: 16384,
        inputCostPer1M: 0.15,
        outputCostPer1M: 0.6,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: false },
      },
      {
        modelId: "gpt-4.1",
        displayName: "GPT-4.1",
        description: "High-precision coding and long-context model.",
        contextWindow: 1047576,
        maxOutputTokens: 32768,
        inputCostPer1M: 2.0,
        outputCostPer1M: 8.0,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: false },
      },
      {
        modelId: "o3-mini",
        displayName: "o3-mini",
        description: "Compact reasoning model for math, logic, and coding.",
        contextWindow: 200000,
        maxOutputTokens: 100000,
        inputCostPer1M: 1.1,
        outputCostPer1M: 4.4,
        capabilities: { streaming: true, vision: false, documents: true, tools: true, reasoning: true },
      },
    ],
  },
  {
    slug: "anthropic",
    name: "Anthropic",
    description: "Claude models via the Anthropic Messages API.",
    type: "anthropic",
    format: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    chatEndpoint: "/messages",
    modelsEndpoint: "/models",
    authType: "x_api_key",
    authHeaderName: "x-api-key",
    isDefault: false,
    models: [
      {
        modelId: "claude-sonnet-4-20250514",
        displayName: "Claude Sonnet 4",
        description: "Balanced intelligence, coding, and speed.",
        contextWindow: 200000,
        maxOutputTokens: 64000,
        inputCostPer1M: 3.0,
        outputCostPer1M: 15.0,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: true },
        isDefault: true,
      },
      {
        modelId: "claude-3-7-sonnet-20250219",
        displayName: "Claude 3.7 Sonnet",
        description: "Hybrid reasoning model with strong coding performance.",
        contextWindow: 200000,
        maxOutputTokens: 64000,
        inputCostPer1M: 3.0,
        outputCostPer1M: 15.0,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: true },
      },
      {
        modelId: "claude-3-5-haiku-20241022",
        displayName: "Claude 3.5 Haiku",
        description: "Fast, lightweight Claude model for rapid responses.",
        contextWindow: 200000,
        maxOutputTokens: 8192,
        inputCostPer1M: 0.8,
        outputCostPer1M: 4.0,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: false },
      },
    ],
  },
  {
    slug: "gemini",
    name: "Google Gemini",
    description: "Gemini 2.5 and 2.0 models via the Google Generative Language API.",
    type: "gemini",
    format: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    chatEndpoint: "/models/{model}:generateContent",
    modelsEndpoint: "/models",
    authType: "query_param",
    authHeaderName: "x-goog-api-key",
    isDefault: false,
    models: [
      {
        modelId: "gemini-3.5-flash-lite",
        displayName: "Gemini 3.5 Flash-Lite",
        description: "Fast, cost-effective multimodal Gemini model with adaptive thinking.",
        contextWindow: 1048576,
        maxOutputTokens: 65536,
        inputCostPer1M: 0.3,
        outputCostPer1M: 2.5,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: true },
        isDefault: true,
      },
    ],
  },
  {
    slug: "grok",
    name: "xAI Grok",
    description: "Grok models via xAI's OpenAI-compatible API.",
    type: "grok",
    format: "openai",
    baseUrl: "https://api.x.ai/v1",
    chatEndpoint: "/chat/completions",
    modelsEndpoint: "/models",
    authType: "bearer",
    authHeaderName: "Authorization",
    isDefault: false,
    models: [
      {
        modelId: "grok-3",
        displayName: "Grok 3",
        description: "Flagship xAI model for reasoning and coding.",
        contextWindow: 131072,
        maxOutputTokens: 16384,
        inputCostPer1M: 3.0,
        outputCostPer1M: 15.0,
        capabilities: { streaming: true, vision: false, documents: true, tools: true, reasoning: true },
        isDefault: true,
      },
      {
        modelId: "grok-3-mini",
        displayName: "Grok 3 Mini",
        description: "Lightweight fast reasoning model.",
        contextWindow: 131072,
        maxOutputTokens: 16384,
        inputCostPer1M: 0.3,
        outputCostPer1M: 0.5,
        capabilities: { streaming: true, vision: false, documents: true, tools: true, reasoning: true },
      },
      {
        modelId: "grok-2-vision-1212",
        displayName: "Grok 2 Vision",
        description: "Multimodal Grok model supporting image inputs.",
        contextWindow: 32768,
        maxOutputTokens: 8192,
        inputCostPer1M: 2.0,
        outputCostPer1M: 10.0,
        capabilities: { streaming: true, vision: true, documents: true, tools: true, reasoning: false },
      },
    ],
  },
];
