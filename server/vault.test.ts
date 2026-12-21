import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readVault, vaultPaths, writeVault } from './vault';
import { NEW_MASTERY, type Library } from '../src/types';

const tempDir = () => mkdtempSync(join(tmpdir(), 'fiszki-vault-'));

const library = (en: string): Library => ({
  version: 1,
  decks: [
    {
      id: 'd1',
      index: 1,
      name: 'zestaw 1',
      createdAt: '2026-11-04T10:00:00.000Z',
      cards: [
        {
          id: 'c1',
          en,
          pl: 'zacisnac zeby',
          kind: 'idiom',
          createdAt: '2026-11-04T10:00:00.000Z',
          starred: false,
          mastery: NEW_MASTERY,
        },
      ],
    },
  ],
});

test('sciezki skarbca siedza w podanym katalogu', () => {
  const dir = tempDir();
  const paths = vaultPaths(dir);
  expect(paths.file).toBe(join(dir, 'fiszki.json'));
  expect(paths.copies).toBe(join(dir, 'kopie'));
});

test('pusty katalog nie ma jeszcze skarbca', async () => {
  expect(await readVault(tempDir())).toBeNull();
});

test('zapis tworzy katalog i daje sie odczytac', async () => {
  const dir = join(tempDir(), 'glebiej');
  const saved = { savedAt: '2026-11-04T12:00:00.000Z', library: library('to bite the bullet') };

  await writeVault(saved, dir);

  const read = await readVault(dir);
  expect(read?.savedAt).toBe(saved.savedAt);
  expect(read?.library.decks[0].cards[0].en).toBe('to bite the bullet');
});

test('zapis zostawia datowana kopie obok', async () => {
  const dir = tempDir();
  const result = await writeVault(
    { savedAt: '2026-11-04T12:00:00.000Z', library: library('one') },
    dir,
  );

  expect(result.copy).toBe(join(dir, 'kopie', 'fiszki-2026-11-04.json'));
  const copy = JSON.parse(readFileSync(result.copy, 'utf8'));
  expect(copy.library.decks[0].cards[0].en).toBe('one');
});

test('kolejny zapis nadpisuje skarbiec, nie dokleja', async () => {
  const dir = tempDir();
  await writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: library('one') }, dir);
  await writeVault({ savedAt: '2026-11-04T13:00:00.000Z', library: library('two') }, dir);

  const read = await readVault(dir);
  expect(read?.savedAt).toBe('2026-11-04T13:00:00.000Z');
  expect(read?.library.decks[0].cards[0].en).toBe('two');
});

test('uszkodzony plik nie wywala odczytu', async () => {
  const dir = tempDir();
  writeFileSync(vaultPaths(dir).file, '{to nie jest json');
  expect(await readVault(dir)).toBeNull();
});

test('plik bez biblioteki nie przechodzi walidacji', async () => {
  const dir = tempDir();
  writeFileSync(vaultPaths(dir).file, JSON.stringify({ savedAt: 'x', library: { version: 9 } }));
  expect(await readVault(dir)).toBeNull();
});

test('brak savedAt w pliku nie przechodzi walidacji', async () => {
  const dir = tempDir();
  writeFileSync(vaultPaths(dir).file, JSON.stringify({ library: library('one') }));
  expect(await readVault(dir)).toBeNull();
});

test('katalog bez prawa zapisu zglasza blad, nie milczy', async () => {
  const dir = tempDir();
  mkdirSync(join(dir, 'fiszki.json'));
  await expect(
    writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: library('one') }, dir),
  ).rejects.toThrow();
});

test('domyslny katalog bierze sie ze zmiennej srodowiskowej', () => {
  expect(vaultPaths(undefined, { FISZKI_DATA_DIR: '/tmp/moje-fiszki' }).file).toBe(
    '/tmp/moje-fiszki/fiszki.json',
  );
});

test('bez zmiennej srodowiskowej skarbiec ladnie w dokumentach', () => {
  const file = vaultPaths(undefined, {}).file;
  expect(file.endsWith('/Documents/angielski-fiszki/fiszki.json')).toBe(true);
});

const emptyLibrary: Library = { version: 1, decks: [] };

test('pusty zapis zachowuje poprzednie fiszki w kopii ratunkowej', async () => {
  const dir = tempDir();
  await writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: library('nie zgub mnie') }, dir);

  await writeVault({ savedAt: '2026-11-05T09:00:00.000Z', library: emptyLibrary }, dir);

  const copies = readdirSync(join(dir, 'kopie'));
  const rescue = copies.find((name) => name.includes('przed-oproznieniem'));
  expect(rescue).toBeTruthy();
  const saved = JSON.parse(readFileSync(join(dir, 'kopie', rescue!), 'utf8'));
  expect(saved.library.decks[0].cards[0].en).toBe('nie zgub mnie');
});

