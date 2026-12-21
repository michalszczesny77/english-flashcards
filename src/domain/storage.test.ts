import { addCard, createLibrary } from './decks';
import { loadLibrary, loadStamp, parseBackup, saveLibrary, saveStamp } from './storage';
import { NEW_MASTERY, STORAGE_KEY } from '../types';
import type { CardKind, Translation } from '../types';

const t = (en: string, pl: string, kind: CardKind = 'word'): Translation => ({
  en,
  pl,
  kind,
  provider: 'mock',
  ms: 1,
});

const memoryStorage = (): Storage => {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
  } as Storage;
};

// jsdom w tym projekcie nie dostarcza dzialajacego localStorage, wiec testy
// domyslnej sciezki zapisu podstawiaja wlasna implementacje Storage
beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage(),
    configurable: true,
    writable: true,
  });
});

const failingStorage = (): Storage =>
  ({
    getItem: () => null,
    setItem: () => {
      throw new Error('quota exceeded');
    },
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  }) as unknown as Storage;

test('zapisana biblioteka wczytuje sie identycznie', () => {
  const a = addCard(createLibrary(), t('one', 'jeden'));
  expect(saveLibrary(a.library)).toBe(true);
  expect(loadLibrary()).toEqual(a.library);
});

test('brak zapisu zwraca pusta biblioteke', () => {
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
});

test('uszkodzony JSON nie wywala aplikacji', () => {
  localStorage.setItem(STORAGE_KEY, '{nie-json');
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
});

test('decks nie bedace tablica jest odrzucane', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, decks: 'nie-tablica' }));
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
});

test('brak version jest odrzucany', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ decks: [] }));
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
});

test('wpis nie bedacy obiektem jest odrzucany', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify('napis'));
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(null));
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
});

test('uszkodzona fiszka jest odfiltrowana, zdrowe zostaja', () => {
  const a = addCard(createLibrary(), t('good', 'dobre'));
  const broken = {
    version: 1,
    decks: [
      {
        ...a.library.decks[0],
        cards: [a.card, { id: 'x', pl: 'bez angielskiego', kind: 'word', createdAt: 'x', starred: false }],
      },
    ],
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(broken));
  const loaded = loadLibrary();
  expect(loaded.decks).toHaveLength(1);
  expect(loaded.decks[0].cards).toEqual([a.card]);
});

test('uszkodzony zestaw jest odfiltrowany, zdrowy zostaje', () => {
  const a = addCard(createLibrary(), t('good', 'dobre'));
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: 1, decks: [a.library.decks[0], { id: 'brak-reszty' }] }),
  );
  const loaded = loadLibrary();
  expect(loaded.decks).toHaveLength(1);
  expect(loaded.decks[0].cards).toHaveLength(1);
});

test('dopisanie fiszki do wczytanej biblioteki zachowuje stare fiszki', () => {
  const a = addCard(createLibrary(), t('old', 'stare'));
  saveLibrary(a.library);
  const reloaded = loadLibrary();
  const b = addCard(reloaded, t('new', 'nowe'));
  saveLibrary(b.library);
  expect(loadLibrary().decks[0].cards.map((c) => c.en)).toEqual(['old', 'new']);
});

test('saveLibrary nie rzuca gdy setItem wywali wyjatek i zwraca false', () => {
  const lib = addCard(createLibrary(), t('one', 'jeden')).library;
  expect(() => saveLibrary(lib, failingStorage())).not.toThrow();
  expect(saveLibrary(lib, failingStorage())).toBe(false);
});

test('loadLibrary nie rzuca gdy getItem wywali wyjatek', () => {
  const hostile = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  } as unknown as Storage;
  expect(loadLibrary(hostile)).toEqual({ version: 1, decks: [] });
});

test('dziala na podstawionym obiekcie storage', () => {
  const fake = memoryStorage();
  const lib = addCard(createLibrary(), t('one', 'jeden')).library;
  saveLibrary(lib, fake);
  expect(fake.getItem(STORAGE_KEY)).toBeTypeOf('string');
  expect(loadLibrary(fake)).toEqual(lib);
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
});

test('loadLibrary nie rzuca gdy w srodowisku nie ma localStorage', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: undefined,
    configurable: true,
    writable: true,
  });
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
  const lib = addCard(createLibrary(), t('one', 'jeden')).library;
  expect(saveLibrary(lib)).toBe(false);
});

