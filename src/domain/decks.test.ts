import {
  activeDeck,
  addCard,
  createLibrary,
  findCardByEn,
  normalizeEn,
  removeCard,
  renameDeck,
  setMastery,
  toggleStar,
  totalCards,
} from './decks';
import { DECK_CAPACITY, DECK_NAME_MAX } from '../types';
import type { CardKind, Translation } from '../types';

const t = (en: string, pl: string, kind: CardKind = 'word'): Translation => ({
  en,
  pl,
  kind,
  provider: 'mock',
  ms: 1,
});

const fill = (count: number, from = 0) => {
  let lib = createLibrary();
  for (let i = from; i < from + count; i++) lib = addCard(lib, t(`w${i}`, `p${i}`)).library;
  return lib;
};

test('createLibrary zwraca pusta biblioteke w wersji 1', () => {
  expect(createLibrary()).toEqual({ version: 1, decks: [] });
});

test('normalizeEn obniza wielkosc liter, zwija spacje i obcina interpunkcje', () => {
  expect(normalizeEn('  Spill   the Beans.  ')).toBe('spill the beans');
  expect(normalizeEn('Hello,')).toBe('hello');
  expect(normalizeEn('Really?!')).toBe('really');
  expect(normalizeEn('a\tb\nc')).toBe('a b c');
  expect(normalizeEn('note:')).toBe('note');
});

test('pierwsza fiszka tworzy zestaw numer 1', () => {
  const { library, deck, card } = addCard(
    createLibrary(),
    t('cumbersome', 'uciazliwy'),
    new Date('2026-11-04T10:00:00Z'),
  );
  expect(library.decks).toHaveLength(1);
  expect(deck.index).toBe(1);
  expect(deck.name).toBe('Zestaw 1 (2026-11-04)');
  expect(deck.name).toContain('2026-11-04');
  expect(card.en).toBe('cumbersome');
  expect(card.pl).toBe('uciazliwy');
  expect(card.starred).toBe(false);
  expect(typeof card.id).toBe('string');
  expect(card.createdAt).toBe(new Date('2026-11-04T10:00:00Z').toISOString());
});

test('card.en zachowuje oryginalna wielkosc liter po trim', () => {
  const { card } = addCard(createLibrary(), t('  Spill The Beans  ', 'wygadac sie'));
  expect(card.en).toBe('Spill The Beans');
});

test('setna fiszka nadal trafia do zestawu 1', () => {
  const lib = fill(DECK_CAPACITY);
  expect(lib.decks).toHaveLength(1);
  expect(lib.decks[0].cards).toHaveLength(DECK_CAPACITY);
});

test('sto pierwsza fiszka tworzy zestaw 2 i nie rusza zestawu 1', () => {
  const lib = fill(DECK_CAPACITY);
  const snapshot = JSON.stringify(lib.decks[0]);
  const out = addCard(lib, t('overflow', 'przelew'));
  expect(out.library.decks).toHaveLength(2);
  expect(JSON.stringify(out.library.decks[0])).toBe(snapshot);
  expect(out.library.decks[1].index).toBe(2);
  expect(out.library.decks[1].cards).toHaveLength(1);
  expect(out.deck.index).toBe(2);
  expect(out.duplicate).toBe(false);
});

test('duplikat nie tworzy nowej fiszki i wskazuje istniejaca', () => {
  const lib = addCard(createLibrary(), t('spill the beans', 'wygadac sie')).library;
  const snapshot = JSON.stringify(lib);
  const out = addCard(lib, t('  Spill the Beans.  ', 'cos innego'));
  expect(out.duplicate).toBe(true);
  expect(out.library.decks[0].cards).toHaveLength(1);
  expect(out.card.pl).toBe('wygadac sie');
  expect(JSON.stringify(out.library)).toBe(snapshot);
});

test('duplikat jest wykrywany miedzy zestawami', () => {
  let lib = addCard(createLibrary(), t('spill the beans', 'wygadac sie')).library;
  for (let i = 1; i < DECK_CAPACITY; i++) lib = addCard(lib, t(`w${i}`, `p${i}`)).library;
  lib = addCard(lib, t('overflow', 'przelew')).library;
  expect(lib.decks).toHaveLength(2);
  const out = addCard(lib, t('Spill the beans!', 'inne'));
  expect(out.duplicate).toBe(true);
  expect(out.deck.index).toBe(1);
  expect(out.card.pl).toBe('wygadac sie');
  expect(totalCards(out.library)).toBe(DECK_CAPACITY + 1);
});

