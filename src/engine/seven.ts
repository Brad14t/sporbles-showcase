// The Seven — RULES.md R-10.7, C-080–C-093 (home parts C-086, C-089; control between parts C-088).
import { controllableMarbles } from './control';
import { deepEqual, kill, setLocation } from './effects';
import type { BoardView, Card, Location, Move, SplitPart, State } from './types';
import { forwardOptions, walk, type Walk, type WalkOptions } from './walk';

/** Walk options for the 7 search; only `noMoveReason` passes any (addendum A4). */
type SearchOptions = Pick<WalkOptions, 'ignoreBlockers'>;

export const MAX_PARTS = 3; // R-10.7.2

/**
 * Applies one part of a 7 (R-10.7.3–R-10.7.5): every other-owner marble it passes
 * or lands on is killed. Returns undefined if the part is illegal.
 */
export function applySevenPart<S extends BoardView>(s: S, part: SplitPart): { state: S; kills: string[]; path: Location[] } | undefined {
  const w = walk(s, part.marbleId, part.steps, 'fwd', 'seven', part.goHome ? { goHome: true } : {});
  return w.ok ? { ...applySevenWalk(s, part.marbleId, w), path: w.path } : undefined;
}

/** Applies an already-traced 7 part: kills everything it passed or landed on (R-10.7.3). */
function applySevenWalk<S extends BoardView>(s: S, marbleId: string, w: Walk & { ok: true }): { state: S; kills: string[] } {
  const kills = w.landedOn ? [...w.passed, w.landedOn] : [...w.passed];
  let next = s;
  for (const id of kills) next = kill(next, id);
  return { state: setLocation(next, marbleId, w.end), kills };
}

/** Every legal next part from `state` with `remaining` steps left, with the state after it. */
function* nextParts(state: State, seat: number, remaining: number, used: Set<string>, opts: SearchOptions = {}): Generator<{ part: SplitPart; after: State }> {
  for (const m of controllableMarbles(state, seat)) {
    if (used.has(m.id) || m.loc.kind === 'base') continue; // home marbles may move deeper (C-086)
    for (let steps = 1; steps <= remaining; steps++) {
      for (const opt of forwardOptions(state, m.id, steps, 'seven', opts)) {
        const part: SplitPart =
          opt.goHome === undefined ? { marbleId: m.id, steps } : { marbleId: m.id, steps, goHome: opt.goHome };
        yield { part, after: applySevenWalk(state, m.id, opt.walk).state };
      }
    }
  }
}

/**
 * Every ordered way to use all 7 (R-10.7.1) over 1–3 distinct marbles (R-10.7.2, C-092),
 * each part ≥ 1, applied one at a time (R-10.7.7). Control is re-read after each part
 * (R-10.7.8, C-088). Home marbles may move deeper (C-086); home fits give goHome options (C-089).
 * Each search path is a distinct ordered list of parts, so no dedupe is needed.
 */
function* splits(state: State, seat: number, remaining: number, parts: SplitPart[], opts: SearchOptions = {}): Generator<SplitPart[]> {
  if (remaining === 0) {
    yield parts;
    return;
  }
  if (parts.length === MAX_PARTS) return;
  const used = new Set(parts.map((p) => p.marbleId));
  for (const { part, after } of nextParts(state, seat, remaining, used, opts)) {
    yield* splits(after, seat, remaining - part.steps, [...parts, part], opts);
  }
}

export function sevenMoves(s: State, seat: number, card: Card): Move[] {
  if (card.rank !== '7') return [];
  return [...splits(s, seat, 7, [])].map((parts) => ({ type: 'split7', cardId: card.id, parts }));
}

/** True as soon as one legal split exists (for the fold check, without listing them all). */
export function hasSevenMove(s: State, seat: number, opts: SearchOptions = {}): boolean {
  return !splits(s, seat, 7, [], opts).next().done;
}

/**
 * Checks a requested split part by part, exactly as the search would build it, and returns
 * the canonical move if it is one `sevenMoves` lists (R-6.4.4) — without listing them all.
 */
export function validateSplit(s: State, seat: number, card: Card, requested: unknown): Move | undefined {
  if (card.rank !== '7' || typeof requested !== 'object' || requested === null) return undefined;
  const req = requested as { parts?: unknown };
  if (!Array.isArray(req.parts) || req.parts.length < 1 || req.parts.length > MAX_PARTS) return undefined;
  let state = s;
  let remaining = 7;
  const used = new Set<string>();
  const parts: SplitPart[] = [];
  for (const asked of req.parts as unknown[]) {
    let match: { part: SplitPart; after: State } | undefined;
    for (const next of nextParts(state, seat, remaining, used)) {
      if (deepEqual(next.part, asked)) {
        match = next;
        break;
      }
    }
    if (!match) return undefined;
    parts.push(match.part);
    used.add(match.part.marbleId);
    remaining -= match.part.steps;
    state = match.after;
  }
  if (remaining !== 0) return undefined; // R-10.7.1: all 7
  const move: Move = { type: 'split7', cardId: card.id, parts };
  return deepEqual(move, requested) ? move : undefined;
}
