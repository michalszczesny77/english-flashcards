import { PARTS_OF_SPEECH } from '../../src/types';
import { classifyByWordCount } from './kind';
import type { CardKind, PartOfSpeech, Suggestion } from '../../src/types';
import type { ProviderResult } from './types';

const KINDS: CardKind[] = ['word', 'idiom', 'phrase'];

const readKind = (value: unknown): CardKind | undefined =>
  KINDS.includes(value as CardKind) ? (value as CardKind) : undefined;

const readPos = (value: unknown): PartOfSpeech | undefined =>
  PARTS_OF_SPEECH.includes(value as PartOfSpeech) ? (value as PartOfSpeech) : undefined;

const readText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Zdanie z kontekstem jest jedna linia na tyle fiszki, wiec lamanie wierszy znika. */
const singleLine = (text: string): string => text.replace(/[\t\r\n]+/g, ' ').trim();

/**
 * Propozycja poprawki bez polskiego tlumaczenia jest bezuzyteczna, bo i tak nie da sie
 * z niej zrobic fiszki, wiec taka odpowiedz modelu traktujemy jak brak propozycji.
 */
function readSuggestion(value: unknown): Suggestion | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const en = readText(raw.en);
  const pl = readText(raw.pl);
  if (!en || !pl) return undefined;

  const suggestion: Suggestion = { en, pl };
  const kind = readKind(raw.kind);
  if (kind) suggestion.kind = kind;
  const pos = readPos(raw.pos);
  if (pos) suggestion.pos = pos;
  return suggestion;
}

export const SYSTEM_PROMPT = [
  'You translate English words, idioms and phrases into Polish for a flashcard app.',
  'Answer with JSON only, no prose and no code fences: {"pl":"...","literal":"...","kind":"word|idiom|phrase","pos":"noun","suggestion":{"en":"...","pl":"...","kind":"...","pos":"..."},"note":"..."}.',
  '"pl" is the natural Polish translation; for an idiom or a proverb give the Polish equivalent, never a word-for-word rendering.',
  '"literal" is the literal Polish rendering, word for word, and belongs in the answer only for an idiom whose literal sense differs from "pl"; otherwise omit the field. Never answer in English.',
  '"kind" classifies the input: "word" for a single word, "idiom" for an idiom or a proverb, "phrase" for anything else.',
  '"pos" is the part of speech of the English input, one of: noun, verb, adjective, adverb, pronoun, preposition, conjunction, interjection, numeral, phrase, other. Use "phrase" for multi-word input that is not a single part of speech.',
  '"suggestion" belongs in the answer only when the English input looks misspelled, for example "dag" for "dog" or "recieve" for "receive". Then "suggestion" holds the corrected English word in "en", its natural Polish translation in "pl", and optionally its own "kind" and "pos". For correctly spelled input, including rare or technical words, omit the field entirely. Never guess a different word just because the input is unusual.',
  'Always include the top level "pl", even when you also send a "suggestion". For a misspelled input put there the Polish translation of the corrected word. An answer without "pl" is unusable.',
  '"note" is one short sentence in Polish, at most about 120 characters, explaining the concept and the context it is used in, never a copy of "pl" and never in English. For "dog" write something like "zwierzę domowe, czworonożny towarzysz człowieka", for the idiom "a piece of cake" something like "mówi się, gdy coś jest bardzo łatwe".',
  'Never omit "pl", "kind", "pos" and "note": each of them belongs in every answer, also next to a "suggestion". For an idiom add "literal" on top of them whenever the word for word sense differs from "pl".',
].join(' ');

/** Model potrafi owinac JSON w fence albo dopisac zdanie obok, wiec bierzemy sam obiekt. */
export function extractJson(raw: string): Record<string, unknown> {
  const unfenced = raw.replace(/```(?:json)?/gi, '');
  const start = unfenced.indexOf('{');
  const end = unfenced.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('answer is not JSON');

  try {
    return JSON.parse(unfenced.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new Error('answer is not valid JSON');
  }
}

export function parseTranslation(raw: string, source?: string): ProviderResult {
  const parsed = extractJson(raw);

  const suggestion = readSuggestion(parsed.suggestion);

  // Na wyrazna literowke model czesto odpowiada sama propozycja poprawki, bez pola "pl",
  // bo dla niepoprawnego slowa nie ma sensownego tlumaczenia. Bez tego zapasowego
  // odczytu cala odpowiedz leciala by na podloge, lancuch spadal by do slabszego
  // dostawcy i uzytkownik nie dostawalby poprawki, ktora model przeciez zna.
  const ownPl = readText(parsed.pl);
  const fallback = ownPl ? undefined : suggestion;
  const pl = ownPl || fallback?.pl || '';
  if (!pl) throw new Error('answer has no pl field');

  // Model potrafi odpowiedziec np. "kind":"adverb", co nie jest zadnym z trzech
  // dozwolonych rodzajow. Wtedy rodzaj zgadujemy z liczby slow w zapytaniu, bo sztywne
  // "phrase" podpisywaloby pojedyncze slowo jako fraze.
  const kind =
    readKind(parsed.kind) ??
    fallback?.kind ??
    (source ? classifyByWordCount(source) : 'phrase');
  const literal = readText(parsed.literal);

  const result: ProviderResult = { pl, kind };
  if (literal && literal !== pl) result.literal = literal;

  // Powtorzone tlumaczenie nie wyjasnia pojecia, wiec takie note nie ma po co trafiac
  // na fiszke.
  const note = singleLine(readText(parsed.note));
  if (note && note !== pl) result.note = note;

  // Literowka nie ma wlasnej czesci mowy, wiec gdy model jej nie podal, bierzemy ja
  // z poprawki: czesc mowy slowa, ktore uzytkownik chcial napisac, jest najlepsza
  // dostepna odpowiedzia.
  const pos = readPos(parsed.pos) ?? suggestion?.pos;
  if (pos) result.pos = pos;

  if (suggestion) result.suggestion = suggestion;

  return result;
}
