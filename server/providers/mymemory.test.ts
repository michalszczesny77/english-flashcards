import { createMyMemoryProvider } from './mymemory';

const respondWith = (payload: unknown) => async () => new Response(JSON.stringify(payload));

const okPayload = (translatedText: string) => ({ responseStatus: 200, responseData: { translatedText } });

test('parsuje odpowiedz MyMemory', async () => {
  const p = createMyMemoryProvider(respondWith(okPayload('Zacisnac zeby')) as unknown as typeof fetch);
  expect((await p.translate('to bite the bullet')).pl).toBe('Zacisnac zeby');
});

test('nazywa sie mymemory', () => {
  expect(createMyMemoryProvider(respondWith(okPayload('x')) as unknown as typeof fetch).name).toBe('mymemory');
});

test('rzuca gdy MyMemory zwroci status bledu', async () => {
  const p = createMyMemoryProvider(respondWith({ responseStatus: 403, responseData: {} }) as unknown as typeof fetch);
  await expect(p.translate('x')).rejects.toThrow();
});

test('rzuca gdy tlumaczenie jest puste', async () => {
  const p = createMyMemoryProvider(respondWith(okPayload('   ')) as unknown as typeof fetch);
  await expect(p.translate('x')).rejects.toThrow();
});

test('rzuca gdy translatedText zawiera komunikat o limicie', async () => {
  const warning = createMyMemoryProvider(
    respondWith(okPayload('MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS')) as unknown as typeof fetch,
  );
  await expect(warning.translate('x')).rejects.toThrow();
  const limit = createMyMemoryProvider(
    respondWith(okPayload('QUERY LENGTH LIMIT EXCEEDED. MAX ALLOWED QUERY : 500 CHARS')) as unknown as typeof fetch,
  );
  await expect(limit.translate('x')).rejects.toThrow();
});

test('rzuca gdy http odpowiedz nie jest ok', async () => {
  const p = createMyMemoryProvider((async () => new Response('nope', { status: 500 })) as unknown as typeof fetch);
  await expect(p.translate('x')).rejects.toThrow();
});

test('rozpoznaje kind po liczbie slow', async () => {
  const p = createMyMemoryProvider(respondWith(okPayload('cos')) as unknown as typeof fetch);
  expect((await p.translate('cumbersome')).kind).toBe('word');
  expect((await p.translate('on second thought')).kind).toBe('phrase');
  expect((await p.translate('the early bird catches the worm')).kind).toBe('idiom');
});

test('koduje fraze ze spacjami i znakami specjalnymi w url', async () => {
  let url = '';
  const p = createMyMemoryProvider((async (input: string) => {
    url = input;
    return new Response(JSON.stringify(okPayload('cos')));
  }) as unknown as typeof fetch);
  await p.translate("don't spill the beans & run");
  expect(url).toBe(
    "https://api.mymemory.translated.net/get?q=don't%20spill%20the%20beans%20%26%20run&langpair=en|pl",
  );
});

test('przekazuje signal z timeoutem', async () => {
  let signal: AbortSignal | undefined;
  const p = createMyMemoryProvider((async (_url: string, init: RequestInit) => {
    signal = init.signal as AbortSignal;
    return new Response(JSON.stringify(okPayload('cos')));
  }) as unknown as typeof fetch);
  await p.translate('x');
  expect(signal).toBeInstanceOf(AbortSignal);
});
