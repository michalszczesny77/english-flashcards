import { test, expect } from '@playwright/test';
import { addPhrase, freshPage, readLibrary, readVault, seedFullDeck, translatePhrase } from './helpers';

type StoredLibrary = { decks: { cards: { en: string; pl: string }[] }[] };

const words = (library: StoredLibrary) => library.decks.flatMap((deck) => deck.cards.map((c) => c.en));

test.beforeEach(async ({ page }) => {
  await freshPage(page);
});

test('literowka pyta o poprawke jeszcze przed zrobieniem fiszki', async ({ page }) => {
  await translatePhrase(page, 'dag');

  const prompt = page.getByTestId('suggestion-prompt');
  await expect(prompt).toBeVisible();
  await expect(page.getByTestId('suggestion-text')).toContainText('dog');
  await expect(page.getByTestId('suggestion-text')).toContainText('[PL] dog');

  await page.getByTestId('btn-suggestion-accept').click();

  await expect(prompt).toBeHidden();
  await expect(page.getByTestId('translation-preview')).toContainText('[PL] dog');
  // Poprawka sama z siebie niczego nie dodaje, zestaw jest nadal pusty.
  await expect(page.getByTestId('empty-state')).toBeVisible();

  await page.getByTestId('btn-add').click();

  await expect(page.getByTestId('card-front')).toContainText('dog');
  await expect(page.getByTestId('total-count')).toContainText('1');

  const library = (await readLibrary(page)) as StoredLibrary;
  expect(words(library)).toEqual(['dog']);

  // Kopia na dysku leci w tle, wiec czekamy na nia zamiast czytac raz.
  await expect
    .poll(async () => {
      const vault = await readVault(page);
      return vault?.library.decks.flatMap((deck) => deck.cards.map((c) => c.en)) ?? null;
    })
    .toEqual(['dog']);
});

test('odrzucenie zostawia wpisane slowo i nie pyta o nie drugi raz', async ({ page }) => {
  await translatePhrase(page, 'recieve');
  await page.getByTestId('btn-suggestion-reject').click();

  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
  await page.getByTestId('btn-add').click();
  await expect(page.getByTestId('card-front')).toContainText('recieve');

  await addPhrase(page, 'recieve');

  await expect(page.getByTestId('status')).toContainText('duplikat');
  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();

  const library = (await readLibrary(page)) as StoredLibrary;
  expect(words(library)).toEqual(['recieve']);
});

test('dodanie mimo pytania bierze slowo tak, jak je wpisano', async ({ page }) => {
  await translatePhrase(page, 'dag');
  await expect(page.getByTestId('suggestion-prompt')).toBeVisible();

  await page.getByTestId('btn-add').click();

  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
  await expect(page.getByTestId('card-front')).toContainText('dag');

  const library = (await readLibrary(page)) as StoredLibrary;
  expect(words(library)).toEqual(['dag']);
});

test('poprawnie napisane slowo pokazuje tlumaczenie z czescia mowy i o nic nie pyta', async ({
  page,
}) => {
  await translatePhrase(page, 'dog');

  const preview = page.getByTestId('translation-preview');
  await expect(preview).toContainText('dog');
  await expect(preview).toContainText('[PL] dog');
  await expect(preview).toContainText('noun');
  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
});

test('fraza wielowyrazowa dostaje czesc mowy phrase', async ({ page }) => {
  await translatePhrase(page, 'spill the beans');

  await expect(page.getByTestId('translation-preview')).toContainText('phrase');
});

test('escape odrzuca poprawke bez myszki', async ({ page }) => {
  await translatePhrase(page, 'hapy');
  await expect(page.getByTestId('suggestion-prompt')).toBeVisible();

  await page.getByTestId('input-en').press('Escape');

  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
  await expect(page.getByTestId('translation-preview')).toContainText('hapy');
});

test('enter na pustym polu zatwierdza poprawke bez myszki', async ({ page }) => {
  await translatePhrase(page, 'bueatiful');
  await expect(page.getByTestId('suggestion-prompt')).toBeVisible();

  await page.getByTestId('input-en').press('Enter');

  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
  await page.getByTestId('btn-add').click();
  await expect(page.getByTestId('card-front')).toContainText('beautiful');

  const library = (await readLibrary(page)) as StoredLibrary;
  expect(words(library)).toEqual(['beautiful']);
});

test('pytanie o literowke nie blokuje tlumaczenia kolejnych slow', async ({ page }) => {
  await translatePhrase(page, 'dag');
  await expect(page.getByTestId('suggestion-prompt')).toBeVisible();

  await addPhrase(page, 'cat');

  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
  await expect(page.getByTestId('total-count')).toContainText('1');

  const library = (await readLibrary(page)) as StoredLibrary;
  expect(words(library)).toEqual(['cat']);
});

/**
 * Pamiec odrzuconych poprawek jest zamierzenie krotka: zyje tyle, co otwarta strona.
 * Po przeladowaniu uzytkownik dostaje pytanie jeszcze raz, bo moze wlasnie o nie chodzilo.
 */
test('po przeladowaniu strony odrzucone slowo pyta jeszcze raz', async ({ page }) => {
  await translatePhrase(page, 'hapy');
  await page.getByTestId('btn-suggestion-reject').click();
  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();

  await page.reload();
  await translatePhrase(page, 'hapy');

  await expect(page.getByTestId('suggestion-prompt')).toBeVisible();
});

test('odrzucenie poprawki pamieta sie takze po zmianie zestawu', async ({ page }) => {
  await seedFullDeck(page);

  await translatePhrase(page, 'hapy');
  await page.getByTestId('btn-suggestion-reject').click();
  await page.getByTestId('btn-add').click();
  await expect(page.getByTestId('status')).toContainText('dodano');

  await page.getByTestId('deck-tab-1').click();
  await translatePhrase(page, 'hapy');

  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
  await expect(page.getByTestId('translation-preview')).toContainText('hapy');
});

test('spoznione tlumaczenie nie wpycha pytania o literowke nad nowszy wynik', async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/translate', async (route) => {
    const body = route.request().postDataJSON() as { text?: string };
    if (body?.text === 'dag') await held;
    await route.continue();
  });

  const input = page.getByTestId('input-en');
  await input.fill('dag');
  await input.press('Enter');
  await expect(page.getByTestId('status')).toHaveClass(/status-pending/);

  await input.fill('cat');
  await input.press('Enter');
  await expect(page.getByTestId('translation-preview')).toContainText('[PL] cat');

  const late = page.waitForResponse(
    (response) =>
      response.url().includes('/api/translate') &&
      (response.request().postDataJSON() as { text?: string })?.text === 'dag',
  );
  release();
  await late;

  await expect(page.getByTestId('suggestion-prompt')).toBeHidden();
  await page.getByTestId('btn-add').click();

  await expect(page.getByTestId('card-front')).toContainText('cat');
  const library = (await readLibrary(page)) as StoredLibrary;
  expect(words(library)).toEqual(['cat']);
});
