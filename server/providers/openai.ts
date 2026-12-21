import { PROVIDER_TIMEOUT_MS, type Provider } from './types';
import { SYSTEM_PROMPT, parseTranslation } from './model-json';

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_MODEL = 'gpt-4o-mini';
const MAX_TOKENS = 300;

interface ChatPayload {
  choices?: Array<{ message?: { content?: string } }>;
}

export function createOpenAiProvider(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  model: string = DEFAULT_MODEL,
): Provider {
  return {
    name: 'openai',
    translate: async (text) => {
      const res = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: MAX_TOKENS,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: text },
          ],
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`http ${res.status}`);

      const payload = (await res.json()) as ChatPayload;
      const raw = payload.choices?.[0]?.message?.content ?? '';
      if (!raw) throw new Error('answer has no content');
      return parseTranslation(raw, text);
    },
  };
}
