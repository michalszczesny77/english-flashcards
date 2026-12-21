import {
  buildRound,
  currentCardId,
  grade,
  inRotation,
  nextRound,
  requiredStreak,
  shuffle,
  answer,
  reconcile,
  progress,
  resetDeckMastery,
  isHardCard,
  HARD_CARD_WRONG,
} from './study';
import type { Answer, SessionState } from './study';
import { NEW_MASTERY } from '../types';
import type { Card, Deck, Library, Mastery, MasteryState } from '../types';

const makeCard = (en: string, mastery: Partial<Mastery> = {}): Card => ({
  id: `card-${en}`,
  en,
  pl: `[PL] ${en}`,
  kind: 'word',
  createdAt: '2026-11-04T10:00:00.000Z',
  starred: false,
  mastery: { ...NEW_MASTERY, ...mastery },
});

const deckOf = (cards: Card[], index = 1): Deck => ({
  id: `deck-${index}`,
  index,
  name: `Zestaw ${index}`,
  createdAt: '2026-11-04T10:00:00.000Z',
  cards,
});

/** Generator chodzacy po zadanej liscie ulamkow, zeby kolejnosc tasowania byla pewna. */
const rngOf = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

const NOW = '2026-11-04T12:00:00.000Z';

test('shuffle z rng stale 0 przesuwa liste o jedno miejsce, deterministycznie', () => {
  const input = ['a', 'b', 'c', 'd'];

  // Durstenfeld z j = 0 na kazdym kroku zawsze daje rotacje w lewo o jeden.
  expect(shuffle(input, () => 0)).toEqual(['b', 'c', 'd', 'a']);
  expect(shuffle(input, () => 0)).toEqual(shuffle(input, () => 0));
});

test('shuffle nie mutuje wejscia i nie gubi ani nie dubluje elementow', () => {
  const input = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const rng = rngOf([0.7, 0.1, 0.9, 0.33, 0.5, 0.05, 0.81]);

  const out = shuffle(input, rng);

  expect(input).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  expect(out).toHaveLength(input.length);
  expect([...out].sort()).toEqual([...input].sort());
});

test('shuffle losuje j z zakresu 0..i wlacznie, wiec element moze zostac na miejscu', () => {
  // rng blisko 1 daje j === i, czyli swap sam ze soba. Sattolo (zakres 0..i-1)
  // nigdy nie zostawia elementu na miejscu, wiec ten test odrzuca ten wariant.
  expect(shuffle(['a', 'b', 'c'], () => 0.999)).toEqual(['a', 'b', 'c']);
});

test('shuffle radzi sie z lista pusta i jednoelementowa', () => {
  expect(shuffle([], () => 0.5)).toEqual([]);
  expect(shuffle(['a'], () => 0.5)).toEqual(['a']);
});

test('inRotation pomija karty known, zostawia new i learning', () => {
  const deck = deckOf([
    makeCard('one'),
    makeCard('two', { state: 'learning', streak: 0, wrong: 1 }),
    makeCard('three', { state: 'known', streak: 1 }),
  ]);

  expect(inRotation(deck).map((c) => c.en)).toEqual(['one', 'two']);
});

test('requiredStreak to 1 dla karty bez bledow i 2 dla karty kiedys pomylonej', () => {
  expect(requiredStreak(makeCard('clean'))).toBe(1);
  expect(requiredStreak(makeCard('missed', { state: 'learning', wrong: 1 }))).toBe(2);
  expect(requiredStreak(makeCard('hard', { state: 'learning', wrong: 5 }))).toBe(2);
});

test('umiem w pierwszym strzale opanowuje karte od razu', () => {
  expect(grade(NEW_MASTERY, 'know', NOW)).toEqual({
    state: 'known',
    streak: 1,
    wrong: 0,
    lastSeenAt: NOW,
  });
});

test('nie umiem zeruje streak calkowicie i podnosi licznik bledow', () => {
  const after = grade({ state: 'learning', streak: 1, wrong: 2, lastSeenAt: null }, 'dont', NOW);

  expect(after).toEqual({ state: 'learning', streak: 0, wrong: 3, lastSeenAt: NOW });
});

