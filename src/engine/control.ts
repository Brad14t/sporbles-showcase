// Which marbles a seat may move — RULES.md §9, R-8.5, R-10.1.
import type { BoardView, Marble, Rank } from './types';

/** R-9.5: all 4 of the seat's marbles are somewhere in H1–H4. */
export function allHome(s: BoardView, seat: number): boolean {
  return s.marbles.filter((m) => m.owner === seat).every((m) => m.loc.kind === 'home');
}

/** The seat's teammates (R-3.2). Empty in Free-for-All (R-9.6). */
export function teammates(s: BoardView, seat: number): number[] {
  const team = s.team[seat];
  if (team === null || team === undefined) return [];
  return s.team.flatMap((t, other) => (t === team && other !== seat ? [other] : []));
}

/**
 * Owners whose marbles `seat` may move: always its own; its teammates' too when
 * TEAMMATE_CONTROL is ON or all its own marbles are home (R-9.1, R-9.3, R-9.4, C-141, C-142).
 */
export function controlledOwners(s: BoardView, seat: number): number[] {
  const mates = teammates(s, seat);
  return s.settings.teammateControl || allHome(s, seat) ? [seat, ...mates] : [seat];
}

export function controllableMarbles(s: BoardView, seat: number): Marble[] {
  const owners = new Set(controlledOwners(s, seat));
  return s.marbles.filter((m) => owners.has(m.owner));
}

/**
 * May `seat` start a marble belonging to `owner` with a card of `rank` (R-9.2, C-023–C-025)?
 * Own marbles: A, K or Joker. A teammate's: Joker always in team modes (R-10.1);
 * A or K only with TEAMMATE_CONTROL ON or all the seat's marbles home.
 */
export function canStartOwner(s: BoardView, seat: number, rank: Rank, owner: number): boolean {
  if (rank !== 'A' && rank !== 'K' && rank !== 'JOKER') return false;
  if (owner === seat) return true;
  if (!teammates(s, seat).includes(owner)) return false;
  return rank === 'JOKER' || s.settings.teammateControl || allHome(s, seat);
}
