import { POS_LABEL, type Suggestion as Correction } from '../types';

export interface SuggestionProps {
  suggestion: Correction;
  onAccept: () => void;
  onReject: () => void;
}

export function Suggestion({ suggestion, onAccept, onReject }: SuggestionProps) {
  return (
    <div
      data-testid="suggestion-prompt"
      className="suggestion"
      role="group"
      aria-label="poprawka literowki"
    >
      <p data-testid="suggestion-text" className="suggestion-text">
        czy chodzi ci o: <strong>{suggestion.en}</strong>
        {suggestion.pos ? ` (${POS_LABEL[suggestion.pos]})` : ''} - {suggestion.pl}?
      </p>
      <button
        data-testid="btn-suggestion-accept"
        className="suggestion-yes"
        type="button"
        onClick={onAccept}
      >
        tak, popraw
      </button>
      <button data-testid="btn-suggestion-reject" type="button" onClick={onReject}>
        nie, zostaw
      </button>
      <span className="suggestion-hint">Enter = tak, Esc = nie</span>
    </div>
  );
}
