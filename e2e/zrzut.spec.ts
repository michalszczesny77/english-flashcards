import { test, expect } from '@playwright/test';
import { MOCK_SHOT_EN } from '../server/providers/vision';
import { addPhrase, freshPage, pasteShot, pasteText, readLibrary, readVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await freshPage(page);
});

test('wklejony zrzut pokazuje odczytany tekst i jego polskie tlumaczenie', async ({ page }) => {
  await pasteShot(page);

  await expect(page.getByTestId('shot-en')).toContainText(MOCK_SHOT_EN);
  await expect(page.getByTestId('shot-pl')).toContainText(`[PL] ${MOCK_SHOT_EN}`);
  await expect(page.getByTestId('shot-status')).toContainText('mock');
});

test('tlumaczenie zrzutu nie rusza licznika fiszek i nie daje przycisku dodawania', async ({
  page,
}) => {
  await addPhrase(page, 'dog');
  await expect(page.getByTestId('total-count')).toContainText('1 fiszka');

  await pasteShot(page);
  await expect(page.getByTestId('shot-pl')).toContainText('[PL]');

  await expect(page.getByTestId('total-count')).toContainText('1 fiszka');
  await expect(page.getByTestId('btn-add')).toHaveCount(0);

  const library = await readLibrary(page);
  expect(library.decks[0].cards).toHaveLength(1);
  expect(library.decks[0].cards[0].en).toBe('dog');

  const snapshot = await readVault(page);
  expect(snapshot?.library.decks[0].cards).toHaveLength(1);
});

test('zrzut nie zostawia fiszki nawet w pustej bibliotece', async ({ page }) => {
  await pasteShot(page);
  await expect(page.getByTestId('shot-en')).toContainText(MOCK_SHOT_EN);

  await expect(page.getByTestId('total-count')).toContainText('0 fiszek');
  await expect(page.getByTestId('card')).toHaveCount(0);
});

test('wklejenie zwyklego tekstu mowi o tym wprost i nic nie wysyla', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/translate-image')) calls.push(request.url());
  });

  await pasteText(page);

  await expect(page.getByTestId('shot-status')).toContainText('nie jest obrazek');
  await expect(page.getByTestId('shot-en')).toHaveCount(0);
  expect(calls).toEqual([]);
});

test('wyczysc robi miejsce na nastepny zrzut', async ({ page }) => {
  await pasteShot(page);
  await expect(page.getByTestId('shot-en')).toContainText(MOCK_SHOT_EN);

  await page.getByTestId('btn-shot-clear').click();
  await expect(page.getByTestId('shot-en')).toHaveCount(0);

  await pasteShot(page);
  await expect(page.getByTestId('shot-en')).toContainText(MOCK_SHOT_EN);
});

/* --- wyscigi, nieobslugiwane formaty i czystosc konsoli --- */

/** Najmniejszy poprawny GIF, 1 x 1 piksel. Formatu celowo nie przyjmujemy. */
const TINY_GIF =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const shotBody = (en: string) =>
  JSON.stringify({ en, pl: `[PL] ${en}`, provider: 'mock', ms: 7 });

/** Zbiera wszystko, co w przegladarce wygladalo na blad, zeby test mogl to pokazac. */
const watchConsole = (page: import('@playwright/test').Page) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  return problems;
};

test('zrzut w nieobslugiwanym formacie mowi o formacie i nic nie wysyla', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/translate-image')) calls.push(request.url());
  });

  await pasteShot(page, TINY_GIF);

  await expect(page.getByTestId('shot-status')).toContainText('format');
  await expect(page.getByTestId('shot-status')).not.toContainText('to nie jest obrazek');
  await expect(page.getByTestId('shot-en')).toHaveCount(0);
  expect(calls).toEqual([]);
});

