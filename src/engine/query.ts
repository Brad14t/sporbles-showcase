// Read-only lookups over State.
import type { BoardView, Marble } from './types';

export function marbleById(s: BoardView, id: string): Marble {
  const m = s.marbles.find((x) => x.id === id);
  if (!m) throw new Error(`no marble ${id}`);
  return m;
}

export function marbleAt(s: BoardView, trackIndex: number): Marble | undefined {
  return s.marbles.find((m) => m.loc.kind === 'track' && m.loc.index === trackIndex);
}

/** R-8.1 / R-8.2: a marble on its own Starter Spot is a Blocker, however it got there. */
export function isBlocker(s: BoardView, m: Marble): boolean {
  return m.loc.kind === 'track' && m.loc.index === s.board.starter[m.owner];
}
