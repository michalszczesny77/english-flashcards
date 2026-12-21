import { test, expect, type Page } from '@playwright/test';
import { addManualCard, clearVault, readLibrary, readVault } from './helpers';
import { STAMP_KEY, STORAGE_KEY } from '../src/types';

/**
 * Sadzi zestaw wprost w localStorage: tryb nauki testujemy na znanym, malym zestawie,
 * a dodawanie kazdej fiszki przez tlumaczenie tylko wydluzaloby test. Razem z zestawem
 * znika znacznik czasu zapisany przez pierwsze wejscie na strone: biblioteka bez
 * znacznika jest dla planSync zrodlem prawdy, wiec zasianych fiszek nie nadpisze
 * wlasnie wyczyszczona kopia z dysku.
 */
const seedStudyDeck = async (page: Page, words: string[]) => {
  await clearVault(page);
  await page.goto('/');
  // Pierwsze wejscie dociaga kopie z dysku i dopiero po niej przestaje pisac po
  // localStorage. Zasiew przed koncem tej synchronizacji bywal nadpisywany pusta
  // kopia, a znacznikiem rozpoznajemy, ze juz sie zakonczyla.
  await page.waitForFunction((key) => window.localStorage.getItem(key) !== null, STAMP_KEY);
  await page.evaluate(
    ({ key, stampKey, words }) => {
      const library = {
        version: 1,
        decks: [
          {
            id: 'study-deck-1',
            index: 1,
            name: 'Zestaw 1 (2026-11-04)',
            createdAt: '2026-11-04T10:00:00.000Z',
            cards: words.map((en, i) => ({
              id: `study-${i}`,
              en,
              pl: `[PL] ${en}`,
              kind: 'word',
              createdAt: '2026-11-04T10:00:00.000Z',
              starred: false,
              mastery: { state: 'new', streak: 0, wrong: 0, lastSeenAt: null },
            })),
          },
        ],
      };
      window.localStorage.setItem(key, JSON.stringify(library));
      window.localStorage.removeItem(stampKey);
    },
    { key: STORAGE_KEY, stampKey: STAMP_KEY, words },
  );
  await page.reload();
  await page.getByTestId('btn-study').click();
  await expect(page.getByTestId('study-root')).toBeVisible();
};

const front = (page: Page) => page.getByTestId('study-front').innerText();

/** Klika wskazana odpowiedz do konca rundy i zwraca kolejnosc, w jakiej padly karty. */
const playRound = async (page: Page, answer: 'know' | 'dont') => {
  const seen: string[] = [];
  const button = page.getByTestId(answer === 'know' ? 'btn-know' : 'btn-dont-know');
  while (await page.getByTestId('study-card').isVisible()) {
    seen.push(await front(page));
    await button.click();
  }
  return seen;
};

