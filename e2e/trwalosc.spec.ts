import { test, expect } from '@playwright/test';
import { addPhrase, clearVault, freshPage, readLibrary, readVault } from './helpers';
import { STORAGE_KEY } from '../src/types';

/**
 * Scenariusze utraty danych. Kazdy z nich dotyczy sytuacji, w ktorej jedna ze dwoch
 * kopii fiszek (przegladarka i dysk) jest pusta albo uszkodzona, a druga ma fiszki.
 * Zasada jest zawsze ta sama: niepusty zbior fiszek nie ginie pod pustym.
 */
test.beforeEach(async ({ page }) => {
  await freshPage(page);
});

const importBackup = async (page: import('@playwright/test').Page, body: string) => {
  await page.getByTestId('input-import').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(body, 'utf8'),
  });
};

test('wyczyszczona kopia na dysku nie kasuje fiszek w przegladarce', async ({ page }) => {
  await addPhrase(page, 'never lose me');
  await addPhrase(page, 'second one');
  await expect(page.getByTestId('total-count')).toContainText('2');

  await clearVault(page);
  await page.reload();

  await expect(page.getByTestId('total-count')).toContainText('2');
  await expect
    .poll(async () => (await readVault(page))?.library.decks[0]?.cards.length ?? 0)
    .toBe(2);
});

test('skasowany plik skarbca nie kasuje fiszek w przegladarce', async ({ page }) => {
  await addPhrase(page, 'na dysku i w pamieci');
  await page.route('**/api/library', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.continue();
  });

  await page.reload();

  await expect(page.getByTestId('total-count')).toContainText('1');
  await expect(page.getByTestId('card-front')).toContainText('na dysku i w pamieci');
});

test('uszkodzona pamiec przegladarki odtwarza fiszki z dysku, nie kasuje ich', async ({ page }) => {
  await addPhrase(page, 'ratunek z dysku');
  await addPhrase(page, 'drugi ratunek');
  await expect
    .poll(async () => (await readVault(page))?.library.decks[0]?.cards.length ?? 0)
    .toBe(2);

  // Znacznik czasu zostaje: dla apki to wyglada jak swiezy, ale pusty zapis.
  await page.evaluate((key) => window.localStorage.setItem(key, '{"version":1,"decks":[{"id":"uci'), STORAGE_KEY);
  await page.reload();

  await expect(page.getByTestId('total-count')).toContainText('2');
  expect((await readVault(page))?.library.decks[0].cards).toHaveLength(2);
});

test('serwer oddajacy blad 500 nie rusza fiszek z przegladarki', async ({ page }) => {
  await addPhrase(page, 'zostaje mimo awarii');
  await page.route('**/api/library', (route) =>
    route.fulfill({ status: 500, body: '{"error":"dysk padl"}' }),
  );

  await page.reload();

  await expect(page.getByTestId('total-count')).toContainText('1');
  await expect(page.getByTestId('card-front')).toContainText('zostaje mimo awarii');
});

test('backup w ksztalcie pliku z dysku daje sie wczytac', async ({ page }) => {
  await addPhrase(page, 'stara fiszka');
  const vault = await readVault(page);
  expect(vault).not.toBeNull();

  const zDysku = JSON.parse(JSON.stringify(vault)) as {
    savedAt: string;
    library: { decks: { cards: { en: string; pl: string }[] }[] };
  };
  zDysku.library.decks[0].cards[0].en = 'z pliku na dysku';
  await importBackup(page, JSON.stringify(zDysku));

  await expect(page.getByText('backup wczytany')).toBeVisible();
  await expect(page.getByTestId('card-front')).toContainText('z pliku na dysku');
});

test('pusty backup nie kasuje fiszek', async ({ page }) => {
  await addPhrase(page, 'moja jedyna fiszka');

  await importBackup(page, '{"version":1,"decks":[]}');

  await expect(page.getByText('backup jest pusty')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('1');
  await expect(page.getByTestId('card-front')).toContainText('moja jedyna fiszka');
  const library = (await readLibrary(page)) as { decks: { cards: unknown[] }[] };
  expect(library.decks[0].cards).toHaveLength(1);
});

test('backup o zlym ksztalcie nie kasuje fiszek i nie wywala apki', async ({ page }) => {
  const problemy: string[] = [];
  page.on('pageerror', (err) => problemy.push(err.message));
  await addPhrase(page, 'nie do ruszenia');

  await importBackup(page, '{"decks":[{"id":"bez-reszty"}]}');

  await expect(page.getByText('nie udalo sie wczytac backupu')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('1');
  await page.reload();
  await expect(page.getByTestId('card-front')).toContainText('nie do ruszenia');
  expect(problemy).toEqual([]);
});

test('pusty plik backupu nie kasuje fiszek', async ({ page }) => {
  await addPhrase(page, 'ocalala');

  await importBackup(page, '');

  await expect(page.getByText('nie udalo sie wczytac backupu')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('backup z powtorzonymi identyfikatorami nie gubi fiszek przy usuwaniu', async ({ page }) => {
  const karta = (en: string) => ({
    id: 'ten-sam-id',
    en,
    pl: `[PL] ${en}`,
    kind: 'word',
    createdAt: '2026-01-01T00:00:00.000Z',
    starred: false,
    mastery: { state: 'new', streak: 0, wrong: 0, lastSeenAt: null },
  });
  await importBackup(
    page,
    JSON.stringify({
      version: 1,
      decks: [
        {
          id: 'z-backupu',
          index: 1,
          name: 'Zestaw z backupu',
          createdAt: '2026-01-01T00:00:00.000Z',
          cards: [karta('pierwsza'), karta('druga')],
        },
      ],
    }),
  );

  await expect(page.getByTestId('total-count')).toContainText('2');
  await page.getByTestId('btn-delete').first().click();
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('usunieta fiszka nie wraca po wyczyszczeniu pamieci przegladarki', async ({ page }) => {
  await addPhrase(page, 'zostaje');
  await addPhrase(page, 'do usuniecia');
  await page.getByTestId('btn-delete').click();
  await expect(page.getByTestId('total-count')).toContainText('1');
  await expect
    .poll(async () => (await readVault(page))?.library.decks[0]?.cards.length ?? 0)
    .toBe(1);

  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await expect(page.getByTestId('total-count')).toContainText('1');
  await expect(page.getByTestId('card-front')).toContainText('zostaje');
});

test('dwie karty na tej samej apce nie kasuja sobie fiszek', async ({ page, context }) => {
  await addPhrase(page, 'z pierwszej karty');

  const druga = await context.newPage();
  await druga.goto('/');
  await expect(druga.getByTestId('total-count')).toContainText('1');
  await addPhrase(druga, 'z drugiej karty');
  await expect(druga.getByTestId('total-count')).toContainText('2');

  await addPhrase(page, 'znowu z pierwszej');

  await expect(page.getByTestId('total-count')).toContainText('3');
  await expect
    .poll(async () => (await readVault(page))?.library.decks[0]?.cards.length ?? 0)
    .toBe(3);
  await druga.close();
});
