import { OpenAIAdapter } from "./openaiAdapter.js";
import type { DiscoveredModel, NormalizedChatRequest, ProviderRuntimeConfig } from "./types.js";

/**
 * xAI Grok exposes an OpenAI-compatible REST & SSE API at https://api.x.ai/v1.
 * Extending OpenAIAdapter keeps provider-specific quirks cleanly isolated.
 */
export class GrokAdapter extends OpenAIAdapter {
  constructor(config: ProviderRuntimeConfig) {
    super(config);
  }

  override normalizeRequest(request: NormalizedChatRequest): Record<string, unknown> {
    const body = super.normalizeRequest(request);
    // Grok supports reasoning_effort on grok-3-mini; omit OpenAI-only flags if not needed
    if (request.thinkingMode && /grok-3-mini/i.test(request.model)) {
      body.reasoning_effort = "high";
    }
    return body;
  }

  override async listModels(): Promise<DiscoveredModel[]> {
    const models = await super.listModels();
    return models.map((m) => ({
      ...m,
      capabilities: {
        ...m.capabilities,
        vision: /vision/i.test(m.modelId),
        reasoning: /grok-3/i.test(m.modelId),
      },
    }));
  }
}
