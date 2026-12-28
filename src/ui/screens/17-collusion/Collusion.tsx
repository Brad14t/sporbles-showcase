// 17 Collusion vote (17 frames; DESIGN-SPEC §14.7; R-15.4, C-182, C-183). The pick-players sheet is live; the vote
// banner and the passed state only appear in the gallery (Play vs AI bots vote no at once, Q7). Props only.
import { Fragment, useState } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { Dot } from '../../components/Marble/Marble';
import { Sheet } from '../../components/Sheet/Sheet';
import type { SeatInfo } from '../../../session/local/types';
import './collusion.css';

const names = (seats: readonly SeatInfo[], ids: readonly number[]) => ids.map((s) => seats[s]!.name).join(' & ');

export function CallSheet({ seats, viewer, onStart, onCancel, initial = [] }: { seats: readonly SeatInfo[]; viewer: number; onStart(accused: number[]): void; onCancel(): void; initial?: number[] }) {
  const [picked, setPicked] = useState<number[]>(initial);
  const toggle = (s: number) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s].sort((a, b) => a - b)));
  // The frame lists the others in play order from the next player, then you (greyed).
  const order = seats.map((_, k) => (viewer + 1 + k) % seats.length);
  return (
    <div className="cv-call">
      <Sheet
        label="Call collusion"
        title="🚨 Call collusion"
        head={<p className="cv-lead">Pick who you think is working together. Everyone votes for 20 seconds.</p>}
        foot={
          <>
            <p className="cv-note">You vote yes automatically · 1 vote per round</p>
            <button type="button" className="cv-start" disabled={picked.length === 0} onClick={() => onStart(picked)}>
              {picked.length ? `Start vote · ${names(seats, picked)}` : 'Start vote'}
            </button>
          </>
        }
        onClose={onCancel}
        closeLabel="Cancel"
      >
        {order.map((s) => {
          const me = s === viewer;
          const on = picked.includes(s);
          return (
            <label key={s} className="cv-pick" data-on={on || undefined} data-me={me || undefined}>
              <input type="checkbox" className="cv-sr" checked={on} disabled={me} onChange={() => toggle(s)} />
              <Dot color={seats[s]!.color} size={13} />
              <span className="cv-pick-name">{me ? `${seats[s]!.name} (you)` : seats[s]!.name}</span>
              {me ? null : (
                <span className="cv-box" aria-hidden="true">
                  {on ? '✓' : ''}
                </span>
              )}
            </label>
          );
        })}
      </Sheet>
    </div>
  );
}

/** §14.7 voting: the hand box title becomes "🚨 Collusion vote" with the accused names; ✓ / ✗ and the countdown. */
export function VoteBanner({ seats, accused }: { seats: readonly SeatInfo[]; accused: readonly number[] }) {
  return (
    <span className="cv-banner">
      <span className="cv-banner-title">🚨 Collusion vote</span>
      <span className="cv-banner-who">
        {accused.map((s, i) => (
          <Fragment key={s}>
            {i ? <span className="cv-amp">&amp;</span> : null}
            <Dot color={seats[s]!.color} size={10} />
            {seats[s]!.name}
            {i === accused.length - 1 ? '?' : ''}
          </Fragment>
        ))}
      </span>
    </span>
  );
}

/** The countdown, and ✓ ✗ for a seat that can still vote (the starter's yes is automatic; a vote is final). */
export function VoteButtons({ seconds, onYes, onNo }: { seconds: number; onYes: (() => void) | null; onNo: (() => void) | null }) {
  return (
    <span className="cv-votes" role="group" aria-label="Collusion vote">
      <span className="cv-count" aria-label={`${seconds} seconds left`}>
        {seconds}
      </span>
      {onYes ? (
        <button type="button" className="cv-yes" aria-label="Vote yes" onClick={onYes}>
          ✓
        </button>
      ) : null}
      {onNo ? (
        <button type="button" className="cv-no" aria-label="Vote no" onClick={onNo}>
          ✗
        </button>
      ) : null}
    </span>
  );
}

/** §14.7 passed: the red "🚨 COLLUSION 🚨" message with the accused names, and the screen edges pulsing red. */
export function PassedBubble({ seats, accused }: { seats: readonly SeatInfo[]; accused: readonly number[] }) {
  const { theme } = useTheme();
  return (
    <div className="cv-passed" role="status">
      <span className="cv-passed-title">
        <span aria-hidden="true" className="cv-alarm">
          🚨
        </span>
        {theme === 'regal' ? 'TREASON!' : 'COLLUSION'}
        <span aria-hidden="true" className="cv-alarm cv-alarm-2">
          🚨
        </span>
      </span>
      <span className="cv-passed-who">
        {accused.map((s, i) => (
          <Fragment key={s}>
            {i ? <span className="cv-passed-amp">&amp;</span> : null}
            <Dot color={seats[s]!.color} size={9} />
            {seats[s]!.name}
          </Fragment>
        ))}
      </span>
    </div>
  );
}

export const RedPulse = () => <div className="cv-pulse" aria-hidden="true" />;
