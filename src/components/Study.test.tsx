import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Study } from './Study';
import { setMastery } from '../domain/decks';
import { loadSession } from '../domain/studyStore';
import { NEW_MASTERY, type Card, type Library, type Mastery } from '../types';

const makeCard = (en: string, mastery: Partial<Mastery> = {}): Card => ({
  id: `card-${en}`,
  en,
  pl: `[PL] ${en}`,
  kind: 'word',
  createdAt: '2026-11-04T10:00:00.000Z',
  starred: false,
  mastery: { ...NEW_MASTERY, ...mastery },
});

const libOf = (cards: Card[]): Library => ({
  version: 1,
  decks: [
    {
      id: 'deck-1',
      index: 1,
      name: 'Zestaw 1',
      createdAt: '2026-11-04T10:00:00.000Z',
      cards,
    },
  ],
});

const onExit = vi.fn();

/**
 * Atrapa App: trzyma biblioteke tak jak useLibrary i przepisuje mastery,
 * a store przezywa odmontowanie, zeby dalo sie sprawdzic powrot do sesji.
 */
const setup = (cards: Card[], rng: () => number = () => 0) => {
  const store = { library: libOf(cards) };

  const Harness = () => {
    const [library, setLibrary] = useState(store.library);
    const update = (next: Library) => {
      store.library = next;
      setLibrary(next);
    };
    return (
      <Study
        deck={library.decks[0]}
        library={library}
        rng={rng}
        now={() => '2026-11-04T12:00:00.000Z'}
        onMastery={(cardId, mastery) => update(setMastery(library, cardId, mastery))}
        onImport={update}
        onExit={onExit}
      />
    );
  };

  const utils = render(<Harness />);
  return { ...utils, store, Harness };
};

const front = () => screen.getByTestId('study-front').textContent;
const know = () => userEvent.click(screen.getByTestId('btn-know'));
const dont = () => userEvent.click(screen.getByTestId('btn-dont-know'));

beforeEach(() => onExit.mockClear());

test('nauka startuje na stronie angielskiej, polska strona jest zakryta', () => {
  setup([makeCard('cat')]);

  expect(screen.getByTestId('study-front')).toHaveTextContent('cat');
  expect(screen.queryByTestId('study-back')).toBeNull();
});

test('klik na karcie odkrywa tlumaczenie', async () => {
  setup([makeCard('cat')]);

  await userEvent.click(screen.getByTestId('study-card'));

  expect(screen.getByTestId('study-back')).toHaveTextContent('[PL] cat');
});

test('umiem na jedynej karcie konczy sesje od razu', async () => {
  setup([makeCard('cat')]);

  await know();

  expect(screen.getByTestId('study-done')).toBeInTheDocument();
  expect(screen.getByTestId('study-done')).toHaveTextContent('opanowane 1 / 1');
  expect(screen.getByTestId('study-done')).toHaveTextContent('pierwszy strzal: 1 / 1');
  expect(screen.queryByTestId('btn-know')).toBeNull();
});

test('opanowana karta wypada z rotacji i wiecej sie nie pokazuje', async () => {
  setup([makeCard('cat'), makeCard('dog')]);
  const first = front();

  await know();
  expect(front()).not.toBe(first);

  await dont();
  await userEvent.click(screen.getByTestId('btn-study-next-round'));

  expect(front()).not.toBe(first);
  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 2, karta 1 z 1');
});

test('karta po nie umiem wraca w nastepnej rundzie', async () => {
  setup([makeCard('cat')]);

  await dont();

  const recap = screen.getByTestId('study-recap');
  expect(recap).toHaveTextContent('runda 1 zakonczona');
  expect(recap).toHaveTextContent('umiem: 0, nie umiem: 1');
  expect(recap).toHaveTextContent('wroci w nastepnej rundzie');

  await userEvent.click(screen.getByTestId('btn-study-next-round'));

  expect(front()).toBe('cat');
  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 2');
});

test('karta pomylona potrzebuje dwoch poprawnych pod rzad', async () => {
  setup([makeCard('cat')]);

  await dont();
  await userEvent.click(screen.getByTestId('btn-study-next-round'));
  await know();

  expect(screen.getByTestId('study-recap')).toHaveTextContent('jeszcze 1 poprawna');
  expect(screen.queryByTestId('study-done')).toBeNull();

  await userEvent.click(screen.getByTestId('btn-study-next-round'));
  await know();

  expect(screen.getByTestId('study-done')).toHaveTextContent('opanowane 1 / 1');
  expect(screen.getByTestId('study-done')).toHaveTextContent('pierwszy strzal: 0 / 1');
  expect(screen.getByTestId('study-done')).toHaveTextContent('rundy: 3');
});

