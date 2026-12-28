// Test-only rng that returns a fixed script, so a test can force hits, misses and draw counts.
import type { Rng } from '../../src/engine/rng';

/** Returns `values` in order; throws once they run out, so an unexpected draw fails the test. */
export function scriptedRng(values: number[]): Rng & { calls: number } {
  const queue = [...values];
  const rng = {
    calls: 0,
    next(): number {
      if (queue.length === 0) throw new Error('scriptedRng: no values left');
      rng.calls++;
      return queue.shift()!;
    },
  };
  return rng;
}