test('po bledzie jedno umiem nie wystarcza, dopiero drugie pod rzad opanowuje', () => {
  const afterWrong = grade(NEW_MASTERY, 'dont', NOW);
  const first = grade(afterWrong, 'know', NOW);
  const second = grade(first, 'know', NOW);

  expect(first).toEqual({ state: 'learning', streak: 1, wrong: 1, lastSeenAt: NOW });
  expect(second).toEqual({ state: 'known', streak: 2, wrong: 1, lastSeenAt: NOW });
});

test('grade nie mutuje wejscia', () => {
  const before: Mastery = { ...NEW_MASTERY };
  grade(before, 'dont', NOW);

  expect(before).toEqual({ state: 'new' as MasteryState, streak: 0, wrong: 0, lastSeenAt: null });
});

test('buildRound dla pustego zestawu nie tworzy rundy', () => {
  expect(buildRound(deckOf([]), 1, null, () => 0, NOW)).toBeNull();
});

test('buildRound dla zestawu w calosci opanowanego nie tworzy rundy', () => {
  const deck = deckOf([makeCard('one', { state: 'known', streak: 1 })]);

  expect(buildRound(deck, 1, null, () => 0, NOW)).toBeNull();
});

test('buildRound bierze wszystkie karty w rotacji i startuje od pozycji zero', () => {
  const deck = deckOf([
    makeCard('one'),
    makeCard('two', { state: 'known', streak: 1 }),
    makeCard('three', { state: 'learning', streak: 1, wrong: 1 }),
  ]);

  const round = buildRound(deck, 3, null, () => 0, NOW)!;

  expect(round).toEqual({
    version: 1,
    deckId: 'deck-1',
    round: 3,
    planned: ['card-three', 'card-one'],
    position: 0,
    lastShownCardId: null,
    roundRight: 0,
    roundWrong: 0,
    phase: 'card',
    startedAt: NOW,
  });
});

test('buildRound nie ogranicza rundy do siedmiu kart', () => {
  const deck = deckOf(Array.from({ length: 100 }, (_, i) => makeCard(`w${i}`)));

  const round = buildRound(deck, 1, null, rngOf([0.1, 0.9, 0.4, 0.7]), NOW)!;

  expect(round.planned).toHaveLength(100);
  expect(new Set(round.planned).size).toBe(100);
});

test('buildRound tasuje przy kazdym wywolaniu, nie raz na sesje', () => {
  const deck = deckOf(Array.from({ length: 10 }, (_, i) => makeCard(`w${i}`)));

  const first = buildRound(deck, 1, null, rngOf([0.11, 0.73, 0.42, 0.95, 0.28]), NOW)!;
  const second = buildRound(deck, 2, null, rngOf([0.86, 0.14, 0.61, 0.37, 0.52]), NOW)!;

  expect(second.planned).not.toEqual(first.planned);
  expect([...second.planned].sort()).toEqual([...first.planned].sort());
});

test('nowa runda nie zaczyna sie karta, ktora zamknela poprzednia', () => {
  const deck = deckOf([makeCard('one'), makeCard('two')]);

  // rng stale 0 daje rotacje w lewo, czyli planned ['card-two', 'card-one'].
  const round = buildRound(deck, 2, 'card-two', () => 0, NOW)!;

  expect(round.planned).toEqual(['card-one', 'card-two']);
});

test('anti-repeat dziala takze przy wiekszej rundzie i nie gubi kart', () => {
  const deck = deckOf(Array.from({ length: 7 }, (_, i) => makeCard(`w${i}`)));
  const ids = deck.cards.map((c) => c.id);

  for (const last of ids) {
    const round = buildRound(deck, 2, last, rngOf([0.3, 0.8, 0.05, 0.62, 0.91, 0.47]), NOW)!;
    expect(round.planned[0]).not.toBe(last);
    expect(round.planned).toHaveLength(7);
    expect(new Set(round.planned).size).toBe(7);
  }
});

