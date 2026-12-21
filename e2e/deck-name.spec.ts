import { test, expect, type Page } from '@playwright/test';
import {
  addManualCard,
  freshPage,
  openDeckMenu,
  readLibrary,
  renameDeckTo,
  seedFullDeck,
} from './helpers';

// Wspolny helper skarbca opisuje tylko fiszki, a tu sprawdzamy nazwe zestawu.
const vaultDeckName = async (page: Page) => {
  const response = await page.request.get('/api/library');
  if (response.status() === 204) return null;
  const snapshot = (await response.json()) as { library: { decks: { name: string }[] } };
  return snapshot.library.decks[0].name;
};

test.beforeEach(async ({ page }) => {
  await freshPage(page);
  await addManualCard(page, 'dog', 'pies');
});

test('zakladka pokazuje nazwe zestawu nadana przy utworzeniu', async ({ page }) => {
  await expect(page.getByTestId('deck-name')).toContainText(/Zestaw 1 \(\d{4}-\d{2}-\d{2}\)/);
});

test('nowa nazwa zestawu widac na zakladce od razu', async ({ page }) => {
  await renameDeckTo(page, 'czasowniki');

  await expect(page.getByTestId('deck-name')).toHaveText('czasowniki');
  await expect(page.getByTestId('input-deck-name')).toHaveCount(0);
});

test('nowa nazwa zestawu przezywa przeladowanie strony', async ({ page }) => {
  await renameDeckTo(page, 'moje idiomy');
  await expect(page.getByTestId('deck-name')).toHaveText('moje idiomy');

  await page.reload();

  await expect(page.getByTestId('deck-name')).toHaveText('moje idiomy');
  const library = await readLibrary(page);
  expect(library.decks[0].name).toBe('moje idiomy');
});

test('nowa nazwa zestawu trafia do kopii na dysku', async ({ page }) => {
  await renameDeckTo(page, 'slowka z lekcji');

  await expect.poll(() => vaultDeckName(page)).toBe('slowka z lekcji');
});

test('przycisk zapisu zatwierdza nazwe tak samo jak Enter', async ({ page }) => {
  await openDeckMenu(page);
  await page.getByTestId('btn-rename-deck').click();
  await page.getByTestId('input-deck-name').fill('przymiotniki');
  await page.getByTestId('btn-rename-save').click();

  await expect(page.getByTestId('deck-name')).toHaveText('przymiotniki');
});

test('Escape anuluje edycje i przywraca poprzednia nazwe', async ({ page }) => {
  await renameDeckTo(page, 'pierwsza nazwa');

  await openDeckMenu(page);
  await page.getByTestId('btn-rename-deck').click();
  await page.getByTestId('input-deck-name').fill('druga nazwa');
  await page.getByTestId('input-deck-name').press('Escape');

  await expect(page.getByTestId('input-deck-name')).toHaveCount(0);
  await expect(page.getByTestId('deck-name')).toHaveText('pierwsza nazwa');

  await page.reload();
  await expect(page.getByTestId('deck-name')).toHaveText('pierwsza nazwa');
});

test('anulowanie przyciskiem zostawia poprzednia nazwe', async ({ page }) => {
  await renameDeckTo(page, 'pierwsza nazwa');

  await openDeckMenu(page);
  await page.getByTestId('btn-rename-deck').click();
  await page.getByTestId('input-deck-name').fill('druga nazwa');
  await page.getByTestId('btn-rename-cancel').click();

  await expect(page.getByTestId('deck-name')).toHaveText('pierwsza nazwa');
});

test('pusta nazwa nie czysci nazwy zestawu', async ({ page }) => {
  await renameDeckTo(page, 'pierwsza nazwa');

  await renameDeckTo(page, '   ');

  await expect(page.getByTestId('deck-name')).toHaveText('pierwsza nazwa');
  await page.reload();
  const library = await readLibrary(page);
  expect(library.decks[0].name).toBe('pierwsza nazwa');
});

