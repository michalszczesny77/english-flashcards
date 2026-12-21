import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { DECK_NAME_MAX, type Deck } from '../types';

export interface DeckTabsProps {
  decks: Deck[];
  activeDeckId: string | undefined;
  onSelect: (deckId: string) => void;
  onRename: (deckId: string, name: string) => void;
}

/** Po tylu milisekundach przytrzymania palca menu otwiera sie jak po prawym klawiszu. */
const LONG_PRESS_MS = 500;

/** Powyzej tego przesuniecia palec przewija strone, a nie przytrzymuje zakladki. */
const LONG_PRESS_SLOP = 10;

/**
 * Rozmiar menu wziety wprost z arkusza stylow: .deck-menu ma 11rem szerokosci i jedna
 * opcje. Pozycje wyliczamy przed renderem, wiec nie ma jeszcze czego zmierzyc, a menu
 * otwarte przy krawedzi okna musi zmiescic sie w calosci.
 */
export const DECK_MENU_SIZE = { width: 176, height: 44 };
const DECK_MENU_MARGIN = 8;

type Menu = { deck: Deck; x: number; y: number };

/** Punkt klikniecia dociagniety tak, zeby cale menu zostalo w oknie. */
function menuSpot(x: number, y: number): { x: number; y: number } {
  const lastX = window.innerWidth - DECK_MENU_SIZE.width - DECK_MENU_MARGIN;
  const lastY = window.innerHeight - DECK_MENU_SIZE.height - DECK_MENU_MARGIN;
  return {
    x: Math.max(DECK_MENU_MARGIN, Math.min(x, lastX)),
    y: Math.max(DECK_MENU_MARGIN, Math.min(y, lastY)),
  };
}

export function DeckTabs({ decks, activeDeckId, onSelect, onRename }: DeckTabsProps) {
  const [editedDeckId, setEditedDeckId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [menu, setMenu] = useState<Menu | null>(null);
  const [focusDeckId, setFocusDeckId] = useState<string | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const skipClick = useRef(false);
  const tabs = useRef(new Map<string, HTMLButtonElement>());

  const closeMenu = () => setMenu(null);

  // Menu kontekstowe ma znikac tak, jak znika systemowe: po Escape, po kliknieciu
  // gdziekolwiek indziej i po przewinieciu strony, bo wtedy wisialoby obok zakladki.
  // Po Escape focus wraca na zakladke, a po kliknieciu obok zostaje tam, gdzie klik.
  // Przewijanie lapiemy przez kolko myszki, a nie przez zdarzenie scroll: palcem i
  // suwakiem przewija sie od pointerdown, ktory zamyka menu wyzej, a samo scroll
  // dostaje takze przewiniecia zrobione przez przegladarke (dociaganie elementu do
  // widoku), ktore zdmuchnelyby menu zaraz po otwarciu.
  useEffect(() => {
    if (!menu) return;

    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setFocusDeckId(menu.deck.id);
      closeMenu();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', closeMenu);
    window.addEventListener('wheel', closeMenu, { passive: true });
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', closeMenu);
      window.removeEventListener('wheel', closeMenu);
      window.removeEventListener('resize', closeMenu);
    };
  }, [menu]);

  // Menu i pole nazwy znikaja razem z elementem, ktory trzymal focus, wiec bez tego
  // klawiatura zostawalaby na niczym.
  useEffect(() => {
    if (!focusDeckId) return;
    tabs.current.get(focusDeckId)?.focus();
    setFocusDeckId(null);
  }, [focusDeckId]);

  const cancelLongPress = () => {
    pressStart.current = null;
    if (longPress.current === null) return;
    clearTimeout(longPress.current);
    longPress.current = null;
  };

  useEffect(() => cancelLongPress, []);

  const stopEditing = () => {
    setFocusDeckId(editedDeckId);
    setEditedDeckId(null);
    setDraft('');
  };

  const startEditing = (deck: Deck) => {
    closeMenu();
    setEditedDeckId(deck.id);
    setDraft(deck.name);
  };

  const openMenu = (deck: Deck, x: number, y: number) => {
    setEditedDeckId(null);
    setMenu({ deck, ...menuSpot(x, y) });
  };

  // Na telefonie nie ma prawego klawisza, wiec to samo menu otwiera przytrzymanie palca.
  const onPointerDown = (deck: Deck) => (event: PointerEvent<HTMLButtonElement>) => {
    skipClick.current = false;
    if (event.pointerType !== 'touch') return;
    const { clientX, clientY } = event;
    cancelLongPress();
    pressStart.current = { x: clientX, y: clientY };
    longPress.current = setTimeout(() => {
      longPress.current = null;
      skipClick.current = true;
      openMenu(deck, clientX, clientY);
    }, LONG_PRESS_MS);
  };

  // Palec, ktory odjechal od zakladki, przewija strone i nie ma otwierac menu.
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = pressStart.current;
    if (longPress.current === null || start === null) return;
    const odleglosc = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (odleglosc > LONG_PRESS_SLOP) cancelLongPress();
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const name = draft.trim();
    // Pusta nazwa nie moze zabrac zestawowi nazwy, wiec nie zapisujemy jej wcale.
    if (editedDeckId && name) onRename(editedDeckId, name);
    stopEditing();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') stopEditing();
  };

  return (
    <nav data-testid="deck-tabs" className="deck-tabs" role="tablist" aria-label="zestawy fiszek">
      {decks.map((deck) => {
        const active = deck.id === activeDeckId;

        if (deck.id === editedDeckId) {
          return (
            <form key={deck.id} className="deck-rename" onSubmit={save}>
              <input
                data-testid="input-deck-name"
                className="deck-rename-input"
                type="text"
                autoFocus
                autoComplete="off"
                maxLength={DECK_NAME_MAX}
                aria-label="nazwa zestawu"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
              />
              <button data-testid="btn-rename-save" type="submit">
                zapisz
              </button>
              <button data-testid="btn-rename-cancel" type="button" onClick={stopEditing}>
                anuluj
              </button>
            </form>
          );
        }

        return (
          <button
            key={deck.id}
            ref={(element) => {
              if (element) tabs.current.set(deck.id, element);
              else tabs.current.delete(deck.id);
            }}
            data-testid={`deck-tab-${deck.index}`}
            className={`deck-tab${active ? ' active' : ''}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-haspopup="menu"
            onClick={() => {
              // Przytrzymanie palca otwarlo juz menu, wiec to samo dotkniecie nie moze
              // przy okazji przelaczac zestawu.
              if (skipClick.current) {
                skipClick.current = false;
                return;
              }
              onSelect(deck.id);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              openMenu(deck, event.clientX, event.clientY);
            }}
            onPointerDown={onPointerDown(deck)}
            onPointerMove={onPointerMove}
            onPointerUp={cancelLongPress}
            onPointerCancel={cancelLongPress}
            onPointerLeave={cancelLongPress}
          >
            <span {...(active ? { 'data-testid': 'deck-name' } : {})} className="deck-tab-name">
              {deck.name}
            </span>
            <span className="deck-tab-count">{deck.cards.length}</span>
          </button>
        );
      })}

      {menu && (
        <div
          data-testid="deck-menu"
          className="deck-menu"
          role="menu"
          aria-label={`zestaw ${menu.deck.index}`}
          style={{ left: menu.x, top: menu.y }}
          // Wlasny pointerdown nie moze zamknac menu, zanim klikniecie dojdzie do opcji.
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            data-testid="btn-rename-deck"
            className="deck-menu-item"
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => startEditing(menu.deck)}
          >
            zmien nazwe
          </button>
        </div>
      )}
    </nav>
  );
}
