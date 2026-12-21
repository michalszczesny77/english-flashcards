import { createMockProvider } from './mock';

test('nazywa sie mock i nie rusza sieci', async () => {
  const p = createMockProvider();
  expect(p.name).toBe('mock');
  expect((await p.translate('cumbersome')).pl).toBe('[PL] cumbersome');
});

test('jest deterministyczny', async () => {
  const p = createMockProvider();
  const a = await p.translate('to bite the bullet');
  const b = await createMockProvider().translate('to bite the bullet');
  expect(a).toEqual(b);
});

test('klasyfikuje kind po liczbie slow', async () => {
  const p = createMockProvider();
  expect((await p.translate('cumbersome')).kind).toBe('word');
  expect((await p.translate('on second thought')).kind).toBe('phrase');
  expect((await p.translate('the early bird catches the worm')).kind).toBe('idiom');
});

test('mock oznacza znane literowki, zeby dalo sie przetestowac poprawki', async () => {
  const result = await createMockProvider().translate('dag');
  expect(result.suggestion).toEqual({ en: 'dog', pl: '[PL] dog', kind: 'word', pos: 'noun' });
});

test('mock nie proponuje poprawki dla zwyklego slowa', async () => {
  expect((await createMockProvider().translate('dog')).suggestion).toBeUndefined();
});

test('mock zwraca czesc mowy dla pojedynczego slowa', async () => {
  expect((await createMockProvider().translate('dog')).pos).toBe('noun');
});

test('mock zwraca czesc mowy phrase dla wielu slow', async () => {
  expect((await createMockProvider().translate('to bite the bullet')).pos).toBe('phrase');
});

test('mock zwraca deterministyczne zdanie z kontekstem', async () => {
  expect((await createMockProvider().translate('dog')).note).toBe('[NOTE] dog');
  expect((await createMockProvider().translate('a piece of cake')).note).toBe('[NOTE] a piece of cake');
});

test('propozycja poprawki nie dostaje wlasnego note', async () => {
  const result = await createMockProvider().translate('dag');
  expect(result.suggestion).toEqual({ en: 'dog', pl: '[PL] dog', kind: 'word', pos: 'noun' });
});