test('umiem na kazdej karcie konczy sesje w jednej rundzie', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await seedStudyDeck(page, ['alpha one', 'beta two', 'gamma three']);
  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 0 / 3');

  const seen = await playRound(page, 'know');

  expect(seen).toHaveLength(3);
  expect([...seen].sort()).toEqual(['alpha one', 'beta two', 'gamma three']);
  const done = page.getByTestId('study-done');
  await expect(done).toContainText('opanowane 3 / 3');
  await expect(done).toContainText('pierwszy strzal: 3 / 3');
  await expect(done).toContainText('rundy: 1');
  await expect(page.getByTestId('btn-know')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('karta nie umiem wraca, karta umiem wypada z rotacji', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two', 'gamma three']);

  const first = await front(page);
  await page.getByTestId('btn-dont-know').click();
  const second = await front(page);
  await page.getByTestId('btn-know').click();
  const third = await front(page);
  await page.getByTestId('btn-know').click();

  const recap = page.getByTestId('study-recap');
  await expect(recap).toContainText('runda 1 zakonczona');
  await expect(recap).toContainText('umiem: 2, nie umiem: 1');
  await expect(recap).toContainText('zostalo do powtorki: 1');

  await page.getByTestId('btn-study-next-round').click();
  await expect(page.getByTestId('study-round')).toHaveText('runda 2, karta 1 z 1');
  expect(await front(page)).toBe(first);
  expect([second, third]).not.toContain(await front(page));

  // Karta pomylona potrzebuje dwoch poprawnych pod rzad, wiec jedno umiem nie konczy sesji.
  await page.getByTestId('btn-know').click();
  await expect(page.getByTestId('study-recap')).toContainText('jeszcze 1 poprawna');
  await page.getByTestId('btn-study-next-round').click();
  expect(await front(page)).toBe(first);

  await page.getByTestId('btn-know').click();
  await expect(page.getByTestId('study-done')).toContainText('opanowane 3 / 3');
  await expect(page.getByTestId('study-done')).toContainText('pierwszy strzal: 2 / 3');
  await expect(page.getByTestId('study-done')).toContainText('rundy: 3');
});

test('kazda runda ma inna kolejnosc kart', async ({ page }) => {
  const words = Array.from({ length: 10 }, (_, i) => `word number ${i}`);
  await seedStudyDeck(page, words);

  const firstOrder = await playRound(page, 'dont');
  await page.getByTestId('btn-study-next-round').click();
  const secondOrder = await playRound(page, 'dont');

  expect([...firstOrder].sort()).toEqual([...words].sort());
  expect([...secondOrder].sort()).toEqual([...words].sort());
  expect(secondOrder).not.toEqual(firstOrder);
  expect(secondOrder[0]).not.toBe(firstOrder[firstOrder.length - 1]);
});

test('postep sesji przezywa przeladowanie strony', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two', 'gamma three', 'delta four']);

  await page.getByTestId('btn-know').click();
  await page.getByTestId('btn-dont-know').click();
  await page.getByTestId('study-card').click();
  await expect(page.getByTestId('study-back')).toBeVisible();

  const shown = await front(page);
  const round = await page.getByTestId('study-round').innerText();

  await page.reload();

  await expect(page.getByTestId('study-root')).toBeVisible();
  expect(await front(page)).toBe(shown);
  await expect(page.getByTestId('study-round')).toHaveText(round);
  await expect(page.getByTestId('study-back')).toHaveCount(0);
  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 1 / 4');

  const library = await readLibrary(page);
  const cards = library.decks[0].cards as { mastery: { state: string; wrong: number } }[];
  expect(cards.filter((c) => c.mastery.state === 'known')).toHaveLength(1);
  expect(cards.filter((c) => c.mastery.wrong === 1)).toHaveLength(1);
});

test('ucz sie od nowa czysci postep i startuje runde pierwsza', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);

  await playRound(page, 'know');
  await expect(page.getByTestId('study-done')).toBeVisible();

  await page.getByTestId('btn-study-restart').click();

  await expect(page.getByTestId('study-round')).toHaveText('runda 1, karta 1 z 2');
  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 0 / 2');
  const library = await readLibrary(page);
  const cards = library.decks[0].cards as { mastery: { state: string } }[];
  expect(cards.every((c) => c.mastery.state === 'new')).toBe(true);
});

test('wyjscie z nauki wraca do przegladania fiszek', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);

  await page.getByTestId('btn-study-exit').click();

  await expect(page.getByTestId('review-root')).toBeVisible();
  await expect(page.getByTestId('study-root')).toHaveCount(0);
  await expect(page.getByTestId('btn-study')).toBeVisible();
});

test('spacja odwraca fiszke, strzalki odpowiadaja za przyciski', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two', 'gamma three']);

  // Po wejsciu w nauke nie klikamy w nic: skroty maja dzialac od razu.
  const shown = await front(page);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('study-back')).toContainText(`[PL] ${shown}`);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('study-back')).toHaveCount(0);

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 1 / 3');
  await expect(page.getByTestId('study-round')).toHaveText('runda 1, karta 2 z 3');

  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 1 / 3');
  await expect(page.getByTestId('study-round')).toHaveText('runda 1, karta 3 z 3');

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('study-recap')).toContainText('umiem: 2, nie umiem: 1');
  await expect(page.getByTestId('study-keys')).toHaveCount(0);
});