test('rozne frazy o tej samej dlugosci nie sa duplikatami', () => {
  const lib = addCard(createLibrary(), t('cat', 'kot')).library;
  const out = addCard(lib, t('dog', 'pies'));
  expect(out.duplicate).toBe(false);
  expect(out.library.decks[0].cards).toHaveLength(2);
});

test('addCard nie mutuje biblioteki wejsciowej', () => {
  const lib = fill(3);
  const before = JSON.stringify(lib);
  addCard(lib, t('fresh', 'swieze'));
  expect(JSON.stringify(lib)).toBe(before);
});

test('usuwa fiszke po id bez ruszania pozostalych', () => {
  let lib = createLibrary();
  const a = addCard(lib, t('one', 'jeden'));
  lib = a.library;
  const b = addCard(lib, t('two', 'dwa'));
  lib = b.library;
  const out = removeCard(lib, a.card.id);
  expect(out.decks[0].cards.map((c) => c.en)).toEqual(['two']);
  expect(out.decks[0].cards[0]).toEqual(b.card);
});

test('removeCard nie mutuje biblioteki wejsciowej', () => {
  const a = addCard(createLibrary(), t('one', 'jeden'));
  const before = JSON.stringify(a.library);
  removeCard(a.library, a.card.id);
  expect(JSON.stringify(a.library)).toBe(before);
});

test('usuniecie nieistniejacego id nic nie zmienia', () => {
  const lib = fill(2);
  expect(removeCard(lib, 'brak-takiego')).toEqual(lib);
});

test('usuniecie ostatniej fiszki zostawia pusty zestaw', () => {
  const a = addCard(createLibrary(), t('one', 'jeden'));
  const lib = removeCard(a.library, a.card.id);
  expect(lib.decks).toHaveLength(1);
  expect(lib.decks[0].cards).toHaveLength(0);
});

test('usuniecie fiszki z pelnego zestawu 1 nie przenosi fiszek z zestawu 2', () => {
  let lib = fill(DECK_CAPACITY + 1);
  const victim = lib.decks[0].cards[0].id;
  const deck2Snapshot = JSON.stringify(lib.decks[1]);
  lib = removeCard(lib, victim);
  expect(lib.decks[0].cards).toHaveLength(DECK_CAPACITY - 1);
  expect(lib.decks[1].cards).toHaveLength(1);
  expect(JSON.stringify(lib.decks[1])).toBe(deck2Snapshot);
});

test('po usunieciu z pelnego zestawu nowa fiszka nadal idzie do najnowszego zestawu', () => {
  let lib = fill(DECK_CAPACITY + 1);
  lib = removeCard(lib, lib.decks[0].cards[0].id);
  const out = addCard(lib, t('fresh', 'swieze'));
  expect(out.deck.index).toBe(2);
  expect(out.library.decks[0].cards).toHaveLength(DECK_CAPACITY - 1);
  expect(out.library.decks[1].cards).toHaveLength(2);
});

test('gwiazdka przelacza sie w obie strony', () => {
  const a = addCard(createLibrary(), t('one', 'jeden'));
  let lib = toggleStar(a.library, a.card.id);
  expect(lib.decks[0].cards[0].starred).toBe(true);
  lib = toggleStar(lib, a.card.id);
  expect(lib.decks[0].cards[0].starred).toBe(false);
});

test('toggleStar nie mutuje wejscia i nie rusza innych fiszek', () => {
  let lib = createLibrary();
  const a = addCard(lib, t('one', 'jeden'));
  lib = a.library;
  const b = addCard(lib, t('two', 'dwa'));
  lib = b.library;
  const before = JSON.stringify(lib);
  const out = toggleStar(lib, a.card.id);
  expect(JSON.stringify(lib)).toBe(before);
  expect(out.decks[0].cards[1]).toEqual(b.card);
});

test('kazda fiszka ma unikalne id', () => {
  const lib = fill(50);
  const ids = lib.decks[0].cards.map((c) => c.id);
  expect(new Set(ids).size).toBe(50);
});