test('przy jednej karcie w rotacji powtorzenie pod rzad jest dopuszczone', () => {
  const deck = deckOf([makeCard('one', { state: 'learning', streak: 0, wrong: 1 })]);

  const round = buildRound(deck, 2, 'card-one', () => 0, NOW)!;

  expect(round.planned).toEqual(['card-one']);
});

/**
 * Prosty symulator sesji: trzyma zestaw i stan sesji, zapisuje mastery tak jak
 * zrobilby to hook, zeby testy mogly przechodzic cale rundy.
 */
const driver = (cards: Card[], rng: () => number = () => 0.5) => {
  let deck = deckOf(cards);
  let state = buildRound(deck, 1, null, rng, NOW);
  return {
    get deck() {
      return deck;
    },
    get state() {
      return state;
    },
    card() {
      const id = currentCardId(state);
      return id ? deck.cards.find((c) => c.id === id) : undefined;
    },
    reply(value: Answer) {
      const id = currentCardId(state);
      if (!id || !state) throw new Error('brak aktualnej karty');
      const result = answer(state, deck, id, value, NOW);
      if (!result) return null;
      state = result.state;
      deck = {
        ...deck,
        cards: deck.cards.map((c) => (c.id === id ? { ...c, mastery: result.mastery } : c)),
      };
      return result;
    },
    next() {
      state = state ? nextRound(state, deck, rng) : null;
      return state;
    },
    patch(cards: Card[]) {
      deck = { ...deck, cards };
    },
  };
};

test('odpowiedz na aktualnej karcie przesuwa pozycje i liczniki rundy', () => {
  const deck = deckOf([makeCard('one'), makeCard('two')]);
  const state = buildRound(deck, 1, null, () => 0, NOW)!;
  const first = state.planned[0];

  const result = answer(state, deck, first, 'know', NOW)!;

  expect(result.mastery.state).toBe('known');
  expect(result.state.position).toBe(1);
  expect(result.state.roundRight).toBe(1);
  expect(result.state.roundWrong).toBe(0);
  expect(result.state.lastShownCardId).toBe(first);
  expect(result.state.phase).toBe('card');
  expect(result.state.planned).toEqual(state.planned);
});

test('nie umiem podnosi licznik bledow rundy', () => {
  const deck = deckOf([makeCard('one'), makeCard('two')]);
  const state = buildRound(deck, 1, null, () => 0, NOW)!;

  const result = answer(state, deck, state.planned[0], 'dont', NOW)!;

  expect(result.state.roundWrong).toBe(1);
  expect(result.state.roundRight).toBe(0);
  expect(result.mastery).toEqual({ state: 'learning', streak: 0, wrong: 1, lastSeenAt: NOW });
});

test('podwojne klikniecie liczy sie raz, drugie wywolanie zwraca null', () => {
  const deck = deckOf([makeCard('one'), makeCard('two')]);
  const state = buildRound(deck, 1, null, () => 0, NOW)!;
  const first = state.planned[0];

  const once = answer(state, deck, first, 'know', NOW)!;
  const twice = answer(once.state, deck, first, 'know', NOW);

  expect(twice).toBeNull();
  expect(once.mastery.streak).toBe(1);
  expect(once.state.position).toBe(1);
});

test('odpowiedz na karcie juz opanowanej jest odrzucana', () => {
  const deck = deckOf([makeCard('one'), makeCard('two')]);
  const state = buildRound(deck, 1, null, () => 0, NOW)!;
  const id = state.planned[0];
  const changed = {
    ...deck,
    cards: deck.cards.map((c) =>
      c.id === id ? { ...c, mastery: { ...c.mastery, state: 'known' as MasteryState, streak: 1 } } : c,
    ),
  };

  expect(answer(state, changed, id, 'know', NOW)).toBeNull();
});

test('odpowiedz na karcie, ktorej nie ma w zestawie, jest odrzucana', () => {
  const deck = deckOf([makeCard('one')]);
  const state = buildRound(deck, 1, null, () => 0, NOW)!;

  expect(answer(state, deckOf([]), state.planned[0], 'know', NOW)).toBeNull();
});

