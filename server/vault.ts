import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseLibrary } from '../src/domain/storage';
import type { Library } from '../src/types';

const FILE_NAME = 'fiszki.json';
const COPIES_DIR = 'kopie';

export interface VaultSnapshot {
  savedAt: string;
  library: Library;
}

export interface VaultPaths {
  dir: string;
  file: string;
  copies: string;
}

export function vaultPaths(dir?: string, env: Record<string, string | undefined> = process.env): VaultPaths {
  const root = dir ?? (env.FISZKI_DATA_DIR?.trim() || join(homedir(), 'Documents', 'angielski-fiszki'));
  return { dir: root, file: join(root, FILE_NAME), copies: join(root, COPIES_DIR) };
}

export async function readVault(dir?: string): Promise<VaultSnapshot | null> {
  const { file } = vaultPaths(dir);
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { savedAt?: unknown; library?: unknown };
    const library = parseLibrary(parsed.library);
    if (!library || typeof parsed.savedAt !== 'string' || !parsed.savedAt) return null;
    return { savedAt: parsed.savedAt, library };
  } catch {
    return null;
  }
}

const BASE_NAME = FILE_NAME.replace('.json', '');

const dayPart = (savedAt: string) => {
  const day = savedAt.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : 'bez-daty';
};

const copyName = (savedAt: string) => `${BASE_NAME}-${dayPart(savedAt)}.json`;

const rescueName = (savedAt: string) => {
  const time = savedAt.slice(11, 19);
  const clock = /^\d{2}:\d{2}:\d{2}$/.test(time) ? time.replace(/:/g, '-') : 'bez-godziny';
  return `${BASE_NAME}-${dayPart(savedAt)}-${clock}-przed-oproznieniem.json`;
};

const hasCards = (library: Library) => library.decks.some((deck) => deck.cards.length > 0);

/**
 * Pusty zapis nie moze zabrac ostatniej kopii z fiszkami. Dzienna kopia nazywa sie od
 * daty, wiec pustka nadpisalaby ja w ciagu tego samego dnia - dlatego poprzednia
 * zawartosc skarbca trafia najpierw do osobnego pliku ratunkowego.
 */
async function rescuePrevious(paths: VaultPaths): Promise<void> {
  const previous = await readVault(paths.dir);
  if (!previous || !hasCards(previous.library)) return;
  const target = join(paths.copies, rescueName(previous.savedAt));
  await writeFile(target, `${JSON.stringify(previous, null, 2)}\n`, 'utf8');
}

export async function writeVault(
  snapshot: VaultSnapshot,
  dir?: string,
): Promise<{ file: string; copy: string }> {
  const paths = vaultPaths(dir);
  const body = `${JSON.stringify(snapshot, null, 2)}\n`;

  await mkdir(paths.copies, { recursive: true });

  if (!hasCards(snapshot.library)) await rescuePrevious(paths);

  // Zapis przez plik tymczasowy: przerwany zapis nie zostawia obcietego skarbca,
  // bo rename w obrebie jednego katalogu jest atomowy. Nazwa tymczasowego pliku jest
  // unikalna, zeby dwa zapisy naraz (dwie karty przegladarki) nie weszly sobie w droge.
  const temp = `${paths.file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, body, 'utf8');
    await rename(temp, paths.file);
  } catch (err) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw err;
  }

  const copy = join(paths.copies, copyName(snapshot.savedAt));
  await writeFile(copy, body, 'utf8');

  return { file: paths.file, copy };
}