test('pasek postepu ma wartosci dostepne dla czytnika ekranu', async () => {
  setup([makeCard('cat'), makeCard('dog'), makeCard('bird')]);
  const bar = screen.getByTestId('study-progress');

  expect(bar).toHaveAttribute('role', 'progressbar');
  expect(bar).toHaveAttribute('aria-valuenow', '0');
  expect(bar).toHaveAttribute('aria-valuemax', '3');
  expect(bar).toHaveTextContent('opanowane 0 / 3');

  await know();

  expect(screen.getByTestId('study-progress')).toHaveAttribute('aria-valuenow', '1');
  expect(screen.getByTestId('study-root')).toHaveTextContent('do powtorki: 2');
});

test('licznik rundy pokazuje pozycje w zamrozonej kolejce', async () => {
  setup([makeCard('cat'), makeCard('dog'), makeCard('bird')]);

  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 1 z 3');
  await know();
  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 2 z 3');
});

test('odpowiedz zakrywa tlumaczenie nastepnej karty', async () => {
  setup([makeCard('cat'), makeCard('dog')]);

  await userEvent.click(screen.getByTestId('study-card'));
  expect(screen.getByTestId('study-back')).toBeInTheDocument();
  await know();

  expect(screen.queryByTestId('study-back')).toBeNull();
});

test('dwa szybkie klikniecia umiem zapisuja po jednej odpowiedzi na karte', async () => {
  const { store } = setup([makeCard('cat'), makeCard('dog')]);

  await userEvent.dblClick(screen.getByTestId('btn-know'));

  expect(store.library.decks[0].cards.map((c) => c.mastery.streak)).toEqual([1, 1]);
  expect(screen.getByTestId('study-done')).toHaveTextContent('opanowane 2 / 2');
});

test('pusty zestaw nie startuje sesji i nie wywala widoku', () => {
  setup([]);

  expect(screen.getByTestId('study-root')).toBeInTheDocument();
  expect(screen.getByTestId('study-empty')).toBeInTheDocument();
  expect(screen.queryByTestId('btn-know')).toBeNull();
});

test('zestaw opanowany na wejsciu pokazuje ekran konca bez NaN', () => {
  setup([makeCard('cat', { state: 'known', streak: 1 })]);

  const done = screen.getByTestId('study-done');
  expect(done).toHaveTextContent('opanowane 1 / 1');
  expect(screen.getByTestId('study-root').textContent).not.toContain('NaN');
  expect(screen.getByTestId('btn-study-restart')).toBeInTheDocument();
  expect(screen.queryByTestId('btn-know')).toBeNull();
});