test('pusty zapis na pusty skarbiec nie robi kopii ratunkowej', async () => {
  const dir = tempDir();
  await writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: emptyLibrary }, dir);
  await writeVault({ savedAt: '2026-11-05T09:00:00.000Z', library: emptyLibrary }, dir);

  expect(readdirSync(join(dir, 'kopie')).filter((n) => n.includes('przed-oproznieniem'))).toEqual([]);
});

test('kopia ratunkowa nie ginie pod kolejnym pustym zapisem tego samego dnia', async () => {
  const dir = tempDir();
  await writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: library('pierwsze') }, dir);
  await writeVault({ savedAt: '2026-11-04T13:00:00.000Z', library: emptyLibrary }, dir);
  await writeVault({ savedAt: '2026-11-04T14:00:00.000Z', library: emptyLibrary }, dir);

  const rescue = readdirSync(join(dir, 'kopie')).find((name) => name.includes('przed-oproznieniem'))!;
  const saved = JSON.parse(readFileSync(join(dir, 'kopie', rescue), 'utf8'));
  expect(saved.library.decks[0].cards[0].en).toBe('pierwsze');
});

test('dwa jednoczesne zapisy nie zostawiaja uszkodzonego skarbca', async () => {
  const dir = tempDir();
  const duzo = (en: string): Library => ({
    version: 1,
    decks: Array.from({ length: 30 }, (_, d) => ({
      ...library(en).decks[0],
      id: `d${d}`,
      index: d + 1,
      cards: Array.from({ length: 100 }, (_, c) => ({
        ...library(`${en} ${d}-${c}`).decks[0].cards[0],
        id: `c${d}-${c}`,
      })),
    })),
  });

  await Promise.all([
    writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: duzo('alfa') }, dir),
    writeVault({ savedAt: '2026-11-04T12:00:01.000Z', library: duzo('beta') }, dir),
  ]);

  const read = await readVault(dir);
  expect(read).not.toBeNull();
  expect(read!.library.decks).toHaveLength(30);
  expect(readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toEqual([]);
});

test('plik tymczasowy nie zostaje po zapisie', async () => {
  const dir = tempDir();
  await writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: library('one') }, dir);
  expect(readdirSync(dir).filter((name) => name.includes('.tmp'))).toEqual([]);
});

test('obciety plik skarbca nie przechodzi walidacji i nie udaje pustej biblioteki', async () => {
  const dir = tempDir();
  await writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: library('one') }, dir);
  const file = vaultPaths(dir).file;
  const raw = readFileSync(file, 'utf8');
  writeFileSync(file, raw.slice(0, Math.floor(raw.length / 2)));

  expect(await readVault(dir)).toBeNull();
});

test('skarbiec z fiszkami bez stanu opanowania wczytuje sie ze stanem domyslnym', async () => {
  const dir = tempDir();
  writeFileSync(
    vaultPaths(dir).file,
    JSON.stringify({
      savedAt: '2026-11-04T12:00:00.000Z',
      library: {
        version: 1,
        decks: [
          {
            id: 'd1',
            index: 1,
            name: 'zestaw 1',
            createdAt: '2026-11-04T10:00:00.000Z',
            cards: [{ id: 'c1', en: 'dog', pl: 'pies', kind: 'word', createdAt: '2026-11-04T10:00:00.000Z' }],
          },
        ],
      },
    }),
  );

  const read = await readVault(dir);
  expect(read?.library.decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
});

test('katalog kopii z wieloma plikami nie przeszkadza w odczycie', async () => {
  const dir = tempDir();
  mkdirSync(join(dir, 'kopie'), { recursive: true });
  for (const name of ['fiszki-2026-01-01.json', 'smieci.txt', 'fiszki-bez-daty.json']) {
    writeFileSync(join(dir, 'kopie', name), 'cokolwiek');
  }
  await writeVault({ savedAt: '2026-11-04T12:00:00.000Z', library: library('one') }, dir);

  expect((await readVault(dir))?.library.decks[0].cards[0].en).toBe('one');
});

test('znacznik bez poprawnej daty trafia do kopii bez daty', async () => {
  const dir = tempDir();
  const result = await writeVault({ savedAt: 'kiedys', library: library('one') }, dir);
  expect(result.copy).toBe(join(dir, 'kopie', 'fiszki-bez-daty.json'));
});
