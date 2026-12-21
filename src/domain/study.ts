import { NEW_MASTERY } from '../types';
import type { Card, Deck, Library, Mastery } from '../types';

/** Ile poprawnych pod rzad opanowuje karte, ktora kiedykolwiek byla pomylona. */
export const MASTERY_STREAK = 2;
/** Poprawna odpowiedz w pierwszej w zyciu probie opanowuje karte od razu. */
export const FIRST_TRY_STREAK = 1;

export type Answer = 'know' | 'dont';

/** Fisher-Yates w wariancie Durstenfelda: j z zakresu 0..i wlacznie. */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function inRotation(deck: Deck): Card[] {
  return deck.cards.filter((card) => card.mastery.state !== 'known');
}

export function requiredStreak(card: Card): typeof FIRST_TRY_STREAK | typeof MASTERY_STREAK {
  return card.mastery.wrong === 0 ? FIRST_TRY_STREAK : MASTERY_STREAK;
}

export function grade(mastery: Mastery, answer: Answer, nowIso: string): Mastery {
  if (answer === 'dont') {
    // Blad resetuje postep do zera, nie o jeden krok: zachowywanie czesci streaka
    // po pomyleniu karty daje falszywe poczucie opanowania.
    return { state: 'learning', streak: 0, wrong: mastery.wrong + 1, lastSeenAt: nowIso };
  }
  const streak = mastery.streak + 1;
  const required = mastery.wrong === 0 ? FIRST_TRY_STREAK : MASTERY_STREAK;
  return {
    state: streak >= required ? 'known' : 'learning',
    streak,
    wrong: mastery.wrong,
    lastSeenAt: nowIso,
  };
}

export interface SessionState {
  version: 1;
  deckId: string;
  round: number;
  /** Id kart w kolejnosci, zamrozone na czas tej rundy. */
  planned: string[];
  /** Ile pozycji z planned juz odpowiedziano. */
  position: number;
  lastShownCardId: string | null;
  roundRight: number;
  roundWrong: number;
  phase: 'card' | 'recap';
  startedAt: string;
}

export function buildRound(
  deck: Deck,
  round: number,
  lastShownCardId: string | null,
  rng: () => number = Math.random,
  startedAt: string = new Date().toISOString(),
): SessionState | null {
  const pool = inRotation(deck);
  if (pool.length === 0) return null;

  const planned = shuffle(
    pool.map((card) => card.id),
    rng,
  );
  // Anti-repeat: ta sama karta dwa pokazy pod rzad na granicy rund niczego nie uczy.
  // Przy jednej karcie w rotacji swap jest bezsilny i powtorzenie dopuszczamy swiadomie.
  if (planned.length >= 2 && planned[0] === lastShownCardId) {
    [planned[0], planned[1]] = [planned[1], planned[0]];
  }

  return {
    version: 1,
    deckId: deck.id,
    round,
    planned,
    position: 0,
    lastShownCardId,
    roundRight: 0,
    roundWrong: 0,
    phase: 'card',
    startedAt,
  };
}

export function currentCardId(state: SessionState | null): string | null {
  if (!state || state.phase !== 'card') return null;
  return state.planned[state.position] ?? null;
}

export function answer(
  state: SessionState,
  deck: Deck,
  cardId: string,
  value: Answer,
  nowIso: string,
): { state: SessionState; mastery: Mastery } | null {
  // Zgoda na zapis tylko dla karty stojacej dokladnie na aktualnej pozycji:
  // inaczej podwojne klikniecie zapisywaloby te sama odpowiedz dwa razy.
  if (currentCardId(state) !== cardId) return null;
  const card = deck.cards.find((c) => c.id === cardId);
  if (!card || card.mastery.state === 'known') return null;

  const mastery = grade(card.mastery, value, nowIso);
  const position = state.position + 1;
  return {
    mastery,
    state: {
      ...state,
      position,
      lastShownCardId: cardId,
      roundRight: state.roundRight + (value === 'know' ? 1 : 0),
      roundWrong: state.roundWrong + (value === 'dont' ? 1 : 0),
      phase: position >= state.planned.length ? 'recap' : 'card',
    },
  };
}

export function nextRound(
  state: SessionState,
  deck: Deck,
  rng: () => number = Math.random,
): SessionState | null {
  return buildRound(deck, state.round + 1, state.lastShownCardId, rng, state.startedAt);
}

/** Prog, od ktorego karta dostaje oznaczenie "trudna". Wziety z progu leecha w Anki. */
export const HARD_CARD_WRONG = 8;

export function isHardCard(card: Card): boolean {
  return card.mastery.wrong >= HARD_CARD_WRONG;
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

export function isSessionState(value: unknown): value is SessionState {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  if (s.version !== 1 || !isText(s.deckId) || !isText(s.startedAt)) return false;
  if (!isCount(s.round) || s.round < 1) return false;
  if (!Array.isArray(s.planned) || !s.planned.every(isText)) return false;
  if (!isCount(s.position) || s.position > s.planned.length) return false;
  if (!isCount(s.roundRight) || !isCount(s.roundWrong)) return false;
  if (s.phase !== 'card' && s.phase !== 'recap') return false;
  return s.lastShownCardId === null || isText(s.lastShownCardId);
}

export function reconcile(
  state: SessionState | null,
  deck: Deck | undefined,
  rng: () => number = Math.random,
  nowIso: string = new Date().toISOString(),
): SessionState | null {
  if (!deck || inRotation(deck).length === 0) return null;
  if (!isSessionState(state) || state.deckId !== deck.id) {
    return buildRound(deck, 1, null, rng, nowIso);
  }

  const byId = new Map(deck.cards.map((card) => [card.id, card]));
  // Z czesci juz odpowiedzianej wypadaja tylko karty usuniete, bo karta opanowana
  // wlasnie odpowiedzia musi zostac - na niej stoi position i liczniki rundy.
  const answered = state.planned.slice(0, state.position).filter((id) => byId.has(id));
  const waiting = state.planned.slice(state.position).filter((id) => {
    const card = byId.get(id);
    return card !== undefined && card.mastery.state !== 'known';
  });
  const planned = [...answered, ...waiting];

  if (planned.length === 0) {
    return buildRound(deck, state.round + 1, state.lastShownCardId, rng, state.startedAt);
  }

  const position = answered.length;
  return { ...state, planned, position, phase: position >= planned.length ? 'recap' : 'card' };
}

export interface Progress {
  known: number;
  total: number;
  left: number;
  firstTry: number;
  round: number;
  position: number;
  roundSize: number;
}

export function progress(deck: Deck | undefined, state: SessionState | null): Progress {
  const cards = deck?.cards ?? [];
  const known = cards.filter((card) => card.mastery.state === 'known').length;
  return {
    known,
    total: cards.length,
    left: cards.length - known,
    firstTry: cards.filter((card) => card.mastery.wrong === 0).length,
    round: state?.round ?? 0,
    position: state?.position ?? 0,
    roundSize: state?.planned.length ?? 0,
  };
}

export function resetDeckMastery(lib: Library, deckId: string): Library {
  if (!lib.decks.some((deck) => deck.id === deckId)) return lib;
  return {
    ...lib,
    decks: lib.decks.map((deck) =>
      deck.id === deckId
        ? { ...deck, cards: deck.cards.map((card) => ({ ...card, mastery: { ...NEW_MASTERY } })) }
        : deck,
    ),
  };
}
