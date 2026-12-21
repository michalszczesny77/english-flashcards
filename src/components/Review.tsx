import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { POS_LABEL, type Deck } from '../types';

export interface ReviewProps {
  deck: Deck | undefined;
  focus?: { cardId: string; token: number } | null;
  onDelete: (cardId: string) => void;
  onStar: (cardId: string) => void;
}

const SWIPE_THRESHOLD = 60;
/** Ponizej tego przesuniecia gest jest jeszcze dotknieciem, a nie ciagnieciem karty. */
const TAP_SLOP = 10;
/** Pola, ktore same obsluguja spacje i strzalki, maja pierwszenstwo nad skrotami. */
const OWN_KEYS_TAGS = ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'];

export function Review({ deck, focus, onDelete, onStar }: ReviewProps) {
  const [index, setIndex] = useState(0);
  // Odwrocenie trzyma sie id fiszki, nie pozycji w zestawie: usuniecie odwroconej
  // fiszki odslanialoby inaczej gotowa odpowiedz tej, ktora wchodzi na jej miejsce.
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [drag, setDrag] = useState(0);
  const startX = useRef<number | null>(null);
  const pointer = useRef<number | null>(null);
  const dragged = useRef(false);

  const deckId = deck?.id;
  const token = focus?.token ?? null;
  const [tracker, setTracker] = useState({ deckId, token });
  if (tracker.deckId !== deckId || tracker.token !== token) {
    setTracker({ deckId, token });
    const focused = focus ? (deck?.cards.findIndex((c) => c.id === focus.cardId) ?? -1) : -1;
    setIndex(focused >= 0 ? focused : 0);
    setFlippedId(null);
    setDrag(0);
  }

  const cards = deck?.cards ?? [];
  const size = cards.length;
  const position = size === 0 ? 0 : Math.min(index, size - 1);
  const card = cards[position];
  const cardId = card?.id;
  const flipped = cardId !== undefined && flippedId === cardId;

  const flip = () => setFlippedId((current) => (cardId && current !== cardId ? cardId : null));

  const go = (delta: number) => {
    if (size === 0) return;
    const next = Math.min(Math.max(position + delta, 0), size - 1);
    if (next === position) return;
    setIndex(next);
    setFlippedId(null);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && OWN_KEYS_TAGS.includes(target.tagName)) return;
      if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        flip();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [position, size, cardId]);

  if (!card) {
    return (
      <section data-testid="review-root" className="review review-empty" tabIndex={0}>
        <p data-testid="empty-state" className="empty-state">
          brak fiszek. przetlumacz slowo u gory i kliknij dodaj.
        </p>
      </section>
    );
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    // Drugi palec nie przejmuje gestu: jego punkt startu podmienilby punkt pierwszego
    // i puszczenie pierwszego palca przestawialoby fiszke nie w te strone, co ruch.
    if (pointer.current !== null) return;
    pointer.current = event.pointerId;
    startX.current = event.clientX;
    dragged.current = false;
    // Bez przechwycenia wskaznika obrot karty wyprowadza kursor poza jej obszar przy
    // dluzszym pociagnieciu, pointerup trafia w inny element i gest nigdy sie nie konczy.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (pointer.current !== event.pointerId || startX.current === null) return;
    const dx = event.clientX - startX.current;
    if (Math.abs(dx) > TAP_SLOP) dragged.current = true;
    setDrag(dx);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    if (pointer.current !== event.pointerId || startX.current === null) return;
    const dx = event.clientX - startX.current;
    pointer.current = null;
    startX.current = null;
    setDrag(0);
    if (dx <= -SWIPE_THRESHOLD) go(1);
    else if (dx >= SWIPE_THRESHOLD) go(-1);
  };

  const onCardClick = () => {
    // Ciagniecie karty konczy sie klikiem, ale dotknieciem nie jest: karta, ktora
    // wrocila na miejsce, nie moze przy okazji pokazac odpowiedzi.
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    flip();
  };

  return (
    <section data-testid="review-root" className="review" tabIndex={0}>
      <div className="review-card-area">
        <article
          data-testid="card"
          className={`card${flipped ? ' card-flipped' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="fiszka, kliknij aby odwrocic"
          style={{ transform: `translateX(${drag}px) rotate(${drag / 40}deg)` }}
          onClick={onCardClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <p data-testid="card-front" className="card-front">
            {card.en}
          </p>
          {flipped && (
            <div data-testid="card-back" className="card-back">
              <p className="card-pl">{card.pl}</p>
              {card.note && (
                <p data-testid="card-note" className="card-note">
                  {card.note}
                </p>
              )}
              {card.literal && <p className="card-literal">doslownie: {card.literal}</p>}
              <div className="card-tags">
                {card.pos && (
                  <p data-testid="card-pos" className="card-pos">
                    {POS_LABEL[card.pos]}
                  </p>
                )}
                {/* Dostawca oddaje dla fraz ten sam rodzaj co czesc mowy, a dwa
                    identyczne znaczniki pod fiszka tylko robia szum. */}
                {(!card.pos || POS_LABEL[card.pos] !== card.kind) && (
                  <p data-testid="card-kind" className="card-kind">
                    {card.kind}
                  </p>
                )}
              </div>
            </div>
          )}
        </article>
      </div>

      <div className="review-controls">
        <button
          data-testid="btn-prev"
          type="button"
          className={position === 0 ? 'edge' : undefined}
          disabled={position === 0}
          onClick={() => go(-1)}
        >
          poprzednia
        </button>
        <button data-testid="btn-flip" type="button" onClick={flip}>
          odwroc
        </button>
        <button
          data-testid="btn-next"
          type="button"
          className={position === size - 1 ? 'edge' : undefined}
          disabled={position === size - 1}
          onClick={() => go(1)}
        >
          nastepna
        </button>
      </div>

      <div className="review-meta">
        <span data-testid="card-counter" className="card-counter">
          {position + 1} / {size}
        </span>
        <button
          data-testid="btn-star"
          type="button"
          aria-pressed={card.starred}
          aria-label="oznacz gwiazdka"
          onClick={() => onStar(card.id)}
        >
          {card.starred ? 'gwiazdka' : 'bez gwiazdki'}
        </button>
        <button data-testid="btn-delete" type="button" onClick={() => onDelete(card.id)}>
          usun
        </button>
      </div>
    </section>
  );
}
