import { test, expect } from '@playwright/test';
import { freshPage, addPhrase, addManualCard, readLibrary, seedFullDeck } from './helpers';

const threeCards = async (page: import('@playwright/test').Page) => {
  await freshPage(page);
  for (const phrase of ['alpha one', 'beta two', 'gamma three']) {
    await addPhrase(page, phrase);
    await expect(page.getByTestId('card-front')).toContainText(phrase);
  }
};

test('klik odwraca fiszke na polski i wraca na angielski', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('btn-prev').click();
  await page.getByTestId('btn-prev').click();

  await expect(page.getByTestId('card-front')).toContainText('alpha one');
  await expect(page.getByTestId('card-back')).toBeHidden();

  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toContainText('[PL] alpha one');

  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toBeHidden();
  await expect(page.getByTestId('card-front')).toContainText('alpha one');
});

test('przyciski przechodza po fiszkach jak po kartkach', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('btn-prev').click();
  await page.getByTestId('btn-prev').click();
  await expect(page.getByTestId('card-counter')).toContainText('1 / 3');

  await page.getByTestId('btn-next').click();
  await expect(page.getByTestId('card-front')).toContainText('beta two');
  await expect(page.getByTestId('card-counter')).toContainText('2 / 3');

  await page.getByTestId('btn-prev').click();
  await expect(page.getByTestId('card-front')).toContainText('alpha one');
});

test('strzalki klawiatury przechodza po fiszkach', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('review-root').click();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('card-front')).toContainText('alpha one');

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('card-front')).toContainText('beta two');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('card-front')).toContainText('gamma three');
});

test('nastepna fiszka zawsze wraca na strone angielska', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('btn-prev').click();
  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toBeVisible();

  await page.getByTestId('btn-next').click();

  await expect(page.getByTestId('card-back')).toBeHidden();
  await expect(page.getByTestId('card-front')).toContainText('gamma three');
});

test('nawigacja nie wychodzi poza zakres zestawu', async ({ page }) => {
  await threeCards(page);
  const root = page.getByTestId('review-root');

  // Na ostatniej fiszce przycisk jest wylaczony, wiec zakres sprawdzamy klawiatura:
  // klikniecia w wylaczony przycisk uzytkownik i tak nie wykona.
  await expect(page.getByTestId('card-counter')).toContainText('3 / 3');
  await expect(page.getByTestId('btn-next')).toBeDisabled();
  for (let i = 0; i < 3; i++) await root.press('ArrowRight');
  await expect(page.getByTestId('card-counter')).toContainText('3 / 3');
  await expect(page.getByTestId('card-front')).toContainText('gamma three');

  for (let i = 0; i < 2; i++) await page.getByTestId('btn-prev').click();
  await expect(page.getByTestId('card-counter')).toContainText('1 / 3');
  await expect(page.getByTestId('btn-prev')).toBeDisabled();
  for (let i = 0; i < 3; i++) await root.press('ArrowLeft');
  await expect(page.getByTestId('card-counter')).toContainText('1 / 3');
  await expect(page.getByTestId('card-front')).toContainText('alpha one');
});

test('swipe przesuwa fiszki jak kartki ksiazki', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('btn-prev').click();
  await page.getByTestId('btn-prev').click();
  await expect(page.getByTestId('card-front')).toContainText('alpha one');

  const card = page.getByTestId('card');
  const box = (await card.boundingBox())!;
  const midY = box.y + box.height / 2;

  await page.mouse.move(box.x + box.width - 20, midY);
  await page.mouse.down();
  await page.mouse.move(box.x + 20, midY, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId('card-front')).toContainText('beta two');

  await page.mouse.move(box.x + 20, midY);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, midY, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId('card-front')).toContainText('alpha one');
});

test('male przesuniecie nie zmienia fiszki', async ({ page }) => {
  await threeCards(page);
  const card = page.getByTestId('card');
  const box = (await card.boundingBox())!;
  const midY = box.y + box.height / 2;
  const startX = box.x + box.width / 2;

  await page.mouse.move(startX, midY);
  await page.mouse.down();
  await page.mouse.move(startX - 20, midY, { steps: 5 });
  await page.mouse.up();

  await expect(page.getByTestId('card-front')).toContainText('gamma three');
  await expect(page.getByTestId('card-counter')).toContainText('3 / 3');
});

test('usuniecie fiszki jest trwale po przeladowaniu', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('btn-prev').click();
  await expect(page.getByTestId('card-front')).toContainText('beta two');

  await page.getByTestId('btn-delete').click();

  await expect(page.getByTestId('total-count')).toContainText('2');
  await page.reload();
  const library = await readLibrary(page);
  expect(library.decks[0].cards.map((c: { en: string }) => c.en)).toEqual([
    'alpha one',
    'gamma three',
  ]);
});

test('usuniecie ostatniej fiszki w kolejnosci nie wywala widoku', async ({ page }) => {
  await threeCards(page);
  await expect(page.getByTestId('card-counter')).toContainText('3 / 3');

  await page.getByTestId('btn-delete').click();

  await expect(page.getByTestId('card-counter')).toContainText('2 / 2');
  await expect(page.getByTestId('card-front')).toContainText('beta two');
});

test('usuniecie wszystkich fiszek pokazuje pusty stan', async ({ page }) => {
  await freshPage(page);
  await addPhrase(page, 'only one');
  await expect(page.getByTestId('card-front')).toContainText('only one');

  await page.getByTestId('btn-delete').click();

  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('0');
});

test('gwiazdka na fiszce jest trwala', async ({ page }) => {
  await freshPage(page);
  await addPhrase(page, 'starred phrase');

  await page.getByTestId('btn-star').click();
  await page.reload();

  const library = await readLibrary(page);
  expect(library.decks[0].cards[0].starred).toBe(true);
});

