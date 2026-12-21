import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DECK_MENU_SIZE, DeckTabs } from './DeckTabs';
import { DECK_NAME_MAX, NEW_MASTERY, type Card, type Deck } from '../types';

const makeCard = (en: string): Card => ({
  id: `card-${en}`,
  en,
  pl: 'x',
  kind: 'word',
  createdAt: '2026-11-04T10:00:00.000Z',
  starred: false,
  mastery: NEW_MASTERY,
});

const deck = (index: number, cardCount: number): Deck => ({
  id: `deck-${index}`,
  index,
  name: `Zestaw ${index}`,
  createdAt: '2026-11-04T10:00:00.000Z',
  cards: Array.from({ length: cardCount }, (_, i) => makeCard(`${index}-${i}`)),
});

test('renderuje zakladke dla kazdego zestawu', () => {
  render(<DeckTabs decks={[deck(1, 100), deck(2, 7)]} activeDeckId="deck-2" onSelect={() => {}} onRename={() => {}} />);

  expect(screen.getByTestId('deck-tabs')).toBeInTheDocument();
  expect(screen.getByTestId('deck-tab-1')).toBeInTheDocument();
  expect(screen.getByTestId('deck-tab-2')).toBeInTheDocument();
});

test('zakladka pokazuje liczbe fiszek w zestawie', () => {
  render(<DeckTabs decks={[deck(1, 100), deck(2, 7)]} activeDeckId="deck-2" onSelect={() => {}} onRename={() => {}} />);

  expect(screen.getByTestId('deck-tab-1')).toHaveTextContent('100');
  expect(screen.getByTestId('deck-tab-2')).toHaveTextContent('7');
});

test('klik wola onSelect z id zestawu', async () => {
  const onSelect = vi.fn();
  render(<DeckTabs decks={[deck(1, 100), deck(2, 7)]} activeDeckId="deck-2" onSelect={onSelect} onRename={() => {}} />);

  await userEvent.click(screen.getByTestId('deck-tab-1'));

  expect(onSelect).toHaveBeenCalledWith('deck-1');
});

test('aktywna zakladka jest wyrozniona', () => {
  render(<DeckTabs decks={[deck(1, 100), deck(2, 7)]} activeDeckId="deck-2" onSelect={() => {}} onRename={() => {}} />);

  expect(screen.getByTestId('deck-tab-2')).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByTestId('deck-tab-2').className).toMatch(/active/);
  expect(screen.getByTestId('deck-tab-1')).toHaveAttribute('aria-selected', 'false');
  expect(screen.getByTestId('deck-tab-1').className).not.toMatch(/active/);
});

test('brak zestawow nie renderuje zadnej zakladki', () => {
  render(<DeckTabs decks={[]} activeDeckId={undefined} onSelect={() => {}} onRename={() => {}} />);

  expect(screen.queryByTestId('deck-tab-1')).toBeNull();
});

/**
 * Zmiana nazwy siedzi w menu pod prawym klawiszem, wiec kazdy test o nazwie
 * najpierw to menu otwiera.
 */
const otworzMenu = async (tabTestId = 'deck-tab-2') => {
  await userEvent.pointer({ keys: '[MouseRight]', target: screen.getByTestId(tabTestId) });
};

const renderTabs = (onRename = vi.fn()) => {
  render(
    <DeckTabs
      decks={[deck(1, 100), deck(2, 7)]}
      activeDeckId="deck-2"
      onSelect={() => {}}
      onRename={onRename}
    />,
  );
  return onRename;
};

test('zakladka pokazuje nazwe zestawu', () => {
  renderTabs();

  expect(screen.getByTestId('deck-tab-1')).toHaveTextContent('Zestaw 1');
  expect(screen.getByTestId('deck-tab-2')).toHaveTextContent('Zestaw 2');
});

test('bez prawego klikniecia nie ma zadnego przycisku zmiany nazwy', () => {
  renderTabs();

  expect(screen.getByTestId('deck-name')).toHaveTextContent('Zestaw 2');
  expect(screen.queryByTestId('btn-rename-deck')).toBeNull();
  expect(screen.queryByTestId('deck-menu')).toBeNull();
});

test('prawy klik w zakladke otwiera menu z jedna opcja', async () => {
  renderTabs();

  await otworzMenu();

  expect(screen.getByTestId('deck-menu')).toBeInTheDocument();
  expect(screen.getAllByTestId('btn-rename-deck')).toHaveLength(1);
});

test('prawy klik nie wywoluje menu przegladarki', async () => {
  renderTabs();

  const zdarzenie = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  screen.getByTestId('deck-tab-2').dispatchEvent(zdarzenie);

  expect(zdarzenie.defaultPrevented).toBe(true);
});