test('nazwa dluzsza od limitu jest przycinana do limitu', async ({ page }) => {
  await renameDeckTo(page, 'x'.repeat(90));

  const library = await readLibrary(page);
  expect(library.decks[0].name).toHaveLength(60);
});

test('zmiana nazwy nie rusza fiszek w zestawie', async ({ page }) => {
  await renameDeckTo(page, 'nazwa po zmianie');

  await expect(page.getByTestId('card-front')).toContainText('dog');
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('bez prawego klikniecia nie ma przycisku zmiany nazwy', async ({ page }) => {
  await expect(page.getByTestId('btn-rename-deck')).toHaveCount(0);
  await expect(page.getByTestId('deck-menu')).toHaveCount(0);
  await expect(page.getByTestId('deck-name')).toHaveCount(1);
});

test('prawy klik otwiera menu, Escape je zamyka', async ({ page }) => {
  await openDeckMenu(page);
  await expect(page.getByTestId('btn-rename-deck')).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page.getByTestId('deck-menu')).toHaveCount(0);
  await expect(page.getByTestId('input-deck-name')).toHaveCount(0);
});

test('konsola przegladarki jest czysta przy zmianie nazwy zestawu', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') problems.push(msg.text());
  });
  page.on('pageerror', (err) => problems.push(err.message));

  await renameDeckTo(page, 'czysta konsola');
  await expect(page.getByTestId('deck-name')).toHaveText('czysta konsola');
  await openDeckMenu(page);
  await page.getByTestId('btn-rename-deck').click();
  await page.getByTestId('input-deck-name').press('Escape');
  await page.reload();
  await expect(page.getByTestId('deck-name')).toHaveText('czysta konsola');

  expect(problems).toEqual([]);
});

/* --- menu kontekstowe przy krawedzi okna --- */

/**
 * Prawdziwy prawy klik trafia tylko w obszar zakladki, a tu chodzi o zachowanie menu
 * przy samej krawedzi okna, wiec wspolrzedne podajemy wprost. Droga przez reacta i CSS
 * jest ta sama, a rozmiar menu mierzymy juz na wyrenderowanym elemencie.
 * Playwrightowy dispatchEvent gubi clientX i clientY, dlatego zdarzenie sklada strona.
 */
const otworzMenuWPunkcie = async (page: Page, x: number, y: number) => {
  await page.evaluate(
    ({ x, y }) => {
      document.querySelector('[data-testid="deck-tab-1"]')!.dispatchEvent(
        new MouseEvent('contextmenu', { clientX: x, clientY: y, bubbles: true, cancelable: true }),
      );
    },
    { x, y },
  );
  await page.getByTestId('deck-menu').waitFor();
};

/** Menu wjezdza animacja skalowania, wiec przed pomiarem trzeba ja przeczekac. */
const menuWOknie = async (page: Page) => {
  await page.waitForTimeout(400);
  const box = (await page.getByTestId('deck-menu').boundingBox())!;
  return { lewa: box.x, gora: box.y, prawa: box.x + box.width, dol: box.y + box.height };
};

test('menu przy prawej krawedzi okna nie wychodzi za nia', async ({ page }) => {
  const okno = page.viewportSize()!;

  await otworzMenuWPunkcie(page, okno.width - 3, 120);

  const m = await menuWOknie(page);
  expect(m.prawa).toBeLessThanOrEqual(okno.width);
  expect(m.lewa).toBeGreaterThanOrEqual(0);
});

test('menu przy dolnej krawedzi okna nie wychodzi za nia', async ({ page }) => {
  const okno = page.viewportSize()!;

  await otworzMenuWPunkcie(page, 120, okno.height - 3);

  const m = await menuWOknie(page);
  expect(m.dol).toBeLessThanOrEqual(okno.height);
  expect(m.gora).toBeGreaterThanOrEqual(0);
});

test('menu przy samym naroznku okna nadal da sie kliknac', async ({ page }) => {
  const okno = page.viewportSize()!;

  await otworzMenuWPunkcie(page, okno.width - 1, okno.height - 1);
  await page.getByTestId('btn-rename-deck').click();

  await expect(page.getByTestId('input-deck-name')).toBeVisible();
});

