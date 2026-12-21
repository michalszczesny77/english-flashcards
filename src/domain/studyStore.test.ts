import {
  SESSION_KEY,
  STUDY_OPEN_KEY,
  clearSession,
  loadSession,
  loadStudyOpen,
  saveSession,
  saveStudyOpen,
} from './studyStore';
import type { SessionState } from './study';

const sessionOf = (over: Partial<SessionState> = {}): SessionState => ({
  version: 1,
  deckId: 'deck-1',
  round: 2,
  planned: ['card-one', 'card-two'],
  position: 1,
  lastShownCardId: 'card-one',
  roundRight: 1,
  roundWrong: 0,
  phase: 'card',
  startedAt: '2026-11-04T12:00:00.000Z',
  ...over,
});

test('zapisana sesja wraca z odczytu bez zmian', () => {
  const state = sessionOf();

  expect(saveSession(state)).toBe(true);
  expect(loadSession('deck-1')).toEqual(state);
});

test('brak zapisu daje null', () => {
  expect(loadSession('deck-1')).toBeNull();
});

test('kazdy zestaw ma wlasna sesje pod wspolnym kluczem', () => {
  saveSession(sessionOf());
  saveSession(sessionOf({ deckId: 'deck-2', round: 1, planned: ['card-x'], position: 0 }));

  expect(loadSession('deck-1')!.round).toBe(2);
  expect(loadSession('deck-2')!.round).toBe(1);
});

test('clearSession usuwa tylko wskazany zestaw', () => {
  saveSession(sessionOf());
  saveSession(sessionOf({ deckId: 'deck-2' }));

  clearSession('deck-1');

  expect(loadSession('deck-1')).toBeNull();
  expect(loadSession('deck-2')).not.toBeNull();
});

test('uszkodzony JSON pod kluczem sesji nie wywala odczytu', () => {
  localStorage.setItem(SESSION_KEY, '{nie-json');

  expect(loadSession('deck-1')).toBeNull();
});

test('sesja w obcej wersji schematu jest odrzucana przy odczycie', () => {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ 'deck-1': { ...sessionOf(), version: 7 } }),
  );

  expect(loadSession('deck-1')).toBeNull();
});

test('sesja z pozycja poza kolejka jest odrzucana przy odczycie', () => {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ 'deck-1': sessionOf({ position: 9 }) }));

  expect(loadSession('deck-1')).toBeNull();
});

test('sesja zapisana pod innym deckId niz klucz jest odrzucana', () => {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ 'deck-1': sessionOf({ deckId: 'deck-2' }) }));

  expect(loadSession('deck-1')).toBeNull();
});

test('nieudany zapis zwraca false i nie rzuca wyjatkiem', () => {
  const broken = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  } as Storage;

  expect(saveSession(sessionOf(), broken)).toBe(false);
  expect(clearSession('deck-1', broken)).toBe(false);
});

test('zapis nie psuje sesji innych zestawow przy uszkodzonym kluczu', () => {
  localStorage.setItem(SESSION_KEY, '[1,2,3]');

  expect(saveSession(sessionOf())).toBe(true);
  expect(loadSession('deck-1')!.deckId).toBe('deck-1');
});

test('tryb nauki jest domyslnie zamkniety', () => {
  expect(loadStudyOpen()).toBe(false);
});

test('otwarty tryb nauki przezywa przeladowanie, zamkniecie go gasi', () => {
  saveStudyOpen(true);
  expect(loadStudyOpen()).toBe(true);

  saveStudyOpen(false);
  expect(loadStudyOpen()).toBe(false);
});

test('smiec pod kluczem trybu nauki czyta sie jako zamkniety', () => {
  localStorage.setItem(STUDY_OPEN_KEY, 'moze');

  expect(loadStudyOpen()).toBe(false);
});

test('nieudany zapis trybu nauki nie rzuca wyjatkiem', () => {
  const broken = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {},
    clear: () => {},
    key: () => null,
    length: 0,
  } as Storage;

  expect(() => saveStudyOpen(true, broken)).not.toThrow();
});

/** Przegladarka w trybie prywatnym umie rzucac takze przy odczycie. */
test('zablokowana pamiec przegladarki nie wywala ani odczytu, ani zapisu', () => {
  const blocked = {
    getItem: () => {
      throw new Error('zablokowane');
    },
    setItem: () => {
      throw new Error('zablokowane');
    },
    removeItem: () => {
      throw new Error('zablokowane');
    },
    clear: () => {},
    key: () => null,
    length: 0,
  } as Storage;

  expect(loadSession('deck-1', blocked)).toBeNull();
  expect(saveSession(sessionOf(), blocked)).toBe(false);
  expect(clearSession('deck-1', blocked)).toBe(false);
  expect(loadStudyOpen(blocked)).toBe(false);
  expect(() => saveStudyOpen(true, blocked)).not.toThrow();
  expect(() => saveStudyOpen(false, blocked)).not.toThrow();
});