test('drugi zrzut wklejony w trakcie odczytu pierwszego wygrywa', async ({ page }) => {
  let seen = 0;
  await page.route('**/api/translate-image', async (route) => {
    seen += 1;
    const first = seen === 1;
    // Pierwszy odczyt wraca dlugo po drugim, wiec jego odpowiedz jest juz nieaktualna.
    if (first) await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: shotBody(first ? 'PIERWSZY ZRZUT' : 'DRUGI ZRZUT'),
    });
  });

  await pasteShot(page);
  await expect(page.getByTestId('shot-status')).toHaveClass(/status-pending/);
  await pasteShot(page);

  await expect(page.getByTestId('shot-en')).toContainText('DRUGI ZRZUT');

  await page.waitForTimeout(2000);
  await expect(page.getByTestId('shot-en')).toContainText('DRUGI ZRZUT');
  await expect(page.getByTestId('shot-en')).not.toContainText('PIERWSZY');
  await expect(page.getByTestId('shot-status')).not.toHaveClass(/status-error/);
});

test('wyczyszczenie w trakcie odczytu nie wpuszcza spoznionego wyniku', async ({ page }) => {
  await page.route('**/api/translate-image', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ status: 200, contentType: 'application/json', body: shotBody('SPOZNIONY') });
  });

  await pasteShot(page);
  await expect(page.getByTestId('shot-status')).toHaveClass(/status-pending/);
  // Wyczysc musi byc do klikniecia JUZ w trakcie odczytu, inaczej nie da sie porzucic
  // wolnego zrzutu i test tylko by przeczekal odpowiedz.
  await expect(page.getByTestId('btn-shot-clear')).toBeVisible({ timeout: 500 });
  await page.getByTestId('btn-shot-clear').click();
  await expect(page.getByTestId('shot-status')).toContainText('wklej');

  await page.waitForTimeout(2000);
  await expect(page.getByTestId('shot-en')).toHaveCount(0);
  await expect(page.getByTestId('shot-status')).toContainText('wklej');
});

test('kilka szybkich wklejen pod rzad konczy sie jednym wynikiem', async ({ page }) => {
  await pasteShot(page);
  await pasteShot(page);
  await pasteShot(page);

  await expect(page.getByTestId('shot-en')).toContainText(MOCK_SHOT_EN);
  await expect(page.getByTestId('shot-result')).toHaveCount(1);
  await expect(page.getByTestId('shot-status')).not.toHaveClass(/status-error/);
  await expect(page.getByTestId('total-count')).toContainText('0 fiszek');
});

test('blad serwera znika po udanym kolejnym odczycie', async ({ page }) => {
  let seen = 0;
  await page.route('**/api/translate-image', async (route) => {
    seen += 1;
    if (seen === 1) {
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'model jest teraz przeciazony, wklej zrzut jeszcze raz za chwile (http 429)' }),
      });
      return;
    }
    await route.continue();
  });

  await pasteShot(page);
  await expect(page.getByTestId('shot-status')).toContainText('przeciazony');
  await expect(page.getByTestId('shot-status')).toHaveClass(/status-error/);

  await pasteShot(page);
  await expect(page.getByTestId('shot-en')).toContainText(MOCK_SHOT_EN);
  await expect(page.getByTestId('shot-status')).toHaveClass(/status-done/);
  await expect(page.getByTestId('shot-status')).not.toContainText('przeciazony');
});

test('odczyt zrzutu nie zasmieca konsoli przegladarki', async ({ page }) => {
  const problems = watchConsole(page);

  await pasteShot(page);
  await expect(page.getByTestId('shot-en')).toContainText(MOCK_SHOT_EN);
  await pasteShot(page, TINY_GIF);
  await expect(page.getByTestId('shot-status')).toContainText('format');
  await page.getByTestId('btn-shot-clear').click();

  expect(problems).toEqual([]);
});

test('wyjscie do nauki w trakcie odczytu nie wysypuje konsoli', async ({ page }) => {
  await addPhrase(page, 'dog');
  const problems = watchConsole(page);

  await page.route('**/api/translate-image', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill({ status: 200, contentType: 'application/json', body: shotBody('PO ODMONTOWANIU') });
  });

  await pasteShot(page);
  await expect(page.getByTestId('shot-status')).toHaveClass(/status-pending/);
  await page.getByTestId('btn-study').click();
  await expect(page.getByTestId('shot-paste')).toHaveCount(0);

  await page.waitForTimeout(1800);
  expect(problems).toEqual([]);
  await expect(page.getByTestId('total-count')).toHaveCount(0);
});