test('prawy klik w nieaktywna zakladke pozwala zmienic wlasnie jej nazwe', async () => {
  const onRename = renderTabs();

  await otworzMenu('deck-tab-1');
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), 'rzeczowniki{Enter}');

  expect(onRename).toHaveBeenCalledWith('deck-1', 'rzeczowniki');
});

test('Escape zamyka menu, nie otwierajac edycji', async () => {
  renderTabs();

  await otworzMenu();
  await userEvent.keyboard('{Escape}');

  expect(screen.queryByTestId('deck-menu')).toBeNull();
  expect(screen.queryByTestId('input-deck-name')).toBeNull();
});

test('klik poza menu je zamyka', async () => {
  renderTabs();

  await otworzMenu();
  await userEvent.click(document.body);

  expect(screen.queryByTestId('deck-menu')).toBeNull();
});

test('drugi prawy klik przenosi menu na inna zakladke', async () => {
  renderTabs();

  await otworzMenu('deck-tab-2');
  await otworzMenu('deck-tab-1');

  expect(screen.getAllByTestId('deck-menu')).toHaveLength(1);
  expect(screen.getByTestId('deck-menu')).toHaveAttribute('aria-label', 'zestaw 1');
});

test('dlugie przytrzymanie palcem otwiera menu, bo na telefonie nie ma prawego klawisza', async () => {
  vi.useFakeTimers();
  try {
    renderTabs();

    fireEvent.pointerDown(screen.getByTestId('deck-tab-2'), { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(screen.getByTestId('deck-menu')).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

test('krotkie dotkniecie nie otwiera menu', async () => {
  vi.useFakeTimers();
  try {
    renderTabs();

    const tab = screen.getByTestId('deck-tab-2');
    fireEvent.pointerDown(tab, { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    fireEvent.pointerUp(tab, { pointerType: 'touch' });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(screen.queryByTestId('deck-menu')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test('klik w zmiane nazwy daje pole z aktualna nazwa', async () => {
  renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));

  expect(screen.getByTestId('input-deck-name')).toHaveValue('Zestaw 2');
  expect(screen.getByTestId('btn-rename-save')).toBeInTheDocument();
  expect(screen.getByTestId('btn-rename-cancel')).toBeInTheDocument();
});

test('Enter zatwierdza nowa nazwe', async () => {
  const onRename = renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), 'czasowniki{Enter}');

  expect(onRename).toHaveBeenCalledWith('deck-2', 'czasowniki');
  expect(screen.queryByTestId('input-deck-name')).toBeNull();
});

test('przycisk zapisu tez zatwierdza nowa nazwe', async () => {
  const onRename = renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), 'idiomy');
  await userEvent.click(screen.getByTestId('btn-rename-save'));

  expect(onRename).toHaveBeenCalledWith('deck-2', 'idiomy');
});

test('nazwa jest obcinana z bialych znakow', async () => {
  const onRename = renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), '  idiomy  {Enter}');

  expect(onRename).toHaveBeenCalledWith('deck-2', 'idiomy');
});

test('Escape anuluje edycje i przywraca poprzednia nazwe', async () => {
  const onRename = renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), 'cos innego{Escape}');

  expect(onRename).not.toHaveBeenCalled();
  expect(screen.queryByTestId('input-deck-name')).toBeNull();
  expect(screen.getByTestId('deck-name')).toHaveTextContent('Zestaw 2');
});

test('ponowne otwarcie edycji po anulowaniu pokazuje stara nazwe', async () => {
  renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), 'cos innego');
  await userEvent.click(screen.getByTestId('btn-rename-cancel'));
  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));

  expect(screen.getByTestId('input-deck-name')).toHaveValue('Zestaw 2');
});

test('pusta nazwa nie czysci nazwy zestawu', async () => {
  const onRename = renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), '   {Enter}');

  expect(onRename).not.toHaveBeenCalled();
  expect(screen.getByTestId('deck-name')).toHaveTextContent('Zestaw 2');
});

test('pole nazwy respektuje limit dlugosci', async () => {
  renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));

  expect(screen.getByTestId('input-deck-name')).toHaveAttribute(
    'maxlength',
    String(DECK_NAME_MAX),
  );
});

/* --- edge case'y menu kontekstowego przy krawedzi okna --- */

test('menu otwarte przy prawej krawedzi okna nie wychodzi za nia', async () => {
  renderTabs();

  fireEvent.contextMenu(screen.getByTestId('deck-tab-2'), {
    clientX: window.innerWidth - 4,
    clientY: 100,
  });

  const menu = screen.getByTestId('deck-menu');
  expect(Number.parseFloat(menu.style.left) + DECK_MENU_SIZE.width).toBeLessThanOrEqual(
    window.innerWidth,
  );
});