/**
 * Zwraca, o ile pikseli tresc fiszki wystaje poza jej krawedzie. Karta ma overflow
 * hidden, wiec tekst, ktory nie zawija, nie rozpycha widoku, tylko po cichu znika.
 */
const wystajacaTresc = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const root = document.querySelector('[data-testid="review-root"]')!;
    const card = document.querySelector('[data-testid="card"]')!;
    const box = card.getBoundingClientRect();
    const parts = [...card.querySelectorAll('p')];
    return {
      karta: card.scrollWidth - card.clientWidth,
      przeglad: root.scrollWidth - root.clientWidth,
      teksty: parts.map((part) => {
        const rect = part.getBoundingClientRect();
        return Math.max(box.left - rect.left, rect.right - box.right, box.top - rect.top);
      }),
    };
  });

test('dlugi nieprzerwany tekst nie wychodzi z fiszki', async ({ page }) => {
  await freshPage(page);
  await addManualCard(page, 'a'.repeat(300), 'b'.repeat(300));
  await page.getByTestId('btn-flip').click();
  await expect(page.getByTestId('card-back')).toBeVisible();

  const miara = await wystajacaTresc(page);
  expect(miara.karta).toBeLessThanOrEqual(1);
  expect(miara.przeglad).toBeLessThanOrEqual(1);
  for (const wystaje of miara.teksty) expect(wystaje).toBeLessThanOrEqual(1);
});

test('dlugie zdanie z notka i doslownym tlumaczeniem miesci sie na fiszce', async ({ page }) => {
  await freshPage(page);
  const zdanie = 'a long english sentence about nothing in particular '.repeat(6).trim();
  await addPhrase(page, zdanie);
  await page.getByTestId('btn-flip').click();
  await expect(page.getByTestId('card-note')).toBeVisible();

  const miara = await wystajacaTresc(page);
  expect(miara.karta).toBeLessThanOrEqual(1);
  expect(miara.przeglad).toBeLessThanOrEqual(1);
  for (const wystaje of miara.teksty) expect(wystaje).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('card-counter')).toBeVisible();
  await expect(page.getByTestId('btn-delete')).toBeVisible();
});

test('usuniecie odwroconej fiszki nie odslania odpowiedzi nastepnej', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('btn-prev').click();
  await expect(page.getByTestId('card-front')).toContainText('beta two');
  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toContainText('[PL] beta two');

  await page.getByTestId('btn-delete').click();

  await expect(page.getByTestId('card-front')).toContainText('gamma three');
  await expect(page.getByTestId('card-back')).toBeHidden();
});

test('tresc fiszki ze znacznikami html zostaje tekstem', async ({ page }) => {
  await freshPage(page);
  await addManualCard(page, '<b>bold</b>', '<script>window.zepsute=1</script>');
  await page.getByTestId('btn-flip').click();

  await expect(page.getByTestId('card-front')).toHaveText('<b>bold</b>');
  const zepsute = await page.evaluate(
    () => (window as unknown as { zepsute?: number }).zepsute ?? null,
  );
  expect(zepsute).toBeNull();
  expect(await page.getByTestId('card').locator('b, script, img').count()).toBe(0);
});

test('przesuniecie i powrot do punktu startu nie odwraca fiszki', async ({ page }) => {
  await threeCards(page);
  const card = page.getByTestId('card');
  const box = (await card.boundingBox())!;
  const midY = box.y + box.height / 2;
  const startX = box.x + box.width / 2;

  await page.mouse.move(startX, midY);
  await page.mouse.down();
  await page.mouse.move(startX - 90, midY, { steps: 6 });
  await page.mouse.move(startX, midY, { steps: 6 });
  await page.mouse.up();

  await expect(page.getByTestId('card-back')).toBeHidden();
  await expect(page.getByTestId('card-counter')).toContainText('3 / 3');
});

test('skroty przegladania nie dzialaja w polu czesci mowy', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('btn-prev').click();
  await page.getByTestId('btn-prev').click();
  await expect(page.getByTestId('card-counter')).toContainText('1 / 3');

  await page.getByTestId('btn-manual-add').click();
  await page.getByTestId('select-manual-pos').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(' ');

  await expect(page.getByTestId('card-counter')).toContainText('1 / 3');
  await expect(page.getByTestId('card-back')).toBeHidden();
});

test('przelaczenie zestawu resetuje pozycje i strone fiszki', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addPhrase(page, 'overflow phrase');
  await expect(page.getByTestId('card-front')).toContainText('overflow phrase');
  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toBeVisible();

  await page.getByTestId('deck-tab-1').click();

  await expect(page.getByTestId('card-counter')).toContainText('1 / 100');
  await expect(page.getByTestId('card-front')).toContainText('seed word 0');
  await expect(page.getByTestId('card-back')).toBeHidden();
});

test('powrot z nauki pokazuje fiszke na stronie angielskiej', async ({ page }) => {
  await threeCards(page);
  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toBeVisible();

  await page.getByTestId('btn-study').click();
  await page.getByTestId('btn-study-exit').click();

  await expect(page.getByTestId('card-counter')).toContainText('1 / 3');
  await expect(page.getByTestId('card-back')).toBeHidden();
});

test('podwojne przelaczenie gwiazdki wraca do stanu bez gwiazdki', async ({ page }) => {
  await freshPage(page);
  await addPhrase(page, 'starred twice');

  const star = page.getByTestId('btn-star');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'false');

  await page.reload();
  const library = await readLibrary(page);
  expect(library.decks[0].cards[0].starred).toBe(false);
  await expect(page.getByTestId('btn-star')).toHaveAttribute('aria-pressed', 'false');
});