test('totalCards liczy fiszki we wszystkich zestawach', () => {
  const lib = fill(150);
  expect(totalCards(lib)).toBe(150);
  expect(lib.decks).toHaveLength(2);
  expect(totalCards(createLibrary())).toBe(0);
});

test('activeDeck zwraca ostatni zestaw albo undefined', () => {
  expect(activeDeck(createLibrary())).toBeUndefined();
  const lib = fill(DECK_CAPACITY + 1);
  expect(activeDeck(lib)!.index).toBe(2);
});

test('findCardByEn szuka po normalizacji we wszystkich zestawach', () => {
  const lib = addCard(createLibrary(), t('spill the beans', 'wygadac sie')).library;
  const hit = findCardByEn(lib, '  SPILL the beans!  ');
  expect(hit!.card.pl).toBe('wygadac sie');
  expect(hit!.deck.index).toBe(1);
  expect(findCardByEn(lib, 'nothing here')).toBeUndefined();
});

test('nowa fiszka startuje jako nieopanowana', () => {
  const { card } = addCard(createLibrary(), t('dog', 'pies'));
  expect(card.mastery).toEqual({ state: 'new', streak: 0, wrong: 0, lastSeenAt: null });
});

test('czesc mowy z tlumaczenia ladnie na fiszce', () => {
  const { card } = addCard(createLibrary(), { ...t('dog', 'pies'), pos: 'noun' });
  expect(card.pos).toBe('noun');
});

test('brak czesci mowy nie dokleja pustego pola', () => {
  const { card } = addCard(createLibrary(), t('dog', 'pies'));
  expect('pos' in card).toBe(false);
});

test('fiszka wpisana recznie jest oznaczona jako wlasna', () => {
  const { card } = addCard(createLibrary(), { ...t('dog', 'pies'), provider: 'manual' });
  expect(card.source).toBe('manual');
});

test('fiszka z tlumaczenia nie jest oznaczona jako wlasna', () => {
  const { card } = addCard(createLibrary(), t('dog', 'pies'));
  expect(card.source).toBe('translated');
});

test('zmiana nazwy zestawu zostaje w bibliotece', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const next = renameDeck(seeded.library, seeded.deck.id, 'Zwierzeta');
  expect(next.decks[0].name).toBe('Zwierzeta');
});

test('zmiana nazwy nie rusza fiszek w zestawie', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const next = renameDeck(seeded.library, seeded.deck.id, 'Zwierzeta');
  expect(next.decks[0].cards).toEqual(seeded.library.decks[0].cards);
});

test('pusta nazwa zestawu jest ignorowana', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const before = seeded.library.decks[0].name;
  expect(renameDeck(seeded.library, seeded.deck.id, '   ').decks[0].name).toBe(before);
});

test('nazwa zestawu jest obcinana z bialych znakow i do limitu', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const long = 'x'.repeat(DECK_NAME_MAX + 20);
  const next = renameDeck(seeded.library, seeded.deck.id, `  ${long}  `);
  expect(next.decks[0].name).toBe('x'.repeat(DECK_NAME_MAX));
});

test('zmiana nazwy nieistniejacego zestawu nic nie psuje', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  expect(renameDeck(seeded.library, 'nie-ma-takiego', 'Cokolwiek')).toEqual(seeded.library);
});

test('zmiana nazwy nie rusza innych zestawow', () => {
  let lib = createLibrary();
  for (let i = 0; i < DECK_CAPACITY + 1; i++) lib = addCard(lib, t(`word ${i}`, `slowo ${i}`)).library;
  const next = renameDeck(lib, lib.decks[1].id, 'Druga paczka');
  expect(next.decks[0].name).toBe(lib.decks[0].name);
  expect(next.decks[1].name).toBe('Druga paczka');
});

test('stan opanowania da sie zapisac na fiszce', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const mastery = { state: 'known' as const, streak: 2, wrong: 1, lastSeenAt: '2026-11-04T12:00:00.000Z' };
  const next = setMastery(seeded.library, seeded.card.id, mastery);
  expect(next.decks[0].cards[0].mastery).toEqual(mastery);
});