test('ucz sie od nowa czysci postep zestawu i startuje runde pierwsza', async () => {
  const { store } = setup([
    makeCard('cat', { state: 'known', streak: 2, wrong: 3, lastSeenAt: '2026-11-04T11:00:00.000Z' }),
  ]);

  await userEvent.click(screen.getByTestId('btn-study-restart'));

  expect(store.library.decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 1 z 1');
  expect(screen.getByTestId('study-progress')).toHaveAttribute('aria-valuenow', '0');
});

test('wyjscie z nauki wola callback', async () => {
  setup([makeCard('cat')]);

  await userEvent.click(screen.getByTestId('btn-study-exit'));

  expect(onExit).toHaveBeenCalled();
});

test('karta z osmioma bledami dostaje oznaczenie trudna i zostaje w rotacji', () => {
  setup([makeCard('cat', { state: 'learning', streak: 0, wrong: 8 })]);

  expect(screen.getByTestId('study-card')).toHaveTextContent('trudna');
  expect(screen.getByTestId('btn-know')).toBeInTheDocument();
});

test('postep sesji przezywa odmontowanie i wraca na te sama karte', async () => {
  const { unmount, Harness, store } = setup([
    makeCard('cat'),
    makeCard('dog'),
    makeCard('bird'),
  ]);

  await dont();
  await userEvent.click(screen.getByTestId('study-card'));
  const shown = front();
  const round = screen.getByTestId('study-round').textContent;
  expect(loadSession('deck-1')!.position).toBe(1);

  unmount();
  render(<Harness />);

  expect(front()).toBe(shown);
  expect(screen.getByTestId('study-round').textContent).toBe(round);
  expect(screen.queryByTestId('study-back')).toBeNull();
  expect(store.library.decks[0].cards.filter((c) => c.mastery.wrong === 1)).toHaveLength(1);
});

test('sesja znika z pamieci po opanowaniu calego zestawu', async () => {
  setup([makeCard('cat')]);

  await know();

  expect(loadSession('deck-1')).toBeNull();
});

test('nieudany zapis sesji daje ostrzezenie, ale odpowiedz przechodzi', async () => {
  const spy = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  setup([makeCard('cat'), makeCard('dog')]);

  await know();

  expect(screen.getByTestId('study-round')).toHaveTextContent('karta 2 z 2');
  expect(screen.getByTestId('study-root')).toHaveTextContent('nie udalo sie zapisac postepu');
  spy.mockRestore();
});

test('recap wypisuje karty rundy ze statusem tekstowym', async () => {
  setup([makeCard('cat'), makeCard('dog')]);
  const first = front();

  await know();
  await dont();

  const recap = screen.getByTestId('study-recap');
  expect(recap).toHaveTextContent('umiem: 1, nie umiem: 1');
  expect(recap).toHaveTextContent('zostalo do powtorki: 1');
  expect(recap).toHaveTextContent(`${first}opanowana`);
  expect(recap).toHaveTextContent('wroci w nastepnej rundzie');
});

test('kazdy zestaw ma wlasna sesje, powrot wraca do swojej rundy', async () => {
  const library: Library = {
    version: 1,
    decks: [
      { ...libOf([makeCard('cat'), makeCard('dog')]).decks[0] },
      {
        id: 'deck-2',
        index: 2,
        name: 'Zestaw 2',
        createdAt: '2026-11-04T10:00:00.000Z',
        cards: [makeCard('bird'), makeCard('fish')],
      },
    ],
  };

  const Switcher = () => {
    const [lib, setLib] = useState(library);
    const [pick, setPick] = useState(0);
    return (
      <>
        <button type="button" onClick={() => setPick((p) => (p === 0 ? 1 : 0))}>
          zmien zestaw
        </button>
        <Study
          deck={lib.decks[pick]}
          library={lib}
          rng={() => 0}
          now={() => '2026-11-04T12:00:00.000Z'}
          onMastery={(cardId, mastery) => setLib(setMastery(lib, cardId, mastery))}
          onImport={setLib}
          onExit={onExit}
        />
      </>
    );
  };

  render(<Switcher />);
  await dont();
  const shown = front();
  expect(loadSession('deck-1')!.position).toBe(1);

  await userEvent.click(screen.getByRole('button', { name: 'zmien zestaw' }));
  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 1 z 2');
  expect(loadSession('deck-2')!.deckId).toBe('deck-2');

  await userEvent.click(screen.getByRole('button', { name: 'zmien zestaw' }));
  expect(front()).toBe(shown);
  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 2 z 2');
});

test('zdanie z kontekstem widac na odwroconej fiszce w nauce', async () => {
  const card: Card = { ...makeCard('a piece of cake'), note: 'mowi sie, gdy cos jest bardzo latwe' };
  setup([card]);

  expect(screen.queryByTestId('card-note')).toBeNull();
  await userEvent.click(screen.getByTestId('study-card'));

  expect(screen.getByTestId('card-note')).toHaveTextContent('mowi sie, gdy cos jest bardzo latwe');
});

test('fiszka bez note nie renderuje pustego elementu w nauce', async () => {
  setup([makeCard('dog')]);

  await userEvent.click(screen.getByTestId('study-card'));

  expect(screen.getByTestId('study-back')).toHaveTextContent('[PL] dog');
  expect(screen.queryByTestId('card-note')).toBeNull();
});

test('spacja odwraca fiszke bez klikania w nia', async () => {
  setup([makeCard('cat')]);

  await userEvent.keyboard('[Space]');
  expect(screen.getByTestId('study-back')).toHaveTextContent('[PL] cat');

  await userEvent.keyboard('[Space]');
  expect(screen.queryByTestId('study-back')).toBeNull();
});

test('strzalka w prawo liczy sie jako umiem', async () => {
  const { store } = setup([makeCard('cat')]);

  await userEvent.keyboard('{ArrowRight}');

  expect(store.library.decks[0].cards[0].mastery.state).toBe('known');
  expect(screen.getByTestId('study-done')).toHaveTextContent('pierwszy strzal: 1 / 1');
});

test('strzalka w lewo liczy sie jako nie umiem', async () => {
  const { store } = setup([makeCard('cat')]);

  await userEvent.keyboard('{ArrowLeft}');

  expect(store.library.decks[0].cards[0].mastery.wrong).toBe(1);
  expect(screen.getByTestId('study-recap')).toHaveTextContent('umiem: 0, nie umiem: 1');
});

test('odpowiedz z klawiatury zakrywa tlumaczenie nastepnej karty', async () => {
  setup([makeCard('cat'), makeCard('dog')]);

  await userEvent.keyboard('[Space]');
  expect(screen.getByTestId('study-back')).toBeInTheDocument();
  await userEvent.keyboard('{ArrowRight}');

  expect(screen.queryByTestId('study-back')).toBeNull();
});

test('spacja nie przewija strony ani nie klika sfokusowanego przycisku', () => {
  setup([makeCard('cat')]);
  const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });

  fireEvent(document.body, event);

  expect(event.defaultPrevented).toBe(true);
  expect(screen.getByTestId('study-back')).toBeInTheDocument();
});

