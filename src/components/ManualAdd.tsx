import { useRef, useState, type FormEvent } from 'react';
import { PARTS_OF_SPEECH, POS_LABEL, type PartOfSpeech, type Translation } from '../types';

export interface ManualOutcome {
  duplicate: boolean;
  deckIndex: number;
}

export interface ManualAddProps {
  onSave: (translation: Translation) => ManualOutcome;
}

type Status = { kind: 'idle' | 'done' | 'duplicate' | 'error'; text: string };

const idle: Status = { kind: 'idle', text: 'wpisz slowo i swoje tlumaczenie' };

// Dla wpisu z kilku slow rzeczownik byl by mylacy, bo na fiszce widnialby jako
// "(noun)" przy calej frazie. Podpowiadamy wiec czesc mowy z samego wpisu, dopoki
// uzytkownik nie wybierze jej sam - wtedy jego wybor zostaje nietkniety.
const suggestPos = (en: string): PartOfSpeech => (en.trim().includes(' ') ? 'phrase' : 'noun');

export function ManualAdd({ onSave }: ManualAddProps) {
  const [open, setOpen] = useState(false);
  const [en, setEn] = useState('');
  const [pl, setPl] = useState('');
  const [chosenPos, setChosenPos] = useState<PartOfSpeech | null>(null);
  const [status, setStatus] = useState<Status>(idle);
  const enRef = useRef<HTMLInputElement>(null);

  const pos = chosenPos ?? suggestPos(en);

  const close = () => {
    setOpen(false);
    setEn('');
    setPl('');
    setChosenPos(null);
    setStatus(idle);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const word = en.trim();
    const meaning = pl.trim();
    if (!word || !meaning) {
      setStatus({ kind: 'error', text: 'podaj angielskie slowo i polskie tlumaczenie' });
      return;
    }

    const outcome = onSave({
      en: word,
      pl: meaning,
      kind: word.includes(' ') ? 'phrase' : 'word',
      pos,
      provider: 'manual',
      ms: 0,
    });

    if (outcome.duplicate) {
      setStatus({
        kind: 'duplicate',
        text: `duplikat: ${word} jest juz w zestawie ${outcome.deckIndex}`,
      });
      return;
    }

    setEn('');
    setPl('');
    // Razem z polami znika tez wybrana czesc mowy, inaczej nastepna fiszka brala by ja
    // po cichu po poprzedniej i podpowiedz z wpisu przestawala by dzialac.
    setChosenPos(null);
    setStatus({ kind: 'done', text: `dodano fiszke: ${word} -> zestaw ${outcome.deckIndex}` });
    enRef.current?.focus();
  };

  return (
    <div className="manual-add">
      <button
        data-testid="btn-manual-add"
        className="manual-add-toggle"
        type="button"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {open ? 'zwin wlasna fiszke' : 'wlasna fiszka'}
      </button>

      {open && (
        <form data-testid="manual-form" className="manual-form" onSubmit={submit}>
          <input
            ref={enRef}
            data-testid="input-manual-en"
            className="manual-input"
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="angielskie slowo"
            aria-label="angielskie slowo"
            value={en}
            onChange={(event) => setEn(event.target.value)}
          />
          <input
            data-testid="input-manual-pl"
            className="manual-input"
            type="text"
            autoComplete="off"
            placeholder="polskie tlumaczenie"
            aria-label="polskie tlumaczenie"
            value={pl}
            onChange={(event) => setPl(event.target.value)}
          />
          <select
            data-testid="select-manual-pos"
            className="manual-select"
            aria-label="czesc mowy"
            value={pos}
            onChange={(event) => setChosenPos(event.target.value as PartOfSpeech)}
          >
            {PARTS_OF_SPEECH.map((option) => (
              <option key={option} value={option}>
                {POS_LABEL[option]}
              </option>
            ))}
          </select>
          <button data-testid="btn-manual-save" className="manual-save" type="submit">
            zapisz fiszke
          </button>
          <button
            data-testid="btn-manual-cancel"
            className="manual-cancel"
            type="button"
            onClick={close}
          >
            anuluj
          </button>
          <p className={`status status-${status.kind}`} role="status">
            {status.text}
          </p>
        </form>
      )}
    </div>
  );
}
