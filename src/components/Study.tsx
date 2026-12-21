import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  answer,
  buildRound,
  currentCardId,
  isHardCard,
  nextRound,
  progress,
  reconcile,
  requiredStreak,
  resetDeckMastery,
  type SessionState,
} from '../domain/study';
import { clearSession, loadSession, saveSession } from '../domain/studyStore';
import type { Card, Deck, Library, Mastery } from '../types';

export interface StudyProps {
  deck: Deck | undefined;
  library: Library;
  onMastery: (cardId: string, mastery: Mastery) => void;
  onImport: (library: Library) => void;
  onExit: () => void;
  rng?: () => number;
  now?: () => string;
}

const isoNow = () => new Date().toISOString();

// Pisanie w polu tekstowym ma pierwszenstwo przed skrotami. Sprawdzamy atrybut, a nie
// isContentEditable, bo jsdom go nie wylicza.
const TYPING_SELECTOR = 'input, textarea, [contenteditable=""], [contenteditable="true"]';

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TYPING_SELECTOR) !== null;
}

function cardHint(card: Card): string {
  if (card.mastery.state === 'new') return 'pierwsze podejscie';
  if (card.mastery.streak > 0) {
    return `jeszcze ${requiredStreak(card) - card.mastery.streak} poprawna`;
  }
  return 'po bledzie potrzebne 2 poprawne pod rzad';
}

function recapHint(card: Card): string {
  if (card.mastery.state === 'known') return 'opanowana';
  if (card.mastery.streak > 0) {
    return `jeszcze ${requiredStreak(card) - card.mastery.streak} poprawna`;
  }
  return 'wroci w nastepnej rundzie';
}

