import { translate } from './translate';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const okBody = { en: 'bullet', pl: 'kula', kind: 'word', provider: 'mock', ms: 5 };
const okResponse = () =>
  new Response(JSON.stringify(okBody), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const stubFetch = (impl: (url: string, init: RequestInit) => unknown) => {
  const spy = vi.fn(impl);
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
};

test('zwraca tlumaczenie z serwera', async () => {
  stubFetch(() => okResponse());
  await expect(translate('bullet')).resolves.toEqual(okBody);
});

test('wysyla post na /api/translate z tekstem i naglowkiem json', async () => {
  const spy = stubFetch(() => okResponse());
  await translate('bullet');
  const [url, init] = spy.mock.calls[0];
  expect(url).toBe('/api/translate');
  expect(init.method).toBe('POST');
  expect(new Headers(init.headers).get('content-type')).toContain('application/json');
  expect(JSON.parse(init.body as string)).toEqual({ text: 'bullet' });
  expect(init.signal).toBeInstanceOf(AbortSignal);
});

test('rzuca komunikatem serwera gdy 502', async () => {
  stubFetch(() => new Response(JSON.stringify({ error: 'all providers failed' }), { status: 502 }));
  await expect(translate('x')).rejects.toThrow(/all providers failed/);
});

test('rzuca komunikatem serwera gdy 400', async () => {
  stubFetch(() => new Response(JSON.stringify({ error: 'empty text' }), { status: 400 }));
  await expect(translate('   ')).rejects.toThrow(/empty text/);
});

test('rzuca gdy serwer zwroci 413', async () => {
  stubFetch(() => new Response(JSON.stringify({ error: 'text too long' }), { status: 413 }));
  await expect(translate('a'.repeat(600))).rejects.toThrow(/text too long/);
});

test('czytelny blad gdy serwer nieosiagalny', async () => {
  stubFetch(() => {
    throw new TypeError('fetch failed');
  });
  await expect(translate('x')).rejects.toThrow(/serwer tlumaczenia nie odpowiada/);
});

test('respektuje przekazany AbortSignal', async () => {
  stubFetch(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      }),
  );
  const controller = new AbortController();
  const pending = translate('x', controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});

test('odpowiedz bez polskiego tlumaczenia jest bledem, a nie pusta fiszka', async () => {
  stubFetch(() => json({ en: 'bullet', kind: 'word', provider: 'mock', ms: 5 }));
  await expect(translate('bullet')).rejects.toThrow(/tlumaczenia|tlumaczenie/i);
});

test('puste pl z serwera tez jest bledem', async () => {
  stubFetch(() => json({ en: 'bullet', pl: '   ', kind: 'word', provider: 'mock', ms: 5 }));
  await expect(translate('bullet')).rejects.toThrow(/tlumaczenia|tlumaczenie/i);
});

test('brak pola en zastepuje wyslana fraza, zeby fiszka miala awers', async () => {
  stubFetch(() => json({ pl: 'kula', kind: 'word', provider: 'mock', ms: 5 }));
  await expect(translate('  bullet  ')).resolves.toMatchObject({ en: 'bullet', pl: 'kula' });
});

test('nieznana czesc mowy nie przechodzi do aplikacji', async () => {
  stubFetch(() => json({ ...okBody, pos: 'gerund' }));
  const result = await translate('bullet');
  expect(result.pos).toBeUndefined();
});

test('nieznany rodzaj fiszki ladnie wraca do word', async () => {
  stubFetch(() => json({ ...okBody, kind: 'sentence' }));
  await expect(translate('bullet')).resolves.toMatchObject({ kind: 'word' });
});

test('poprawna czesc mowy i rodzaj przechodza bez zmian', async () => {
  stubFetch(() => json({ ...okBody, kind: 'idiom', pos: 'verb' }));
  await expect(translate('bullet')).resolves.toMatchObject({ kind: 'idiom', pos: 'verb' });
});

test('propozycja poprawki bez polskiego tlumaczenia jest pomijana', async () => {
  stubFetch(() => json({ ...okBody, suggestion: { en: 'bullet', pl: '' } }));
  const result = await translate('bulet');
  expect(result.suggestion).toBeUndefined();
});
