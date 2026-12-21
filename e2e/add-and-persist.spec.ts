import { test, expect } from '@playwright/test';
import { addPhrase, freshPage, readLibrary, readVault, translatePhrase } from './helpers';

test.beforeEach(async ({ page }) => {
  await freshPage(page);
});

test('wpisana fraza zamienia sie w fiszke z polskim tlumaczeniem', async ({ page }) => {
  await addPhrase(page, 'spill the beans');

  await expect(page.getByTestId('card-front')).toContainText('spill the beans');
  await expect(page.getByTestId('total-count')).toContainText('1');

  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toContainText('[PL] spill the beans');
});

test('samo tlumaczenie nie tworzy fiszki, robi to dopiero przycisk dodaj', async ({ page }) => {
  await translatePhrase(page, 'cumbersome');

  await expect(page.getByTestId('translation-preview')).toContainText('[PL] cumbersome');
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('0');

  await page.getByTestId('btn-add').click();

  await expect(page.getByTestId('card-front')).toContainText('cumbersome');
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('dodanej fiszki nie da sie dodac drugi raz tym samym przyciskiem', async ({ page }) => {
  await addPhrase(page, 'cumbersome');

  await expect(page.getByTestId('btn-add')).toHaveCount(0);
  await expect(page.getByTestId('translation-preview')).toContainText('cumbersome');
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('porzucone tlumaczenie nie zostawia sladu w zestawie', async ({ page }) => {
  await translatePhrase(page, 'first phrase');
  await translatePhrase(page, 'second phrase');
  await page.getByTestId('btn-add').click();

  await expect(page.getByTestId('total-count')).toContainText('1');
  const library = await readLibrary(page);
  expect(library.decks[0].cards.map((c: { en: string }) => c.en)).toEqual(['second phrase']);
});

test('fiszka przezywa przeladowanie strony', async ({ page }) => {
  await addPhrase(page, 'spill the beans');
  await expect(page.getByTestId('card-front')).toContainText('spill the beans');

  await page.reload();

  await expect(page.getByTestId('card-front')).toContainText('spill the beans');
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('fiszki przezywaja zamkniecie karty i wejscie od nowa', async ({ page, context }) => {
  await addPhrase(page, 'under the weather');
  await expect(page.getByTestId('card-front')).toContainText('under the weather');
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto('/');

  await expect(reopened.getByTestId('card-front')).toContainText('under the weather');
  await expect(reopened.getByTestId('total-count')).toContainText('1');
});

test('tlumaczenie wraca szybko i nie blokuje pola', async ({ page }) => {
  const started = Date.now();
  await addPhrase(page, 'cumbersome');
  await expect(page.getByTestId('card')).toBeVisible();

  expect(Date.now() - started).toBeLessThan(3000);
  await expect(page.getByTestId('input-en')).toBeEnabled();
  await expect(page.getByTestId('input-en')).toHaveValue('');
});

test('druga fraza dopisuje sie i nie nadpisuje pierwszej', async ({ page }) => {
  await addPhrase(page, 'first phrase');
  await expect(page.getByTestId('total-count')).toContainText('1');
  await addPhrase(page, 'second phrase');
  await expect(page.getByTestId('total-count')).toContainText('2');

  await page.reload();

  const library = await readLibrary(page);
  expect(library.decks[0].cards.map((c: { en: string }) => c.en)).toEqual([
    'first phrase',
    'second phrase',
  ]);
});

test('ta sama fraza dwa razy nie tworzy duplikatu', async ({ page }) => {
  await addPhrase(page, 'break a leg');
  await expect(page.getByTestId('total-count')).toContainText('1');

  await addPhrase(page, '  Break a Leg.  ');

  await expect(page.getByTestId('status')).toContainText(/duplikat|juz|masz/i);
  await expect(page.getByTestId('total-count')).toContainText('1');
  const library = await readLibrary(page);
  expect(library.decks[0].cards).toHaveLength(1);
});

test('puste wejscie nie tworzy fiszki', async ({ page }) => {
  await addPhrase(page, '   ');

  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('0');
});

test('dluzsza fraza i cale zdanie tez daja fiszke', async ({ page }) => {
  await addPhrase(page, 'the early bird catches the worm');
  await expect(page.getByTestId('card-front')).toContainText('the early bird catches the worm');

  await addPhrase(page, 'I would rather stay at home tonight');
  await expect(page.getByTestId('total-count')).toContainText('2');
});

test('awaria serwera tlumaczenia pokazuje blad, zostawia wpisany tekst i nie gubi starych fiszek', async ({
  page,
}) => {
  await addPhrase(page, 'safe card');
  await expect(page.getByTestId('total-count')).toContainText('1');

  await page.route('**/api/translate', (route) => route.abort('failed'));
  await translatePhrase(page, 'doomed phrase');

  await expect(page.getByTestId('status')).toContainText(/blad|nie odpowiada|nie udalo/i);
  await expect(page.getByTestId('input-en')).toHaveValue('doomed phrase');
  await expect(page.getByTestId('total-count')).toContainText('1');
  await expect(page.getByTestId('card-front')).toContainText('safe card');
});

test('konsola przegladarki jest czysta podczas normalnego uzycia', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') problems.push(msg.text());
  });
  page.on('pageerror', (err) => problems.push(err.message));

  await addPhrase(page, 'clean console');
  await expect(page.getByTestId('card')).toBeVisible();
  await page.getByTestId('card').click();
  await page.reload();
  await expect(page.getByTestId('card-front')).toBeVisible();

  expect(problems).toEqual([]);
});

test('fiszka ladnie na dysku zaraz po dodaniu', async ({ page }) => {
  await addPhrase(page, 'never lose me');

  const vault = await readVault(page);
  expect(vault?.library.decks[0].cards.map((card) => card.en)).toContain('never lose me');
});

test('fiszki wracaja po wyczyszczeniu pamieci przegladarki', async ({ page }) => {
  await addPhrase(page, 'never lose me');
  await addPhrase(page, 'second one');

  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await expect(page.getByTestId('total-count')).toContainText('2');
  const library = await readLibrary(page);
  expect(library.decks[0].cards.map((c: { en: string }) => c.en)).toEqual([
    'never lose me',
    'second one',
  ]);
});

test('usunieta fiszka nie wraca z dysku po przeladowaniu', async ({ page }) => {
  await addPhrase(page, 'zostaje');
  await addPhrase(page, 'do usuniecia');
  await expect(page.getByTestId('card-front')).toContainText('do usuniecia');

  await page.getByTestId('btn-delete').click();
  await expect(page.getByTestId('total-count')).toContainText('1');

  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await expect(page.getByTestId('total-count')).toContainText('1');
  await expect(page.getByTestId('card-front')).toContainText('zostaje');
});

test('brak serwera nie gubi fiszek i mowi o tym wprost', async ({ page }) => {
  await addPhrase(page, 'przed awaria');

  await page.route('**/api/library', (route) => route.abort());
  await page.getByTestId('btn-star').click();

  await expect(page.getByTestId('backup-warning')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('fraza dluzsza od limitu mowi o limicie i nie rusza serwera', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/translate', (route) => {
    calls += 1;
    return route.continue();
  });
  const input = page.getByTestId('input-en');

  await input.fill('a'.repeat(501));
  await input.press('Enter');

  await expect(page.getByTestId('status')).toContainText(/za dluga/i);
  await expect(page.getByTestId('status')).toContainText('500');
  expect(calls).toBe(0);
  await expect(page.getByTestId('btn-add')).toHaveCount(0);
  await expect(page.getByTestId('total-count')).toContainText('0');
  await expect(input).toHaveValue('a'.repeat(501));
});

test('spozniona odpowiedz na starsza fraze nie przykrywa nowszej', async ({ page }) => {
  let seen = 0;
  await page.route('**/api/translate', async (route) => {
    seen += 1;
    if (seen === 1) await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const input = page.getByTestId('input-en');

  await input.fill('slow phrase');
  await input.press('Enter');
  await input.fill('fast phrase');
  await input.press('Enter');

  await expect(page.getByTestId('translation-preview')).toContainText('fast phrase');
  // Czekamy, az dotrze odpowiedz na pierwsza fraze: ma zostac wyrzucona.
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('translation-preview')).toContainText('fast phrase');
  await expect(page.getByTestId('translation-preview')).not.toContainText('slow phrase');
  await expect(page.getByTestId('status')).toContainText('fast phrase');

  await page.getByTestId('btn-add').click();
  const library = await readLibrary(page);
  expect(library.decks[0].cards.map((c: { en: string }) => c.en)).toEqual(['fast phrase']);
});

test('dwa klikniecia dodaj w jednym takcie robia jedna fiszke', async ({ page }) => {
  await translatePhrase(page, 'cumbersome');

  await page.evaluate(() => {
    const button = document.querySelector('[data-testid="btn-add"]') as HTMLElement;
    button.click();
    button.click();
  });

  await expect(page.getByTestId('total-count')).toContainText('1');
  const library = await readLibrary(page);
  expect(library.decks[0].cards).toHaveLength(1);
});

test('html we frazie nie wykonuje sie i zostaje tekstem na fiszce', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });

  await addPhrase(page, '<img src=x onerror=alert(1)>');

  await expect(page.getByTestId('card-front')).toContainText('<img src=x onerror=alert(1)>');
  expect(await page.locator('[data-testid="card-front"] img').count()).toBe(0);
  expect(dialogs).toEqual([]);
});