test('w fazie recapu odpowiedzi nie da sie zapisac', () => {
  const deck = deckOf([makeCard('one')]);
  const state = buildRound(deck, 1, null, () => 0, NOW)!;
  const recap = { ...state, phase: 'recap' as const };

  expect(answer(recap, deck, state.planned[0], 'know', NOW)).toBeNull();
});

test('odpowiedz na ostatniej pozycji zamyka runde recapem', () => {
  const session = driver([makeCard('one'), makeCard('two')]);

  session.reply('know');
  expect(session.state!.phase).toBe('card');
  session.reply('know');

  expect(session.state!.phase).toBe('recap');
  expect(session.state!.position).toBe(2);
  expect(currentCardId(session.state)).toBeNull();
});

test('piec kart i piec razy umiem konczy sesje po jednej rundzie', () => {
  const session = driver(['a', 'b', 'c', 'd', 'e'].map((en) => makeCard(en)));

  for (let i = 0; i < 5; i++) session.reply('know');

  expect(session.state!.roundRight).toBe(5);
  expect(inRotation(session.deck)).toEqual([]);
  expect(session.next()).toBeNull();
});

test('jedna karta i umiem konczy sesje bez rundy drugiej', () => {
  const session = driver([makeCard('one')]);

  session.reply('know');

  expect(session.deck.cards[0].mastery).toEqual({
    state: 'known',
    streak: 1,
    wrong: 0,
    lastSeenAt: NOW,
  });
  expect(session.next()).toBeNull();
});

test('jedna karta i nie umiem daje runde druga z ta sama karta', () => {
  const session = driver([makeCard('one')]);

  session.reply('dont');
  expect(session.state!.phase).toBe('recap');
  expect(session.state!.roundWrong).toBe(1);

  const second = session.next()!;
  expect(second.round).toBe(2);
  expect(second.planned).toEqual(['card-one']);
});

test('karta po bledzie potrzebuje dwoch poprawnych, wiec rusza runda trzecia', () => {
  const session = driver([makeCard('one')]);

  session.reply('dont');
  session.next();
  session.reply('know');

  expect(session.deck.cards[0].mastery).toEqual({
    state: 'learning',
    streak: 1,
    wrong: 1,
    lastSeenAt: NOW,
  });
  expect(inRotation(session.deck)).toHaveLength(1);

  const third = session.next()!;
  expect(third.round).toBe(3);

  session.reply('know');
  expect(session.deck.cards[0].mastery.state).toBe('known');
  expect(session.next()).toBeNull();
});

test('runda druga bierze tylko karty nieopanowane i nie zawiera opanowanych', () => {
  const session = driver([makeCard('one'), makeCard('two'), makeCard('three')]);
  const missed = currentCardId(session.state)!;

  session.reply('dont');
  session.reply('know');
  session.reply('know');

  const second = session.next()!;
  expect(second.planned).toEqual([missed]);
  expect(second.round).toBe(2);
});

test('nextRound przenosi lastShownCardId i startedAt do nowej rundy', () => {
  const session = driver([makeCard('one'), makeCard('two')]);
  session.reply('dont');
  session.reply('dont');
  const last = session.state!.lastShownCardId;

  const second = session.next()!;

  expect(second.startedAt).toBe(NOW);
  expect(second.planned[0]).not.toBe(last);
  expect(second.roundRight).toBe(0);
  expect(second.roundWrong).toBe(0);
  expect(second.position).toBe(0);
  expect(second.phase).toBe('card');
});

const sessionOf = (over: Partial<SessionState> = {}): SessionState => ({
  version: 1,
  deckId: 'deck-1',
  round: 2,
  planned: ['card-one', 'card-two', 'card-three'],
  position: 1,
  lastShownCardId: 'card-one',
  roundRight: 1,
  roundWrong: 0,
  phase: 'card',
  startedAt: NOW,
  ...over,
});

const trio = () => [makeCard('one'), makeCard('two'), makeCard('three')];

test('reconcile bez zestawu nie daje sesji', () => {
  expect(reconcile(sessionOf(), undefined, () => 0, NOW)).toBeNull();
});