/** Na tym ekranie dzis nie ma pola tekstowego, ale skroty nie moga mu przeszkadzac. */
test('skroty nie strzelaja, gdy focus jest w polu tekstowym', () => {
  const { store } = setup([makeCard('cat')]);
  const editable = document.createElement('div');
  editable.setAttribute('contenteditable', 'true');
  const fields = [document.createElement('input'), document.createElement('textarea'), editable];

  for (const field of fields) {
    document.body.append(field);
    field.focus();
    for (const key of [' ', 'ArrowLeft', 'ArrowRight']) fireEvent.keyDown(field, { key });
    field.remove();
  }

  expect(screen.queryByTestId('study-back')).toBeNull();
  expect(store.library.decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
});

test('skroty nie dzialaja na podsumowaniu rundy', async () => {
  const { store } = setup([makeCard('cat')]);

  await dont();
  expect(screen.getByTestId('study-recap')).toBeInTheDocument();

  await userEvent.keyboard('[Space]{ArrowLeft}{ArrowRight}');

  expect(screen.getByTestId('study-recap')).toBeInTheDocument();
  expect(store.library.decks[0].cards[0].mastery.wrong).toBe(1);
});

test('skroty nie dzialaja na ekranie opanowanego zestawu', async () => {
  const { store } = setup([makeCard('cat')]);

  await know();
  expect(screen.getByTestId('study-done')).toBeInTheDocument();

  await userEvent.keyboard('[Space]{ArrowLeft}{ArrowRight}');

  expect(screen.getByTestId('study-done')).toBeInTheDocument();
  expect(store.library.decks[0].cards[0].mastery.state).toBe('known');
  expect(store.library.decks[0].cards[0].mastery.wrong).toBe(0);
});

test('ekran nauki podpowiada skroty klawiszowe', async () => {
  setup([makeCard('cat')]);

  expect(screen.getByTestId('study-keys')).toHaveTextContent(
    'spacja odwraca, strzalki lewo/prawo: nie umiem / umiem',
  );

  await know();

  expect(screen.queryByTestId('study-keys')).toBeNull();
});

test('przytrzymana strzalka w prawo odpowiada tylko na jedna karte', () => {
  const { store } = setup([makeCard('cat'), makeCard('dog'), makeCard('bird')]);

  fireEvent.keyDown(document, { key: 'ArrowRight' });
  for (let i = 0; i < 4; i++) fireEvent.keyDown(document, { key: 'ArrowRight', repeat: true });

  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 2 z 3');
  expect(store.library.decks[0].cards.filter((c) => c.mastery.state === 'known')).toHaveLength(1);
});

test('przytrzymana strzalka w lewo nie zalicza bledu calemu zestawowi', () => {
  const { store } = setup([makeCard('cat'), makeCard('dog'), makeCard('bird')]);

  fireEvent.keyDown(document, { key: 'ArrowLeft' });
  for (let i = 0; i < 4; i++) fireEvent.keyDown(document, { key: 'ArrowLeft', repeat: true });

  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 2 z 3');
  expect(store.library.decks[0].cards.filter((c) => c.mastery.wrong === 1)).toHaveLength(1);
});

test('przytrzymana spacja odwraca fiszke raz i nie migoce', () => {
  setup([makeCard('cat')]);

  fireEvent.keyDown(document, { key: ' ' });
  for (let i = 0; i < 3; i++) fireEvent.keyDown(document, { key: ' ', repeat: true });

  expect(screen.getByTestId('study-back')).toHaveTextContent('[PL] cat');
});

test('skroty z modyfikatorem Cmd, Ctrl i Alt nie ruszaja nauki', () => {
  const { store } = setup([makeCard('cat')]);

  for (const modifier of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) {
    for (const key of [' ', 'ArrowLeft', 'ArrowRight']) {
      fireEvent.keyDown(document, { key, ...modifier });
    }
  }

  expect(screen.queryByTestId('study-back')).toBeNull();
  expect(store.library.decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
});

test('dwie strzalki w jednym takcie nie przeskakuja karty', () => {
  const { store } = setup([makeCard('cat'), makeCard('dog'), makeCard('bird')]);

  act(() => {
    for (let i = 0; i < 2; i++) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    }
  });

  expect(screen.getByTestId('study-round')).toHaveTextContent('runda 1, karta 2 z 3');
  expect(store.library.decks[0].cards.filter((c) => c.mastery.lastSeenAt !== null)).toHaveLength(1);
});

test('spacja na sfokusowanym wyjsciu odwraca karte i nie wychodzi z nauki', async () => {
  setup([makeCard('cat')]);

  screen.getByTestId('btn-study-exit').focus();
  await userEvent.keyboard('[Space]');

  expect(onExit).not.toHaveBeenCalled();
  expect(screen.getByTestId('study-back')).toHaveTextContent('[PL] cat');
});

test('spacja na sfokusowanym umiem odwraca karte, a nie odpowiada za nas', async () => {
  const { store } = setup([makeCard('cat')]);

  screen.getByTestId('btn-know').focus();
  await userEvent.keyboard('[Space]');

  expect(store.library.decks[0].cards[0].mastery).toEqual(NEW_MASTERY);
  expect(screen.getByTestId('study-back')).toHaveTextContent('[PL] cat');
});

test('spacja na sfokusowanej karcie odwraca ja tylko raz', async () => {
  setup([makeCard('cat')]);

  screen.getByTestId('study-card').focus();
  await userEvent.keyboard('[Space]');

  expect(screen.getByTestId('study-back')).toHaveTextContent('[PL] cat');
});

test('spacja po odpowiedzi odwraca juz nastepna karte', async () => {
  setup([makeCard('cat'), makeCard('dog')]);

  await userEvent.keyboard('{ArrowRight}');
  const shown = front();
  await userEvent.keyboard('[Space]');

  expect(screen.getByTestId('study-back')).toHaveTextContent(`[PL] ${shown}`);
});

test('po odmontowaniu nauki klawisze nie zapisuja odpowiedzi w tle', () => {
  const { unmount, store } = setup([makeCard('cat'), makeCard('dog')]);

  unmount();
  for (const key of [' ', 'ArrowLeft', 'ArrowRight']) fireEvent.keyDown(document, { key });

  expect(store.library.decks[0].cards.every((c) => c.mastery.lastSeenAt === null)).toBe(true);
});

test('jedna karta w zestawie nie pokazuje podsumowania rundy po umiem', () => {
  setup([makeCard('cat')]);

  fireEvent.keyDown(document, { key: 'ArrowRight' });

  expect(screen.queryByTestId('study-recap')).toBeNull();
  expect(screen.getByTestId('study-done')).toHaveTextContent('rundy: 1');
});

/**
 * Kopia z dysku wygrywa przy wejsciu na strone i potrafi podmienic karty pod juz
 * zlozona sesja. Runda musi sie wtedy ulozyc od nowa, a nie udawac zakonczona.
 */
test('podmiana kart pod sesja uklada runde od nowa, bez falszywego podsumowania', async () => {
  const Swapper = () => {
    const [lib, setLib] = useState(libOf([makeCard('cat'), makeCard('dog')]));
    return (
      <>
        <button
          type="button"
          onClick={() => setLib(libOf([makeCard('bird'), makeCard('fish')]))}
        >
          podmien
        </button>
        <Study
          deck={lib.decks[0]}
          library={lib}
          rng={() => 0}
          now={() => '2026-11-04T12:00:00.000Z'}
          onMastery={(cardId, mastery) => setLib(setMastery(lib, cardId, mastery))}
          onImport={setLib}
          onExit={onExit}
        />
      </>
    );
  };

  render(<Swapper />);
  await userEvent.click(screen.getByRole('button', { name: 'podmien' }));

  expect(screen.queryByTestId('study-recap')).toBeNull();
  expect(['bird', 'fish']).toContain(front());
  // Kolejka wyparowala w calosci, wiec reconcile otwiera kolejna runde na nowych kartach.
  expect(screen.getByTestId('study-round')).toHaveTextContent('karta 1 z 2');
});
