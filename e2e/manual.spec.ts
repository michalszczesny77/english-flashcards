import { test, expect } from '@playwright/test';
import { addManualCard, freshPage, readLibrary, readVault, seedFullDeck } from './helpers';

test.beforeEach(async ({ page }) => {
  await freshPage(page);
});

test('wlasna fiszka powstaje bez jednego zapytania do serwera tlumaczen', async ({ page }) => {
  const translateCalls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/translate')) translateCalls.push(request.url());
  });

  await addManualCard(page, 'dog', 'pies');

  await expect(page.getByTestId('card-front')).toContainText('dog');
  await expect(page.getByTestId('total-count')).toContainText('1');
  expect(translateCalls).toEqual([]);
});

test('wlasna fiszka ma swoje tlumaczenie i czesc mowy na odwrocie', async ({ page }) => {
  await addManualCard(page, 'run', 'biegac', 'verb');

  await page.getByTestId('card').click();

  await expect(page.getByTestId('card-back')).toContainText('biegac');
  await expect(page.getByTestId('card-pos')).toContainText('verb');
});

test('wlasna fiszka jest zapisana jako manual z wybrana czescia mowy', async ({ page }) => {
  await addManualCard(page, 'quickly', 'szybko', 'adverb');

  const library = await readLibrary(page);
  const card = library.decks[0].cards[0];
  expect(card.en).toBe('quickly');
  expect(card.pl).toBe('szybko');
  expect(card.pos).toBe('adverb');
  expect(card.source).toBe('manual');
});

test('domyslna czesc mowy nie wymaga wybierania', async ({ page }) => {
  await addManualCard(page, 'table', 'stol');

  const library = await readLibrary(page);
  expect(library.decks[0].cards[0].pos).toBe('noun');
});

test('puste pola nie tworza fiszki', async ({ page }) => {
  await page.getByTestId('btn-manual-add').click();
  await page.getByTestId('btn-manual-save').click();

  await expect(page.getByTestId('manual-form')).toContainText(/podaj/i);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('total-count')).toContainText('0');
});

test('samo slowo bez tlumaczenia nie tworzy fiszki', async ({ page }) => {
  await addManualCard(page, 'orphan', '   ');

  await expect(page.getByTestId('total-count')).toContainText('0');
});

test('biale znaki wokol wejscia sa obcinane', async ({ page }) => {
  await addManualCard(page, '  dog  ', '  pies  ');

  const library = await readLibrary(page);
  expect(library.decks[0].cards[0].en).toBe('dog');
  expect(library.decks[0].cards[0].pl).toBe('pies');
});

test('duplikat wlasnej fiszki jest zglaszany i nie tworzy drugiej', async ({ page }) => {
  await addManualCard(page, 'dog', 'pies');
  await expect(page.getByTestId('total-count')).toContainText('1');

  await addManualCard(page, 'Dog', 'piesek');

  await expect(page.getByTestId('manual-form')).toContainText(/duplikat/i);
  await expect(page.getByTestId('total-count')).toContainText('1');
  const library = await readLibrary(page);
  expect(library.decks[0].cards).toHaveLength(1);
});

test('po zapisie fokus wraca do pola angielskiego i mozna dodac nastepna', async ({ page }) => {
  await addManualCard(page, 'dog', 'pies');

  await expect(page.getByTestId('manual-form')).toContainText(/dodano/i);
  await expect(page.getByTestId('input-manual-en')).toBeFocused();
  await expect(page.getByTestId('input-manual-en')).toHaveValue('');
  await expect(page.getByTestId('input-manual-pl')).toHaveValue('');

  await addManualCard(page, 'cat', 'kot');
  await expect(page.getByTestId('total-count')).toContainText('2');
});

test('wlasna fiszka przezywa przeladowanie strony', async ({ page }) => {
  await addManualCard(page, 'spill the beans', 'wygadac sie', 'phrase');
  await expect(page.getByTestId('card-front')).toContainText('spill the beans');

  await page.reload();

  await expect(page.getByTestId('card-front')).toContainText('spill the beans');
  await expect(page.getByTestId('total-count')).toContainText('1');
});

