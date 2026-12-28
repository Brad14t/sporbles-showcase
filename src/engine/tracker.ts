// Turn bar helpers — RULES.md R-5.3, R-4.3. Read-only; they draw no randomness.
import type { Phase, Winner } from './types';

/** What the helpers read. Both `State` and `SeatView` satisfy it, so a client can use its own view. */
export interface TableView {
  settings: { playerCount: number };
  phase: Phase;
  result: Winner | null;
  round: { dealer: number; folded: boolean[]; lastActor: number | null };
  turn: { seat: number };
  hands: readonly (readonly unknown[] | { count: number })[];
}

const handCount = (h: readonly unknown[] | { count: number }): number => (Array.isArray(h) ? h.length : (h as { count: number }).count);

/** A seat that can still take a turn this round: not folded and holding a card. */
function active(s: TableView, seat: number): boolean {
  return !s.round.folded[seat] && handCount(s.hands[seat]!) > 0;
}

/** The nearest active seat from `from`, stepping by `dir` (+1 clockwise, −1 counter-clockwise), never `from` itself. */
function nearest(s: TableView, from: number, dir: 1 | -1): number | null {
  const n = s.settings.playerCount;
  for (let k = 1; k < n; k++) {
    const seat = (((from + dir * k) % n) + n) % n;
    if (active(s, seat)) return seat;
  }
  return null;
}

/**
 * R-5.3: previous · current · next for the turn bar. Previous is the seat that last played or
 * burned this round, or the dealer before anyone has (addendum A1, phase-3 Q2): it is who
 * actually played last, even if that seat is now out of cards. Next skips folded seats and
 * seats with no cards (spec v1.0 §8 Q4). Null outside the play phase (the pass phase has its
 * own strip, DESIGN-SPEC §6.F).
 */
export function turnOrder(s: TableView): { previous: number | null; current: number; next: number | null } | null {
  if (s.phase !== 'play' || s.result) return null;
  const current = s.turn.seat;
  return { previous: s.round.lastActor ?? s.round.dealer, current, next: nearest(s, current, 1) };
}

/** R-5.3 / R-4.3: the next dealer is one seat clockwise, and the seat on their left leads. Null once the game is over. */
export function nextRoundLeader(s: TableView): number | null {
  if (s.phase === 'over' || s.result) return null;
  return (s.round.dealer + 2) % s.settings.playerCount;
}