test('reconcile pustego zestawu nie daje sesji', () => {
  expect(reconcile(sessionOf(), deckOf([]), () => 0, NOW)).toBeNull();
});

test('reconcile zestawu w calosci opanowanego nie daje sesji', () => {
  const deck = deckOf(trio().map((c) => ({ ...c, mastery: { ...c.mastery, state: 'known' as MasteryState, streak: 1 } })));

  expect(reconcile(sessionOf(), deck, () => 0, NOW)).toBeNull();
});

test('reconcile bez zapisanej sesji buduje runde pierwsza', () => {
  const state = reconcile(null, deckOf(trio()), () => 0, NOW)!;

  expect(state.round).toBe(1);
  expect(state.position).toBe(0);
  expect(state.planned).toHaveLength(3);
});

test('reconcile odrzuca sesje wskazujaca inny zestaw', () => {
  const state = reconcile(sessionOf({ deckId: 'deck-9' }), deckOf(trio()), () => 0, NOW)!;

  expect(state.round).toBe(1);
  expect(state.deckId).toBe('deck-1');
});

test('reconcile odrzuca sesje w obcej wersji schematu', () => {
  const broken = { ...sessionOf(), version: 2 } as unknown as SessionState;

  expect(reconcile(broken, deckOf(trio()), () => 0, NOW)!.round).toBe(1);
});

test('reconcile odrzuca sesje z ujemna pozycja', () => {
  expect(reconcile(sessionOf({ position: -1 }), deckOf(trio()), () => 0, NOW)!.round).toBe(1);
});

test('reconcile odrzuca sesje z pozycja poza dlugoscia kolejki', () => {
  expect(reconcile(sessionOf({ position: 9 }), deckOf(trio()), () => 0, NOW)!.round).toBe(1);
});

test('reconcile odrzuca sesje z popsutymi polami', () => {
  const junk = { version: 1, deckId: 'deck-1', planned: 'nie-tablica' } as unknown as SessionState;

  expect(reconcile(junk, deckOf(trio()), () => 0, NOW)!.round).toBe(1);
});

test('reconcile odtwarza runde w toku bez ruszania kolejnosci i licznikow', () => {
  const state = reconcile(sessionOf(), deckOf(trio()), () => 0, NOW)!;

  expect(state.round).toBe(2);
  expect(state.planned).toEqual(['card-one', 'card-two', 'card-three']);
  expect(state.position).toBe(1);
  expect(state.roundRight).toBe(1);
  expect(state.lastShownCardId).toBe('card-one');
  expect(currentCardId(state)).toBe('card-two');
});

test('reconcile wyrzuca z kolejki karty usuniete z zestawu i koryguje pozycje', () => {
  const deck = deckOf([makeCard('two'), makeCard('three')]);

  const state = reconcile(sessionOf(), deck, () => 0, NOW)!;

  expect(state.planned).toEqual(['card-two', 'card-three']);
  expect(state.position).toBe(0);
  expect(currentCardId(state)).toBe('card-two');
});

test('po usunieciu aktualnie wyswietlanej karty sesja pokazuje nastepna', () => {
  const deck = deckOf([makeCard('one'), makeCard('three')]);

  const state = reconcile(sessionOf(), deck, () => 0, NOW)!;

  expect(state.position).toBe(1);
  expect(state.planned).toEqual(['card-one', 'card-three']);
  expect(currentCardId(state)).toBe('card-three');
});

test('po usunieciu ostatniej jeszcze nie pokazanej karty runda konczy sie recapem', () => {
  const deck = deckOf([makeCard('one'), makeCard('two')]);

  const state = reconcile(sessionOf({ position: 2 }), deck, () => 0, NOW)!;

  expect(state.phase).toBe('recap');
  expect(currentCardId(state)).toBeNull();
});

test('reconcile wyrzuca z nieodpowiedzianej czesci karty opanowane gdzie indziej', () => {
  const cards = trio();
  cards[2] = { ...cards[2], mastery: { state: 'known', streak: 1, wrong: 0, lastSeenAt: NOW } };

  const state = reconcile(sessionOf(), deckOf(cards), () => 0, NOW)!;

  expect(state.planned).toEqual(['card-one', 'card-two']);
  expect(currentCardId(state)).toBe('card-two');
});

