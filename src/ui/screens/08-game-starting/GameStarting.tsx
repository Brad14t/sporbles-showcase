// 08 Game starting (DESIGN-SPEC §6.F "Game starting", §16, §16b; phase-3-ui §1, §3.2).
// Blake, 2026-12-03: until the board exists (Step 4) the countdown sits on the theme backdrop only.
import { useEffect, useState } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import type { Mode } from '../../../session/local/types';
import { countdownSteps, seatLine, type SeatName } from '../../logic/playVsAi';
import { STARTING_COPY } from '../copy';
import { Marble, ThemeBackdrop } from '../shared';
import './game-starting.css';

export interface GameStartingProps {
  mode: Mode;
  /** In seat order, Seat 1 (the human) first. */
  seats: readonly SeatName[];
  /** The gallery shows one still step; the live screen runs the countdown and then calls onDone. */
  step?: number;
  /** v1.1 Q5: the host switched Counts on leaderboard off. */
  notCounted?: boolean;
  onDone?(): void;
}

export function GameStarting(p: GameStartingProps) {
  const { theme } = useTheme();
  const copy = STARTING_COPY[theme];
  const steps = countdownSteps(theme);
  const [live, setLive] = useState(0);
  const i = p.step ?? live;
  const running = p.step === undefined;

  useEffect(() => {
    if (!running) return;
    if (live >= steps.length) {
      p.onDone?.();
      return;
    }
    const id = window.setTimeout(() => setLive((n) => n + 1), steps[live]!.ms);
    return () => window.clearTimeout(id);
    // steps and onDone are stable for one countdown; re-run only when the step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, running]);

  const current = steps[Math.min(i, steps.length - 1)]!;
  const isNumber = /^\d$/.test(current.label);
  const groups = seatLine(p.mode, p.seats);

  return (
    <div
      className="sp-screen gs"
      data-final={isNumber ? undefined : 'true'}
      data-still={running ? undefined : 'true'}
      data-ffa={p.mode === 'FFA' ? 'true' : undefined}
      // phase-3-ui §6: a tap skips the animation, here straight into the game.
      onClick={running ? () => p.onDone?.() : undefined}
    >
      <ThemeBackdrop />
      <div className="gs-body">
        <span className="gs-title">{copy.title}</span>
        {/* One polite live region: VoiceOver reads "Starting in 3", "2", … "GO!". */}
        <span className="gs-dial" role="status">
          <span key={i} className={isNumber ? 'gs-number' : 'gs-final'}>
            {isNumber && i === 0 ? <span className="sp-visually-hidden">Starting in </span> : null}
            {current.label}
          </span>
        </span>
        {theme === 'christmas' && !isNumber ? (
          <span className="gs-sleigh" aria-hidden="true">
            🛷
          </span>
        ) : null}
        <span className="gs-mode">{copy.modes[p.mode]}</span>
        <span className="gs-seats">
          {groups.map((team, t) => (
            <span key={t} className="gs-team">
              {t > 0 && p.mode !== 'FFA' ? <span className="gs-vs">vs</span> : null}
              {team.map((s, k) => (
                <span key={k} className="gs-seat">
                  {k > 0 ? <span className="gs-amp">&amp;</span> : null}
                  <Marble color={s.color} className="gs-dot" />
                  {s.name || copy.you}
                </span>
              ))}
            </span>
          ))}
        </span>
        {p.notCounted ? <span className="gs-notcounted">{copy.notCounted}</span> : null}
      </div>
    </div>
  );
}
