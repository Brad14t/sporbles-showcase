// Why a seat has no legal move — addendum A4, RULES.md R-6.4.1, R-8.1, C-004, C-046.
import { controllableMarbles } from './control';
import { FORWARD } from './legal';
import { hasSevenMove } from './seven';
import { turnStatus } from './turn';
import { isState, withOwnHand } from './ownHand';
import type { NoMoveReason, State } from './types';
import type { SeatView } from './view';
import { forwardOptions, walk } from './walk';

/**
 * `null` unless it is `seat`'s turn and it must burn a card (turnStatus 'discard').
 * Then `'blockaded'` if a walk would be legal were every Blocker an ordinary marble (R-8.1; with
 * HOME_LOCK also in the way it is still blockaded, Q3), else `'other'` (HOME_LOCK, an exact home
 * fit, an own-colour 7 wall). Jack switches and starts don't count (Q4): only a Blocker stopping a
 * marble from moving does. Works on a State or the seat's own SeatView; draws no rng.
 * A view that can't see the seat's hand (another seat's, or a spectator's) gives null, never a guess.
 */
export function noMoveReason(s: State | SeatView, seat: number): NoMoveReason | null {
  if (!isState(s) && !Array.isArray(s.hands[seat])) return null;
  const st = withOwnHand(s, seat);
  if (st.result || st.phase !== 'play' || st.turn.seat !== seat || st.round.folded[seat]) return null;
  if (turnStatus(st, seat) !== 'discard') return null;
  return walksIgnoringBlockers(st, seat) ? 'blockaded' : 'other';
}

/** Any forward, back-4 or 7 walk for the seat's hand, with Blockers passable (the private walk flag). */
function walksIgnoringBlockers(s: State, seat: number): boolean {
  const opts = { ignoreBlockers: true };
  const marbles = controllableMarbles(s, seat);
  return (s.hands[seat] ?? []).some((card) => {
    if (card.rank === '7') return hasSevenMove(s, seat, opts);
    if (card.rank === '4') return marbles.some((m) => m.loc.kind === 'track' && walk(s, m.id, 4, 'back', 'normal', opts).ok);
    const steps = FORWARD[card.rank];
    if (steps === undefined) return false;
    return marbles.some((m) => m.loc.kind !== 'base' && forwardOptions(s, m.id, steps, 'normal', opts).length > 0);
  });
}
