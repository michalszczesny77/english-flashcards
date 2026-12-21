import { planSync } from './sync';
import { NEW_MASTERY, type Library } from '../types';

const empty: Library = { version: 1, decks: [] };

const withCards = (count: number): Library => ({
  version: 1,
  decks: [
    {
      id: 'd1',
      index: 1,
      name: 'zestaw 1',
      createdAt: '2026-11-04T10:00:00.000Z',
      cards: Array.from({ length: count }, (_, i) => ({
        id: `c${i}`,
        en: `phrase ${i}`,
        pl: `fraza ${i}`,
        kind: 'phrase' as const,
        createdAt: '2026-11-04T10:00:00.000Z',
        starred: false,
        mastery: NEW_MASTERY,
      })),
    },
  ],
});

test('bez kopii na dysku zostaje lokalna biblioteka i leci na dysk', () => {
  expect(planSync({ library: withCards(3), savedAt: '2026-11-04T10:00:00.000Z' }, null)).toEqual({
    use: 'local',
    push: true,
  });
});

test('pusto po obu stronach nie robi nic', () => {
  expect(planSync({ library: empty, savedAt: null }, null)).toEqual({ use: 'local', push: false });
});

test('czysta przegladarka odtwarza fiszki z dysku', () => {
  const plan = planSync(
    { library: empty, savedAt: null },
    { savedAt: '2026-11-04T10:00:00.000Z', library: withCards(42) },
  );
  expect(plan).toEqual({ use: 'remote', push: false });
});

test('swiezsza kopia z dysku wygrywa ze starsza lokalna', () => {
  const plan = planSync(
    { library: withCards(1), savedAt: '2026-11-04T10:00:00.000Z' },
    { savedAt: '2026-11-04T11:00:00.000Z', library: withCards(5) },
  );
  expect(plan).toEqual({ use: 'remote', push: false });
});

test('swiezsza biblioteka lokalna wygrywa i dopisuje sie na dysk', () => {
  const plan = planSync(
    { library: withCards(5), savedAt: '2026-11-04T12:00:00.000Z' },
    { savedAt: '2026-11-04T11:00:00.000Z', library: withCards(1) },
  );
  expect(plan).toEqual({ use: 'local', push: true });
});

test('ten sam znacznik czasu nie wywoluje zbednego zapisu', () => {
  const stamp = '2026-11-04T12:00:00.000Z';
  const plan = planSync({ library: withCards(5), savedAt: stamp }, { savedAt: stamp, library: withCards(5) });
  expect(plan).toEqual({ use: 'local', push: false });
});

test('niepusta biblioteka bez znacznika nigdy nie zostaje nadpisana przez dysk', () => {
  const plan = planSync(
    { library: withCards(7), savedAt: null },
    { savedAt: '2026-11-04T23:00:00.000Z', library: empty },
  );
  expect(plan).toEqual({ use: 'local', push: true });
});

test('pusta kopia na dysku nie czysci pustej przegladarki bez potrzeby', () => {
  const plan = planSync(
    { library: empty, savedAt: null },
    { savedAt: '2026-11-04T23:00:00.000Z', library: empty },
  );
  expect(plan).toEqual({ use: 'remote', push: false });
});

test('popsuty znacznik lokalny traktowany jak jego brak', () => {
  const plan = planSync(
    { library: empty, savedAt: 'wczoraj' },
    { savedAt: '2026-11-04T23:00:00.000Z', library: withCards(2) },
  );
  expect(plan).toEqual({ use: 'remote', push: false });
});

test('pusta kopia z dysku nie kasuje fiszek nawet gdy ma swiezszy znacznik', () => {
  const plan = planSync(
    { library: withCards(30), savedAt: '2026-11-04T10:00:00.000Z' },
    { savedAt: '2026-11-04T23:00:00.000Z', library: empty },
  );
  expect(plan).toEqual({ use: 'local', push: true });
});

test('pusta biblioteka lokalna nie wypycha pustki na dysk pelny fiszek', () => {
  const plan = planSync(
    { library: empty, savedAt: '2026-11-04T23:00:00.000Z' },
    { savedAt: '2026-11-04T10:00:00.000Z', library: withCards(30) },
  );
  expect(plan).toEqual({ use: 'remote', push: false });
});

test('znacznik z przyszlosci na dysku wygrywa, gdy obie strony maja fiszki', () => {
  const plan = planSync(
    { library: withCards(2), savedAt: '2026-11-04T10:00:00.000Z' },
    { savedAt: '2099-01-01T00:00:00.000Z', library: withCards(5) },
  );
  expect(plan).toEqual({ use: 'remote', push: false });
});

test('niepoprawny znacznik na dysku nie wygrywa z poprawnym lokalnym', () => {
  const plan = planSync(
    { library: withCards(2), savedAt: '2026-11-04T10:00:00.000Z' },
    { savedAt: 'kiedys', library: withCards(5) },
  );
  expect(plan).toEqual({ use: 'local', push: true });
});

test('oba znaczniki niepoprawne: lokalne fiszki zostaja i leca na dysk', () => {
  const plan = planSync(
    { library: withCards(2), savedAt: 'wczoraj' },
    { savedAt: 'kiedys', library: withCards(5) },
  );
  expect(plan).toEqual({ use: 'local', push: true });
});

test('pusto po obu stronach z kopia na dysku nie wypycha niczego', () => {
  const plan = planSync(
    { library: empty, savedAt: '2026-11-04T23:00:00.000Z' },
    { savedAt: '2026-11-04T10:00:00.000Z', library: empty },
  );
  expect(plan.push).toBe(false);
});
