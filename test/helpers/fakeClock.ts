// A manual clock for session tests (phase-3-ui §3.4: injectable, so tests never wait).
import type { Clock } from '../../src/session/local/types';

export interface FakeClock extends Clock {
  /** Moves time forward by `ms`, running every timer that falls due, in time order. */
  advance(ms: number): void;
  /** Moves time to `t` without running any timer (an iOS freeze: timers fire late, on the next advance). */
  jump(to: number): void;
  /** Runs the next pending timer, moving time to it. False when none is pending. */
  runNext(): boolean;
  pending(): number;
}

export function fakeClock(start = 1_000_000): FakeClock {
  let now = start;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void; order: number }>();
  let order = 0;

  const due = () => {
    let best: [number, { at: number; fn: () => void; order: number }] | null = null;
    for (const e of timers) if (!best || e[1].at < best[1].at || (e[1].at === best[1].at && e[1].order < best[1].order)) best = e;
    return best;
  };

  const c: FakeClock = {
    now: () => now,
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { at: now + Math.max(0, ms), fn, order: order++ });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const d = due();
        if (!d || d[1].at > end) break;
        timers.delete(d[0]);
        now = Math.max(now, d[1].at);
        d[1].fn();
      }
      now = end;
    },
    jump(to) {
      now = to;
    },
    runNext() {
      const d = due();
      if (!d) return false;
      timers.delete(d[0]);
      now = Math.max(now, d[1].at);
      d[1].fn();
      return true;
    },
    pending: () => timers.size,
  };
  return c;
}