test('skroty nie przeklikuja podsumowania rundy', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);

  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('study-recap')).toBeVisible();

  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');

  await expect(page.getByTestId('study-recap')).toContainText('umiem: 0, nie umiem: 2');
  await expect(page.getByTestId('study-card')).toHaveCount(0);
});

test('tryb nauki nie ma czym tlumaczyc ani dodawac fiszek', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);

  await expect(page.getByTestId('input-en')).toHaveCount(0);
  await expect(page.getByTestId('btn-translate')).toHaveCount(0);
  await expect(page.getByTestId('btn-manual-add')).toHaveCount(0);
  await expect(page.getByTestId('input-manual-en')).toHaveCount(0);
  await expect(page.getByTestId('total-count')).toHaveCount(0);
  await expect(page.getByTestId('deck-tabs')).toHaveCount(0);
  await expect(page.getByTestId('input-import')).toHaveCount(0);

  await page.getByTestId('btn-study-exit').click();

  await expect(page.getByTestId('input-en')).toBeVisible();
  await expect(page.getByTestId('btn-manual-add')).toBeVisible();
  await expect(page.getByTestId('total-count')).toBeVisible();
  await expect(page.getByTestId('deck-tabs')).toBeVisible();
  await expect(page.getByTestId('input-import')).toBeAttached();
});

test('przytrzymana strzalka w prawo nie przeklikuje calego zestawu', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two', 'gamma three']);

  // Kolejne down na tym samym klawiszu to autorepeat: przegladarka ustawia w nich repeat.
  for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');

  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 1 / 3');
  await expect(page.getByTestId('study-round')).toHaveText('runda 1, karta 2 z 3');
});

test('przytrzymana spacja nie migoce tlumaczeniem', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);
  const shown = await front(page);

  for (let i = 0; i < 4; i++) await page.keyboard.down('Space');
  await page.keyboard.up('Space');

  await expect(page.getByTestId('study-back')).toContainText(`[PL] ${shown}`);
  await expect(page.getByTestId('study-round')).toHaveText('runda 1, karta 1 z 2');
});

test('po wyjsciu z nauki klawisze nie odpowiadaja w tle', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);

  await page.getByTestId('btn-study-exit').click();
  await expect(page.getByTestId('review-root')).toBeVisible();
  for (const key of ['ArrowRight', 'ArrowLeft', 'Space']) await page.keyboard.press(key);

  const library = await readLibrary(page);
  const cards = library.decks[0].cards as { mastery: { state: string; lastSeenAt: string | null } }[];
  expect(cards.every((c) => c.mastery.state === 'new' && c.mastery.lastSeenAt === null)).toBe(true);
});

test('przeladowanie na podsumowaniu i na koncu wraca na ten sam ekran', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);

  await playRound(page, 'dont');
  await expect(page.getByTestId('study-recap')).toContainText('umiem: 0, nie umiem: 2');
  await page.reload();
  await expect(page.getByTestId('study-recap')).toContainText('umiem: 0, nie umiem: 2');

  await page.getByTestId('btn-study-next-round').click();
  await playRound(page, 'know');
  await page.getByTestId('btn-study-next-round').click();
  await playRound(page, 'know');
  await expect(page.getByTestId('study-done')).toContainText('opanowane 2 / 2');

  await page.reload();
  await expect(page.getByTestId('study-done')).toContainText('opanowane 2 / 2');
  await expect(page.getByTestId('btn-know')).toHaveCount(0);
});

