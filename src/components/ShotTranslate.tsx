import { useRef, useState, type ClipboardEvent } from 'react';
import { SHOT_MIME_TYPES, type ShotTranslation } from '../types';

export interface ShotTranslateProps {
  onRead: (dataUrl: string) => Promise<ShotTranslation>;
}

type Status = { kind: 'idle' | 'pending' | 'done' | 'error'; text: string };

const idle: Status = { kind: 'idle', text: 'kliknij pole i wklej zrzut ekranu' };

const NOT_AN_IMAGE = 'to nie jest obrazek - wklej zrzut ekranu';
const BAD_FORMAT = 'ten format zrzutu nie jest obslugiwany - wklej png, jpeg albo webp';

type Picked = { image: File } | { problem: string };

const fromClipboard = (data: DataTransfer | null): Picked => {
  const files = Array.from(data?.items ?? []).filter((item) => item.kind === 'file');
  const image = files.find((item) => SHOT_MIME_TYPES.includes(item.type))?.getAsFile();
  if (image) return { image };

  // Gif, svg czy heic to przeciez obrazki, wiec "to nie jest obrazek" wprowadzaloby
  // w blad: uzytkownik ma uslyszec, ze chodzi o format, bo tylko to moze zmienic.
  const anyImage = files.some((item) => item.type.startsWith('image/'));
  return { problem: anyImage ? BAD_FORMAT : NOT_AN_IMAGE };
};

const toDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('nie udalo sie odczytac zrzutu ze schowka'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });

/**
 * Szybki odczyt dluzszego polecenia ze zrzutu. Z tego wyniku celowo nie da sie zrobic
 * fiszki: nie ma tu przycisku dodawania ani zadnego zapisu, bo cale polecenie na fiszce
 * byloby nie do nauki.
 */
export function ShotTranslate({ onRead }: ShotTranslateProps) {
  const [status, setStatus] = useState<Status>(idle);
  const [result, setResult] = useState<ShotTranslation | null>(null);
  const reads = useRef(0);

  const paste = async (event: ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const picked = fromClipboard(event.clipboardData);
    // Kazde wklejenie dostaje swoj numer. Odczyty wracaja w dowolnej kolejnosci, wiec
    // bez tego starszy zrzut potrafil nadpisac wynik nowszego albo wrocic na ekran
    // po wyczyszczeniu pola.
    const token = ++reads.current;
    setResult(null);

    if ('problem' in picked) {
      setStatus({ kind: 'error', text: picked.problem });
      return;
    }

    setStatus({ kind: 'pending', text: 'odczytuje zrzut' });
    try {
      const shot = await onRead(await toDataUrl(picked.image));
      if (token !== reads.current) return;
      setResult(shot);
      setStatus({ kind: 'done', text: `odczytano zrzut, ${shot.ms} ms (${shot.provider})` });
    } catch (error) {
      if (token !== reads.current) return;
      const message = error instanceof Error ? error.message : 'nieznany blad';
      setStatus({ kind: 'error', text: `blad: ${message}` });
    }
  };

  const clear = () => {
    reads.current += 1;
    setResult(null);
    setStatus(idle);
  };

  return (
    <div className="shot">
      <div
        data-testid="shot-paste"
        className="shot-paste"
        role="group"
        aria-label="wklej zrzut ekranu do przetlumaczenia"
        tabIndex={0}
        onPaste={paste}
      >
        <p className="shot-hint">wklej zrzut ekranu - pokazemy, co na nim pisze po polsku</p>
      </div>

      {result && (
        <div data-testid="shot-result" className="shot-result">
          <p data-testid="shot-en" className="shot-en">
            {result.en}
          </p>
          <p data-testid="shot-pl" className="shot-pl">
            {result.pl}
          </p>
        </div>
      )}

      <div className="shot-foot">
        <p data-testid="shot-status" className={`status status-${status.kind}`} role="status">
          {status.text}
        </p>
        {(result || status.kind === 'error' || status.kind === 'pending') && (
          <button
            data-testid="btn-shot-clear"
            className="shot-clear"
            type="button"
            onClick={clear}
          >
            wyczysc
          </button>
        )}
      </div>
    </div>
  );
}
