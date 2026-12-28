// Path tracing — RULES.md R-7.1–R-7.9, R-8.1, R-10.7.3–R-10.7.6, §11.
import { trackIndex } from './board';
import { isBlocker, marbleAt, marbleById } from './query';
import type { BoardView, HomeSlot, Location, Marble } from './types';

export type WalkMode = 'normal' | 'seven';

export type Walk =
  /** `path`: every location stepped through, not the start, ending at `end` (addendum A2). */
  | { ok: true; end: Location; path: Location[]; passed: string[]; landedOn: string | null }
  | { ok: false; reason: string };

export interface WalkOptions {
  /** Forward only: take the home lane at the marble's own Home Entry (R-7.8). */
  goHome?: boolean;
  /**
   * Treat every Blocker as an ordinary marble. Private to `noMoveReason` (addendum A4): never set by
   * listLegalMoves, applyMove or any other path, and not exported from the engine index.
   */
  ignoreBlockers?: boolean;
}

const fail = (reason: string): Walk => ({ ok: false, reason });

/** Marble of `owner` in home slot `slot`, if any. */
function homeMarble(s: BoardView, owner: number, slot: number): Marble | undefined {
  return s.marbles.find((m) => m.owner === owner && m.loc.kind === 'home' && m.loc.slot === slot);
}

/**
 * Checks one track space the mover passes (`landing` false) or ends on.
 * Returns a failure, or records the marble passed / landed on.
 */
function visit(s: BoardView, mover: Marble, index: number, landing: boolean, mode: WalkMode, acc: { passed: string[]; landedOn: string | null }, ignoreBlockers = false): Walk | null {
  const other = marbleAt(s, index);
  if (!other) return null;
  if (!ignoreBlockers && isBlocker(s, other)) return fail(`Blocker at ${index}`); // R-7.5, R-8.1, R-10.7.5
  const sameOwner = other.owner === mover.owner;
  if (mode === 'seven' && sameOwner) return fail(`same-colour wall at ${index}`); // R-10.7.4
  if (landing) {
    if (sameOwner) return fail(`own marble at ${index}`); // R-7.6, C-054
    acc.landedOn = other.id;
  } else {
    acc.passed.push(other.id);
  }
  return null;
}

/** Steps from the marble's track position forward to its own Home Entry (0 if it is on it). */
export function stepsToHomeEntry(s: BoardView, m: Marble): number | undefined {
  if (m.loc.kind !== 'track') return undefined;
  const L = s.board.trackLength;
  return (s.board.homeEntry[m.owner]! - m.loc.index + L) % L;
}

/** Moves inside the home lane: exact count, never past another home marble (R-11.1–R-11.3). */
function walkInHome(s: BoardView, mover: Marble, from: number, steps: number): Walk {
  const to = from + steps;
  if (to > 4) return fail('past H4');
  const path: Location[] = [];
  for (let slot = from + 1; slot <= to; slot++) {
    if (homeMarble(s, mover.owner, slot)) return fail(`home marble at H${slot}`); // R-11.3, C-047
    path.push({ kind: 'home', slot: slot as HomeSlot });
  }
  return { ok: true, end: { kind: 'home', slot: to as HomeSlot }, path, passed: [], landedOn: null };
}

/**
 * Traces one marble `steps` spaces, counting from the next space (R-7.2).
 * Reports what it passes and lands on; it does not change the state.
 * - Any Blocker stops the move, passed or landed on (R-7.5, R-8.1).
 * - Landing on a marble with the moved marble's owner is illegal (R-7.6, C-054);
 *   any other marble is landed on, even the acting player's own (C-053).
 * - `seven`: a marble with the moved marble's owner is a wall, passed or landed on (R-10.7.4).
 * - Forward with `goHome`: the marble turns into its home lane at its Home Entry (R-7.8, R-11.5).
 *   Without it, a forward walk past its own Home Entry is illegal when HOME_LOCK is ON.
 * - Backward walks never enter home (R-7.9) and HOME_LOCK doesn't limit them (C-068).
 */
export function walk(s: BoardView, marbleId: string, steps: number, dir: 'fwd' | 'back', mode: WalkMode, opts: WalkOptions = {}): Walk {
  const mover = marbleById(s, marbleId);
  if (!Number.isInteger(steps) || steps < 1) return fail('steps must be a positive integer');

  if (mover.loc.kind === 'home') {
    if (dir === 'back') return fail('home marbles never move back'); // R-11.2, R-11.4
    return walkInHome(s, mover, mover.loc.slot, steps);
  }
  if (mover.loc.kind !== 'track') return fail('marble is not on the track');

  const sign = dir === 'fwd' ? 1 : -1;
  const acc = { passed: [] as string[], landedOn: null as string | null };
  const toEntry = dir === 'fwd' ? stepsToHomeEntry(s, mover)! : Infinity;

  if (opts.goHome) {
    if (dir !== 'fwd') return fail('only forward moves go home');
    const left = steps - toEntry;
    if (left < 1) return fail('does not reach the home lane');
    // The track up to and including the Home Entry is passed.
    const path: Location[] = [];
    for (let i = 1; i <= toEntry; i++) {
      const index = trackIndex(s.board, mover.loc.index + i);
      const r = visit(s, mover, index, false, mode, acc, opts.ignoreBlockers);
      if (r) return r;
      path.push({ kind: 'track', index });
    }
    const home = walkInHome(s, mover, 0, left);
    if (!home.ok) return home;
    return { ok: true, end: home.end, path: [...path, ...home.path], passed: acc.passed, landedOn: null };
  }

  if (dir === 'fwd' && s.settings.homeLock && steps > toEntry) {
    return fail('HOME_LOCK: cannot pass own Home Entry'); // R-7.8, C-046
  }
  const path: Location[] = [];
  for (let i = 1; i <= steps; i++) {
    const index = trackIndex(s.board, mover.loc.index + sign * i);
    const r = visit(s, mover, index, i === steps, mode, acc, opts.ignoreBlockers);
    if (r) return r;
    path.push({ kind: 'track', index });
  }
  const end = trackIndex(s.board, mover.loc.index + sign * steps);
  return { ok: true, end: { kind: 'track', index: end }, path, ...acc };
}

/**
 * Every legal way to move one marble forward `steps` (C-044, C-162): with HOME_LOCK OFF a
 * fit into home is offered as both `goHome: true` and `goHome: false`; with it ON only the
 * home option exists. Moves with no home choice carry no `goHome`.
 */
export function forwardOptions(s: BoardView, marbleId: string, steps: number, mode: WalkMode, extra: Pick<WalkOptions, 'ignoreBlockers'> = {}): { goHome?: boolean; walk: Walk & { ok: true } }[] {
  const m = marbleById(s, marbleId);
  const out: { goHome?: boolean; walk: Walk & { ok: true } }[] = [];
  const toEntry = stepsToHomeEntry(s, m);
  const home = toEntry !== undefined && steps > toEntry ? walk(s, marbleId, steps, 'fwd', mode, { ...extra, goHome: true }) : undefined;
  const track = walk(s, marbleId, steps, 'fwd', mode, extra);
  if (home?.ok) {
    out.push({ goHome: true, walk: home });
    if (track.ok) out.push({ goHome: false, walk: track });
  } else if (track.ok) {
    out.push({ walk: track });
  }
  return out;
}
