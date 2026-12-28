// Board geometry and indexing — RULES.md R-2.1, R-2.2.

export type HoleRole = 'column-in' | 'end-row' | 'column-out' | 'junction';

export interface Board {
  n: number;
  trackLength: number;
  /** Starter Spot per seat index (R-2.2: 18s). */
  starter: number[];
  /** Home Entry per seat index (R-2.2: 18s − 2, wrapping). */
  homeEntry: number[];
  /** Layout role of every track hole, for drawing (R-2.1). */
  roles: { index: number; seat: number; role: HoleRole }[];
}

export const SPACES_PER_SEAT = 18; // R-2.1

/** Wraps any integer onto the track: ((i mod L) + L) mod L. */
export function trackIndex(board: Board, i: number): number {
  const L = board.trackLength;
  return ((i % L) + L) % L;
}

/** R-2.1 arm layout, as offsets from the seat's Starter Spot (18s). */
const ARM: { from: number; to: number; role: HoleRole }[] = [
  { from: -10, to: -5, role: 'column-in' },
  { from: -4, to: 0, role: 'end-row' }, // Home Entry at −2, Starter Spot at 0
  { from: 1, to: 6, role: 'column-out' },
  { from: 7, to: 7, role: 'junction' },
];

export function createBoard(n: number): Board {
  if (!Number.isInteger(n) || n < 3 || n > 8) {
    throw new RangeError(`player count must be an integer 3–8, got ${n}`);
  }
  const L = SPACES_PER_SEAT * n;
  const wrap = (i: number) => ((i % L) + L) % L;
  const starter: number[] = [];
  const homeEntry: number[] = [];
  const roles: Board['roles'] = [];
  for (let s = 0; s < n; s++) {
    const base = SPACES_PER_SEAT * s;
    starter.push(base);
    homeEntry.push(wrap(base - 2));
    for (const seg of ARM) {
      for (let d = seg.from; d <= seg.to; d++) {
        roles.push({ index: wrap(base + d), seat: s, role: seg.role });
      }
    }
  }
  roles.sort((a, b) => a.index - b.index);
  return { n, trackLength: L, starter, homeEntry, roles };
}