test('menu otwarte przy dolnej krawedzi okna nie wychodzi za nia', async () => {
  renderTabs();

  fireEvent.contextMenu(screen.getByTestId('deck-tab-2'), {
    clientX: 100,
    clientY: window.innerHeight - 4,
  });

  const menu = screen.getByTestId('deck-menu');
  expect(Number.parseFloat(menu.style.top) + DECK_MENU_SIZE.height).toBeLessThanOrEqual(
    window.innerHeight,
  );
});

test('menu otwarte w srodku okna stoi dokladnie tam, gdzie klikniecie', async () => {
  renderTabs();

  fireEvent.contextMenu(screen.getByTestId('deck-tab-2'), { clientX: 120, clientY: 90 });

  const menu = screen.getByTestId('deck-menu');
  expect(menu.style.left).toBe('120px');
  expect(menu.style.top).toBe('90px');
});

/* --- zamykanie menu i powrot focusu --- */

test('Escape oddaje focus zakladce, z ktorej wyszlo menu', async () => {
  renderTabs();

  await otworzMenu('deck-tab-1');
  await userEvent.keyboard('{Escape}');

  expect(screen.getByTestId('deck-tab-1')).toHaveFocus();
});

test('anulowanie zmiany nazwy oddaje focus zakladce', async () => {
  renderTabs();

  await otworzMenu('deck-tab-1');
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.click(screen.getByTestId('btn-rename-cancel'));

  expect(screen.getByTestId('deck-tab-1')).toHaveFocus();
});

test('zapis nowej nazwy oddaje focus zakladce', async () => {
  renderTabs();

  await otworzMenu('deck-tab-1');
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.type(screen.getByTestId('input-deck-name'), '{Enter}');

  expect(screen.getByTestId('deck-tab-1')).toHaveFocus();
});

test('klik obok menu nie wyrywa focusu z klikanego miejsca', async () => {
  renderTabs();
  const obok = document.createElement('input');
  document.body.append(obok);

  await otworzMenu('deck-tab-1');
  await userEvent.click(obok);

  expect(screen.queryByTestId('deck-menu')).toBeNull();
  expect(obok).toHaveFocus();
  obok.remove();
});

test('kolko myszki zamyka menu', async () => {
  renderTabs();

  await otworzMenu();
  fireEvent.wheel(window);

  expect(screen.queryByTestId('deck-menu')).toBeNull();
});

test('przewiniecie, ktorego nie zrobil uzytkownik, nie zamyka menu', async () => {
  renderTabs();

  await otworzMenu();
  fireEvent.scroll(window);

  expect(screen.getByTestId('deck-menu')).toBeInTheDocument();
});

test('prawy klik w to samo miejsce zostawia dokladnie jedno menu', async () => {
  renderTabs();

  await otworzMenu('deck-tab-2');
  await otworzMenu('deck-tab-2');

  expect(screen.getAllByTestId('deck-menu')).toHaveLength(1);
  expect(screen.getByTestId('deck-menu')).toHaveAttribute('aria-label', 'zestaw 2');
});

test('prawy klik w inna zakladke przy otwartym polu nazwy zamyka to pole', async () => {
  renderTabs();

  await otworzMenu('deck-tab-2');
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  expect(screen.getByTestId('input-deck-name')).toBeInTheDocument();

  await otworzMenu('deck-tab-1');

  expect(screen.queryByTestId('input-deck-name')).toBeNull();
  expect(screen.getByTestId('deck-menu')).toHaveAttribute('aria-label', 'zestaw 1');
});

test('wybor innej zakladki zamyka menu', async () => {
  const onSelect = vi.fn();
  render(
    <DeckTabs
      decks={[deck(1, 100), deck(2, 7)]}
      activeDeckId="deck-2"
      onSelect={onSelect}
      onRename={() => {}}
    />,
  );

  await otworzMenu('deck-tab-2');
  await userEvent.click(screen.getByTestId('deck-tab-1'));

  expect(screen.queryByTestId('deck-menu')).toBeNull();
  expect(onSelect).toHaveBeenCalledWith('deck-1');
});

/* --- przytrzymanie palcem --- */

