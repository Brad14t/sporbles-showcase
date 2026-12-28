// Screen 23, state rematch-waiting (Q17b): who is back, the countdown, the line, Leave rematch. Retro is all capitals (the frame).
import type { CSSProperties } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { countdownText, type RematchRow } from '../../logic/rematch';
import { Notice } from './Notice';
import { NOTICE_WORDS } from './words';

export interface RematchWaitingProps {
  rows: RematchRow[];
  remainingMs: number;
  onLeave(): void;
}

export function RematchWaiting(props: RematchWaitingProps) {
  return <RematchWaitingView {...props} caps={useTheme().theme === 'retro'} />;
}

/** The screen without the theme lookup (a plain function, so a test can read the Leave button's handler). */
export function RematchWaitingView({ rows, remainingMs, onLeave, caps }: RematchWaitingProps & { caps: boolean }) {
  const w = (s: string) => (caps ? s.toUpperCase() : s);
  const left = Math.max(0, Math.ceil(remainingMs / 1000));
  return (
    <Notice title={w(NOTICE_WORDS.rematch.title)} text={w(NOTICE_WORDS.rematch.text)} button={w(NOTICE_WORDS.rematch.button)} onButton={onLeave} quiet textAfterChildren caps={caps}>
      <ul className="sp-rw-rows" aria-label="Players">
        {rows.map((r) => (
          <li key={r.seat} className="sp-rw-row">
            <span className="sp-rw-marble" aria-hidden="true" style={{ '--m': `var(--sp-marble-${r.color.toLowerCase()})` } as CSSProperties} />
            <span className="sp-rw-name">{r.name}</span>
            {r.back ? (
              <span className="sp-rw-state">
                <span className="sp-rw-back" aria-label="Back">✓</span>
                {r.bot ? <span className="sp-rw-bot" role="img" aria-label="Bot">🤖</span> : null}
              </span>
            ) : (
              <span className="sp-rw-wait">{w('waiting...')}</span>
            )}
          </li>
        ))}
      </ul>
      <span className="sp-rw-timer" role="timer" aria-label={`${left} seconds left`}>{countdownText(remainingMs)}</span>
    </Notice>
  );
}