test('zachowuje fiszke z polem literal', () => {
  const lib = addCard(createLibrary(), {
    en: 'to bite the bullet',
    pl: 'zacisnac zeby',
    literal: 'ugryzc kule',
    kind: 'idiom',
    provider: 'mock',
    ms: 2,
  }).library;
  saveLibrary(lib);
  expect(loadLibrary().decks[0].cards[0].literal).toBe('ugryzc kule');
});

test('znacznik zapisu jest trwaly obok biblioteki', () => {
  const storage = memoryStorage();
  expect(loadStamp(storage)).toBeNull();

  saveStamp('2026-11-04T12:00:00.000Z', storage);

  expect(loadStamp(storage)).toBe('2026-11-04T12:00:00.000Z');
  expect(storage.getItem(STORAGE_KEY)).toBeNull();
});

test('znacznik nie miesza sie z biblioteka przy zapisie biblioteki', () => {
  const storage = memoryStorage();
  saveStamp('2026-11-04T12:00:00.000Z', storage);
  saveLibrary(createLibrary(), storage);
  expect(loadStamp(storage)).toBe('2026-11-04T12:00:00.000Z');
});

test('stara fiszka bez stanu opanowania wczytuje sie jako nieopanowana', () => {
  const storage = memoryStorage();
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: 1,
      decks: [
        {
          id: 'd1',
          index: 1,
          name: 'Zestaw 1',
          createdAt: '2026-11-04T10:00:00.000Z',
          cards: [
            {
              id: 'c1',
              en: 'dog',
              pl: 'pies',
              kind: 'word',
              createdAt: '2026-11-04T10:00:00.000Z',
              starred: false,
            },
          ],
        },
      ],
    }),
  );

  const card = loadLibrary(storage).decks[0].cards[0];
  expect(card.mastery).toEqual({ state: 'new', streak: 0, wrong: 0, lastSeenAt: null });
});

test('zapisany stan opanowania przezywa odczyt', () => {
  const storage = memoryStorage();
  const mastery = { state: 'learning' as const, streak: 1, wrong: 3, lastSeenAt: '2026-11-04T12:00:00.000Z' };
  saveLibrary(
    {
      version: 1,
      decks: [
        {
          id: 'd1',
          index: 1,
          name: 'Zestaw 1',
          createdAt: '2026-11-04T10:00:00.000Z',
          cards: [
            { id: 'c1', en: 'dog', pl: 'pies', kind: 'word', createdAt: '2026-11-04T10:00:00.000Z', starred: false, mastery },
          ],
        },
      ],
    },
    storage,
  );
  expect(loadLibrary(storage).decks[0].cards[0].mastery).toEqual(mastery);
});

test('popsuty stan opanowania wraca do wartosci domyslnej', () => {
  const storage = memoryStorage();
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: 1,
      decks: [
        {
          id: 'd1',
          index: 1,
          name: 'Zestaw 1',
          createdAt: '2026-11-04T10:00:00.000Z',
          cards: [
            {
              id: 'c1',
              en: 'dog',
              pl: 'pies',
              kind: 'word',
              createdAt: '2026-11-04T10:00:00.000Z',
              starred: false,
              mastery: { state: 'kosmos', streak: -5, wrong: 'duzo', lastSeenAt: 7 },
            },
          ],
        },
      ],
    }),
  );
  expect(loadLibrary(storage).decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
});

test('czesc mowy i zrodlo fiszki przezywaja odczyt', () => {
  const storage = memoryStorage();
  saveLibrary(
    {
      version: 1,
      decks: [
        {
          id: 'd1',
          index: 1,
          name: 'Zestaw 1',
          createdAt: '2026-11-04T10:00:00.000Z',
          cards: [
            {
              id: 'c1',
              en: 'dog',
              pl: 'pies',
              kind: 'word',
              pos: 'noun',
              source: 'manual',
              createdAt: '2026-11-04T10:00:00.000Z',
              starred: false,
              mastery: NEW_MASTERY,
            },
          ],
        },
      ],
    },
    storage,
  );
  const card = loadLibrary(storage).decks[0].cards[0];
  expect(card.pos).toBe('noun');
  expect(card.source).toBe('manual');
});

test('nieznana czesc mowy jest odrzucana, nie przepuszczana dalej', () => {
  const storage = memoryStorage();
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: 1,
      decks: [
        {
          id: 'd1',
          index: 1,
          name: 'Zestaw 1',
          createdAt: '2026-11-04T10:00:00.000Z',
          cards: [
            {
              id: 'c1',
              en: 'dog',
              pl: 'pies',
              kind: 'word',
              pos: 'rzeczownik',
              createdAt: '2026-11-04T10:00:00.000Z',
              starred: false,
            },
          ],
        },
      ],
    }),
  );
  expect('pos' in loadLibrary(storage).decks[0].cards[0]).toBe(false);
});

