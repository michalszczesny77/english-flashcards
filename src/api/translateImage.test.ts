import { translateImage } from './translateImage';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';

const okBody = {
  en: 'Answer the questions below.',
  pl: 'Odpowiedz na pytania ponizej.',
  provider: 'mock',
  ms: 120,
};

const okResponse = () =>
  new Response(JSON.stringify(okBody), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const stubFetch = (impl: (url: string, init: RequestInit) => unknown) => {
  const spy = vi.fn(impl);
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
};

test('zwraca odczytany tekst i tlumaczenie z serwera', async () => {
  stubFetch(() => okResponse());
  await expect(translateImage(dataUrl)).resolves.toEqual(okBody);
});

test('wysyla post na /api/translate-image z obrazkiem i naglowkiem json', async () => {
  const spy = stubFetch(() => okResponse());
  await translateImage(dataUrl);
  const [url, init] = spy.mock.calls[0];
  expect(url).toBe('/api/translate-image');
  expect(init.method).toBe('POST');
  expect(new Headers(init.headers).get('content-type')).toContain('application/json');
  expect(JSON.parse(init.body as string)).toEqual({ image: dataUrl });
  expect(init.signal).toBeInstanceOf(AbortSignal);
});

test('rzuca komunikatem serwera gdy 415', async () => {
  stubFetch(() => new Response(JSON.stringify({ error: 'nieobslugiwany format obrazka' }), { status: 415 }));
  await expect(translateImage(dataUrl)).rejects.toThrow(/format obrazka/);
});

test('rzuca komunikatem serwera gdy 413', async () => {
  stubFetch(() => new Response(JSON.stringify({ error: 'zrzut jest za duzy' }), { status: 413 }));
  await expect(translateImage(dataUrl)).rejects.toThrow(/za duzy/);
});

test('rzuca komunikatem serwera gdy 503 bez dostawcy wizji', async () => {
  stubFetch(() => new Response(JSON.stringify({ error: 'odczyt zrzutu wymaga klucza OpenAI' }), { status: 503 }));
  await expect(translateImage(dataUrl)).rejects.toThrow(/klucza/);
});

test('czytelny blad gdy serwer nieosiagalny', async () => {
  stubFetch(() => {
    throw new TypeError('fetch failed');
  });
  await expect(translateImage(dataUrl)).rejects.toThrow(/serwer tlumaczenia nie odpowiada/);
});

test('czytelny blad gdy serwer odpowie bez tresci', async () => {
  stubFetch(() => new Response('nie json', { status: 500 }));
  await expect(translateImage(dataUrl)).rejects.toThrow(/500/);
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
  const pending = translateImage(dataUrl, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});
