import { describe, expect, it } from 'vitest';
import { createSeededRng, shuffle } from '../src/engine/rng';

describe('rng', () => {
  it('rng: same seed gives same sequence', () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
    for (const x of seqA) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    const c = createSeededRng(43);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(seqA);
  });

  it('rng: shuffle keeps every item and does not mutate its input', () => {
    const items = Array.from({ length: 54 }, (_, i) => i);
    const copy = [...items];
    const out = shuffle(items, createSeededRng(7));
    expect(items).toEqual(copy);
    expect(out).not.toEqual(items);
    expect([...out].sort((x, y) => x - y)).toEqual(items);
  });
});
