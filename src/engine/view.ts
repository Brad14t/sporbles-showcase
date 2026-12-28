// What one seat may see — RULES.md R-5.4, R-6.2.1.
import type { Card, GameEvent, RoundState, State } from './types';

export type HiddenHand = { count: number };

export interface SeatView extends Omit<State, 'drawPile' | 'hands' | 'foldedPile' | 'round'> {
  /** How many cards are left to draw. The order is never shown (R-5.4). */
  drawCount: number;
  /** Your own hand; other hands are counts unless OPEN_HANDS is ON (R-5.4). */
  hands: (Card[] | HiddenHand)[];
  /** Folded hands stay face down: only how many cards (R-5.4, R-6.3.7). */
  foldedCount: number;
  round: Omit<RoundState, 'passes' | 'passTimedOut'> & {
    /** Who has locked in a pass, without saying which card (R-6.2.1). */
    passLocked: boolean[];
    /** Your own pick, if you have made one. */
    myPass: string | null;
  };
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/**
 * The state as `seat` may see it (`null` = a spectator). Returns a fresh copy that
 * shares nothing with `s`. The draw pile, folded cards and other seats' pass picks are
 * never included; other hands only when OPEN_HANDS is ON.
 */
export function viewFor(s: State, seat: number | null): SeatView {
  const { drawPile, hands, foldedPile, round, ...shown } = s;
  const { passes, passTimedOut: _hidden, ...roundShown } = round;
  return {
    ...copy(shown),
    drawCount: drawPile.length,
    hands: hands.map((h, i) => (s.settings.openHands || i === seat ? copy(h) : { count: h.length })),
    foldedCount: foldedPile.length,
    round: {
      ...copy(roundShown),
      passLocked: passes.map((p) => p !== null),
      myPass: seat === null ? null : (passes[seat] ?? null),
    },
  };
}

/**
 * The events `seat` may see (R-5.4, addendum A3): drops every private `passSent` / `passReceived`
 * whose seat isn't `seat`; a spectator (`null`) gets none. Everything else passes through, in order.
 * Sessions run every result's events through this before handing them to a seat.
 */
export function eventsFor(events: readonly GameEvent[], seat: number | null): GameEvent[] {
  return events.filter((e) => (e.type !== 'passSent' && e.type !== 'passReceived') || e.seat === seat);
}
