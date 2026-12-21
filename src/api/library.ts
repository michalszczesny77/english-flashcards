import { parseLibrary } from '../domain/storage';
import type { VaultSnapshot } from '../domain/sync';
import type { Library } from '../types';

const ENDPOINT = '/api/library';
const TIMEOUT_MS = 8000;

export async function fetchVault(): Promise<VaultSnapshot | null> {
  try {
    const response = await fetch(ENDPOINT, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status === 204 || !response.ok) return null;
    const body = (await response.json()) as { savedAt?: unknown; library?: unknown };
    const library = parseLibrary(body.library);
    if (!library || typeof body.savedAt !== 'string' || !body.savedAt) return null;
    return { savedAt: body.savedAt, library };
  } catch {
    return null;
  }
}

export async function pushVault(library: Library, savedAt: string): Promise<boolean> {
  try {
    const response = await fetch(ENDPOINT, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ savedAt, library }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}
