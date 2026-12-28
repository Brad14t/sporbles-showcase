// Pass phase — RULES.md R-6.2.1–R-6.2.6, C-013.
import { teammates } from './control';
import type { Card, GameEvent, Result, State } from './types';

/**
 * R-6.2.2: who `seat` passes to. 2v2 / 2v2v2: the partner. 3v3: the next teammate
 * clockwise in odd rounds, counter-clockwise in even rounds, counted from round 1
 * of the game (C-013).
 */
export function passTarget(s: State, seat: number): number {
  const n = s.settings.playerCount;
  if (s.settings.mode === '3v3') {
    const step = s.round.number % 2 === 1 ? 2 : -2;
    return (seat + step + n) % n;
  }
  const partner = teammates(s, seat)[0];
  if (partner === undefined) throw new Error('passTarget: no teammate (Free-for-All has no pass, R-6.2.6)');
  return partner;
}

/**
 * Records (or changes) `seat`'s hidden pick (R-6.2.1). Any card may be passed (R-6.2.3).
 * `timedOut`: the pick was made by `timeout` (C-174); a pick made by hand clears the flag.
 */
export function submitPass(s: State, seat: number, cardId: string, timedOut = false): Result {
  if (s.settings.mode === 'FFA') return { ok: false, reason: 'Free-for-All has no pass (R-6.2.6)' };
  if (s.result) return { ok: false, reason: 'the game is over' };
  if (s.phase !== 'pass') return { ok: false, reason: 'not the pass phase' };
  if (!s.hands[seat]?.some((c) => c.id === cardId)) return { ok: false, reason: 'card not in hand' };
  const passes = s.round.passes.map((p, i) => (i === seat ? cardId : p));
  const passTimedOut = s.round.passTimedOut.map((t, i) => (i === seat ? timedOut : t));
  return { ok: true, state: { ...s, round: { ...s.round, passes, passTimedOut } }, events: [] };
}

/**
 * Once every seat has picked, all passed cards move at once and play begins (R-6.2.1, R-6.2.4).
 * Events: `passesResolved`, then one private `passSent` per seat in seat order, then one private
 * `passReceived` per seat in seat order (addendum A3). Deliver them through `eventsFor`.
 */
export function resolvePasses(s: State): Result {
  if (s.settings.mode === 'FFA') return { ok: false, reason: 'Free-for-All has no pass (R-6.2.6)' };
  if (s.phase !== 'pass') return { ok: false, reason: 'not the pass phase' };
  if (s.round.passes.some((p) => p === null)) return { ok: false, reason: 'not every seat has picked' };
  const n = s.settings.playerCount;
  const given: (Card | undefined)[] = s.round.passes.map((id, seat) => s.hands[seat]!.find((c) => c.id === id));
  if (given.some((c) => c === undefined)) return { ok: false, reason: 'a picked card is no longer in hand' };
  const hands = s.hands.map((h, seat) => h.filter((c) => c.id !== s.round.passes[seat]));
  const targets = Array.from({ length: n }, (_, seat) => passTarget(s, seat));
  for (let seat = 0; seat < n; seat++) hands[targets[seat]!]!.push(given[seat]!);
  const events: GameEvent[] = [{ type: 'passesResolved' }];
  for (let seat = 0; seat < n; seat++) {
    events.push({ type: 'passSent', seat, to: targets[seat]!, cardId: given[seat]!.id, timeout: s.round.passTimedOut[seat] ?? false });
  }
  for (let seat = 0; seat < n; seat++) {
    const from = targets.indexOf(seat);
    events.push({ type: 'passReceived', seat, from, cardId: given[from]!.id });
  }
  return {
    ok: true,
    events,
    state: {
      ...s,
      hands,
      phase: 'play',
      round: { ...s.round, passes: s.round.passes.map(() => null), passTimedOut: s.round.passTimedOut.map(() => false) },
    },
  };
}
