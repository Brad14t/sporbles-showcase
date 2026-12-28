// Winning — RULES.md R-12.1–R-12.3, C-145, C-146.
import { allHome } from './control';
import type { BoardView, State, Winner } from './types';

/**
 * Checked after the whole card has resolved (R-12.3). Every seat and team is scanned,
 * not just the mover's: moving a teammate's marble can complete their team (C-146).
 * - Free-for-All: a seat with all 4 marbles home wins (R-12.2, C-145).
 * - Team modes: a team wins when every teammate is all home (R-12.1, C-146). No 2nd place.
 * Reads only settings, team and marbles, so a bot may pass a `BoardView` (engine-board-after Q1; type change only).
 */
export function checkWin(s: State | BoardView): Winner | null {
  const n = s.settings.playerCount;
  if (s.settings.mode === 'FFA') {
    for (let seat = 0; seat < n; seat++) if (allHome(s, seat)) return { kind: 'seat', seat };
    return null;
  }
  const teams = [...new Set(s.team.filter((t): t is number => t !== null))].sort((a, b) => a - b);
  for (const team of teams) {
    const seats = s.team.flatMap((t, seat) => (t === team ? [seat] : []));
    if (seats.every((seat) => allHome(s, seat))) return { kind: 'team', team, seats };
  }
  return null;
}
