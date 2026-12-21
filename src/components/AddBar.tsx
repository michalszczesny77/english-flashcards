import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { POS_LABEL, type PartOfSpeech, type Suggestion as Correction, type Translation } from '../types';
import { normalizeEn } from '../domain/decks';
import { Suggestion } from './Suggestion';

export interface AddOutcome {
  duplicate: boolean;
  deckIndex: number;
}

export interface AddBarProps {
  onTranslate: (text: string) => Promise<Translation>;
  onAdd: (translation: Translation) => AddOutcome;
}

type Status = { kind: 'idle' | 'pending' | 'done' | 'duplicate' | 'error'; text: string };
/** Gotowe tlumaczenie czekajace na decyzje. added chowa przycisk po oddaniu fiszki. */
type Result = { translation: Translation; added: boolean };

const idle: Status = { kind: 'idle', text: 'wpisz angielskie slowo, idiom lub fraze i nacisnij Enter' };

// Tyle samo przyjmuje trasa /api/translate. Sprawdzamy to takze tutaj, zeby zamiast
// angielskiego bledu serwera uzytkownik dostal komunikat po polsku i od razu.
const TEXT_MAX = 500;

const posTag = (pos?: PartOfSpeech) => {
  const label = pos ? POS_LABEL[pos] : undefined;
  return label ? ` (${label})` : '';
};

/**
 * Model potrafi oddac propozycje, ktora nic nie poprawia: powtarza wpisane slowo albo
 * nie ma polskiego tlumaczenia. Pytanie o taka poprawke tylko mieszaloby uzytkownikowi,
 * a jej zatwierdzenie zrobiloby fiszke bez tlumaczenia.
 */
const isCorrection = (suggestion: Correction, en: string) =>
  Boolean(suggestion.en.trim()) &&
  Boolean(suggestion.pl.trim()) &&
  normalizeEn(suggestion.en) !== normalizeEn(en);

export function AddBar({ onTranslate, onAdd }: AddBarProps) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>(idle);
  const [result, setResult] = useState<Result | null>(null);
  const [prompt, setPrompt] = useState<Translation['suggestion'] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Slowa, dla ktorych uzytkownik odrzucil poprawke. Zyje tyle, co sesja, zeby
  // nie pytac drugi raz o to samo.
  const rejected = useRef(new Set<string>());
  // Numer ostatniego zgloszenia. Na zajeciach Enter leci szybciej niz odpowiedz
  // serwera, a spozniona odpowiedz nie moze podmienic podgladu ani zawiesic pytania
  // o stare slowo nad nowszym wynikiem.
  const ticket = useRef(0);
  // Synchroniczny blizniak result.added: dwa klikniecia "dodaj" w jednym takcie
  // widza jeszcze stary stan, wiec o jednorazowosci decyduje ref.
  const handed = useRef(false);

  // Tlumaczenie samo z siebie nie robi fiszki: nie kazde wpisane slowo ma wyladowac
  // w zestawie. Fiszka powstaje dopiero po kliknieciu "dodaj".
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const phrase = text.trim();
    if (!phrase) return;

    setPrompt(null);
    setResult(null);
    if (phrase.length > TEXT_MAX) {
      setStatus({ kind: 'error', text: `fraza jest za dluga, limit to ${TEXT_MAX} znakow` });
      return;
    }

    const mine = ticket.current + 1;
    ticket.current = mine;
    setStatus({ kind: 'pending', text: `tlumaczenie: ${phrase}` });
    try {
      const translation = await onTranslate(phrase);
      if (mine !== ticket.current) return;
      setText((current) => (current === text ? '' : current));
      inputRef.current?.focus();
      handed.current = false;
      setResult({ translation, added: false });
      if (
        translation.suggestion &&
        isCorrection(translation.suggestion, translation.en) &&
        !rejected.current.has(normalizeEn(phrase))
      ) {
        setPrompt(translation.suggestion);
      }
      setStatus({
        kind: 'done',
        text: `przetlumaczono: ${phrase}, ${translation.ms} ms (${translation.provider})`,
      });
    } catch (error) {
      if (mine !== ticket.current) return;
      const message = error instanceof Error ? error.message : 'nieznany blad';
      setStatus({ kind: 'error', text: `blad: ${phrase}: ${message}` });
    }
  };

  const confirm = () => {
    if (!result || handed.current) return;
    handed.current = true;
    const { translation } = result;
    // Klikniecie "dodaj" przy otwartym pytaniu jest odpowiedzia na nie: bierzemy
    // slowo tak, jak zostalo wpisane.
    setPrompt(null);
    const outcome = onAdd(translation);
    setResult({ translation, added: true });
    inputRef.current?.focus();

    if (outcome.duplicate) {
      setStatus({
        kind: 'duplicate',
        text: `duplikat: ${translation.en} jest juz w zestawie ${outcome.deckIndex}`,
      });
      return;
    }
    setStatus({
      kind: 'done',
      text: `dodano fiszke: ${translation.en} -> zestaw ${outcome.deckIndex}`,
    });
  };

  // Poprawka zastepuje tlumaczenie jeszcze przed zrobieniem fiszki, wiec nie ma tu
  // zadnej podmiany w zestawie ani drugiego zapytania do serwera.
  const accept = () => {
    if (!prompt || !result) return;
    const { en, pl, kind, pos } = prompt;
    handed.current = false;
    setResult({
      translation: {
        en,
        pl,
        kind: kind ?? 'word',
        ...(pos !== undefined ? { pos } : {}),
        provider: result.translation.provider,
        ms: result.translation.ms,
      },
      added: false,
    });
    setPrompt(null);
    setStatus({ kind: 'done', text: `poprawione na: ${en}` });
    inputRef.current?.focus();
  };

  const reject = () => {
    if (!prompt) return;
    rejected.current.add(normalizeEn(result?.translation.en ?? prompt.en));
    setPrompt(null);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!prompt) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      reject();
      return;
    }
    // Enter na pustym polu nie ma czego tlumaczyc, wiec zatwierdza poprawke.
    if (event.key === 'Enter' && !text.trim()) {
      event.preventDefault();
      accept();
    }
  };

  return (
    <form className="add-bar" onSubmit={submit}>
      <input
        ref={inputRef}
        data-testid="input-en"
        className="add-bar-input"
        type="text"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        placeholder="angielskie slowo lub fraza"
        aria-label="angielskie slowo lub fraza"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <button data-testid="btn-translate" className="add-bar-button" type="submit">
        tlumacz
      </button>
      {result && (
        <div className="translation-row">
          <p data-testid="translation-preview" className="translation-preview" aria-live="polite">
            <strong>{result.translation.en}</strong>
            {posTag(result.translation.pos)} - {result.translation.pl}
          </p>
          {!result.added && (
            <button data-testid="btn-add" className="add-confirm" type="button" onClick={confirm}>
              dodaj
            </button>
          )}
        </div>
      )}
      {result?.translation.note && (
        <p data-testid="preview-note" className="preview-note">
          {result.translation.note}
        </p>
      )}
      {prompt && <Suggestion suggestion={prompt} onAccept={accept} onReject={reject} />}
      <p data-testid="status" className={`status status-${status.kind}`} role="status">
        {status.text}
      </p>
    </form>
  );
}
