import { totalCards } from './decks';
import type { Library } from '../types';

export interface LocalState {
  library: Library;
  savedAt: string | null;
}

export interface VaultSnapshot {
  savedAt: string;
  library: Library;
}

export interface SyncPlan {
  use: 'local' | 'remote';
  push: boolean;
}

const stampOf = (value: string | null) => {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
};

export function planSync(local: LocalState, remote: VaultSnapshot | null): SyncPlan {
  const hasLocalCards = totalCards(local.library) > 0;

  if (!remote) return { use: 'local', push: hasLocalCards };

  const hasRemoteCards = totalCards(remote.library) > 0;

  // Zelazna zasada: niepusty zbior fiszek nigdy nie ginie pod pustym, bez wzgledu na
  // znaczniki czasu. Pustka po jednej stronie bierze sie z awarii pamieci przegladarki
  // albo ze skasowanego pliku na dysku, a nie z decyzji uzytkownika. Arbitraz znacznikami
  // ma sens tylko wtedy, gdy obie strony maja fiszki.
  if (hasLocalCards !== hasRemoteCards) {
    return hasLocalCards ? { use: 'local', push: true } : { use: 'remote', push: false };
  }
  if (!hasLocalCards) return { use: 'remote', push: false };

  const localStamp = stampOf(local.savedAt);

  // Biblioteka bez znacznika pochodzi z przegladarki, ktora nigdy nie zapisywala na dysk,
  // wiec to ona jest zrodlem prawdy.
  if (localStamp === null) return { use: 'local', push: true };

  const remoteStamp = stampOf(remote.savedAt);
  if (remoteStamp !== null && remoteStamp > localStamp) return { use: 'remote', push: false };

  return { use: 'local', push: remoteStamp !== localStamp };
}
