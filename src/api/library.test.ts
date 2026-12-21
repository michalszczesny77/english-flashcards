import { fetchVault, pushVault } from './library';
import { NEW_MASTERY, type Library } from '../types';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const library: Library = {
  version: 1,
  decks: [
    {
      id: 'd1',
      index: 1,
      name: 'zestaw 1',
      createdAt: '2026-11-04T10:00:00.000Z',
      cards: [
        {
          id: 'c1',
          en: 'to bite the bullet',
          pl: 'zacisnac zeby',
          kind: 'idiom',
          createdAt: '2026-11-04T10:00:00.000Z',
          starred: false,
          mastery: NEW_MASTERY,
        },
      ],
    },
  ],
};

const stubFetch = (impl: (url: string, init?: RequestInit) => unknown) => {
  const spy = vi.fn(impl);
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('czyta kopie z dysku', async () => {
  stubFetch(() => json({ savedAt: '2026-11-04T10:00:00.000Z', library }));
  await expect(fetchVault()).resolves.toEqual({
    savedAt: '2026-11-04T10:00:00.000Z',
    library,
  });
});

test('pusty skarbiec (204) to brak kopii, nie blad', async () => {
  stubFetch(() => new Response(null, { status: 204 }));
  await expect(fetchVault()).resolves.toBeNull();
});

test('serwer wylaczony nie wywala aplikacji', async () => {
  stubFetch(() => {
    throw new Error('fetch failed');
  });
  await expect(fetchVault()).resolves.toBeNull();
});

test('smieci z serwera nie przechodza walidacji', async () => {
  stubFetch(() => json({ savedAt: '2026-11-04T10:00:00.000Z', library: { version: 9 } }));
  await expect(fetchVault()).resolves.toBeNull();
});

test('zapisuje biblioteke metoda put ze znacznikiem czasu', async () => {
  const spy = stubFetch(() => json({ savedAt: '2026-11-04T12:00:00.000Z' }));
  await expect(pushVault(library, '2026-11-04T12:00:00.000Z')).resolves.toBe(true);

  const [url, init] = spy.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('/api/library');
  expect(init.method).toBe('PUT');
  expect(JSON.parse(init.body as string)).toEqual({
    savedAt: '2026-11-04T12:00:00.000Z',
    library,
  });
});

test('nieudany zapis zwraca false, nie rzuca', async () => {
  stubFetch(() => json({ error: 'nie ma miejsca' }, 500));
  await expect(pushVault(library, '2026-11-04T12:00:00.000Z')).resolves.toBe(false);
});

test('brak serwera przy zapisie zwraca false', async () => {
  stubFetch(() => {
    throw new Error('fetch failed');
  });
  await expect(pushVault(library, '2026-11-04T12:00:00.000Z')).resolves.toBe(false);
});

test('blad 500 z serwera to brak kopii, nie wyjatek', async () => {
  stubFetch(() => json({ error: 'dysk padl' }, 500));
  await expect(fetchVault()).resolves.toBeNull();
});

test('odpowiedz nie bedaca JSON-em nie wywala odczytu', async () => {
  stubFetch(() => new Response('<html>nie ten serwer</html>', { status: 200 }));
  await expect(fetchVault()).resolves.toBeNull();
});

test('kopia bez znacznika czasu jest odrzucana', async () => {
  stubFetch(() => json({ library }));
  await expect(fetchVault()).resolves.toBeNull();
});

test('kopia z pusta biblioteka wraca jako pusty skarbiec, nie brak kopii', async () => {
  stubFetch(() => json({ savedAt: '2026-11-04T10:00:00.000Z', library: { version: 1, decks: [] } }));
  await expect(fetchVault()).resolves.toEqual({
    savedAt: '2026-11-04T10:00:00.000Z',
    library: { version: 1, decks: [] },
  });
});

test('odczyt i zapis maja limit czasu, zeby nie wisiec w nieskonczonosc', async () => {
  const spy = stubFetch(() => json({ savedAt: '2026-11-04T10:00:00.000Z', library }));
  await fetchVault();
  await pushVault(library, '2026-11-04T10:00:00.000Z');

  for (const [, init] of spy.mock.calls as [string, RequestInit][]) {
    expect(init.signal).toBeInstanceOf(AbortSignal);
  }
});

test('przerwany odczyt po limicie czasu konczy sie brakiem kopii, nie zawieszeniem', async () => {
  stubFetch(() => Promise.reject(new DOMException('przerwane', 'TimeoutError')));
  await expect(fetchVault()).resolves.toBeNull();
  await expect(pushVault(library, '2026-11-04T12:00:00.000Z')).resolves.toBe(false);
});
