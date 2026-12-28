// The seat's own view, widened to a State for the rules — engine addendum Q20 (docs/specs/engine-seatview-moves.md), A4.
import type { State } from './types';
import type { SeatView } from './view';

/** True for a full State; false for a SeatView. */
export function isState(s: State | SeatView): s is State {
  return 'drawPile' in s;
}

/**
 * The rules for a seat's own move read only the board and that seat's hand, which its own view holds (R-5.4).
 * Hidden parts become empty: other hands, draw pile, folded pile, pass picks. A State passes through unchanged.
 */
export function withOwnHand(s: State | SeatView, seat: number): State {
  if (isState(s)) return s;
  const own = s.hands[seat];
  return {
    ...s,
    drawPile: [],
    foldedPile: [],
    hands: s.hands.map((_, i) => (i === seat && Array.isArray(own) ? own : [])),
    round: { ...s.round, passes: s.round.passLocked.map(() => null), passTimedOut: s.round.passLocked.map(() => false) },
  };
}
