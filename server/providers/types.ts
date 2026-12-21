import type { CardKind, PartOfSpeech, Suggestion } from '../../src/types';

export type ProviderName = 'openai' | 'anthropic' | 'mymemory' | 'mock';

export interface ProviderResult {
  pos?: PartOfSpeech;
  suggestion?: Suggestion;
  pl: string;
  literal?: string;
  note?: string;
  kind: CardKind;
}

export interface Provider {
  name: string;
  translate(text: string): Promise<ProviderResult>;
}

export const PROVIDER_TIMEOUT_MS = 6000;

/** Zrzut ekranu ze schowka: same bajty w base64 plus jego typ. */
export interface ShotImage {
  data: string;
  mime: string;
}

/** Odczytany ze zrzutu tekst angielski i jego polskie tlumaczenie. */
export interface ShotResult {
  en: string;
  pl: string;
}

export interface VisionProvider {
  name: string;
  read(image: ShotImage): Promise<ShotResult>;
}

/**
 * Odczyt zrzutu to kilka zdan do przeczytania i przetlumaczenia naraz, wiec model
 * potrzebuje wyraznie wiecej czasu niz na jedno slowo i nie zmiesci sie w limicie
 * zwyklego tlumaczenia.
 */
export const VISION_TIMEOUT_MS = 25000;
