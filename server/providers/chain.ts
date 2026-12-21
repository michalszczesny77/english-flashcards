import { createAnthropicProvider } from './anthropic';
import { createOpenAiProvider } from './openai';
import { createMockProvider } from './mock';
import { createMyMemoryProvider } from './mymemory';
import type { Provider, ProviderName, ProviderResult } from './types';

export interface ChainResult extends ProviderResult {
  provider: string;
  ms: number;
}

export function selectProviders(
  opts: { provider?: ProviderName } = {},
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Provider[] {
  if (opts.provider === 'mock' || env.TRANSLATE_PROVIDER === 'mock') return [createMockProvider()];

  // Kolejnosc jest celowa: modele LLM radza sobie z idiomami, pamiec tlumaczen
  // tluczy je doslownie, wiec mymemory zostaje tylko jako zapas bez klucza.
  const openAiKey = env.OPENAI_API_KEY?.trim();
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();

  const providers: Provider[] = [];
  if (openAiKey) providers.push(createOpenAiProvider(openAiKey, fetchImpl, env.OPENAI_MODEL?.trim() || undefined));
  if (anthropicKey) providers.push(createAnthropicProvider(anthropicKey, fetchImpl));
  providers.push(createMyMemoryProvider(fetchImpl));

  return providers;
}

export async function runChain(providers: Provider[], text: string): Promise<ChainResult> {
  const startedAt = Date.now();
  const failures: string[] = [];

  for (const provider of providers) {
    try {
      const result = await provider.translate(text);
      return { ...result, provider: provider.name, ms: Date.now() - startedAt };
    } catch (err) {
      failures.push(`${provider.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(`all providers failed (${failures.join('; ')})`);
}
