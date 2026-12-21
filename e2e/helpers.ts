import { expect, type Page } from '@playwright/test';
import { STAMP_KEY, STORAGE_KEY, type PartOfSpeech } from '../src/types';

/**
 * Playwright daje kazdemu testowi swiezy kontekst, wiec localStorage startuje pusty.
 * Celowo NIE czyscimy go przez addInitScript: ten skrypt wykonuje sie przy kazdej
 * nawigacji, wiec czyscilby fiszki takze przy page.reload() i psul testy trwalosci.
 * Kopia na dysku zyje poza przegladarka i przetrwalaby kolejny test, dlatego
 * zerujemy ja jawnie przed wejsciem na strone.
 */
export const freshPage = async (page: Page) => {
  await clearVault(page);
  await page.goto('/');
};

export const clearVault = async (page: Page) => {
  const response = await page.request.put('/api/library', {
    data: { savedAt: new Date().toISOString(), library: { version: 1, decks: [] } },
  });
  expect(response.ok()).toBe(true);
};

export const readVault = async (page: Page) => {
  const response = await page.request.get('/api/library');
  if (response.status() === 204) return null;
  return (await response.json()) as {
    savedAt: string;
    library: { decks: { name: string; cards: { en: string; note?: string }[] }[] };
  };
};

/**
 * Tlumaczenie leci na serwer, wiec helper czeka az status wyjdzie ze stanu
 * "tlumaczenie". Kazdy komunikat zawiera tlumaczona fraze, dlatego nie da sie pomylic
 * swiezego statusu ze starym po poprzednim slowie. Puste zgloszenie jest ignorowane
 * przez formularz i nie zmienia statusu.
 */
export const translatePhrase = async (page: Page, text: string) => {
  const input = page.getByTestId('input-en');
  await input.fill(text);
  await input.press('Enter');
  if (!text.trim()) return;
  const status = page.getByTestId('status');
  await expect(status).toContainText(text.trim());
  await expect(status).not.toHaveClass(/status-pending/);
};

/** Samo tlumaczenie nie robi fiszki, wiec helper musi jeszcze kliknac "dodaj". */
export const addPhrase = async (page: Page, text: string) => {
  await translatePhrase(page, text);
  if (!text.trim()) return;
  await page.getByTestId('btn-add').click();
  await expect(page.getByTestId('status')).toContainText(/dodano|duplikat/);
};

export const readLibrary = (page: Page) =>
  page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? 'null'), STORAGE_KEY);

/**
 * Sadzi pelny zestaw bezposrednio w localStorage i przeladowuje strone raz.
 * Dodanie 100 fiszek przez UI zajmuje minuty, a testowane zachowanie dotyczy
 * wylacznie przekroczenia progu pojemnosci.
 */
export const seedFullDeck = async (page: Page, count = 100) => {
  // Kolejnosc tych krokow jest istotna. Skarbiec zerujemy przed wejsciem na strone,
  // a przy zasiewaniu usuwamy znacznik czasu zapisany przez pierwsze wejscie.
  // Biblioteka bez znacznika jest dla planSync zrodlem prawdy, wiec zasiane fiszki nie
  // moga zostac nadpisane ani resztkami po poprzednim tescie, ani wlasnie wyczyszczona
  // kopia z dysku, ktora ma swiezszy znacznik.
  await clearVault(page);
  await page.goto('/');
  // Pierwsze wejscie konczy sie synchronizacja z kopia na dysku, ktora zapisuje w
  // przegladarce znacznik czasu. Zasiew wrzucony przed jej koncem zostalby przez nia
  // skasowany, wiec czekamy na znacznik: oba warianty planSync go zapisuja.
  await page.waitForFunction(
    (stampKey) => window.localStorage.getItem(stampKey) !== null,
    STAMP_KEY,
  );
  await page.evaluate(
    ({ key, stampKey, count }) => {
      const cards = Array.from({ length: count }, (_, i) => ({
        id: `seed-${i}`,
        en: `seed word ${i}`,
        pl: `zasiane slowo ${i}`,
        kind: 'word',
        createdAt: '2026-11-04T10:00:00.000Z',
        starred: false,
        mastery: { state: 'new', streak: 0, wrong: 0, lastSeenAt: null },
      }));
      const library = {
        version: 1,
        decks: [
          {
            id: 'seed-deck-1',
            index: 1,
            name: 'Zestaw 1 (2026-11-04)',
            createdAt: '2026-11-04T10:00:00.000Z',
            cards,
          },
        ],
      };
      window.localStorage.setItem(key, JSON.stringify(library));
      window.localStorage.removeItem(stampKey);
    },
    { key: STORAGE_KEY, stampKey: STAMP_KEY, count },
  );
  await page.reload();
};

/**
 * Wlasna fiszka powstaje bez pytania serwera o tlumaczenie, wiec nie ma tu na co czekac
 * poza pojawieniem sie komunikatu formularza.
 */
export const addManualCard = async (
  page: Page,
  en: string,
  pl: string,
  pos?: PartOfSpeech,
) => {
  const form = page.getByTestId('manual-form');
  if (!(await form.isVisible())) await page.getByTestId('btn-manual-add').click();
  await page.getByTestId('input-manual-en').fill(en);
  await page.getByTestId('input-manual-pl').fill(pl);
  if (pos) await page.getByTestId('select-manual-pos').selectOption(pos);
  await page.getByTestId('btn-manual-save').click();
};

/** Zmiana nazwy siedzi w menu pod prawym klawiszem, wiec najpierw trzeba je otworzyc. */
export const openDeckMenu = async (page: Page, deckIndex = 1) => {
  await page.getByTestId(`deck-tab-${deckIndex}`).click({ button: 'right' });
  await page.getByTestId('deck-menu').waitFor();
};

export const renameDeckTo = async (page: Page, name: string) => {
  await openDeckMenu(page);
  await page.getByTestId('btn-rename-deck').click();
  await page.getByTestId('input-deck-name').fill(name);
  await page.getByTestId('input-deck-name').press('Enter');
};

/** Najmniejszy poprawny PNG, 1 x 1 piksel. Dostawca mock i tak nie patrzy na tresc. */
export const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

/**
 * Prawdziwego Cmd+V nie da sie odtworzyc bez schowka systemowego, wiec zdarzenie
 * paste skladamy sami z DataTransfer. Dla strony to ta sama droga co wklejenie reczne.
 */
export const pasteShot = async (page: Page, dataUrl = TINY_PNG) => {
  await page.getByTestId('shot-paste').click();
  await page.evaluate(async (url) => {
    const blob = await (await fetch(url)).blob();
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'zrzut.png', { type: blob.type || 'image/png' }));
    document
      .querySelector('[data-testid="shot-paste"]')!
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }));
  }, dataUrl);
};

/** Wklejenie zwyklego tekstu: ta droga nie ma nic wysylac na serwer. */
export const pasteText = async (page: Page, text = 'zwykly tekst') => {
  await page.getByTestId('shot-paste').click();
  await page.evaluate((value) => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', value);
    document
      .querySelector('[data-testid="shot-paste"]')!
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }));
  }, text);
};