test('zapis stanu opanowania nie rusza pozostalych fiszek', () => {
  let lib = addCard(createLibrary(), t('dog', 'pies')).library;
  const second = addCard(lib, t('cat', 'kot'));
  lib = second.library;
  const next = setMastery(lib, second.card.id, { state: 'known', streak: 2, wrong: 0, lastSeenAt: null });
  expect(next.decks[0].cards[0].mastery.state).toBe('new');
  expect(next.decks[0].cards[1].mastery.state).toBe('known');
});

test('zapis stanu dla nieistniejacej fiszki nic nie psuje', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  expect(
    setMastery(seeded.library, 'nie-ma', { state: 'known', streak: 1, wrong: 0, lastSeenAt: null }),
  ).toEqual(seeded.library);
});

test('addCard przenosi zdanie z kontekstem na fiszke', () => {
  const { card } = addCard(createLibrary(), {
    en: 'a piece of cake',
    pl: 'bulka z maslem',
    note: 'mowi sie, gdy cos jest bardzo latwe',
    kind: 'idiom',
    provider: 'mock',
    ms: 1,
  });
  expect(card.note).toBe('mowi sie, gdy cos jest bardzo latwe');
});

test('brak zdania z kontekstem nie tworzy pola note na fiszce', () => {
  const { card } = addCard(createLibrary(), t('dog', 'pies'));
  expect('note' in card).toBe(false);
});

test('normalizeEn nie zjada frazy zlozonej z samej interpunkcji', () => {
  expect(normalizeEn('...')).toBe('...');
  expect(normalizeEn('  ?!  ')).toBe('?!');
});

test('frazy z samej interpunkcji nie sa duplikatami', () => {
  const lib = addCard(createLibrary(), t('...', 'wielokropek')).library;
  const out = addCard(lib, t('???', 'znaki pytania'));
  expect(out.duplicate).toBe(false);
  expect(out.library.decks[0].cards).toHaveLength(2);
});

test('emoji i polskie znaki roznicuja fraze przy szukaniu duplikatu', () => {
  let lib = addCard(createLibrary(), t('cat', 'kot')).library;
  lib = addCard(lib, t('cat \u{1F431}', 'kot z emoji')).library;
  expect(lib.decks[0].cards).toHaveLength(2);
  expect(findCardByEn(lib, 'CAT')?.card.pl).toBe('kot');
  expect(findCardByEn(lib, 'cat \u{1F431}')?.card.pl).toBe('kot z emoji');
});

test('twarda spacja i podwojne spacje w srodku nie robia nowej fiszki', () => {
  const lib = addCard(createLibrary(), t('spill the beans', 'wygadac sie')).library;
  const out = addCard(lib, t('spill  the beans', 'cos innego'));
  expect(out.duplicate).toBe(true);
  expect(out.library.decks[0].cards).toHaveLength(1);
});

test('bardzo dluga fraza nadal tworzy poprawna fiszke', () => {
  const long = 'a'.repeat(500);
  const out = addCard(createLibrary(), t(long, 'dlugie'));
  expect(out.duplicate).toBe(false);
  expect(out.card.en).toBe(long);
  expect(addCard(out.library, t(`  ${long}.  `, 'inne')).duplicate).toBe(true);
});

test('nazwa obcieta do limitu nie konczy sie spacja', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const long = `${'a'.repeat(DECK_NAME_MAX - 1)} ${'b'.repeat(20)}`;
  const next = renameDeck(seeded.library, seeded.deck.id, long);
  expect(next.decks[0].name).toBe('a'.repeat(DECK_NAME_MAX - 1));
  expect(next.decks[0].name).not.toMatch(/\s$/);
});

test('nazwa z samych tabulatorow i nowych linii jest ignorowana', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const before = seeded.library.decks[0].name;
  expect(renameDeck(seeded.library, seeded.deck.id, '\n\t  \n').decks[0].name).toBe(before);
});

test('nazwa dokladnie na limicie przechodzi bez zmian', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const name = 'z'.repeat(DECK_NAME_MAX);
  expect(renameDeck(seeded.library, seeded.deck.id, name).decks[0].name).toBe(name);
});

