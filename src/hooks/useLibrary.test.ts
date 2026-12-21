import { act, renderHook, waitFor } from '@testing-library/react';
import { useLibrary } from './useLibrary';
import { saveLibrary, saveStamp } from '../domain/storage';
import { addCard, createLibrary } from '../domain/decks';
import { STAMP_KEY, type Library, type Translation } from '../types';

const originalFetch = globalThis.fetch;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const t = (en: string): Translation => ({ en, pl: `[PL] ${en}`, kind: 'phrase', provider: 'mock', ms: 1 });

const seeded = (en: string): Library => addCard(createLibrary(), t(en)).library;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const stubFetch = (impl: (url: string, init?: RequestInit) => unknown) => {
  const spy = vi.fn(impl);
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
};

const emptyVault = () => stubFetch(() => new Response(null, { status: 204 }));

test('dodana fiszka trafia na dysk przez put', async () => {
  const spy = stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('to bite the bullet'));
  });

  await waitFor(() => {
    const put = spy.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
    expect(put).toBeTruthy();
    const body = JSON.parse((put![1] as RequestInit).body as string);
    expect(body.library.decks[0].cards[0].en).toBe('to bite the bullet');
    expect(typeof body.savedAt).toBe('string');
  });
});

test('dodanie fiszki zostawia znacznik czasu w przegladarce', async () => {
  stubFetch(() => json({ savedAt: 'x' }));
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('alpha'));
  });

  expect(localStorage.getItem(STAMP_KEY)).toBeTruthy();
});

test('czysta przegladarka odtwarza fiszki z dysku', async () => {
  stubFetch(() => json({ savedAt: '2026-11-04T12:00:00.000Z', library: seeded('odzyskane') }));
  const { result } = renderHook(() => useLibrary());

  await waitFor(() => {
    expect(result.current.library.decks[0]?.cards[0]?.en).toBe('odzyskane');
  });
});

test('odtworzona biblioteka zostaje tez w przegladarce', async () => {
  stubFetch(() => json({ savedAt: '2026-11-04T12:00:00.000Z', library: seeded('odzyskane') }));
  const { result } = renderHook(() => useLibrary());

  await waitFor(() => expect(result.current.library.decks).toHaveLength(1));
  expect(localStorage.getItem(STAMP_KEY)).toBe('2026-11-04T12:00:00.000Z');
  expect(loadFromBrowser().decks[0].cards[0].en).toBe('odzyskane');
});

test('starsza kopia z dysku nie kasuje swiezszych fiszek z przegladarki', async () => {
  saveLibrary(seeded('lokalne'));
  saveStamp('2026-11-04T18:00:00.000Z');
  stubFetch((_url, init) =>
    init?.method === 'PUT'
      ? json({ savedAt: 'x' })
      : json({ savedAt: '2026-11-04T09:00:00.000Z', library: seeded('stare z dysku') }),
  );

  const { result } = renderHook(() => useLibrary());

  await waitFor(() => expect(result.current.library.decks[0].cards[0].en).toBe('lokalne'));
});

test('fiszki z przegladarki bez znacznika same wedruja na dysk', async () => {
  saveLibrary(seeded('nigdy nie zapisane'));
  const spy = stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );

  renderHook(() => useLibrary());

  await waitFor(() => {
    const put = spy.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
    expect(put).toBeTruthy();
    const body = JSON.parse((put![1] as RequestInit).body as string);
    expect(body.library.decks[0].cards[0].en).toBe('nigdy nie zapisane');
  });
});

test('pusta przegladarka i pusty dysk nie wysylaja nic', async () => {
  const spy = emptyVault();
  renderHook(() => useLibrary());

  await waitFor(() => expect(spy).toHaveBeenCalled());
  expect(spy.mock.calls.every(([, init]) => (init as RequestInit | undefined)?.method !== 'PUT')).toBe(true);
});

test('nieudany zapis na dysk jest widoczny dla uzytkownika', async () => {
  stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ error: 'brak miejsca' }, 500) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('alpha'));
  });

  await waitFor(() => expect(result.current.backupOk).toBe(false));
});

test('udany zapis trzyma status kopii na zielono', async () => {
  stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('alpha'));
  });

  await waitFor(() => expect(result.current.backupOk).toBe(true));
});

test('usuniecie fiszki tez leci na dysk', async () => {
  const spy = stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  let cardId = '';
  await act(async () => {
    cardId = result.current.add(t('do usuniecia')).card.id;
  });
  await act(async () => {
    result.current.remove(cardId);
  });

  await waitFor(() => {
    const puts = spy.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
    const last = JSON.parse((puts.at(-1)![1] as RequestInit).body as string);
    expect(last.library.decks[0].cards).toHaveLength(0);
  });
});

function loadFromBrowser(): Library {
  return JSON.parse(localStorage.getItem('angielski.library.v1') as string) as Library;
}

test('zmiana nazwy zestawu jest trwala i leci na dysk', async () => {
  const spy = stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  let deckId = '';
  await act(async () => {
    deckId = result.current.add(t('dog')).deck.id;
  });
  await act(async () => {
    result.current.rename(deckId, 'Zwierzeta');
  });

  expect(result.current.library.decks[0].name).toBe('Zwierzeta');
  await waitFor(() => {
    const puts = spy.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
    const last = JSON.parse((puts.at(-1)![1] as RequestInit).body as string);
    expect(last.library.decks[0].name).toBe('Zwierzeta');
  });
});

