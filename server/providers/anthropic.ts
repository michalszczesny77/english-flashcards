import { PROVIDER_TIMEOUT_MS, type Provider } from './types';
import { SYSTEM_PROMPT, parseTranslation } from './model-json';

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-4-5-20251001';
const MAX_TOKENS = 300;

interface AnthropicPayload {
  content?: Array<{ type?: string; text?: string }>;
}

export function createAnthropicProvider(apiKey: string, fetchImpl: typeof fetch = fetch): Provider {
  return {
    name: 'anthropic',
    translate: async (text) => {
      const res = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: text }],
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`http ${res.status}`);

      const payload = (await res.json()) as AnthropicPayload;
      const blocks = payload.content ?? [];
      const raw = (blocks.find((block) => block.type === 'text') ?? blocks[0])?.text ?? '';
      return parseTranslation(raw, text);
    },
  };
}
