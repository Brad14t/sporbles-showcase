// One animation queue for the board (phase-3-ui §6, flows.md). Pure: no React, no timers of its own.
// Events play one after another in engine order; input is blocked while anything plays (R-6.4.3);
// a tap skips only the current animation (DESIGN-SPEC §6.F); onIdle tells the session it may start
// the next bot delay and turn timer (bots-easy §6; Blake, 2026-12-04).
import type { EventBatch, GameEvent } from '../../session/local/types';

/** `skipped` resolves if the player skips this animation; the animation should end at once. */
export type PlayEvent = (e: GameEvent, skipped: Promise<void>) => Promise<void>;

export interface EventQueue {
  push(batch: EventBatch): void;
  skipCurrent(): void;
  busy(): boolean;
  /** Runs `fn` only while nothing plays; true if it ran. */
  tap(fn: () => void): boolean;
  /** Fires once each time the queue drains, including after an empty batch. */
  onIdle(fn: () => void): () => void;
}

export interface QueueOptions {
  /** Plays first for each batch, before its events (the board catching up to the move: marbles fly). */
  onBatch?: (batch: EventBatch, skipped: Promise<void>) => Promise<void>;
}

type Step = { kind: 'batch'; batch: EventBatch } | { kind: 'event'; e: GameEvent };

export function createEventQueue(play: PlayEvent, opts: QueueOptions = {}): EventQueue {
  const pending: Step[] = [];
  const idlers = new Set<() => void>();
  let running = false;
  let skip: (() => void) | null = null;
  /** Batches pushed but not yet drained; an empty batch counts until the drain that follows it. */
  let owed = false;

  const drain = async () => {
    if (running) return;
    running = true;
    while (pending.length > 0) {
      const step = pending.shift()!;
      let resolveSkip!: () => void;
      const skipped = new Promise<void>((r) => (resolveSkip = r));
      skip = resolveSkip;
      try {
        const run = step.kind === 'event' ? play(step.e, skipped) : opts.onBatch!(step.batch, skipped);
        await Promise.race([run, skipped]);
      } catch {
        // A broken animation must never freeze the game: go on to the next event.
      }
      skip = null;
    }
    running = false;
    if (owed) {
      owed = false;
      for (const fn of [...idlers]) fn();
    }
  };

  return {
    push(batch) {
      if (opts.onBatch) pending.push({ kind: 'batch', batch });
      pending.push(...batch.events.map((e) => ({ kind: 'event' as const, e })));
      owed = true;
      void drain();
    },
    skipCurrent() {
      skip?.();
    },
    busy: () => running || pending.length > 0,
    tap(fn) {
      if (running || pending.length > 0) return false;
      fn();
      return true;
    },
    onIdle(fn) {
      idlers.add(fn);
      return () => void idlers.delete(fn);
    },
  };
}

/**
 * Blake's online test (2026-12-07): a play went missing from Recent plays. A tap skips the current batch and the queue
 * starts the next one at once, while the skipped one is still unwinding; it then set the board and the Recent plays
 * cut-off last, hiding the newer play. `inOrder` lets each call start only once the one before it has ended (a skipped
 * call ends quickly, so the next one barely waits); a failed call never blocks the next.
 */
export function inOrder<A extends unknown[]>(fn: (...args: A) => Promise<void>): (...args: A) => Promise<void> {
  let last: Promise<void> = Promise.resolve();
  return (...args) => {
    const run = last.then(() => fn(...args));
    last = run.catch(() => {});
    return run;
  };
}
