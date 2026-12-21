import { createAnthropicProvider } from './anthropic';

const textResponse = (text: string) => new Response(JSON.stringify({ content: [{ type: 'text', text }] }));

test('wysyla model haiku, limit tokenow i naglowki', async () => {
  let sentUrl = '';
  let sentInit: RequestInit = {};
  const fakeFetch = async (url: string, init: RequestInit) => {
    sentUrl = url;
    sentInit = init;
    return textResponse('{"pl":"zacisnac zeby","literal":"ugryzc kule","kind":"idiom"}');
  };
  const p = createAnthropicProvider('sk-test', fakeFetch as unknown as typeof fetch);
  const out = await p.translate('to bite the bullet');

  const body = JSON.parse(sentInit.body as string);
  const headers = sentInit.headers as Record<string, string>;
  expect(sentUrl).toBe('https://api.anthropic.com/v1/messages');
  expect(body.model).toBe('claude-haiku-4-5-20251001');
  expect(body.max_tokens).toBeLessThanOrEqual(300);
  expect(headers['x-api-key']).toBe('sk-test');
  expect(headers['anthropic-version']).toBe('2023-06-01');
  expect(headers['content-type']).toBe('application/json');
  expect(out).toEqual({ pl: 'zacisnac zeby', literal: 'ugryzc kule', kind: 'idiom' });
});

test('nazywa sie anthropic', () => {
  expect(createAnthropicProvider('sk-test', (async () => textResponse('{}')) as unknown as typeof fetch).name).toBe(
    'anthropic',
  );
});

test('parsuje JSON owiniety w fence', async () => {
  const fenced = '```json\n{"pl":"uciazliwy","kind":"word"}\n```';
  const p = createAnthropicProvider('sk-test', (async () => textResponse(fenced)) as unknown as typeof fetch);
  expect(await p.translate('cumbersome')).toEqual({ pl: 'uciazliwy', kind: 'word' });
});

test('pomija literal gdy jest taki sam jak pl', async () => {
  const p = createAnthropicProvider(
    'sk-test',
    (async () => textResponse('{"pl":"uciazliwy","literal":"uciazliwy","kind":"word"}')) as unknown as typeof fetch,
  );
  expect(await p.translate('cumbersome')).toEqual({ pl: 'uciazliwy', kind: 'word' });
});

test('rzuca gdy model zwroci nie-JSON', async () => {
  const p = createAnthropicProvider('sk-test', (async () => textResponse('nonsens')) as unknown as typeof fetch);
  await expect(p.translate('x')).rejects.toThrow();
});

test('rzuca gdy brakuje pola pl', async () => {
  const p = createAnthropicProvider(
    'sk-test',
    (async () => textResponse('{"kind":"word"}')) as unknown as typeof fetch,
  );
  await expect(p.translate('x')).rejects.toThrow();
});

test('rzuca gdy http odpowiedz nie jest ok', async () => {
  const p = createAnthropicProvider(
    'sk-test',
    (async () => new Response('{"error":{"message":"invalid key"}}', { status: 401 })) as unknown as typeof fetch,
  );
  await expect(p.translate('x')).rejects.toThrow();
});

test('ustala kind na phrase gdy model zwroci nieznana wartosc', async () => {
  const p = createAnthropicProvider(
    'sk-test',
    (async () => textResponse('{"pl":"cos","kind":"zdanie"}')) as unknown as typeof fetch,
  );
  expect((await p.translate('something odd')).kind).toBe('phrase');
});
