// Task 0.1 / 0.1b (Q2, Q20): the server's per-action work at the worst-case 7, timed with an injected clock.
// R-10.7, R-6.4.4. Shared by the bench Worker and the local Vitest reference run.
// Q20 path (docs/specs/engine-seatview-moves.md): the server never lists moves; it validates the one submitted
// move and sends views without legalMoves. The phone lists its own moves from its view (timed as `phoneLegalMs`).
import {
  applyMove,
  createSeededRng,
  eventsFor,
  listLegalMoves,
  turnStatus,
  validateMove,
  viewFor,
  type GameEvent,
  type Move,
  type Settings,
  type State,
} from '../../src/engine/index';

export interface WorstSevenFixture {
  settings: Settings;
  seed: number;
  /** Rng draws consumed when `state` was reached (a woken DO rewinds this many). */
  draws: number;
  /** The seat holding the 7. */
  seat: number;
  state: State;
  /** The accepted action just before the 7: `before` is the state it was applied to. */
  prev: { before: State; draws: number; seat: number; move: Move };
  /** One of the 6,946 splits (the last listed), played by `seat` from `state` (Q20 bench). */
  seven: Move;
}

export interface BenchResult {
  /** Phone side (Q20): listLegalMoves on the 7-holder's own view. */
  phoneLegalMs: number[];
  /** Server: the action before the 7 (validate, apply, per-seat batches, status for the next actor, stringify). */
  perActionMs: number[];
  /** Server: the same path for playing the worst-case 7 itself. */
  sevenActionMs: number[];
  rehydrateMs: number[];
  splits: number;
  /** The largest per-seat batch over both actions (UTF-8 bytes). */
  batchBytes: number;
}

export const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

/** Rewinds the seeded rng to `draws` (what a woken DO does). */
export function rewound(seed: number, draws: number) {
  const rng = createSeededRng(seed);
  for (let i = 0; i < draws; i++) rng.next();
  return rng;
}

/** One accepted action on the server under Q20. Returns the largest per-seat batch in bytes. */
export function serverAction(before: State, seat: number, move: Move, seed: number, draws: number): number {
  const v = validateMove(before, seat, move);
  if (!v.ok) throw new Error(`refused: ${v.reason}`);
  const r = applyMove(before, seat, v.move, rewound(seed, draws));
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  const next = r.state.turn.seat;
  const play = r.state.phase === 'play' && !r.state.result;
  const status = play ? turnStatus(r.state, next) : null;
  const enc = new TextEncoder();
  let max = 0;
  for (let s = 0; s < r.state.hands.length; s++) {
    const events: GameEvent[] = eventsFor(r.events, s);
    const batch = JSON.stringify({ seq: 1, seat, view: viewFor(r.state, s), events, status: s === next ? status : null, deadline: null, serverNow: 0 });
    max = Math.max(max, enc.encode(batch).length);
  }
  JSON.stringify(r.state);
  return max;
}

/** `server` = only what the Room DO does (for the Worker CPU figure); otherwise the phone side is timed too. */
export function bench(f: WorstSevenFixture, n: number, now: () => number, server = false): BenchResult {
  const out: BenchResult = { phoneLegalMs: [], perActionMs: [], sevenActionMs: [], rehydrateMs: [], splits: 0, batchBytes: 0 };
  const stored = JSON.stringify(f.state);
  for (let i = 0; i < n; i++) {
    let t = now();
    if (!server) {
      const legal = listLegalMoves(viewFor(f.state, f.seat), f.seat);
      out.phoneLegalMs.push(now() - t);
      out.splits = legal.filter((m) => m.type === 'split7').length;
    }
    t = now();
    const a = serverAction(f.prev.before, f.prev.seat, f.prev.move, f.seed, f.prev.draws);
    out.perActionMs.push(now() - t);
    t = now();
    const b = serverAction(f.state, f.seat, f.seven, f.seed, f.draws);
    out.sevenActionMs.push(now() - t);
    out.batchBytes = Math.max(a, b);
    t = now();
    JSON.parse(stored);
    rewound(f.seed, f.draws);
    out.rehydrateMs.push(now() - t);
  }
  return out;
}