test('stan opanowania jest trwaly i leci na dysk', async () => {
  const spy = stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  let cardId = '';
  await act(async () => {
    cardId = result.current.add(t('dog')).card.id;
  });
  await act(async () => {
    result.current.mastery(cardId, { state: 'known', streak: 2, wrong: 0, lastSeenAt: null });
  });

  expect(result.current.library.decks[0].cards[0].mastery.state).toBe('known');
  await waitFor(() => {
    const puts = spy.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
    const last = JSON.parse((puts.at(-1)![1] as RequestInit).body as string);
    expect(last.library.decks[0].cards[0].mastery.state).toBe('known');
  });
});

test('dwa dodania w jednym takcie trafiaja oba, nic sie nie gubi', async () => {
  stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('alpha'));
    result.current.add(t('beta'));
  });

  expect(result.current.library.decks[0].cards.map((card) => card.en)).toEqual(['alpha', 'beta']);
});

test('to samo dodane dwa razy w jednym takcie daje jedna fiszke i duplikat', async () => {
  stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  let second = false;
  await act(async () => {
    result.current.add(t('alpha'));
    second = result.current.add(t('Alpha.')).duplicate;
  });

  expect(second).toBe(true);
  expect(result.current.library.decks[0].cards).toHaveLength(1);
});

test('duplikat nie nadpisuje tlumaczenia istniejacej fiszki', async () => {
  stubFetch((_url, init) =>
    init?.method === 'PUT' ? json({ savedAt: 'x' }) : new Response(null, { status: 204 }),
  );
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('alpha'));
  });
  await act(async () => {
    result.current.add({ ...t('alpha'), pl: 'cos calkiem innego' });
  });

  expect(result.current.library.decks[0].cards).toHaveLength(1);
  expect(result.current.library.decks[0].cards[0].pl).toBe('[PL] alpha');
});

test('pusta kopia z dysku nie kasuje fiszek z przegladarki', async () => {
  saveLibrary(seeded('moje 30 fiszek'));
  saveStamp('2026-11-04T10:00:00.000Z');
  const spy = stubFetch((_url, init) =>
    init?.method === 'PUT'
      ? json({ savedAt: 'x' })
      : json({ savedAt: '2026-11-04T23:00:00.000Z', library: createLibrary() }),
  );

  const { result } = renderHook(() => useLibrary());

  await waitFor(() => {
    const put = spy.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
    expect(put).toBeTruthy();
  });
  expect(result.current.library.decks[0].cards[0].en).toBe('moje 30 fiszek');
  expect(loadFromBrowser().decks[0].cards[0].en).toBe('moje 30 fiszek');
});

test('uszkodzona pamiec przegladarki nie wypycha pustki na dysk z fiszkami', async () => {
  localStorage.setItem('angielski.library.v1', '{"version":1,"decks":[{"id":"ucie');
  saveStamp('2026-11-04T23:00:00.000Z');
  const spy = stubFetch((_url, init) =>
    init?.method === 'PUT'
      ? json({ savedAt: 'x' })
      : json({ savedAt: '2026-11-04T10:00:00.000Z', library: seeded('z dysku') }),
  );

  const { result } = renderHook(() => useLibrary());

  await waitFor(() => expect(result.current.library.decks[0]?.cards[0]?.en).toBe('z dysku'));
  const puts = spy.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PUT');
  expect(puts).toHaveLength(0);
});

test('fiszka dodana w trakcie czytania kopii z dysku nie ginie pod ta kopia', async () => {
  let releaseGet = () => {};
  const held = new Promise<void>((resolve) => {
    releaseGet = resolve;
  });
  stubFetch(async (_url, init) => {
    if (init?.method === 'PUT') return json({ savedAt: 'x' });
    await held;
    return json({ savedAt: '2099-01-01T00:00:00.000Z', library: seeded('stare z dysku') });
  });

  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('swieza fiszka'));
  });
  await act(async () => {
    releaseGet();
    await Promise.resolve();
  });

  await waitFor(() => expect(result.current.library.decks[0].cards[0].en).toBe('swieza fiszka'));
  expect(loadFromBrowser().decks[0].cards.map((c) => c.en)).toEqual(['swieza fiszka']);
});

test('nieudany zapis w przegladarce jest widoczny dla uzytkownika', async () => {
  emptyVault();
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: () => null,
      setItem: () => {
        throw new Error('brak miejsca');
      },
      removeItem: () => {},
      clear: () => {},
      key: () => null,
      length: 0,
    },
  });

  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('tylko w pamieci'));
  });

  expect(result.current.library.decks[0].cards[0].en).toBe('tylko w pamieci');
  await waitFor(() => expect(result.current.localOk).toBe(false));
  setItem.mockRestore();
});

test('udany zapis w przegladarce trzyma status pamieci na zielono', async () => {
  emptyVault();
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('zapisane'));
  });

  expect(result.current.localOk).toBe(true);
});

test('fiszki dopisane w drugiej karcie wchodza do biblioteki', async () => {
  emptyVault();
  const { result } = renderHook(() => useLibrary());
  await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());

  await act(async () => {
    saveLibrary(seeded('z drugiej karty'));
    saveStamp('2026-11-04T23:00:00.000Z');
    window.dispatchEvent(new StorageEvent('storage', { key: 'angielski.library.v1' }));
  });

  await waitFor(() => expect(result.current.library.decks[0]?.cards[0]?.en).toBe('z drugiej karty'));
});

test('pusty zapis z drugiej karty nie kasuje fiszek', async () => {
  emptyVault();
  const { result } = renderHook(() => useLibrary());

  await act(async () => {
    result.current.add(t('moja fiszka'));
  });
  await act(async () => {
    saveLibrary(createLibrary());
    window.dispatchEvent(new StorageEvent('storage', { key: 'angielski.library.v1' }));
  });

  expect(result.current.library.decks[0].cards[0].en).toBe('moja fiszka');
});