test('wlasna fiszka ladnie na dysku', async ({ page }) => {
  await addManualCard(page, 'never lose me', 'nie gub mnie', 'phrase');

  const vault = await readVault(page);
  expect(vault?.library.decks[0].cards.map((card) => card.en)).toContain('never lose me');
});

test('anulowanie formularza nie tworzy fiszki', async ({ page }) => {
  await page.getByTestId('btn-manual-add').click();
  await page.getByTestId('input-manual-en').fill('dog');
  await page.getByTestId('input-manual-pl').fill('pies');
  await page.getByTestId('btn-manual-cancel').click();

  await expect(page.getByTestId('manual-form')).toHaveCount(0);
  await expect(page.getByTestId('total-count')).toContainText('0');
});

test('konsola przegladarki jest czysta przy dodawaniu wlasnych fiszek', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') problems.push(msg.text());
  });
  page.on('pageerror', (err) => problems.push(err.message));

  await addManualCard(page, 'clean console', 'czysta konsola', 'phrase');
  await expect(page.getByTestId('card')).toBeVisible();
  await page.getByTestId('card').click();
  await page.reload();
  await expect(page.getByTestId('card-front')).toBeVisible();

  expect(problems).toEqual([]);
});

test('znaki specjalne i html we wlasnej fiszce zostaja zwyklym tekstem', async ({ page }) => {
  await addManualCard(page, '<b>dog</b>', 'pies & wilk <script>alert(1)</script>');

  const front = page.getByTestId('card-front');
  await expect(front).toContainText('<b>dog</b>');
  expect(await front.locator('b').count()).toBe(0);
  await page.getByTestId('card').click();
  await expect(page.getByTestId('card-back')).toContainText('pies & wilk <script>alert(1)</script>');

  const library = await readLibrary(page);
  expect(library.decks[0].cards[0].en).toBe('<b>dog</b>');
  expect(library.decks[0].cards[0].pl).toBe('pies & wilk <script>alert(1)</script>');
});

test('polskie znaki we wlasnej fiszce przezywaja przeladowanie', async ({ page }) => {
  await addManualCard(page, 'hedgehog', 'jeż zwinął się w kłębek');

  await page.reload();
  await page.getByTestId('card').click();

  await expect(page.getByTestId('card-back')).toContainText('jeż zwinął się w kłębek');
});

test('wybor czesci mowy nie przenosi sie na nastepna wlasna fiszke', async ({ page }) => {
  await addManualCard(page, 'run', 'biegac', 'verb');

  await page.getByTestId('input-manual-en').fill('spill the beans');
  await page.getByTestId('input-manual-pl').fill('wygadac sie');
  await expect(page.getByTestId('select-manual-pos')).toHaveValue('phrase');
  await page.getByTestId('btn-manual-save').click();

  const library = await readLibrary(page);
  const cards = library.decks[0].cards as { en: string; pos: string }[];
  expect(cards.map((card) => [card.en, card.pos])).toEqual([
    ['run', 'verb'],
    ['spill the beans', 'phrase'],
  ]);
});

test('duplikat wlasnej fiszki z innego zestawu wskazuje tamten zestaw', async ({ page }) => {
  await seedFullDeck(page);

  await addManualCard(page, 'fresh one', 'swieze');
  await expect(page.getByTestId('manual-form')).toContainText('zestaw 2');

  await addManualCard(page, 'Seed word 0.', 'cos innego');

  await expect(page.getByTestId('manual-form')).toContainText(/duplikat/i);
  await expect(page.getByTestId('manual-form')).toContainText('zestawie 1');
  await expect(page.getByTestId('total-count')).toContainText('101');
});

test('dlugi komunikat statusu nie rozpycha strony', async ({ page }) => {
  await addManualCard(page, 'a'.repeat(300), 'b'.repeat(300));
  await expect(page.getByRole('status').filter({ hasText: 'dodano fiszke' })).toBeVisible();

  const przelew = await page.evaluate(() => ({
    strona: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    status: Math.max(
      ...[...document.querySelectorAll('.status')].map((el) => el.scrollWidth - el.clientWidth),
    ),
  }));

  expect(przelew.status).toBe(0);
  expect(przelew.strona).toBe(0);
});
