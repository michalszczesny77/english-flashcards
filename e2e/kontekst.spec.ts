import { test, expect } from '@playwright/test';
import { addPhrase, freshPage, readVault } from './helpers';

const PHRASE = 'piece of cake';

test('zdanie z kontekstem idzie z podgladu na fiszke w przegladaniu i w nauce', async ({ page }) => {
  await freshPage(page);
  await addPhrase(page, PHRASE);

  await expect(page.getByTestId('preview-note')).toContainText(`[NOTE] ${PHRASE}`);

  await expect(page.getByTestId('card-front')).toContainText(PHRASE);
  await expect(page.getByTestId('card-note')).toBeHidden();
  await page.getByTestId('btn-flip').click();
  await expect(page.getByTestId('card-back')).toContainText(`[PL] ${PHRASE}`);
  await expect(page.getByTestId('card-note')).toContainText(`[NOTE] ${PHRASE}`);

  await page.getByTestId('btn-study').click();
  await expect(page.getByTestId('study-front')).toContainText(PHRASE);
  await expect(page.getByTestId('card-note')).toBeHidden();
  await page.getByTestId('study-card').click();
  await expect(page.getByTestId('study-back')).toContainText(`[PL] ${PHRASE}`);
  await expect(page.getByTestId('card-note')).toContainText(`[NOTE] ${PHRASE}`);
});

test('zdanie z kontekstem trafia do kopii na dysku', async ({ page }) => {
  await freshPage(page);
  await addPhrase(page, PHRASE);
  await expect(page.getByTestId('card-front')).toContainText(PHRASE);

  await expect
    .poll(async () => {
      const snapshot = await readVault(page);
      return snapshot?.library.decks[0]?.cards[0]?.note;
    })
    .toBe(`[NOTE] ${PHRASE}`);
});
