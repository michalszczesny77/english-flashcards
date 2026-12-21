import { createLibrary } from './decks';
import { NEW_MASTERY, PARTS_OF_SPEECH, STAMP_KEY, STORAGE_KEY } from '../types';
import type { Card, CardKind, CardSource, Deck, Library, Mastery, PartOfSpeech } from '../types';

const KINDS: readonly string[] = ['word', 'idiom', 'phrase'];
const MASTERY_STATES: readonly string[] = ['new', 'learning', 'known'];
const SOURCES: readonly string[] = ['translated', 'manual'];

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/**
 * Fiszki zapisane przed wprowadzeniem nauki nie maja pola mastery, a recznie
 * podmieniony plik moze miec je popsute. W oba przypadki wchodzi stan domyslny,
 * bo utrata postepu nauki jest mniej grozna niz odrzucenie calej fiszki.
 */
function parseMastery(value: unknown): Mastery {
  if (!isRecord(value)) return { ...NEW_MASTERY };
  if (!MASTERY_STATES.includes(value.state as string)) return { ...NEW_MASTERY };
  if (!isCount(value.streak) || !isCount(value.wrong)) return { ...NEW_MASTERY };
  const lastSeenAt = isText(value.lastSeenAt) ? value.lastSeenAt : null;
  return {
    state: value.state as Mastery['state'],
    streak: value.streak,
    wrong: value.wrong,
    lastSeenAt,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

function parseCard(value: unknown): Card | null {
  if (!isRecord(value)) return null;
  if (!isText(value.id) || !isText(value.en) || !isText(value.pl)) return null;
  if (!isText(value.createdAt) || !KINDS.includes(value.kind as string)) return null;
  const card: Card = {
    id: value.id,
    en: value.en,
    pl: value.pl,
    kind: value.kind as CardKind,
    createdAt: value.createdAt,
    starred: value.starred === true,
    mastery: parseMastery(value.mastery),
  };
  if (isText(value.literal)) card.literal = value.literal;
  if (isText(value.note)) card.note = value.note;
  if (PARTS_OF_SPEECH.includes(value.pos as PartOfSpeech)) card.pos = value.pos as PartOfSpeech;
  if (SOURCES.includes(value.source as string)) card.source = value.source as CardSource;
  return card;
}

function parseDeck(value: unknown): Deck | null {
  if (!isRecord(value)) return null;
  if (!isText(value.id) || !isText(value.name) || !isText(value.createdAt)) return null;
  if (typeof value.index !== 'number' || !Number.isFinite(value.index)) return null;
  if (!Array.isArray(value.cards)) return null;
  const cards = value.cards.map(parseCard).filter((card): card is Card => card !== null);
  return { id: value.id, index: value.index, name: value.name, createdAt: value.createdAt, cards };
}

/**
 * Powtorzony identyfikator sprawialby, ze usuniecie jednej fiszki zabiera takze jej
 * imiennika, dlatego kopie dostaja wlasny identyfikator. Zadna fiszka nie wypada.
 */
function withUniqueIds<T extends { id: string }>(items: T[], seen: Set<string>): T[] {
  return items.map((item) => {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      return item;
    }
    let next = 2;
    let id = `${item.id}#${next}`;
    while (seen.has(id)) id = `${item.id}#${++next}`;
    seen.add(id);
    return { ...item, id };
  });
}

export function parseLibrary(value: unknown): Library | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.decks)) return null;
  const parsed = value.decks.map(parseDeck).filter((deck): deck is Deck => deck !== null);
  const cardIds = new Set<string>();
  const decks = withUniqueIds(parsed, new Set<string>()).map((deck) => ({
    ...deck,
    cards: withUniqueIds(deck.cards, cardIds),
  }));
  return { version: 1, decks };
}

/**
 * Backup z pliku przychodzi w dwoch ksztaltach: jako sama biblioteka albo jako plik
 * ze skarbca, czyli biblioteka opakowana w znacznik czasu. Oba przechodza dokladnie te
 * sama walidacje co pamiec przegladarki, zeby do stanu apki nie weszly smieci.
 */
export function parseBackup(text: string): Library | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const direct = parseLibrary(parsed);
  if (direct) return direct;
  return isRecord(parsed) ? parseLibrary(parsed.library) : null;
}

/**
 * W trybie prywatnym niektore przegladarki rzucaja wyjatek juz na samym dostepie do
 * localStorage, wiec nie wolno go dotknac poza blokiem try.
 */
function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadLibrary(storage: Storage | null = browserStorage()): Library {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return createLibrary();
    return parseLibrary(JSON.parse(raw)) ?? createLibrary();
  } catch {
    return createLibrary();
  }
}

export function saveLibrary(lib: Library, storage: Storage | null = browserStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(lib));
    return true;
  } catch {
    return false;
  }
}

export function loadStamp(storage: Storage | null = browserStorage()): string | null {
  try {
    const raw = storage?.getItem(STAMP_KEY);
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
}

export function saveStamp(stamp: string, storage: Storage | null = browserStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(STAMP_KEY, stamp);
    return true;
  } catch {
    return false;
  }
}