test('nazwa z HTML-em zostaje w bibliotece dokladnie taka, jaka byla', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const name = '<script>alert(1)</script>';
  expect(renameDeck(seeded.library, seeded.deck.id, name).decks[0].name).toBe(name);
});

test('dwa zestawy moga miec te sama nazwe', () => {
  let lib = fill(DECK_CAPACITY + 1);
  lib = renameDeck(lib, lib.decks[0].id, 'idiomy');
  lib = renameDeck(lib, lib.decks[1].id, 'idiomy');
  expect(lib.decks.map((deck) => deck.name)).toEqual(['idiomy', 'idiomy']);
  expect(lib.decks[0].id).not.toBe(lib.decks[1].id);
});

test('renameDeck nie mutuje biblioteki wejsciowej', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const before = JSON.stringify(seeded.library);
  renameDeck(seeded.library, seeded.deck.id, 'Zwierzeta');
  expect(JSON.stringify(seeded.library)).toBe(before);
});

test('zmiana nazwy pustego zestawu dziala tak samo', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const pusty = removeCard(seeded.library, seeded.card.id);
  expect(renameDeck(pusty, seeded.deck.id, 'pusty zestaw').decks[0].name).toBe('pusty zestaw');
});

test('zmiana nazwy w pustej bibliotece nic nie psuje', () => {
  const lib = createLibrary();
  expect(renameDeck(lib, 'cokolwiek', 'nazwa')).toEqual(lib);
});

test('zmieniona nazwa zostaje, gdy do zestawu dochodzi fiszka', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const nazwany = renameDeck(seeded.library, seeded.deck.id, 'zwierzeta');
  const out = addCard(nazwany, t('cat', 'kot'));
  expect(out.library.decks[0].name).toBe('zwierzeta');
  expect(out.deck.name).toBe('zwierzeta');
});

test('zmieniona nazwa zestawu 1 nie wplywa na nazwe zestawu 2', () => {
  let lib = fill(DECK_CAPACITY);
  lib = renameDeck(lib, lib.decks[0].id, 'moja nazwa');
  const out = addCard(lib, t('overflow', 'przelew'), new Date('2026-11-05T10:00:00Z'));
  expect(out.library.decks[0].name).toBe('moja nazwa');
  expect(out.library.decks[1].name).toBe('Zestaw 2 (2026-11-05)');
});

test('fiszka dodana do pustego najnowszego zestawu nie tworzy nowego zestawu', () => {
  const seeded = addCard(createLibrary(), t('dog', 'pies'));
  const pusty = removeCard(seeded.library, seeded.card.id);
  const out = addCard(pusty, t('cat', 'kot'));
  expect(out.library.decks).toHaveLength(1);
  expect(out.deck.index).toBe(1);
  expect(out.library.decks[0].cards).toHaveLength(1);
});

test('usuniecie wszystkich fiszek z zestawu 2 zostawia pusty zestaw 2', () => {
  let lib = fill(DECK_CAPACITY + 1);
  lib = removeCard(lib, lib.decks[1].cards[0].id);
  expect(lib.decks).toHaveLength(2);
  expect(lib.decks[1].cards).toHaveLength(0);
  expect(totalCards(lib)).toBe(DECK_CAPACITY);
  expect(activeDeck(lib)!.index).toBe(2);
});

test('totalCards zgadza sie z suma licznikow wszystkich zakladek', () => {
  const lib = fill(DECK_CAPACITY + 7);
  const suma = lib.decks.reduce((acc, deck) => acc + deck.cards.length, 0);
  expect(totalCards(lib)).toBe(suma);
  expect(suma).toBe(DECK_CAPACITY + 7);
});

test('numer nowego zestawu idzie po najwyzszym numerze, nie po liczbie zestawow', () => {
  const lib = fill(DECK_CAPACITY);
  const z2 = addCard(lib, t('overflow', 'przelew'));
  expect(z2.deck.index).toBe(2);
  const bezPierwszego = { ...z2.library, decks: z2.library.decks.slice(1) };
  let pelny = bezPierwszego;
  for (let i = 1; i < DECK_CAPACITY; i++) pelny = addCard(pelny, t(`x${i}`, `y${i}`)).library;
  const z3 = addCard(pelny, t('next overflow', 'kolejny'));
  expect(z3.deck.index).toBe(3);
});
