-- Add gemini-3.5-flash-lite as the default enabled Gemini model for existing workspaces
-- and disable legacy seeded models (gemini-2.5-flash, gemini-2.5-pro, gemini-2.0-flash) that
-- may return 404 for new Gemini API keys. Users can still re-enable any model or click Sync.

UPDATE ai_models
SET is_default = 0,
    is_enabled = 0,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE provider_id IN (SELECT id FROM ai_providers WHERE slug = 'gemini')
  AND model_id IN ('gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash');

INSERT INTO ai_models (
  id, provider_id, model_id, display_name, description, context_window, max_output_tokens,
  input_cost_per_1m, output_cost_per_1m, capabilities_json, is_enabled, is_default, is_custom,
  created_at, updated_at
)
SELECT
  lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
  p.id,
  'gemini-3.5-flash-lite',
  'Gemini 3.5 Flash-Lite',
  'Fast, cost-effective multimodal Gemini model with adaptive thinking.',
  1048576,
  65536,
  0.3,
  2.5,
  '{"streaming":true,"vision":true,"documents":true,"tools":true,"reasoning":true}',
  1,
  1,
  0,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM ai_providers p
WHERE p.slug = 'gemini'
  AND NOT EXISTS (
    SELECT 1 FROM ai_models m WHERE m.provider_id = p.id AND m.model_id = 'gemini-3.5-flash-lite'
  );

UPDATE ai_models
SET is_default = 1,
    is_enabled = 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE provider_id IN (SELECT id FROM ai_providers WHERE slug = 'gemini')
  AND model_id = 'gemini-3.5-flash-lite';

UPDATE user_settings
SET chatgpt_default_model_id = 'gemini-3.5-flash-lite'
WHERE chatgpt_default_model_id = 'gemini-2.5-flash';

UPDATE user_settings
SET claude_default_model_id = 'gemini-3.5-flash-lite'
WHERE claude_default_model_id = 'gemini-2.5-flash';

UPDATE user_settings
SET fallback_model_id = 'gemini-3.5-flash-lite'
WHERE fallback_model_id = 'gemini-2.5-flash';

UPDATE ai_providers
SET status = 'untested',
    last_error = NULL,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE slug = 'gemini'
  AND last_error LIKE '%gemini-2.5-flash%';