test('fiszka usunieta w trybie pracy wypada z zapisanej sesji', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two', 'gamma three']);

  await page.getByTestId('btn-dont-know').click();
  const shown = await front(page);
  await page.getByTestId('btn-study-exit').click();

  for (let i = 0; i < 3; i++) {
    if ((await page.getByTestId('card-front').innerText()) === shown) break;
    await page.getByTestId('btn-next').click();
  }
  await expect(page.getByTestId('card-front')).toHaveText(shown);
  await page.getByTestId('btn-delete').click();

  await page.getByTestId('btn-study').click();
  await expect(page.getByTestId('study-round')).toHaveText('runda 1, karta 2 z 2');
  expect(await front(page)).not.toBe(shown);
  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 0 / 2');
});

test('odpowiedzi z nauki trafiaja do kopii na dysku', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one', 'beta two']);
  const shown = await front(page);

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('study-progress')).toHaveText('opanowane 1 / 2');

  await expect
    .poll(async () => {
      const vault = await readVault(page);
      const cards = (vault?.library.decks[0]?.cards ?? []) as {
        en: string;
        mastery?: { state: string };
      }[];
      return cards.find((card) => card.en === shown)?.mastery?.state;
    })
    .toBe('known');
});

test('zapamietany tryb nauki nie wrzuca w nauke po dodaniu pierwszej fiszki', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one']);

  // Flaga otwartej nauki zostaje w pamieci przegladarki, a biblioteka schodzi do zera zestawow.
  await clearVault(page);
  await page.evaluate(
    ({ key, stampKey }) => {
      window.localStorage.setItem(key, JSON.stringify({ version: 1, decks: [] }));
      window.localStorage.removeItem(stampKey);
    },
    { key: STORAGE_KEY, stampKey: STAMP_KEY },
  );
  await page.reload();
  await expect(page.getByTestId('empty-state')).toBeVisible();

  await addManualCard(page, 'solo card', 'samotna fiszka');

  await expect(page.getByTestId('review-root')).toBeVisible();
  await expect(page.getByTestId('study-root')).toHaveCount(0);
  await expect(page.getByTestId('btn-study')).toBeVisible();
});

test('zapamietana nauka przy zestawie bez fiszek pokazuje pusty stan', async ({ page }) => {
  await seedStudyDeck(page, ['alpha one']);

  // Zestaw zostaje, ale traci fiszki. Kopia z dysku musi zniknac razem z nimi: pusta
  // biblioteka nie kasuje skarbca, wiec inaczej fiszka wrocilaby z dysku.
  await page.route('**/api/library', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ status: 200, body: JSON.stringify({ savedAt: new Date().toISOString() }) });
  });
  await page.evaluate(
    ({ key, stampKey }) => {
      const library = JSON.parse(window.localStorage.getItem(key) ?? 'null');
      library.decks[0].cards = [];
      window.localStorage.setItem(key, JSON.stringify(library));
      window.localStorage.setItem(stampKey, '2099-01-01T00:00:00.000Z');
    },
    { key: STORAGE_KEY, stampKey: STAMP_KEY },
  );
  await page.reload();

  await expect(page.getByTestId('study-empty')).toBeVisible();
  for (const key of ['ArrowRight', 'ArrowLeft', 'Space']) await page.keyboard.press(key);
  await expect(page.getByTestId('study-empty')).toBeVisible();
  await expect(page.getByTestId('study-card')).toHaveCount(0);

  await page.getByTestId('btn-study-exit').click();
  await expect(page.getByTestId('empty-state')).toBeVisible();
});

test('druga zakladka wchodzi w te sama sesje, nie startuje rundy od nowa', async ({
  page,
  context,
}) => {
  await seedStudyDeck(page, ['alpha one', 'beta two', 'gamma three']);

  await page.getByTestId('btn-know').click();
  const shown = await front(page);
  const round = await page.getByTestId('study-round').innerText();

  const second = await context.newPage();
  await second.goto('/');

  await expect(second.getByTestId('study-root')).toBeVisible();
  expect(await front(second)).toBe(shown);
  await expect(second.getByTestId('study-round')).toHaveText(round);
  await expect(second.getByTestId('study-progress')).toHaveText('opanowane 1 / 3');
  await second.close();
});
