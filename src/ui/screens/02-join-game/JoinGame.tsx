// 02 Join a game: a modal over the Main Menu (DESIGN-SPEC §6.B.1; phase-3-ui §1).
import { useEffect } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { joinCodeInput, type JoinError } from '../../logic/menu';
import { JOIN_COPY } from '../copy';
import './join-game.css';

export interface JoinGameProps {
  code: string;
  onCode(code: string): void;
  error: JoinError | null;
  onJoin(): void;
  onClose(): void;
}

export function JoinGame(p: JoinGameProps) {
  const { theme } = useTheme();
  const copy = JOIN_COPY[theme];
  // After an error, Join waits for a different code (a retry with the same code gives the same answer).
  const canJoin = joinCodeInput(p.code).canJoin && p.error === null;
  const heading =
    p.error === 'not-found' && copy.notFoundTitle
      ? copy.notFoundTitle
      : p.error === 'coming-soon' && copy.comingSoonTitle
        ? copy.comingSoonTitle
        : copy.title;
  // Phase 3's "online is coming" is news, not a mistake: no red field (Blake, 2026-12-03).
  const isError = p.error !== null && p.error !== 'coming-soon';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p.onClose]);

  return (
    <div className="jg">
      <div className="jg-scrim" onClick={p.onClose} />
      <form
        className="jg-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="jg-title"
        data-error={isError ? 'true' : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          if (canJoin) p.onJoin();
        }}
      >
        <div className="jg-head">
          <h2 id="jg-title">{heading}</h2>
          <button type="button" className="jg-close" aria-label="Close" onClick={p.onClose}>
            ✕
          </button>
        </div>
        <div className="jg-field">
          <label htmlFor="jg-code">{copy.codeLabel}</label>
          <input
            id="jg-code"
            className="jg-code"
            type="text"
            value={p.code}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-invalid={isError ? true : undefined}
            aria-describedby={p.error ? 'jg-error' : undefined}
            onChange={(e) => p.onCode(joinCodeInput(e.target.value).code)}
          />
          {p.error ? (
            <p id="jg-error" className={isError ? 'jg-error' : 'jg-error jg-info'} role="alert">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 7v6M12 17h.01" />
              </svg>
              {copy.errors[p.error]}
            </p>
          ) : null}
        </div>
        <button type="submit" className="jg-join" disabled={!canJoin}>
          {copy.join}
        </button>
        {copy.cancel ? (
          <button type="button" className="jg-cancel" onClick={p.onClose}>
            {copy.cancel}
          </button>
        ) : null}
      </form>
    </div>
  );
}
