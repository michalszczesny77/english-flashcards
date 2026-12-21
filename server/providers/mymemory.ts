import { classifyByWordCount } from './kind';
import { PROVIDER_TIMEOUT_MS, type Provider } from './types';

const ENDPOINT = 'https://api.mymemory.translated.net/get';

const REFUSAL_MARKERS = ['MYMEMORY WARNING', 'QUERY LENGTH LIMIT', 'INVALID LANGUAGE PAIR'];

interface MyMemoryPayload {
  responseStatus?: number | string;
  responseData?: { translatedText?: string };
}

export function createMyMemoryProvider(fetchImpl: typeof fetch = fetch): Provider {
  return {
    name: 'mymemory',
    translate: async (text) => {
      const url = `${ENDPOINT}?q=${encodeURIComponent(text)}&langpair=en|pl`;
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`http ${res.status}`);

      const payload = (await res.json()) as MyMemoryPayload;
      if (Number(payload.responseStatus) !== 200) {
        throw new Error(`responseStatus ${String(payload.responseStatus)}`);
      }

      const pl = payload.responseData?.translatedText?.trim() ?? '';
      if (!pl) throw new Error('empty translation');

      const upper = pl.toUpperCase();
      if (REFUSAL_MARKERS.some((marker) => upper.includes(marker))) {
        throw new Error(`refused: ${pl}`);
      }

      return { pl, kind: classifyByWordCount(text) };
    },
  };
}