export function Study({
  deck,
  library,
  onMastery,
  onImport,
  onExit,
  rng = Math.random,
  now = isoNow,
}: StudyProps) {
  const open = (target: Deck | undefined) =>
    reconcile(target ? loadSession(target.id) : null, target, rng, now());

  const [session, setSession] = useState<SessionState | null>(() => open(deck));
  const [flipped, setFlipped] = useState(false);
  const [saveOk, setSaveOk] = useState(true);
  const latest = useRef(session);

  const deckId = deck?.id;
  const [tracker, setTracker] = useState(deckId);
  if (tracker !== deckId) {
    setTracker(deckId);
    const fresh = open(deck);
    latest.current = fresh;
    setSession(fresh);
    setFlipped(false);
  }

  const stats = progress(deck, session);
  // Sesja konczy sie wtedy, gdy w rotacji nie ma juz zadnej karty, nigdy po pozycji
  // w kolejce: sprawdzanie indeksu zamykaloby sesje przed opanowaniem calego zestawu.
  const finished = session === null || stats.left === 0;

  useEffect(() => {
    if (!deckId) return;
    setSaveOk(session && !finished ? saveSession(session) : clearSession(deckId));
  }, [session, deckId, finished]);

  const apply = (next: SessionState | null) => {
    latest.current = next;
    setSession(next);
  };

  const cardId = currentCardId(session);
  const card = deck?.cards.find((c) => c.id === cardId);

  // Biblioteka moze podmienic sie pod gotowa sesja: kopia z dysku wygrywa przy wejsciu
  // na strone i karta z kolejki przestaje istniec. Kolejke skladamy wtedy od nowa,
  // inaczej nieskonczona runda pokazywalaby swoje podsumowanie.
  if (deck && session?.deckId === deck.id && session.phase === 'card' && !card) {
    const fixed = reconcile(session, deck, rng, now());
    latest.current = fixed;
    setSession(fixed);
    setFlipped(false);
  }

  const reply = (value: 'know' | 'dont') => {
    const state = latest.current;
    if (!state || !deck || !cardId) return;
    const result = answer(state, deck, cardId, value, now());
    if (!result) return;
    onMastery(cardId, result.mastery);
    apply(result.state);
    setFlipped(false);
  };

  const onCardScreen = Boolean(
    deck && deck.cards.length > 0 && !finished && session?.phase === 'card' && card,
  );

  // Nasluch siedzi na dokumencie, zeby skroty dzialaly od wejscia w nauke, bez focusu na
  // karcie. Referencja trzyma najswiezsza wersje reply, inaczej nasluch pracowalby na
  // sesji z chwili podpiecia.
  const replyRef = useRef(reply);
  replyRef.current = reply;

  useEffect(() => {
    if (!onCardScreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Autorepeat z przytrzymanego klawisza nie moze byc odpowiedzia: trzymana strzalka
      // przeklikiwala caly zestaw, a trzymana spacja migotala tlumaczeniem.
      if (event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (event.key === ' ') {
        // bez tego spacja przewija strone i wciska ostatnio sfokusowany przycisk
        event.preventDefault();
        setFlipped((value) => !value);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        replyRef.current('dont');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        replyRef.current('know');
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCardScreen]);

  const goNextRound = () => {
    const state = latest.current;
    if (!state || !deck) return;
    apply(nextRound(state, deck, rng));
    setFlipped(false);
  };

  const restart = () => {
    if (!deck) return;
    const nextLibrary = resetDeckMastery(library, deck.id);
    const nextDeck = nextLibrary.decks.find((d) => d.id === deck.id);
    onImport(nextLibrary);
    apply(nextDeck ? buildRound(nextDeck, 1, null, rng, now()) : null);
    setFlipped(false);
  };

  const exitButton = (label: string) => (
    <button data-testid="btn-study-exit" type="button" onClick={onExit}>
      {label}
    </button>
  );

  if (!deck || deck.cards.length === 0) {
    return (
      <section data-testid="study-root" className="study">
        <p data-testid="study-empty" className="empty-state">
          brak fiszek do nauki. dodaj fiszke u gory.
        </p>
        {exitButton('wroc do przegladania')}
      </section>
    );
  }

  const bar = (
    <div className="study-head">
      <div
        data-testid="study-progress"
        className="study-progress"
        role="progressbar"
        aria-label="opanowane fiszki"
        aria-valuemin={0}
        aria-valuenow={stats.known}
        aria-valuemax={stats.total}
        // ulamek postepu idzie do CSS, ktory rysuje pasek pseudoelementem
        style={{ '--progress': stats.total ? stats.known / stats.total : 0 } as CSSProperties}
      >
        opanowane {stats.known} / {stats.total}
      </div>
      <p className="study-left">do powtorki: {stats.left}</p>
    </div>
  );

  const warning = !saveOk && (
    <p className="notice notice-error">
      nie udalo sie zapisac postepu sesji, po przeladowaniu runda zacznie sie od nowa
    </p>
  );

  if (finished) {
    const rounds = session?.round ?? 0;
    return (
      <section data-testid="study-root" className="study">
        {bar}
        <div data-testid="study-done" className="study-done">
          <h2>caly zestaw opanowany</h2>
          <p>
            opanowane {stats.known} / {stats.total}
          </p>
          <p>
            pierwszy strzal: {stats.firstTry} / {stats.total}
          </p>
          {rounds > 0 && <p>rundy: {rounds}</p>}
          <div className="study-actions">
            <button data-testid="btn-study-restart" type="button" onClick={restart}>
              ucz sie od nowa
            </button>
            {exitButton('wroc do przegladania')}
          </div>
        </div>
        {warning}
      </section>
    );
  }

  if (!session || session.phase === 'recap' || !card) {
    const seen = session.planned
      .map((id) => deck.cards.find((c) => c.id === id))
      .filter((c): c is Card => c !== undefined);
    return (
      <section data-testid="study-root" className="study">
        {bar}
        <div data-testid="study-recap" className="study-recap">
          <h2>runda {session.round} zakonczona</h2>
          <p>
            umiem: {session.roundRight}, nie umiem: {session.roundWrong}
          </p>
          <p>
            opanowane: {stats.known} / {stats.total}
          </p>
          <p>zostalo do powtorki: {stats.left}</p>
          <ul className="study-list">
            {seen.map((item) => (
              <li key={item.id}>
                <span className="study-list-en">{item.en}</span>
                <span className="study-list-status">{recapHint(item)}</span>
              </li>
            ))}
          </ul>
          <div className="study-actions">
            <button data-testid="btn-study-next-round" type="button" onClick={goNextRound}>
              nastepna runda
            </button>
            {exitButton('wyjdz z nauki')}
          </div>
        </div>
        {warning}
      </section>
    );
  }

  return (
    <section data-testid="study-root" className="study">
      {bar}
      <p data-testid="study-round" className="study-round">
        runda {session.round}, karta {session.position + 1} z {stats.roundSize}
      </p>

      <article
        data-testid="study-card"
        className={`card study-card${flipped ? ' card-flipped' : ''}`}
        role="button"
        tabIndex={0}
        aria-label="fiszka, kliknij aby odwrocic"
        onClick={() => setFlipped((value) => !value)}
      >
        <p data-testid="study-front" className="card-front">
          {card.en}
        </p>
        {isHardCard(card) && <span className="study-hard">trudna</span>}
        {flipped && (
          <div data-testid="study-back" className="card-back">
            <p className="card-pl">{card.pl}</p>
            {card.note && (
              <p data-testid="card-note" className="card-note">
                {card.note}
              </p>
            )}
            {card.literal && <p className="card-literal">doslownie: {card.literal}</p>}
          </div>
        )}
      </article>

      <p className="study-hint" aria-live="polite">
        {cardHint(card)}
      </p>

      <div className="study-answers">
        <button data-testid="btn-dont-know" type="button" onClick={() => reply('dont')}>
          nie umiem
        </button>
        <button data-testid="btn-know" type="button" onClick={() => reply('know')}>
          umiem
        </button>
      </div>

      <p data-testid="study-keys" className="study-keys">
        spacja odwraca, strzalki lewo/prawo: nie umiem / umiem
      </p>

      <div className="study-actions">{exitButton('wyjdz z nauki')}</div>
      {warning}
    </section>
  );
}
