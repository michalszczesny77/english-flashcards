import { test, expect } from '@playwright/test';
import { freshPage, addPhrase, readLibrary, seedFullDeck } from './helpers';

test('pelny zestaw 100 fiszek nie tworzy jeszcze drugiego zestawu', async ({ page }) => {
  await seedFullDeck(page, 100);

  await expect(page.getByTestId('total-count')).toContainText('100');
  await expect(page.getByTestId('deck-tab-1')).toBeVisible();
  await expect(page.getByTestId('deck-tab-2')).toHaveCount(0);
});

test('101 fiszka tworzy zestaw 2 i zostawia zestaw 1 nietkniety', async ({ page }) => {
  await seedFullDeck(page, 100);
  const before = await readLibrary(page);

  await addPhrase(page, 'overflow phrase');

  await expect(page.getByTestId('deck-tab-2')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('101');

  const after = await readLibrary(page);
  expect(after.decks).toHaveLength(2);
  expect(after.decks[0]).toEqual(before.decks[0]);
  expect(after.decks[1].index).toBe(2);
  expect(after.decks[1].cards).toHaveLength(1);
  expect(after.decks[1].cards[0].en).toBe('overflow phrase');
});

test('nowy zestaw ma w nazwie date utworzenia', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');

  const library = await readLibrary(page);
  expect(library.decks[1].name).toMatch(/Zestaw 2 \(\d{4}-\d{2}-\d{2}\)/);
});

test('przelaczanie miedzy zestawami pokazuje wlasciwe fiszki', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');
  await expect(page.getByTestId('card-front')).toContainText('overflow phrase');

  await page.getByTestId('deck-tab-1').click();
  await expect(page.getByTestId('card-counter')).toContainText('1 / 100');
  await expect(page.getByTestId('card-front')).toContainText('seed word 0');

  await page.getByTestId('deck-tab-2').click();
  await expect(page.getByTestId('card-counter')).toContainText('1 / 1');
  await expect(page.getByTestId('card-front')).toContainText('overflow phrase');
});

test('podzial na zestawy przezywa przeladowanie', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();

  await page.reload();

  await expect(page.getByTestId('deck-tab-1')).toBeVisible();
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('101');
});

test('po usunieciu fiszki z zestawu 1 nowe fiszki nadal ida do zestawu 2', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'first overflow');
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();

  await page.getByTestId('deck-tab-1').click();
  await page.getByTestId('btn-delete').click();
  await expect(page.getByTestId('total-count')).toContainText('100');

  await addPhrase(page, 'second overflow');
  await expect(page.getByTestId('total-count')).toContainText('101');

  const library = await readLibrary(page);
  expect(library.decks).toHaveLength(2);
  expect(library.decks[0].cards).toHaveLength(99);
  expect(library.decks[1].cards.map((c: { en: string }) => c.en)).toEqual([
    'first overflow',
    'second overflow',
  ]);
});

test('duplikat jest wykrywany miedzy zestawami', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();

  await addPhrase(page, 'seed word 7');

  await expect(page.getByTestId('status')).toContainText(/duplikat|juz|masz/i);
  await expect(page.getByTestId('total-count')).toContainText('101');
});

test('pusta aplikacja pokazuje pusty stan, nie zestaw widmo', async ({ page }) => {
  await freshPage(page);

  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('0');
});

test('licznik u gory zgadza sie z suma fiszek na zakladkach', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();

  const liczniki = await page.getByTestId('deck-tabs').locator('.deck-tab-count').allTextContents();
  const suma = liczniki.reduce((acc, text) => acc + Number(text), 0);

  expect(liczniki).toEqual(['100', '1']);
  expect(suma).toBe(101);
  await expect(page.getByTestId('total-count')).toHaveText('101 fiszek - zestaw 2, 1/100');
});

test('licznik pokazuje pojemnosc najnowszego zestawu takze przy jednym zestawie', async ({
  page,
}) => {
  await seedFullDeck(page, 100);

  await expect(page.getByTestId('total-count')).toHaveText('100 fiszek - zestaw 1, 100/100');
  await expect(page.getByTestId('deck-tab-1')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('deck-tab-2')).toHaveCount(0);
});

test('usuniecie wszystkich fiszek z zestawu 2 zostawia pusta zakladke', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();

  await page.getByTestId('deck-tab-2').click();
  await page.getByTestId('btn-delete').click();

  // Pusta zakladka zostaje swiadomie: zestaw 2 nadal zbiera nowe fiszki, a sam
  // podzial na setki ma byc widoczny takze wtedy, gdy zestaw chwilowo swieci pustka.
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();
  await expect(page.getByTestId('deck-tab-2').locator('.deck-tab-count')).toHaveText('0');
  await expect(page.getByTestId('total-count')).toHaveText('100 fiszek - zestaw 2, 0/100');
  await expect(page.getByTestId('empty-state')).toBeVisible();
});

test('nowa fiszka po oprozneniu zestawu 2 wraca do zestawu 2', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');
  await page.getByTestId('deck-tab-2').click();
  await page.getByTestId('btn-delete').click();
  await expect(page.getByTestId('total-count')).toContainText('100');

  await addPhrase(page, 'druga proba');

  const library = await readLibrary(page);
  expect(library.decks).toHaveLength(2);
  expect(library.decks[1].cards.map((c: { en: string }) => c.en)).toEqual(['druga proba']);
});

test('zasiany pelny zestaw przezywa wolna odpowiedz skarbca', async ({ page }) => {
  // Pierwsze wejscie na strone synchronizuje sie ze skarbcem asynchronicznie. Gdy ta
  // odpowiedz przyjdzie po zasianiu fiszek, zapis z synchronizacji nie moze ich zdmuchnac.
  await page.route('**/api/library', async (route) => {
    if (route.request().method() === 'GET') await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });

  await seedFullDeck(page, 100);

  await expect(page.getByTestId('total-count')).toContainText('100 fiszek');
  await expect(page.getByTestId('deck-tab-1').locator('.deck-tab-count')).toHaveText('100');
  const library = await readLibrary(page);
  expect(library.decks[0].cards).toHaveLength(100);
});
