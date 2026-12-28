// Drives a LocalSession the way the UI does, with a fake clock and an event queue that drains at once.
import type { Card, Settings } from '../../src/engine/index';
import { savedGameSlot } from '../../src/app/storage';
import { botSeats, type Color } from '../../src/session/local/types';
import { createLocalSession } from '../../src/session/local/session';
import type { BotLevel, EventBatch, LocalSession, SeatInfo, SessionAction } from '../../src/session/local/types';
import { fakeClock, type FakeClock } from './fakeClock';

export function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

export const settingsOf = (playerCount: number, mode: Settings['mode'], extra: Partial<Settings> = {}): Settings => ({
  playerCount,
  mode,
  teammateControl: false,
  homeLock: false,
  openHands: false,
  turnTimerSeconds: null,
  ...extra,
});

const TEAMS: Record<Settings['mode'], (seat: number, n: number) => number | null> = {
  FFA: () => null,
  '2v2': (s) => s % 2,
  '2v2v2': (s) => s % 3,
  '3v3': (s) => s % 2,
};

/** Seat 0 human (or bot), the rest Easy bots, as Play vs AI makes them (bots-easy §3.6). */
export function seatsFor(s: Settings, human: 'human' | 'bot' | 'all-human' = 'human', color: Color = 'Red'): SeatInfo[] {
  const n = s.playerCount;
  const team = (seat: number) => TEAMS[s.mode](seat, n);
  const bots = botSeats(0, color, n);
  return [
    { seat: 0, name: 'You', color, controller: human === 'bot' ? 'bot' : 'human', team: team(0) },
    ...bots.map((b) => ({ ...b, controller: (human === 'all-human' ? 'human' : 'bot') as SeatInfo['controller'], team: team(b.seat) })),
  ];
}

export interface Rig {
  session: LocalSession;
  clock: FakeClock;
  store: Storage;
  batches: EventBatch[];
}

/** autoIdle: the fake UI queue drains at once, so every batch is followed by idle(). */
export function rig(
  s: Settings,
  opts: { seed?: number; botSeed?: number; botLevel?: BotLevel; seats?: SeatInfo[]; open?: boolean; dev?: boolean; autoIdle?: boolean; store?: Storage; clock?: FakeClock } = {},
): Rig {
  const clock = opts.clock ?? fakeClock();
  const store = opts.store ?? memoryStore();
  const session = createLocalSession(
    { settings: s, seed: opts.seed ?? 7, botSeed: opts.botSeed ?? 3, seats: opts.seats ?? seatsFor(s), open: opts.open ?? false, dev: opts.dev ?? false, ...(opts.botLevel ? { botLevel: opts.botLevel } : {}) },
    { clock, slot: savedGameSlot(store) },
  );
  const batches: EventBatch[] = [];
  session.subscribe((b) => {
    batches.push(b);
    if (opts.autoIdle !== false) session.idle();
  });
  return { session, clock, store, batches };
}

/** True when `seat` has a decision to make now. */
export function due(session: LocalSession, seat: number): boolean {
  const v = session.view(seat);
  if (v.result || v.phase === 'over') return false;
  if (v.phase === 'pass') return v.round.myPass === null && !v.round.folded[seat] && (v.hands[seat] as Card[]).length > 0;
  return v.turn.seat === seat;
}

/** A plain, deterministic human: first legal move, else burn the first card; first card to pass. */
export function humanAction(session: LocalSession, seat: number): SessionAction {
  const v = session.view(seat);
  const hand = v.hands[seat] as Card[];
  if (v.phase === 'pass') return { kind: 'pass', cardId: hand[0]!.id };
  const moves = session.legalMoves(seat);
  return moves.length > 0 ? { kind: 'move', move: moves[0]! } : { kind: 'discard', cardId: hand[0]!.id };
}

export const over = (session: LocalSession) => session.view(0).phase === 'over';

/** Runs bots off the clock and plays every human seat at once, until the game ends or `maxSteps`. */
export function drive(r: Rig, humanSeats: number[], maxSteps = 20_000): void {
  for (let i = 0; i < maxSteps && !over(r.session); i++) {
    const h = humanSeats.find((seat) => due(r.session, seat));
    if (h !== undefined) {
      const a = r.session.actNow(h, humanAction(r.session, h));
      if (!a.ok) throw new Error(`human seat ${h}: ${a.reason}`);
      continue;
    }
    if (!r.clock.runNext()) throw new Error(`stalled at step ${i}: no timer pending and no human due`);
  }
}
