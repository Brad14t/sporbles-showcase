// Turn flow — RULES.md §6.3 (fold), §6.4 (taking a turn), §6.5 (round end), C-001–C-012, C-163–C-175.
import { controllableMarbles } from './control';
import { startRound } from './deck';
import { hasLegalMove, seatsTurnReason } from './legal';
import { isState, withOwnHand } from './ownHand';
import { resolvePasses, submitPass } from './pass';
import { randomInt, type Rng } from './rng';
import type { GameEvent, Result, State } from './types';
import type { SeatView } from './view';

export type TurnStatus = 'play' | 'discard' | 'fold';

/**
 * Spec §4 fold/discard rule (R-6.3.2, R-6.4.1), worked out from one move list:
 * a legal move exists → play (a Joker always has one, R-6.3.8); none, but a controllable
 * marble is on the track → discard; none and nothing controllable on the track → fold.
 */
export function turnStatus(s: State | SeatView, seat: number): TurnStatus {
  // Q20: works on the seat's own SeatView too. A view that can't see this seat's hand has no honest answer.
  if (!isState(s) && !Array.isArray(s.hands[seat])) throw new Error(`turnStatus: this view can't see seat ${seat}'s hand`);
  const st = withOwnHand(s, seat);
  if (hasLegalMove(st, seat)) return 'play';
  return controllableMarbles(st, seat).some((m) => m.loc.kind === 'track') ? 'discard' : 'fold';
}

const MAX_STEPS = 10_000; // guard: a turn can never need this many skips, folds or redeals

/**
 * Settles whose turn it is, starting from `turn.seat` (R-6.3.1): skips folded or empty seats
 * (R-6.3.7, C-008), folds a seat automatically when its turn arrives (never a player action),
 * and deals the next round once every hand is empty or folded (R-6.5, C-009).
 * Stops at a seat that must play or discard, or at a pass phase, or when the game is over.
 */
export function beginTurn(s: State, rng: Rng, maxSteps: number = MAX_STEPS): Result {
  let state = s;
  const events: GameEvent[] = [];
  const n = state.settings.playerCount;
  for (let i = 0; i < maxSteps; i++) {
    if (state.result || state.phase !== 'play') return { ok: true, state, events };
    if (state.hands.every((h) => h.length === 0)) {
      const r = startRound(state, rng);
      if (!r.ok) return r;
      events.push(...r.events);
      state = r.state;
      continue;
    }
    const seat = state.turn.seat;
    const nextSeat = { ...state.turn, seat: (seat + 1) % n };
    if (state.round.folded[seat] || state.hands[seat]!.length === 0) {
      state = { ...state, turn: nextSeat };
      continue;
    }
    if (turnStatus(state, seat) === 'fold') {
      // R-6.3.7: the whole hand goes face down; the seat sits out the round (C-011).
      state = {
        ...state,
        foldedPile: [...state.foldedPile, ...state.hands[seat]!],
        hands: state.hands.map((h, i) => (i === seat ? [] : h)),
        round: { ...state.round, folded: state.round.folded.map((f, i) => f || i === seat) },
        turn: nextSeat,
      };
      events.push({ type: 'fold', seat });
      continue;
    }
    return { ok: true, state, events };
  }
  return { ok: false, reason: 'beginTurn: no seat could take a turn within the step limit' };
}

/** Ends the current seat's turn: counts it, moves clockwise, then settles the next turn. */
export function advanceTurn(s: State, rng: Rng): Result {
  const n = s.settings.playerCount;
  return beginTurn({ ...s, turn: { ...s.turn, seat: (s.turn.seat + 1) % n, number: s.turn.number + 1 } }, rng);
}

const isSeatsTurn = seatsTurnReason;

/** Puts one card from `seat`'s hand face up on the played pile and ends the turn. */
function throwAway(s: State, seat: number, cardId: string, timedOut: boolean, rng: Rng): Result {
  const card = s.hands[seat]!.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: 'card not in hand' };
  const state: State = {
    ...s,
    hands: s.hands.map((h, i) => (i === seat ? h.filter((c) => c.id !== cardId) : h)),
    played: [...s.played, card],
    round: { ...s.round, lastActor: seat }, // R-5.3 (addendum A1): a burn, timed out or not, counts
    turn: { ...s.turn, last: null }, // a discard is not a move; don't keep showing the previous one
  };
  const next = advanceTurn(state, rng);
  if (!next.ok) return next;
  return { ...next, events: [{ type: 'discard', seat, cardId, timeout: timedOut }, ...next.events] };
}

/** R-6.4.1 / C-004: discard a card of your choice, only when no card has a legal move. */
export function discard(s: State, seat: number, cardId: string, rng: Rng): Result {
  const why = isSeatsTurn(s, seat);
  if (why) return { ok: false, reason: why };
  if (turnStatus(s, seat) !== 'discard') return { ok: false, reason: 'discard is only allowed with no legal move (R-6.4.1)' };
  return throwAway(s, seat, cardId, false, rng);
}

/**
 * TURN_TIMER ran out (C-163, C-165). Play phase: a random card is discarded, even a Joker
 * (C-175). Pass phase: a random card is passed (C-174); the last pick resolves the passes.
 */
export function timeout(s: State, seat: number, rng: Rng): Result {
  // Every check runs before any randomness is drawn, so a refused timeout changes nothing (C-163).
  if (s.result || s.phase === 'over') return { ok: false, reason: 'the game is over' };
  // §0 TURN_TIMER OFF: there is no time limit; the game waits for the player (C-164).
  if (s.settings.turnTimerSeconds === null) return { ok: false, reason: 'TURN_TIMER is OFF' };
  const hand = s.hands[seat] ?? [];
  if (hand.length === 0) return { ok: false, reason: 'no cards to time out' };

  if (s.phase === 'pass') {
    if (s.settings.mode === 'FFA') return { ok: false, reason: 'Free-for-All has no pass (R-6.2.6)' };
    if (s.round.passes[seat] !== null) return { ok: false, reason: 'this seat has already picked' };
    const card = hand[randomInt(rng, hand.length)]!;
    const r = passPick(s, seat, card.id, rng, true);
    if (!r.ok) return r;
    return { ...r, events: [{ type: 'pass', seat, timeout: true }, ...r.events] };
  }

  const why = isSeatsTurn(s, seat);
  if (why) return { ok: false, reason: why };
  if (turnStatus(s, seat) === 'fold') return { ok: false, reason: 'this seat must fold, not time out (R-6.3.7)' };
  const card = hand[randomInt(rng, hand.length)]!;
  return throwAway(s, seat, card.id, true, rng);
}

/**
 * The public way to pass (R-6.2.1): records the pick; the last pick resolves every pass
 * at once and settles the first turn of play (R-6.3.1), so a leader with nothing to do folds.
 */
export function pass(s: State, seat: number, cardId: string, rng: Rng): Result {
  return passPick(s, seat, cardId, rng, false);
}

/** `pass`, recording whether the pick came from `timeout` (C-174, addendum A3). */
function passPick(s: State, seat: number, cardId: string, rng: Rng, timedOut: boolean): Result {
  const picked = submitPass(s, seat, cardId, timedOut);
  if (!picked.ok) return picked;
  if (picked.state.round.passes.some((p) => p === null)) return picked;
  const resolved = resolvePasses(picked.state);
  if (!resolved.ok) return resolved;
  const begun = beginTurn(resolved.state, rng);
  if (!begun.ok) return begun;
  return { ok: true, state: begun.state, events: [...resolved.events, ...begun.events] };
}
