// Task 5.3: the dev 7-picker bench replays to the recorded worst-case 7 (addendum Q7).
import { describe, expect, it } from 'vitest';
import { medianSeven, reachCase } from '../src/ui/dev/sevenBench';
import { WORST_SEVEN } from '../src/ui/dev/worstSeven';

describe('7 picker bench (addendum Q7)', () => {
  it('R-10.7.1: the recorded worst case replays to a 7 with exactly its number of splits', async () => {
    const s = await reachCase(WORST_SEVEN);
    const t = medianSeven(s, WORST_SEVEN.seat, () => performance.now(), 1);
    expect(t.splits).toBe(WORST_SEVEN.splits);
  }, 60_000);
});