test('zachowuje fiszke ze zdaniem z kontekstem', () => {
  const lib = addCard(createLibrary(), {
    en: 'a piece of cake',
    pl: 'bulka z maslem',
    note: 'mowi sie, gdy cos jest bardzo latwe',
    kind: 'idiom',
    provider: 'mock',
    ms: 2,
  }).library;
  saveLibrary(lib);
  expect(loadLibrary().decks[0].cards[0].note).toBe('mowi sie, gdy cos jest bardzo latwe');
});

test('stara fiszka bez note wczytuje sie bez zmian', () => {
  const lib = addCard(createLibrary(), t('dog', 'pies')).library;
  saveLibrary(lib);
  const card = loadLibrary().decks[0].cards[0];
  expect(card.pl).toBe('pies');
  expect(card.note).toBeUndefined();
});

const deckWith = (cards: unknown[]) => ({
  version: 1,
  decks: [
    {
      id: 'd1',
      index: 1,
      name: 'Zestaw 1',
      createdAt: '2026-11-04T10:00:00.000Z',
      cards,
    },
  ],
});

const card = (id: string, en: string) => ({
  id,
  en,
  pl: `[PL] ${en}`,
  kind: 'word',
  createdAt: '2026-11-04T10:00:00.000Z',
  starred: false,
  mastery: NEW_MASTERY,
});

test('przegladarka blokujaca localStorage nie wywala wczytywania ani zapisu', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('dostep zablokowany');
    },
  });

  expect(() => loadLibrary()).not.toThrow();
  expect(loadLibrary()).toEqual({ version: 1, decks: [] });
  expect(saveLibrary(createLibrary())).toBe(false);
  expect(loadStamp()).toBeNull();
  expect(saveStamp('2026-11-04T12:00:00.000Z')).toBe(false);
});

test('powtorzone identyfikatory fiszek staja sie unikalne', () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify(deckWith([card('c1', 'dog'), card('c1', 'cat')])));

  const cards = loadLibrary(storage).decks[0].cards;
  expect(cards.map((c) => c.en)).toEqual(['dog', 'cat']);
  expect(new Set(cards.map((c) => c.id)).size).toBe(2);
});

test('powtorzone identyfikatory zestawow staja sie unikalne', () => {
  const storage = memoryStorage();
  const lib = deckWith([card('c1', 'dog')]);
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: 1, decks: [lib.decks[0], { ...lib.decks[0], index: 2, cards: [card('c2', 'cat')] }] }),
  );

  const decks = loadLibrary(storage).decks;
  expect(decks).toHaveLength(2);
  expect(new Set(decks.map((d) => d.id)).size).toBe(2);
});

test('backup w golym ksztalcie biblioteki wczytuje sie', () => {
  const parsed = parseBackup(JSON.stringify(deckWith([card('c1', 'dog')])));
  expect(parsed?.decks[0].cards[0].en).toBe('dog');
});

test('backup w ksztalcie pliku z dysku wczytuje sie', () => {
  const parsed = parseBackup(
    JSON.stringify({ savedAt: '2026-11-04T12:00:00.000Z', library: deckWith([card('c1', 'dog')]) }),
  );
  expect(parsed?.decks[0].cards[0].en).toBe('dog');
});

test('backup o zlym ksztalcie jest odrzucany, nie przepuszczany dalej', () => {
  expect(parseBackup('to nie jest json')).toBeNull();
  expect(parseBackup('')).toBeNull();
  expect(parseBackup('null')).toBeNull();
  expect(parseBackup('[]')).toBeNull();
  expect(parseBackup('{"decks":[{"id":"bez-reszty"}]}')).toBeNull();
  expect(parseBackup('{"version":9,"decks":[]}')).toBeNull();
  expect(parseBackup('{"version":1,"decks":[{')).toBeNull();
});

test('backup z poprawna biblioteka bez fiszek jest pusty, ale poprawny', () => {
  const parsed = parseBackup('{"version":1,"decks":[]}');
  expect(parsed).toEqual({ version: 1, decks: [] });
});

test('backup z fiszkami bez stanu opanowania dostaje stan domyslny', () => {
  const parsed = parseBackup(
    JSON.stringify(
      deckWith([{ id: 'c1', en: 'dog', pl: 'pies', kind: 'word', createdAt: '2026-11-04T10:00:00.000Z' }]),
    ),
  );
  expect(parsed?.decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
});
