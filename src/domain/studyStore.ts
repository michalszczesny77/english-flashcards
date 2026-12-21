import { isSessionState } from './study';
import type { SessionState } from './study';

export const SESSION_KEY = 'angielski.session.v1';

type SessionMap = Record<string, SessionState>;

export function parseSession(deckId: string, value: unknown): SessionState | null {
  if (!isSessionState(value)) return null;
  // Klucz mapy i deckId w stanie musza sie zgadzac, inaczej sesja jest niespojna
  // i bezpieczniej zaczac od rundy pierwszej niz uczyc z cudzej kolejki.
  return value.deckId === deckId ? value : null;
}

function readMap(storage: Storage): SessionMap {
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return parsed as SessionMap;
  } catch {
    return {};
  }
}

export function loadSession(
  deckId: string,
  storage: Storage = globalThis.localStorage,
): SessionState | null {
  return parseSession(deckId, readMap(storage)[deckId]);
}

function writeMap(map: SessionMap, storage: Storage): boolean {
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

export function saveSession(
  state: SessionState,
  storage: Storage = globalThis.localStorage,
): boolean {
  return writeMap({ ...readMap(storage), [state.deckId]: state }, storage);
}

export function clearSession(deckId: string, storage: Storage = globalThis.localStorage): boolean {
  const map = readMap(storage);
  delete map[deckId];
  return writeMap(map, storage);
}

export const STUDY_OPEN_KEY = 'angielski.study-open.v1';

// Sam fakt bycia w trybie nauki tez musi przezyc przeladowanie strony: bez tego
// odswiezenie w polowie sesji wyrzucaloby uczacego sie do przegladania zestawu,
// mimo ze runda i kolejka siedza caly czas w pamieci przegladarki.
export function loadStudyOpen(storage: Storage = globalThis.localStorage): boolean {
  try {
    return storage.getItem(STUDY_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveStudyOpen(open: boolean, storage: Storage = globalThis.localStorage): void {
  try {
    if (open) storage.setItem(STUDY_OPEN_KEY, '1');
    else storage.removeItem(STUDY_OPEN_KEY);
  } catch {
    // brak miejsca w pamieci przegladarki nie moze przerwac wejscia do nauki
  }
}
