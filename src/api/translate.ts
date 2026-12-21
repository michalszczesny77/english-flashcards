import { PARTS_OF_SPEECH } from '../types';
import type { CardKind, PartOfSpeech, Suggestion, Translation } from '../types';

const TIMEOUT_MS = 8000;
const OFFLINE_MESSAGE = 'serwer tlumaczenia nie odpowiada';
const EMPTY_MESSAGE = 'serwer zwrocil odpowiedz bez tlumaczenia';

const KINDS: readonly CardKind[] = ['word', 'idiom', 'phrase'];

const readText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const readKind = (value: unknown): CardKind =>
  KINDS.includes(value as CardKind) ? (value as CardKind) : 'word';

const readPos = (value: unknown): PartOfSpeech | undefined =>
  PARTS_OF_SPEECH.includes(value as PartOfSpeech) ? (value as PartOfSpeech) : undefined;

function readSuggestion(value: unknown): Suggestion | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const en = readText(raw.en);
  const pl = readText(raw.pl);
  if (!en || !pl) return undefined;

  const pos = readPos(raw.pos);
  return { en, pl, kind: readKind(raw.kind), ...(pos !== undefined ? { pos } : {}) };
}

/**
 * Odpowiedz z sieci nie jest zadnym dowodem na swoj ksztalt. Z brakujacego "pl"
 * powstalaby fiszka bez tlumaczenia, z brakujacego "en" fiszka bez awersu, a nieznana
 * czesc mowy pokazalaby sie na podgladzie jako nawias z undefined.
 */
function readTranslation(body: unknown, sent: string): Translation {
  const raw = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;

  const pl = readText(raw.pl);
  if (!pl) throw new Error(EMPTY_MESSAGE);

  const pos = readPos(raw.pos);
  const literal = readText(raw.literal);
  const note = readText(raw.note);
  const suggestion = readSuggestion(raw.suggestion);

  return {
    en: readText(raw.en) || sent.trim(),
    pl,
    kind: readKind(raw.kind),
    ...(pos !== undefined ? { pos } : {}),
    ...(literal ? { literal } : {}),
    ...(note ? { note } : {}),
    ...(suggestion ? { suggestion } : {}),
    provider: readText(raw.provider) || 'serwer',
    ms: typeof raw.ms === 'number' && Number.isFinite(raw.ms) ? raw.ms : 0,
  };
}

export async function translate(text: string, signal?: AbortSignal): Promise<Translation> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: combined,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(OFFLINE_MESSAGE);
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = body && typeof body.error === 'string' ? body.error : `blad serwera ${response.status}`;
    throw new Error(message);
  }

  const body = await response.json().catch(() => null);
  return readTranslation(body, text);
}