test('reconcile buduje nastepna runde gdy cala kolejka wyparowala', () => {
  const deck = deckOf([makeCard('four')]);

  const state = reconcile(sessionOf(), deck, () => 0, NOW)!;

  expect(state.round).toBe(3);
  expect(state.planned).toEqual(['card-four']);
  expect(state.position).toBe(0);
  expect(state.startedAt).toBe(NOW);
});

test('reconcile na pozycji rownej dlugosci kolejki wraca do recapu', () => {
  const state = reconcile(sessionOf({ position: 3, phase: 'card' }), deckOf(trio()), () => 0, NOW)!;

  expect(state.phase).toBe('recap');
  expect(state.round).toBe(2);
  expect(state.roundRight).toBe(1);
});

test('karta dodana w trakcie rundy nie wchodzi do niej, ale wchodzi do nastepnej', () => {
  const session = driver(Array.from({ length: 7 }, (_, i) => makeCard(`w${i}`)));
  session.reply('dont');
  session.reply('dont');
  session.reply('dont');

  session.patch([...session.deck.cards, makeCard('nowa')]);
  const state = reconcile(session.state, session.deck, () => 0, NOW)!;

  expect(state.planned).toHaveLength(7);
  expect(state.planned).not.toContain('card-nowa');
  expect(progress(session.deck, state).total).toBe(8);
  expect(progress(session.deck, state).roundSize).toBe(7);

  session.reply('dont');
  session.reply('dont');
  session.reply('dont');
  session.reply('dont');
  expect(session.next()!.planned).toContain('card-nowa');
});

test('progress liczy opanowane, pozostale i pierwszy strzal z zestawu', () => {
  const deck = deckOf([
    makeCard('one', { state: 'known', streak: 1 }),
    makeCard('two', { state: 'known', streak: 2, wrong: 1 }),
    makeCard('three', { state: 'learning', streak: 0, wrong: 2 }),
    makeCard('four'),
  ]);
  const state = sessionOf({ round: 4, planned: ['card-three', 'card-four'], position: 1 });

  expect(progress(deck, state)).toEqual({
    known: 2,
    total: 4,
    left: 2,
    firstTry: 2,
    round: 4,
    position: 1,
    roundSize: 2,
  });
});

test('progress pustego zestawu nie produkuje NaN', () => {
  expect(progress(deckOf([]), null)).toEqual({
    known: 0,
    total: 0,
    left: 0,
    firstTry: 0,
    round: 0,
    position: 0,
    roundSize: 0,
  });
});

test('resetDeckMastery czysci postep wskazanego zestawu i nie tyka innych', () => {
  const first = deckOf(
    [makeCard('one', { state: 'known', streak: 3, wrong: 2, lastSeenAt: NOW })],
    1,
  );
  const second = deckOf([makeCard('two', { state: 'known', streak: 1 })], 2);
  const lib: Library = { version: 1, decks: [first, second] };

  const next = resetDeckMastery(lib, 'deck-1');

  expect(next.decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
  expect(next.decks[1].cards[0].mastery.state).toBe('known');
  expect(lib.decks[0].cards[0].mastery.state).toBe('known');
});

test('resetDeckMastery dla nieznanego zestawu zwraca biblioteke bez zmian', () => {
  const lib: Library = { version: 1, decks: [deckOf(trio())] };

  expect(resetDeckMastery(lib, 'brak')).toEqual(lib);
});

test('karta trudna ma prog osmiu bledow i zostaje w rotacji', () => {
  const deck = deckOf([
    makeCard('hard', { state: 'learning', streak: 0, wrong: 8 }),
    makeCard('soft', { state: 'learning', streak: 0, wrong: 7 }),
  ]);

  expect(HARD_CARD_WRONG).toBe(8);
  expect(isHardCard(deck.cards[0])).toBe(true);
  expect(isHardCard(deck.cards[1])).toBe(false);
  expect(inRotation(deck)).toHaveLength(2);
});
