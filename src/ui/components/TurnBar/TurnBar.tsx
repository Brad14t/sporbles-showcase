// 09 turn bar: previous · now playing · next, the D coin, the timer; or the round strip (R-5.3, R-4.3, C-163).
import type { CSSProperties } from 'react';
import type { Pill, TurnBar as Bar } from '../../logic/turnBar';
import { BOARD_ART } from '../Board/art';
import { Dot } from '../Marble/Marble';
import './turn-bar.css';

export interface TurnBarProps {
  bar: Bar;
  /** The current player's countdown (TURN_TIMER ON), or null. */
  timer: { label: string; fraction: number } | null;
}

function Dealer() {
  return (
    <span className="gb-dealer" aria-label="Dealer">
      <span className="gb-dealer-d" aria-hidden="true">D</span>
      <span className="gb-dealer-word" aria-hidden="true">Dealer</span>
    </span>
  );
}

function Side({ p, role }: { p: Pill | null; role: 'Previous' | 'Next' }) {
  if (!p) return <div className="gb-pill gb-pill-empty" aria-hidden="true" />;
  return (
    <div className={`gb-pill gb-pill-${role.toLowerCase()}`} aria-label={`${role}: ${p.name}`} data-offline={p.offline || undefined} style={{ '--m': `var(--sp-marble-${p.color.toLowerCase()})` } as CSSProperties}>
      <span className="gb-snowcap" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasSnowCap }} />
      <Dot color={p.color} />
      <span className="gb-pill-name">{p.name}{p.bot ? <span className="gb-bot" role="img" aria-label="bot"> 🤖</span> : null}</span>
      {p.offline ? <span className="gb-hourglass" role="img" aria-label="offline">⌛</span> : null}
      {p.dealer ? <Dealer /> : null}
    </div>
  );
}

export function TurnBar({ bar, timer }: TurnBarProps) {
  if (bar.kind === 'none') return <div className="gb-turnbar" />;
  if (bar.kind === 'strip') {
    return (
      <div className="gb-strip" role="status" data-timer={timer ? true : undefined}>
        <span className="gb-strip-text">
          Round {bar.round} · {bar.label ?? 'Dealing'} <span className="gb-strip-sep">·</span> <Dot color={bar.starter.color} size={11} />
          {bar.starter.name} starts
        </span>
        {/* §20 / C-174: the pass pick's timer ring. */}
        {timer ? (
          <span className="gb-strip-ring" aria-label={timer.fraction === 0 ? 'Time is up' : `${timer.label} left`} style={{ '--f': `${Math.round((1 - timer.fraction) * 100)}%` } as CSSProperties}>
            <span>{timer.label}</span>
          </span>
        ) : null}
      </div>
    );
  }
  const c = bar.current;
  return (
    <div className="gb-turnbar">
      <Side p={bar.previous} role="Previous" />
      <div className="gb-pill gb-pill-now" aria-label={`Now playing: ${c.name}`} data-offline={c.offline || undefined} style={{ '--m': `var(--sp-marble-${c.color.toLowerCase()})` } as CSSProperties}>
        <span className="gb-1up" aria-hidden="true">1UP</span>
        <span className="gb-crown" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.regalCrown }} />
        <Dot color={c.color} size={12} />
        <span className="gb-pill-name">{c.name}{c.bot ? <span className="gb-bot" role="img" aria-label="bot"> 🤖</span> : null}</span>
        {c.offline ? <span className="gb-hourglass" role="img" aria-label="offline">⌛</span> : null}
        {c.dealer ? <Dealer /> : null}
        {timer ? (
          <span className="gb-timer" aria-label={`${timer.label} left`} style={{ '--left': `${Math.round(timer.fraction * 100)}%` } as CSSProperties}>
            <span>{timer.label}</span>
          </span>
        ) : (
          <span className="gb-now-mark" aria-hidden="true">
            <span className="gb-now-play" />
            <span className="gb-now-arrow">▶</span>
            <span className="gb-now-bell">🔔</span>
          </span>
        )}
      </div>
      <Side p={bar.next} role="Next" />
    </div>
  );
}
