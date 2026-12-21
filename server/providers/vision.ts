import { extractJson } from './model-json';
import {
  VISION_TIMEOUT_MS,
  type ProviderName,
  type ShotImage,
  type ShotResult,
  type VisionProvider,
} from './types';

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_MODEL = 'gpt-4o-mini';
const MAX_TOKENS = 900;

interface ChatPayload {
  choices?: Array<{ message?: { content?: string } }>;
}

export const SHOT_SYSTEM_PROMPT = [
  'You read English text from a screenshot and translate it into Polish.',
  'Answer with JSON only, no prose and no code fences: {"en":"...","pl":"..."}.',
  '"en" is the English text from the image, transcribed as it stands, without your own comments.',
  '"pl" is its natural Polish translation, always in Polish, never in English.',
  'The screenshot almost always holds a task instruction or an exercise, several sentences long, not a single dictionary word, so translate it as an instruction: keep the imperative and keep every detail, numbers and names included.',
  'Keep the order of the original. Join wrapped lines into one line and separate list items with " | ". Ignore interface chrome such as buttons, menus and tabs unless it is part of the instruction.',
  'A table belongs to the exercise, so transcribe it as well: read it row by row, separate the cells of a row with " / " and the rows with " | ", and write "___" for a cell left empty to fill in.',
  'When the image holds no readable text, answer with empty strings in both fields.',
].join(' ');

/** Odczyt mocka jest staly, zeby e2e nie dzwonil po modelu i nie placil za zrzuty. */
export const MOCK_SHOT_EN = 'Read the text below and answer the questions in full sentences.';

const readText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Zrzut moze byc wieloliniowy, ale w jednej linii czyta sie go szybciej na zajeciach. */
const singleLine = (text: string): string => text.replace(/\s*[\t\r\n]+\s*/g, ' ').trim();

/**
 * Komunikaty bledu ida wprost na ekran obok pola wklejania, wiec musza byc po polsku
 * i mowic, co uzytkownik moze z tym zrobic. Surowe "answer has no en field" czy
 * "http 429" nic mu na zajeciach nie mowilo.
 */
const UNREADABLE = 'nie udalo sie odczytac tekstu ze zrzutu';
const NO_TEXT = 'na zrzucie nie ma tekstu do odczytania';
const TOO_SLOW = 'odczyt zrzutu trwal za dlugo, wklej go jeszcze raz';

const httpMessage = (status: number): string => {
  if (status === 401 || status === 403) return `klucz OPENAI_API_KEY nie zostal przyjety (http ${status})`;
  if (status === 429) return `model jest teraz przeciazony, wklej zrzut jeszcze raz za chwile (http ${status})`;
  if (status >= 500) return `model tlumaczenia ma awarie, wklej zrzut jeszcze raz (http ${status})`;
  return `odczyt zrzutu nieudany (http ${status})`;
};

/** Timeout dostawcy i przerwane zapytanie przychodza jako DOMException, nie jako Error. */
const abortLike = (error: unknown): boolean => {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError';
};

export function parseShot(raw: string): ShotResult {
  let parsed: Record<string, unknown>;
  try {
    parsed = extractJson(raw);
  } catch {
    throw new Error(UNREADABLE);
  }

  const en = singleLine(readText(parsed.en));
  const pl = singleLine(readText(parsed.pl));
  // Prompt kaze modelowi oddac puste pola, gdy na zrzucie nie ma tekstu. To nie jest
  // awaria odczytu, wiec uzytkownik ma uslyszec cos innego niz przy zepsutej odpowiedzi.
  if (!en && !pl) throw new Error(NO_TEXT);
  if (!en || !pl) throw new Error(UNREADABLE);
  return { en, pl };
}

export function createOpenAiVisionProvider(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  model: string = DEFAULT_MODEL,
): VisionProvider {
  return {
    name: 'openai',
    read: async (image) => {
      let res: Response;
      try {
        res = await fetchImpl(ENDPOINT, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model,
            max_tokens: MAX_TOKENS,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SHOT_SYSTEM_PROMPT },
              {
                role: 'user',
                content: [
                  { type: 'text', text: 'Read the English text from this screenshot and translate it into Polish.' },
                  { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
        });
      } catch (error) {
        if (abortLike(error)) throw new Error(TOO_SLOW);
        throw error;
      }
      if (!res.ok) throw new Error(httpMessage(res.status));

      const payload = (await res.json().catch(() => ({}))) as ChatPayload;
      const raw = payload.choices?.[0]?.message?.content ?? '';
      if (!raw) throw new Error(UNREADABLE);
      return parseShot(raw);
    },
  };
}

export function createMockVisionProvider(): VisionProvider {
  return {
    name: 'mock',
    read: async (_image: ShotImage) => ({ en: MOCK_SHOT_EN, pl: `[PL] ${MOCK_SHOT_EN}` }),
  };
}

/**
 * Tylko OpenAI czyta u nas obrazki, wiec nie ma tu lancucha zapasowego: bez klucza
 * nie ma dostawcy i trasa musi o tym powiedziec wprost.
 */
export function selectVisionProvider(
  opts: { provider?: ProviderName } = {},
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): VisionProvider | null {
  if (opts.provider === 'mock' || env.TRANSLATE_PROVIDER === 'mock') return createMockVisionProvider();

  const openAiKey = env.OPENAI_API_KEY?.trim();
  if (!openAiKey) return null;
  return createOpenAiVisionProvider(openAiKey, fetchImpl, env.OPENAI_MODEL?.trim() || undefined);
}