test('przewiniecie zrobione przez przegladarke nie zamyka otwartego menu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openDeckMenu(page);

  // Przegladarka dociaga elementy do widoku sama, np. przy nadawaniu focusu. Takie
  // przewiniecie nie moze zdmuchnac menu, bo wtedy opcji nie da sie kliknac.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

  await expect(page.getByTestId('deck-menu')).toBeVisible();
  await page.getByTestId('btn-rename-deck').click();
  await expect(page.getByTestId('input-deck-name')).toBeVisible();
});

/* --- klawiatura --- */

test('zmiana nazwy przechodzi sama klawiatura', async ({ page }) => {
  await page.getByTestId('deck-tab-1').focus();
  await page.keyboard.press('ContextMenu');
  await expect(page.getByTestId('deck-menu')).toBeVisible();

  await page.keyboard.press('Enter');
  await page.getByTestId('input-deck-name').press('ControlOrMeta+a');
  await page.keyboard.type('bez myszki');
  await page.keyboard.press('Enter');

  await expect(page.getByTestId('deck-name')).toHaveText('bez myszki');
  await expect(page.getByTestId('deck-tab-1')).toBeFocused();
});

test('Escape w menu oddaje focus zakladce', async ({ page }) => {
  await page.getByTestId('deck-tab-1').focus();
  await page.keyboard.press('ContextMenu');
  await expect(page.getByTestId('deck-menu')).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page.getByTestId('deck-menu')).toHaveCount(0);
  await expect(page.getByTestId('deck-tab-1')).toBeFocused();
});

test('Escape w polu nazwy oddaje focus zakladce', async ({ page }) => {
  await openDeckMenu(page);
  await page.getByTestId('btn-rename-deck').click();
  await page.getByTestId('input-deck-name').press('Escape');

  await expect(page.getByTestId('deck-tab-1')).toBeFocused();
});

/* --- nazwy nietypowe --- */

test('bardzo dluga nazwa nie rozpycha ukladu na waskim ekranie', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });

  await renameDeckTo(page, 'x'.repeat(60));
  await expect(page.getByTestId('deck-name')).toBeVisible();

  const szerokosci = await page.evaluate(() => ({
    strona: document.documentElement.scrollWidth,
    okno: document.documentElement.clientWidth,
  }));
  expect(szerokosci.strona).toBeLessThanOrEqual(szerokosci.okno);

  const box = (await page.getByTestId('deck-tab-1').boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(375);
});

test('nazwa ze znacznikami HTML zostaje tekstem i nie uruchamia skryptu', async ({ page }) => {
  const bledy: string[] = [];
  page.on('pageerror', (err) => bledy.push(err.message));

  await renameDeckTo(page, '<script>window.zepsute=1</script>');

  await expect(page.getByTestId('deck-name')).toHaveText('<script>window.zepsute=1</script>');
  expect(await page.evaluate(() => 'zepsute' in window)).toBe(false);
  expect(bledy).toEqual([]);
});

test('dwa zestawy moga nosic te sama nazwe', async ({ page }) => {
  await seedFullDeck(page, 100);
  await addManualCard(page, 'overflow', 'przelew');
  await expect(page.getByTestId('deck-tab-2')).toBeVisible();
  await renameDeckTo(page, 'ta sama nazwa');

  await openDeckMenu(page, 2);
  await page.getByTestId('btn-rename-deck').click();
  await page.getByTestId('input-deck-name').fill('ta sama nazwa');
  await page.getByTestId('input-deck-name').press('Enter');

  const library = await readLibrary(page);
  expect(library.decks.map((d: { name: string }) => d.name)).toEqual([
    'ta sama nazwa',
    'ta sama nazwa',
  ]);
});

test('zmiana nazwy nie rusza wyboru zestawu', async ({ page }) => {
  await renameDeckTo(page, 'pierwszy');

  await expect(page.getByTestId('deck-tab-1')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('card-front')).toContainText('dog');
});
