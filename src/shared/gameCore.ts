// The game core shared by LocalSession (the phone) and the Room (the server): one place for apply, rollback,
// the action log and what each seat may see of it. Pure: no clock, no storage, no sockets (phase-4 plan Task 5.1).
import {
  applyMove,
  createSeededRng,
  discard,
  eventsFor,
  newGame,
  noMoveReason,
  pass,
  timeout,
  viewFor,
  type GameEvent,
  type NoMoveReason,
  type Result,
  type Rng,
  type Settings,
  type State,
} from '../engine/index';
import { dueSeats, type Due } from './due';
import type { LoggedAction, MoveLogEntry, SessionAction } from '../session/local/types';

/** Four uint32 words: 128 bits of seed. A single uint32 can be searched exhaustively against a dealt hand (Blake, R2 item 5). */
export type WideSeed = readonly [number, number, number, number];
/** A number seeds the engine's own mulberry32 (LocalSession, saved games, fixtures); four words seed xoshiro128** (server games). */
export type Seed = number | WideSeed;

const rotl = (x: number, k: number): number => ((x << k) | (x >>> (32 - k))) >>> 0;

/** xoshiro128** (Blackman & Vigna): 128 bits of state, output in [0, 1) like the engine's Rng. Not for the engine's own seeds. */
export function createWideRng(seed: WideSeed): Rng {
  let [s0, s1, s2, s3] = seed.map((w) => w >>> 0) as [number, number, number, number];
  if ((s0 | s1 | s2 | s3) === 0) s3 = 1; // the all-zero state never moves
  return {
    next() {
      const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
      const t = (s1 << 9) >>> 0;
      s2 = (s2 ^ s0) >>> 0;
      s3 = (s3 ^ s1) >>> 0;
      s1 = (s1 ^ s2) >>> 0;
      s0 = (s0 ^ s3) >>> 0;
      s2 = (s2 ^ t) >>> 0;
      s3 = rotl(s3, 11);
      return result / 4294967296;
    },
  };
}

const makeRng = (seed: Seed): Rng => (typeof seed === 'number' ? createSeededRng(seed) : createWideRng(seed));

/** The game rng, counting its draws so a refused action can be rolled back exactly (R-6.4.4). */
export function countingRng(seed: Seed, draws = 0): Rng & { draws: number; rewind(to: number): void } {
  let base = makeRng(seed);
  for (let i = 0; i < draws; i++) base.next();
  const r = {
    draws,
    next() {
      r.draws++;
      return base.next();
    },
    rewind(to: number) {
      base = makeRng(seed);
      for (let i = 0; i < to; i++) base.next();
      r.draws = to;
    },
  };
  return r;
}

/** One accepted action with its full events and hidden picks; only persistence and history(seat) read it raw. */
export interface LogEntry {
  seq: number;
  seat: number;
  action: SessionAction;
  events: GameEvent[];
  noMove: NoMoveReason | null;
}

export interface GameCore {
  state(): State;
  log(): readonly LogEntry[];
  draws(): number;
  /** R-6.4.4: a refused action returns the engine's reason and changes nothing, rng included. */
  apply(seat: number, a: SessionAction): { ok: true; entry: LogEntry } | { ok: false; reason: string };
  /** R-6.2.1, R-5.4: another seat's pass pick is hidden unless OPEN_HANDS is ON. */
  shownAction(actor: number, a: SessionAction, viewer: number): LoggedAction;
  /** The accepted actions as `viewer` may see them (R-5.4, R-6.2.1). */
  history(viewer: number): MoveLogEntry[];
  /** Every decision due now (play: the seat to act; pass: every seat that has not picked). */
  due(): Due[];
}

export interface GameCoreInit {
  settings: Settings;
  seed: Seed;
  /** null: deal a new game from the seed. */
  state: State | null;
  /** The rng position `state` was reached at (0 for a new deal). */
  draws: number;
  log: LogEntry[];
  /** Dev only: rewrites the freshly dealt state (near-end start). Ignored when `state` is given. */
  start?: (s: State) => State;
  /** Test seam: replaces the engine call, to reach a refusal that has already drawn from the rng. */
  call?: (state: State, seat: number, a: SessionAction, rng: Rng) => Result;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function createGameCore(init: GameCoreInit): GameCore {
  const { settings } = init;
  const rng = countingRng(init.seed, init.state ? init.draws : 0);
  let state: State = init.state ?? newGame(settings, rng);
  if (!init.state && init.start) state = init.start(state);
  const log: LogEntry[] = [...init.log]; // entries are never edited after they are made, so they are shared, not copied

  const engineCall = (seat: number, a: SessionAction): Result => {
    if (init.call) return init.call(state, seat, a, rng);
    switch (a.kind) {
      case 'move':
        return applyMove(state, seat, a.move, rng);
      case 'discard':
        return discard(state, seat, a.cardId, rng);
      case 'pass':
        return pass(state, seat, a.cardId, rng);
      case 'timeout':
        return timeout(state, seat, rng);
    }
  };

  const shownAction = (actor: number, a: SessionAction, viewer: number): LoggedAction =>
    a.kind === 'pass' && actor !== viewer && !settings.openHands ? { kind: 'pass', cardId: null } : clone(a);

  return {
    state: () => state,
    log: () => log,
    draws: () => rng.draws,
    apply(seat, action) {
      const mark = rng.draws;
      // R-8.1: why a burn happened, worked out before it changes the board (the Moves log shows "Blockaded").
      const noMove = action.kind === 'discard' ? noMoveReason(viewFor(state, seat), seat) : null;
      const r = engineCall(seat, action);
      if (!r.ok) {
        rng.rewind(mark); // R-6.4.4
        return r;
      }
      state = r.state;
      const entry: LogEntry = { seq: log.length + 1, seat, action: clone(action), events: r.events, noMove };
      log.push(entry);
      return { ok: true, entry };
    },
    shownAction,
    history: (viewer) =>
      log.map((e) => ({ seq: e.seq, seat: e.seat, action: shownAction(e.seat, e.action, viewer), events: eventsFor(e.events, viewer), noMove: e.noMove })),
    due: () => dueSeats(state, state.round.passes.map((p) => p !== null), log.length),
  };
}
