// Dev-only autoplay (phase-3-ui §8): every seat an Easy bot, through LocalSession and the board's event
// queue. The board screen uses it with the real clock and animations; runAutoplay runs it headless on a
// virtual clock (no React), so tests can finish many games fast.
import { createLocalSession } from '../../session/local/session';
import { COLORS, type Clock, type LocalSession, type SaveSlot, type SeatInfo, type Settings } from '../../session/local/types';
import { createEventQueue, type PlayEvent } from '../logic/eventQueue';
import { devSeats } from '../logic/seats';

/** Every seat a bot; seat 0 takes the first colour and the name "Autoplay". */
export function autoplaySeats(settings: Settings): SeatInfo[] {
  return devSeats({ open: false, autoplay: true }, 'Autoplay', COLORS[0], settings);
}

/** A clock whose time only moves when the next timer is run. */
export function virtualClock(): Clock & { runNext(): boolean } {
  let now = 0;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimeout(fn, ms) {
      timers.set(++id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (i) => void timers.delete(i),
    runNext() {
      let best: [number, { at: number; fn: () => void }] | null = null;
      for (const e of timers) if (!best || e[1].at < best[1].at) best = e;
      if (!best) return false;
      timers.delete(best[0]);
      now = Math.max(now, best[1].at);
      best[1].fn();
      return true;
    },
  };
}

const nullSlot: SaveSlot = { read: () => null, write: () => {}, clear: () => {} };

/** Wires a session to an event queue: each batch is queued, and each drain tells the session it is idle. */
export function connect(session: LocalSession, play: PlayEvent) {
  const queue = createEventQueue(play);
  const offBatch = session.subscribe((b) => queue.push(b));
  const offIdle = queue.onIdle(() => session.idle());
  return { queue, disconnect: () => (offBatch(), offIdle()) };
}

export interface AutoplayRun {
  result: LocalSession extends { view(s: number): { result: infer W } } ? W : never;
  actions: number;
  /** Times the game stopped with nothing scheduled before it ended (a refused bot action). */
  refused: number;
  timeouts: number;
}

/**
 * Headless autoplay of one game (dev games are never recorded: dev = true). `maxActions` stops it after that
 * many accepted actions (tests never play full games, CLAUDE.md); null plays on to the end.
 */
export async function runAutoplay(settings: Settings, seed: number, botSeed: number, maxActions: number | null = null): Promise<AutoplayRun> {
  const clock = virtualClock();
  const session = createLocalSession({ settings, seed, botSeed, seats: autoplaySeats(settings), open: false, dev: true }, { clock, slot: nullSlot });
  const { queue } = connect(session, async () => {});
  session.idle();
  let refused = 0;
  // Nothing is scheduled once the game is over, so the clock running dry ends the loop; a game that
  // stops before it is over had a bot action refused.
  for (let guard = 0; guard < 100_000; guard++) {
    while (queue.busy()) await Promise.resolve();
    if (maxActions !== null && session.history(0).length >= maxActions) break;
    if (!clock.runNext()) {
      if (session.view(0).phase !== 'over') refused++;
      break;
    }
  }
  session.stop();
  const history = session.history(0);
  return { result: session.view(0).result, actions: history.length, refused, timeouts: history.filter((e) => e.action.kind === 'timeout').length };
}
