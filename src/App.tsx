import { useEffect, useRef, useState } from 'react';
import { AddBar, type AddOutcome } from './components/AddBar';
import { DeckTabs } from './components/DeckTabs';
import { BackupBar } from './components/BackupBar';
import { ManualAdd } from './components/ManualAdd';
import { Review } from './components/Review';
import { ShotTranslate } from './components/ShotTranslate';
import { Study } from './components/Study';
import { translate } from './api/translate';
import { translateImage } from './api/translateImage';
import { useLibrary } from './hooks/useLibrary';
import { parseBackup } from './domain/storage';
import { loadStudyOpen, saveStudyOpen } from './domain/studyStore';
import { activeDeck, totalCards } from './domain/decks';
import { DECK_CAPACITY, type ShotTranslation, type Translation } from './types';

function cardWord(count: number) {
  if (count === 1) return 'fiszka';
  const last = count % 10;
  const teens = count % 100;
  if (last >= 2 && last <= 4 && (teens < 10 || teens >= 20)) return 'fiszki';
  return 'fiszek';
}

export default function App() {
  const { library, add, remove, star, rename, mastery, importLibrary, backupOk, localOk } =
    useLibrary();
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ cardId: string; token: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [studying, setStudying] = useState(loadStudyOpen);
  const pending = useRef(new Set<AbortController>());

  useEffect(() => {
    const running = pending.current;
    return () => {
      running.forEach((controller) => controller.abort());
      running.clear();
    };
  }, []);

  const total = totalCards(library);
  const newestDeck = activeDeck(library);
  const selectedDeck = library.decks.find((deck) => deck.id === selectedDeckId) ?? newestDeck;

  // Tlumaczenie niczego nie zapisuje. Fiszka powstaje dopiero wtedy, gdy uzytkownik
  // potwierdzi gotowe tlumaczenie przyciskiem "dodaj".
  const onTranslate = async (text: string): Promise<Translation> => {
    const controller = new AbortController();
    pending.current.add(controller);
    try {
      return await translate(text, controller.signal);
    } finally {
      pending.current.delete(controller);
    }
  };

  // Wklejony zrzut to dluzsze polecenie na zajeciach: tlumaczymy je tylko do
  // przeczytania, wiec nic z niego nie trafia do biblioteki.
  const onReadShot = async (dataUrl: string): Promise<ShotTranslation> => {
    const controller = new AbortController();
    pending.current.add(controller);
    try {
      return await translateImage(dataUrl, controller.signal);
    } finally {
      pending.current.delete(controller);
    }
  };

  // Ta sama droga dla tlumaczenia potwierdzonego przyciskiem i dla wlasnej fiszki:
  // oba trafiaja do zestawu z gotowym juz tlumaczeniem.
  const onAdd = (translation: Translation): AddOutcome => {
    const { card, deck, duplicate } = add(translation);
    setSelectedDeckId(deck.id);
    setFocus((previous) => ({ cardId: card.id, token: (previous?.token ?? 0) + 1 }));
    setNotice('');
    return { duplicate, deckIndex: deck.index };
  };

  // Backup wchodzi przez te sama walidacje co pamiec przegladarki: do stanu apki nie
  // moze wejsc biblioteka o zlym ksztalcie, bo zapisalaby sie od razu w obu kopiach.
  const onImportJson = (text: string) => {
    const parsed = parseBackup(text);
    if (!parsed) {
      setNotice('nie udalo sie wczytac backupu, plik nie jest poprawnym JSON-em z fiszkami');
      return;
    }
    // Pusty plik to niemal zawsze pomylka przy wybieraniu backupu, a nie prosba
    // o skasowanie fiszek.
    if (totalCards(parsed) === 0 && total > 0) {
      setNotice('backup jest pusty, fiszki zostaly bez zmian');
      return;
    }
    importLibrary(parsed);
    setSelectedDeckId(null);
    setFocus(null);
    setNotice('backup wczytany');
  };

  const leaveStudy = () => {
    setStudying(false);
    saveStudyOpen(false);
  };

  // Biblioteka bez zestawow nie ma ekranu nauki, wiec zapamietana flaga musi zgasnac.
  // Inaczej dodanie pierwszej fiszki wrzucaloby wprost w nauke, zamiast ja pokazac.
  useEffect(() => {
    if (studying && library.decks.length === 0) leaveStudy();
  }, [studying, library.decks.length]);

  // Nauka dostaje osobny ekran: tryb pracy z tlumaczeniem i dodawaniem fiszek znika,
  // zeby w trakcie nauki nie bylo czym podejrzec odpowiedzi.
  if (studying && selectedDeck) {
    return (
      <main className="app">
        <header className="app-header">
          <h1>angielski</h1>
        </header>

        <Study
          deck={selectedDeck}
          library={library}
          onMastery={mastery}
          onImport={importLibrary}
          onExit={leaveStudy}
        />
      </main>
    );
  }

  return (
    <main className="app">
      <header className="app-header">
        <h1>angielski</h1>
        <AddBar onTranslate={onTranslate} onAdd={onAdd} />
        <ManualAdd onSave={onAdd} />
        <ShotTranslate onRead={onReadShot} />
      </header>

      <section className="summary">
        <p data-testid="total-count" className="total-count">
          {total} {cardWord(total)}
          {newestDeck
            ? ` - zestaw ${newestDeck.index}, ${newestDeck.cards.length}/${DECK_CAPACITY}`
            : ''}
        </p>
        {total > 0 && (
          <DeckTabs
            decks={library.decks}
            activeDeckId={selectedDeck?.id}
            onSelect={(deckId) => {
              setSelectedDeckId(deckId);
              setFocus(null);
            }}
            onRename={rename}
          />
        )}
      </section>

      {selectedDeck && selectedDeck.cards.length > 0 && (
        <p className="study-launch">
          <button
            data-testid="btn-study"
            type="button"
            onClick={() => {
              setStudying(true);
              saveStudyOpen(true);
            }}
          >
            ucz sie
          </button>
        </p>
      )}
      <Review deck={selectedDeck} focus={focus} onDelete={remove} onStar={star} />

      <footer className="app-footer">
        <BackupBar onImportJson={onImportJson} />
        {notice && <p className="notice">{notice}</p>}
        {!backupOk && (
          <p data-testid="backup-warning" className="notice notice-error">
            kopia na dysku sie nie udala, fiszki sa na razie tylko w przegladarce
          </p>
        )}
        {!localOk && (
          <p data-testid="local-warning" className="notice notice-error">
            przegladarka nie pozwala zapisac fiszek u siebie, zostaje tylko kopia na dysku
          </p>
        )}
      </footer>
    </main>
  );
}
