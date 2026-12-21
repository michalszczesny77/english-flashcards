import { createOpenAiProvider } from './openai';

const chatResponse = (text: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content: text } }] }));

const fetchReturning = (text: string) =>
  (async () => chatResponse(text)) as unknown as typeof fetch;

test('wysyla szybki model, klucz w naglowku i wymusza odpowiedz JSON', async () => {
  let sentUrl = '';
  let sentInit: RequestInit = {};
  const fakeFetch = async (url: string, init: RequestInit) => {
    sentUrl = url;
    sentInit = init;
    return chatResponse('{"pl":"zacisnac zeby","literal":"ugryzc kule","kind":"idiom"}');
  };
  const p = createOpenAiProvider('sk-test', fakeFetch as unknown as typeof fetch);
  const out = await p.translate('to bite the bullet');

  const body = JSON.parse(sentInit.body as string);
  const headers = sentInit.headers as Record<string, string>;
  expect(sentUrl).toBe('https://api.openai.com/v1/chat/completions');
  expect(body.model).toBe('gpt-4o-mini');
  expect(body.response_format).toEqual({ type: 'json_object' });
  expect(body.messages[0].role).toBe('system');
  expect(body.messages[1]).toEqual({ role: 'user', content: 'to bite the bullet' });
  expect(headers.authorization).toBe('Bearer sk-test');
  expect(headers['content-type']).toBe('application/json');
  expect(out).toEqual({ pl: 'zacisnac zeby', literal: 'ugryzc kule', kind: 'idiom' });
});

test('nazywa sie openai', () => {
  expect(createOpenAiProvider('sk-test', fetchReturning('{}')).name).toBe('openai');
});

test('pozwala nadpisac model', async () => {
  let body: { model?: string } = {};
  const fakeFetch = async (_url: string, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    return chatResponse('{"pl":"uciazliwy","kind":"word"}');
  };
  const p = createOpenAiProvider('sk-test', fakeFetch as unknown as typeof fetch, 'gpt-4.1-mini');
  await p.translate('cumbersome');
  expect(body.model).toBe('gpt-4.1-mini');
});

test('system prompt zabrania doslownego tlumaczenia idiomow', async () => {
  let body: { messages?: Array<{ content: string }> } = {};
  const fakeFetch = async (_url: string, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    return chatResponse('{"pl":"x","kind":"word"}');
  };
  await createOpenAiProvider('sk-test', fakeFetch as unknown as typeof fetch).translate('x');
  expect(body.messages![0].content).toMatch(/never a word-for-word/i);
});

test('parsuje JSON owiniety w fence', async () => {
  const p = createOpenAiProvider('sk-test', fetchReturning('```json\n{"pl":"uciazliwy","kind":"word"}\n```'));
  expect(await p.translate('cumbersome')).toEqual({ pl: 'uciazliwy', kind: 'word' });
});

test('pomija literal gdy jest taki sam jak pl', async () => {
  const p = createOpenAiProvider('sk-test', fetchReturning('{"pl":"uciazliwy","literal":"uciazliwy","kind":"word"}'));
  expect(await p.translate('cumbersome')).toEqual({ pl: 'uciazliwy', kind: 'word' });
});

test('ustala kind na phrase gdy model zwroci nieznana wartosc', async () => {
  const p = createOpenAiProvider('sk-test', fetchReturning('{"pl":"cos","kind":"zdanie"}'));
  expect((await p.translate('something odd')).kind).toBe('phrase');
});

test('rzuca gdy model zwroci nie-JSON', async () => {
  const p = createOpenAiProvider('sk-test', fetchReturning('nonsens'));
  await expect(p.translate('x')).rejects.toThrow();
});

test('rzuca gdy brakuje pola pl', async () => {
  const p = createOpenAiProvider('sk-test', fetchReturning('{"kind":"word"}'));
  await expect(p.translate('x')).rejects.toThrow();
});

test('rzuca gdy odpowiedz nie ma choices', async () => {
  const p = createOpenAiProvider('sk-test', (async () => new Response('{}')) as unknown as typeof fetch);
  await expect(p.translate('x')).rejects.toThrow();
});

test('rzuca gdy http odpowiedz nie jest ok', async () => {
  const p = createOpenAiProvider(
    'sk-test',
    (async () => new Response('{"error":{"message":"invalid key"}}', { status: 401 })) as unknown as typeof fetch,
  );
  await expect(p.translate('x')).rejects.toThrow(/401/);
});
