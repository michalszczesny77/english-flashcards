export type CardKind = 'word' | 'idiom' | 'phrase';

/** Czesc mowy. 'other' zbiera wszystko, czego model nie potrafi zaszufladkowac. */
export type PartOfSpeech =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'pronoun'
  | 'preposition'
  | 'conjunction'
  | 'interjection'
  | 'numeral'
  | 'phrase'
  | 'other';

export const PARTS_OF_SPEECH: readonly PartOfSpeech[] = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
  'interjection',
  'numeral',
  'phrase',
  'other',
];

/** Skroty pokazywane na fiszce. */
export const POS_LABEL: Record<PartOfSpeech, string> = {
  noun: 'noun',
  verb: 'verb',
  adjective: 'adj',
  adverb: 'adv',
  pronoun: 'pron',
  preposition: 'prep',
  conjunction: 'conj',
  interjection: 'interj',
  numeral: 'num',
  phrase: 'phrase',
  other: '-',
};

export type MasteryState = 'new' | 'learning' | 'known';

/**
 * Stan opanowania fiszki. Trwaly, zyje razem z fiszka.
 * streak liczy poprawne odpowiedzi pod rzad, wrong to licznik historyczny.
 */
export interface Mastery {
  state: MasteryState;
  streak: number;
  wrong: number;
  lastSeenAt: string | null;
}

export const NEW_MASTERY: Mastery = { state: 'new', streak: 0, wrong: 0, lastSeenAt: null };

/** Propozycja poprawki literowki, zwracana obok tlumaczenia. */
export interface Suggestion {
  en: string;
  pl: string;
  kind?: CardKind;
  pos?: PartOfSpeech;
}

export type CardSource = 'translated' | 'manual';

export interface Translation {
  en: string;
  pl: string;
  literal?: string;
  note?: string;
  kind: CardKind;
  pos?: PartOfSpeech;
  provider: string;
  ms: number;
  /** Ustawiane, gdy wejscie wyglada na literowke. UI pyta o potwierdzenie. */
  suggestion?: Suggestion;
}

export interface Card {
  id: string;
  en: string;
  pl: string;
  literal?: string;
  note?: string;
  kind: CardKind;
  pos?: PartOfSpeech;
  createdAt: string;
  starred: boolean;
  mastery: Mastery;
  source?: CardSource;
}

export interface Deck {
  id: string;
  index: number;
  name: string;
  createdAt: string;
  cards: Card[];
}

export interface Library {
  version: 1;
  decks: Deck[];
}

export const DECK_CAPACITY = 100;
export const DECK_NAME_MAX = 60;
export const STORAGE_KEY = 'angielski.library.v1';
export const STAMP_KEY = 'angielski.library.savedAt.v1';

/** Formaty zrzutu ekranu, ktore przyjmujemy ze schowka. */
export const SHOT_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Tekst odczytany ze wklejonego zrzutu razem z tlumaczeniem. Sluzy wylacznie do
 * szybkiego podejrzenia polecenia i nigdy nie staje sie fiszka.
 */
export interface ShotTranslation {
  en: string;
  pl: string;
  provider: string;
  ms: number;
}
