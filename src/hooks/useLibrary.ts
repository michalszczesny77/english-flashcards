import { useCallback, useEffect, useRef, useState } from 'react';
import { STORAGE_KEY } from '../types';
import type { Card, Deck, Library, Mastery, Translation } from '../types';
import { addCard, removeCard, renameDeck, setMastery, toggleStar, totalCards } from '../domain/decks';
import { loadLibrary, loadStamp, saveLibrary, saveStamp } from '../domain/storage';
import { planSync } from '../domain/sync';
import { fetchVault, pushVault } from '../api/library';

export interface AddResult {
  card: Card;
  deck: Deck;
  duplicate: boolean;
}

export function useLibrary() {
  const [library, setLibrary] = useState<Library>(() => loadLibrary());
  const [backupOk, setBackupOk] = useState(true);
  const [localOk, setLocalOk] = useState(true);
  const latest = useRef(library);
  const edited = useRef(false);

  const store = useCallback((next: Library, stamp: string) => {
    latest.current = next;
    setLibrary(next);
    // Pamiec przegladarki moze byc pelna albo zablokowana w trybie prywatnym.
    // Fiszki zyja wtedy dalej w pamieci i na dysku, ale uzytkownik musi o tym wiedziec.
    setLocalOk(saveLibrary(next) && saveStamp(stamp));
  }, []);

  const commit = useCallback(
    (next: Library) => {
      const stamp = new Date().toISOString();
      edited.current = true;
      store(next, stamp);
      // Kopia na dysku leci w tle: brak serwera nie moze blokowac dodawania fiszek,
      // ale uzytkownik musi widziec, ze kopia sie nie udala.
      void pushVault(next, stamp).then(setBackupOk);
    },
    [store],
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const remote = await fetchVault();
      if (cancelled) return;

      const plan = planSync({ library: latest.current, savedAt: loadStamp() }, remote);

      // Odczyt z dysku trwa, a uzytkownik moze w tym czasie dodac albo usunac fiszke.
      // Jego zmiana jest nowsza niz wszystko, co przyszlo z dysku, wiec kopia jej nie cofa.
      if (plan.use === 'remote' && remote && !edited.current) {
        store(remote.library, remote.savedAt);
        return;
      }
      if (!plan.push && !edited.current) return;

      const stamp = loadStamp() ?? new Date().toISOString();
      saveStamp(stamp);
      const ok = await pushVault(latest.current, stamp);
      if (!cancelled) setBackupOk(ok);
    })();

    return () => {
      cancelled = true;
    };
  }, [store]);

  // Druga karta przegladarki pisze do tej samej pamieci. Bez tego nasluchu jej fiszki
  // zginelyby pod stanem trzymanym w tej karcie przy najblizszym zapisie.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== STORAGE_KEY) return;
      const fresh = loadLibrary();
      if (totalCards(fresh) === 0 && totalCards(latest.current) > 0) return;
      latest.current = fresh;
      setLibrary(fresh);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const add = useCallback(
    (translation: Translation): AddResult => {
      const { library: next, card, deck, duplicate } = addCard(latest.current, translation);
      commit(next);
      return { card, deck, duplicate };
    },
    [commit],
  );

  const remove = useCallback(
    (cardId: string) => {
      commit(removeCard(latest.current, cardId));
    },
    [commit],
  );

  const star = useCallback(
    (cardId: string) => {
      commit(toggleStar(latest.current, cardId));
    },
    [commit],
  );

  const rename = useCallback(
    (deckId: string, name: string) => {
      commit(renameDeck(latest.current, deckId, name));
    },
    [commit],
  );

  const mastery = useCallback(
    (cardId: string, next: Mastery) => {
      commit(setMastery(latest.current, cardId, next));
    },
    [commit],
  );

  const importLibrary = useCallback(
    (next: Library) => {
      commit(next);
    },
    [commit],
  );

  return { library, add, remove, star, rename, mastery, importLibrary, backupOk, localOk };
}