test('przesuniecie palca w trakcie przytrzymania anuluje menu', async () => {
  vi.useFakeTimers();
  try {
    renderTabs();

    const tab = screen.getByTestId('deck-tab-2');
    fireEvent.pointerDown(tab, { pointerType: 'touch', clientX: 50, clientY: 50 });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    fireEvent.pointerMove(tab, { pointerType: 'touch', clientX: 50, clientY: 110 });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(screen.queryByTestId('deck-menu')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test('drgniecie palca o kilka pikseli nie anuluje przytrzymania', async () => {
  vi.useFakeTimers();
  try {
    renderTabs();

    const tab = screen.getByTestId('deck-tab-2');
    fireEvent.pointerDown(tab, { pointerType: 'touch', clientX: 50, clientY: 50 });
    fireEvent.pointerMove(tab, { pointerType: 'touch', clientX: 52, clientY: 51 });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(screen.getByTestId('deck-menu')).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

test('przytrzymanie palcem otwiera menu i nie przelacza zestawu', async () => {
  vi.useFakeTimers();
  const onSelect = vi.fn();
  try {
    render(
      <DeckTabs
        decks={[deck(1, 100), deck(2, 7)]}
        activeDeckId="deck-2"
        onSelect={onSelect}
        onRename={() => {}}
      />,
    );

    const tab = screen.getByTestId('deck-tab-1');
    fireEvent.pointerDown(tab, { pointerType: 'touch', clientX: 20, clientY: 20 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.pointerUp(tab, { pointerType: 'touch', clientX: 20, clientY: 20 });
    fireEvent.click(tab);

    expect(screen.getByTestId('deck-menu')).toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

test('dotkniecie po anulowanym przytrzymaniu nadal przelacza zestaw', async () => {
  vi.useFakeTimers();
  const onSelect = vi.fn();
  try {
    render(
      <DeckTabs
        decks={[deck(1, 100), deck(2, 7)]}
        activeDeckId="deck-2"
        onSelect={onSelect}
        onRename={() => {}}
      />,
    );

    const tab = screen.getByTestId('deck-tab-1');
    fireEvent.pointerDown(tab, { pointerType: 'touch', clientX: 20, clientY: 20 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.pointerUp(tab, { pointerType: 'touch' });
    fireEvent.click(tab);
    fireEvent.keyDown(document, { key: 'Escape' });

    fireEvent.pointerDown(tab, { pointerType: 'touch', clientX: 20, clientY: 20 });
    fireEvent.pointerUp(tab, { pointerType: 'touch' });
    fireEvent.click(tab);

    expect(onSelect).toHaveBeenCalledWith('deck-1');
  } finally {
    vi.useRealTimers();
  }
});

/* --- nazwy nietypowe --- */

test('nazwa z HTML-em jest pokazana jako tekst, nie jako znaczniki', () => {
  const zly: Deck = { ...deck(1, 2), name: '<script>alert(1)</script>' };
  render(<DeckTabs decks={[zly]} activeDeckId="deck-1" onSelect={() => {}} onRename={() => {}} />);

  expect(screen.getByTestId('deck-name')).toHaveTextContent('<script>alert(1)</script>');
  expect(document.querySelector('script')).toBeNull();
});

test('dwa zestawy o tej samej nazwie daja dwie osobne zakladki', () => {
  const a: Deck = { ...deck(1, 3), name: 'idiomy' };
  const b: Deck = { ...deck(2, 4), name: 'idiomy' };
  render(<DeckTabs decks={[a, b]} activeDeckId="deck-2" onSelect={() => {}} onRename={() => {}} />);

  expect(screen.getByTestId('deck-tab-1')).toHaveTextContent('idiomy');
  expect(screen.getByTestId('deck-tab-2')).toHaveTextContent('idiomy');
  expect(screen.getByTestId('deck-tab-1')).toHaveAttribute('aria-selected', 'false');
  expect(screen.getByTestId('deck-tab-2')).toHaveAttribute('aria-selected', 'true');
});

test('znaki specjalne w nazwie ida do onRename bez zmian', async () => {
  const onRename = renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), 'a&b <c> "d" 100%{Enter}');

  expect(onRename).toHaveBeenCalledWith('deck-2', 'a&b <c> "d" 100%');
});

test('klik obok otwartego pola nazwy nie zapisuje nic po cichu', async () => {
  const onRename = renderTabs();

  await otworzMenu();
  await userEvent.click(screen.getByTestId('btn-rename-deck'));
  await userEvent.clear(screen.getByTestId('input-deck-name'));
  await userEvent.type(screen.getByTestId('input-deck-name'), 'niedokonczona');
  await userEvent.click(document.body);

  expect(onRename).not.toHaveBeenCalled();
  expect(screen.getByTestId('input-deck-name')).toHaveValue('niedokonczona');
});

test('pusty zestaw ma zakladke z zerem', () => {
  render(
    <DeckTabs
      decks={[deck(1, 100), deck(2, 0)]}
      activeDeckId="deck-2"
      onSelect={() => {}}
      onRename={() => {}}
    />,
  );

  expect(screen.getByTestId('deck-tab-2')).toHaveTextContent('0');
});

test('jeden zestaw: klik we wlasna zakladke nadal wola onSelect', async () => {
  const onSelect = vi.fn();
  render(
    <DeckTabs decks={[deck(1, 5)]} activeDeckId="deck-1" onSelect={onSelect} onRename={() => {}} />,
  );

  await userEvent.click(screen.getByTestId('deck-tab-1'));

  expect(onSelect).toHaveBeenCalledWith('deck-1');
});
