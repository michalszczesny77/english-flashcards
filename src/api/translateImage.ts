import type { ShotTranslation } from '../types';

// Model najpierw czyta tekst z obrazka, a potem go tlumaczy, wiec czeka sie tu
// dluzej niz na tlumaczenie pojedynczego slowa.
const TIMEOUT_MS = 30000;
const OFFLINE_MESSAGE = 'serwer tlumaczenia nie odpowiada';

export async function translateImage(dataUrl: string, signal?: AbortSignal): Promise<ShotTranslation> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch('/api/translate-image', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image: dataUrl }),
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

  return (await response.json()) as ShotTranslation;
}
