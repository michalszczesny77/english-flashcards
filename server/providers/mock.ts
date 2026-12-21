import { classifyByWordCount } from './kind';
import type { Provider, ProviderResult } from './types';

/**
 * Deterministyczna mapa literowek. Dostawca mock obsluguje testy i e2e, wiec
 * sciezka "uzytkownik wpisal literowke" musi byc odtwarzalna bez prawdziwego modelu.
 */
const TYPOS: Record<string, string> = {
  dag: 'dog',
  hapy: 'happy',
  recieve: 'receive',
  bueatiful: 'beautiful',
};

export function createMockProvider(): Provider {
  return {
    name: 'mock',
    translate: async (text) => {
      const kind = classifyByWordCount(text);
      const result: ProviderResult = {
        pl: `[PL] ${text}`,
        note: `[NOTE] ${text}`,
        kind,
        pos: kind === 'word' ? 'noun' : 'phrase',
      };

      const corrected = TYPOS[text.trim().toLowerCase()];
      if (corrected) {
        result.suggestion = { en: corrected, pl: `[PL] ${corrected}`, kind: 'word', pos: 'noun' };
      }
      return result;
    },
  };
}
