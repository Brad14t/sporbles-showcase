// How long a batch's animations take, from one table shared by the phone's event queue and the server's turn timer
// (phase-4-online §6.2, plan Task 6.1). Reduce Motion OFF: the server must not start a countdown before the slowest
// normal playback could have ended. Pure.
import type { EliminationType, GameEvent } from '../engine/index';

/** §14.4: a card flies straight to its destination. */
export const FLY_MS = 450;
/** Reduce Motion (§6): fades only, about 300 ms each. */
export const REDUCED_MS = 300;
/** 09 new-round strip: "Round N · Dealing · [Name] starts". */
export const STRIP_MS = 1600;
/** §14.4: a 7 walks 140 ms a spot. */
export const WALK_MS = 140;
/** Q11: a killed marble flies back in 0.9 s. */
export const FLYBACK_MS = 900;
/** Blake, 2026-12-05: a 7's walk pauses this long at each kill. */
export const KILL_PAUSE_MS = 450;
/** §14.3: flip over 2 s, dissolve over 1 s, plus the last card's flip. */
export const FOLD_MS = 3400;

/** DESIGN-SPEC §6.F table, from screens/18-eliminations: the effect's full length at progress 0 (§14.5 only shortens it). */
export const ELIMINATION_MS: Readonly<Record<EliminationType, number>> = { 1: 3200, 2: 2900, 3: 2900, 4: 2900, 5: 2700, 6: 2800 };
/** When each effect's charge-up ends: a 7's second elimination starts here (C-179). */
export const ELIMINATION_WINDUP_MS: Readonly<Record<EliminationType, number>> = { 1: 1000, 2: 850, 3: 850, 4: 700, 5: 650, 6: 700 };

/**
 * What each event keeps the queue busy for. Events whose effect runs beside the queue (the 🏠 burst, bubbles, the
 * burn, the pass reveal) count 0, as the board does not wait for them. A `kill` here is a plain one (its fly-back);
 * an eliminated kill takes ELIMINATION_MS instead (see `eventDurations`).
 */
export const ANIM_MS: Readonly<Record<GameEvent['type'], number>> = {
  kill: FLYBACK_MS,
  enterHome: 0,
  fold: FOLD_MS,
  discard: 0,
  pass: 0,
  passesResolved: 0,
  passSent: 0,
  passReceived: 0,
  reshuffle: 0,
  roundStart: STRIP_MS,
};

/** The queue's time for each event of one batch, in order. A 7's second elimination skips its wind-up (C-179). */
export function eventDurations(events: readonly GameEvent[]): number[] {
  let eliminations = 0;
  return events.map((e) => {
    if (e.type === 'kill' && e.eliminated && e.eliminationType !== null) {
      const full = ELIMINATION_MS[e.eliminationType];
      return ++eliminations > 1 ? full - ELIMINATION_WINDUP_MS[e.eliminationType] : full;
    }
    return ANIM_MS[e.type];
  });
}

/** The sum of the batch's event durations: how long the queue plays it. */
export function animationBudget(events: readonly GameEvent[]): number {
  return eventDurations(events).reduce((a, b) => a + b, 0);
}

/** §6.2: the longest the server waits for the actor's `idle` before it starts the countdown anyway. */
export const TIMER_CAP_EXTRA_MS = 2000;
export const TIMER_CAP_MAX_MS = 20_000;
export function timerCap(events: readonly GameEvent[]): number {
  return Math.min(animationBudget(events) + TIMER_CAP_EXTRA_MS, TIMER_CAP_MAX_MS);
}
