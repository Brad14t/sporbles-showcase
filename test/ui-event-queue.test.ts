import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/session/local/types';
import { createEventQueue, inOrder } from '../src/ui/logic/eventQueue';

const ev = (n: number): GameEvent => ({ type: 'roundStart', number: n });
const batch = (seq: number, ...ns: number[]) => ({ seq, seat: 0, action: { kind: 'timeout' as const }, events: ns.map(ev) });

/** A play function whose animations the test finishes by hand. */
function manual() {
  const started: number[] = [];
  const finish: (() => void)[] = [];
  const play = (e: GameEvent, skipped: Promise<void>) => {
    started.push((e as { number: number }).number);
    return new Promise<void>((res) => {
      finish.push(res);
      void skipped.then(() => started.push(-1)); // the animation hears about a skip
    });
  };
  return { started, finish, play };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('09 event queue (phase-3-ui §6)', () => {
  it('queue: plays events in engine order across batches', async () => {
    const order: number[] = [];
    const q = createEventQueue(async (e) => {
      order.push((e as { number: number }).number);
      await flush();
    });
    q.push(batch(1, 1, 2, 3));
    q.push(batch(2, 4));
    q.push(batch(3, 5, 6));
    while (q.busy()) await flush();
    expect(order).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('queue: skip ends the current animation only', async () => {
    const m = manual();
    const q = createEventQueue(m.play);
    q.push(batch(1, 1, 2, 3));
    await flush();
    expect(m.started).toEqual([1]);
    q.skipCurrent();
    await flush();
    expect(m.started).toEqual([1, -1, 2]); // 1 was told it was skipped, then 2 began
    expect(q.busy()).toBe(true);
    m.finish[1]!();
    await flush();
    expect(m.started).toEqual([1, -1, 2, 3]);
    m.finish[2]!();
    await flush();
    expect(q.busy()).toBe(false);
  });

  it('R-6.4.3: taps while the queue is busy are dropped', async () => {
    const m = manual();
    const q = createEventQueue(m.play);
    const acted: string[] = [];
    const act = (what: string) => acted.push(what);
    expect(q.tap(() => act('before'))).toBe(true);
    q.push(batch(1, 1));
    await flush();
    expect(q.tap(() => act('during'))).toBe(false);
    m.finish[0]!();
    await flush();
    expect(q.tap(() => act('after'))).toBe(true);
    expect(acted).toEqual(['before', 'after']);
  });

  it('queue: onIdle fires once per drain', async () => {
    const q = createEventQueue(async () => flush());
    let idles = 0;
    q.onIdle(() => idles++);
    q.push(batch(1, 1, 2));
    q.push(batch(2, 3));
    while (q.busy()) await flush();
    await flush();
    expect(idles).toBe(1);
    q.push(batch(3, 4));
    while (q.busy()) await flush();
    await flush();
    expect(idles).toBe(2);
    // An empty batch (e.g. a bot's pass, filtered away for this seat) still drains, so the bots go on.
    q.push(batch(4));
    await flush();
    expect(idles).toBe(3);
    expect(q.busy()).toBe(false);
  });

  it('queue: a failing animation never stalls the queue', async () => {
    const order: number[] = [];
    const q = createEventQueue(async (e) => {
      const n = (e as { number: number }).number;
      order.push(n);
      if (n === 1) throw new Error('boom');
    });
    q.push(batch(1, 1, 2));
    while (q.busy()) await flush();
    expect(order).toEqual([1, 2]);
  });

  it('queue: a batch’s own step (the board catching up) plays before its events, and blocks input', async () => {
    const order: string[] = [];
    let release!: () => void;
    const q = createEventQueue(
      async (e) => {
        order.push(`event ${(e as { number: number }).number}`);
      },
      {
        onBatch: (b) => {
          order.push(`batch ${b.seq}`);
          return b.seq === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve();
        },
      },
    );
    q.push(batch(1, 1));
    q.push(batch(2));
    await flush();
    expect(order).toEqual(['batch 1']);
    expect(q.busy()).toBe(true); // the move is still flying
    release();
    while (q.busy()) await flush();
    expect(order).toEqual(['batch 1', 'event 1', 'batch 2']);
  });
});

describe('09 board updates in play order (Blake, 2026-12-07: a play missing from Recent plays)', () => {
  it('queue: a skipped batch that is still finishing never lands after the next batch', async () => {
    // A tap skips a 7's walk; the queue starts the next batch at once while the skipped one still has steps to run.
    // Each batch sets the shown board and the Recent plays cut-off when it ends: the older one must not land last.
    const landed: number[] = [];
    const run = inOrder(async (b: { seq: number }, skipped: Promise<void>) => {
      if (b.seq === 1) {
        await skipped;
        for (let i = 0; i < 5; i++) await Promise.resolve(); // the walk unwinding after the skip
      }
      landed.push(b.seq);
    });
    const q = createEventQueue(async () => {}, { onBatch: run });
    q.push(batch(1));
    q.push(batch(2));
    await flush();
    q.skipCurrent();
    while (q.busy()) await flush();
    await flush();
    expect(landed).toEqual([1, 2]);
  });
});
