import { test, expect } from '@playwright/test';
import { freshPage, addPhrase, readLibrary } from './helpers';

test.beforeEach(async ({ page }) => {
  await freshPage(page);
  await addPhrase(page, 'spill the beans');
  await expect(page.getByTestId('card-front')).toContainText('spill the beans');
});

test('wczytany backup zastepuje biblioteke', async ({ page }) => {
  const backup = JSON.stringify({
    version: 1,
    decks: [
      {
        id: 'z-backupu',
        index: 1,
        name: 'Zestaw z backupu',
        createdAt: '2026-01-01T00:00:00.000Z',
        cards: [
          {
            id: 'karta-z-backupu',
            en: 'cumbersome',
            pl: 'uciazliwy',
            kind: 'word',
            createdAt: '2026-01-01T00:00:00.000Z',
            starred: false,
            mastery: { state: 'new', streak: 0, wrong: 0, lastSeenAt: null },
          },
        ],
      },
    ],
  });

  await page.getByTestId('input-import').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup, 'utf8'),
  });

  await expect(page.getByTestId('card-front')).toContainText('cumbersome');
  await expect(page.getByTestId('total-count')).toContainText('1');
  const zapisane = (await readLibrary(page)) as { decks: { cards: { en: string }[] }[] };
  expect(zapisane.decks[0].cards.map((card) => card.en)).toEqual(['cumbersome']);
});

test('plik nie bedacy JSON-em nie rusza fiszek', async ({ page }) => {
  await page.getByTestId('input-import').setInputFiles({
    name: 'smieci.json',
    mimeType: 'application/json',
    buffer: Buffer.from('to nie jest json', 'utf8'),
  });

  await expect(page.getByText('nie udalo sie wczytac backupu')).toBeVisible();
  await expect(page.getByTestId('card-front')).toContainText('spill the beans');
});

test('eksportow juz nie ma', async ({ page }) => {
  await expect(page.getByTestId('btn-export-json')).toHaveCount(0);
  await expect(page.getByTestId('btn-export-quizlet')).toHaveCount(0);
});
