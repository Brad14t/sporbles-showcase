import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { createSeededRng } from '../src/engine/rng';
import { timeout, turnStatus } from '../src/engine/turn';
import type { Move, State } from '../src/engine/types';
import { scenario } from './helpers/scenario';

// 3v3 with TEAMMATE_CONTROL ON: seats 0, 2, 4 are a team; 12 controllable marbles on the track.
const crowded = (): State =>
  scenario({
    n: 6,
    mode: '3v3',
    settings: { teammateControl: true },
    marbles: { 0: [3, 20, 40, 60], 2: [8, 26, 46, 66], 4: [80, 86, 92, 98], 1: [5], 3: [50], 5: [100] },
    hands: { 0: ['7', '7', '2'] },
  });

describe('final review fixes', () => {
  it('C-163 / §0 TURN_TIMER: timeout is refused when TURN_TIMER is OFF, without drawing randomness', () => {
    const s = scenario({ n: 4, marbles: { 0: [10] }, hands: { 0: ['2'], 1: ['3'] } }); // timer OFF by default
    const used = createSeededRng(5);
    expect(timeout(s, 0, used).ok).toBe(false);
    expect(used.next()).toBe(createSeededRng(5).next());
    const pass = scenario({ n: 4, phase: 'pass', hands: { 0: ['A'], 1: ['2'], 2: ['3'], 3: ['5'] } });
    expect(timeout(pass, 0, createSeededRng(5)).ok).toBe(false);
  });

  it('R-10.7.2: on a 40,000-split hand, turnStatus and applyMove do not rebuild the full move list', () => {
    const s = crowded();
    const moves = listLegalMoves(s, 0);
    expect(moves.length).toBeGreaterThan(30_000);
    const t0 = performance.now();
    expect(turnStatus(s, 0)).toBe('play');
    const statusMs = performance.now() - t0;
    const seven = moves.filter((m): m is Extract<Move, { type: 'split7' }> => m.type === 'split7').at(-1)!;
    const t1 = performance.now();
    const r = applyMove(s, 0, seven, createSeededRng(1));
    const applyMs = performance.now() - t1;
    expect(r.ok).toBe(true);
    expect(statusMs).toBeLessThan(150);
    expect(applyMs).toBeLessThan(300);
  });

  it('R-6.4.4: direct 7 validation accepts exactly the listed splits', () => {
    const s = crowded();
    const listed = listLegalMoves(s, 0).filter((m): m is Extract<Move, { type: 'split7' }> => m.type === 'split7');
    const listedKeys = new Set(listed.map((m) => JSON.stringify(m)));
    const rng = createSeededRng(3);
    for (let i = 0; i < 100; i++) {
      const m = listed[Math.floor(rng.next() * listed.length)]!;
      expect(applyMove(s, 0, m, createSeededRng(1)).ok).toBe(true);
      // Tampered copies of the same split are refused.
      const p0 = m.parts[0]!;
      const tampered: Move[] = [
        { ...m, parts: [{ ...p0, steps: p0.steps + 1 }, ...m.parts.slice(1)] },
        { ...m, parts: [{ ...p0, goHome: !p0.goHome }, ...m.parts.slice(1)] },
        { ...m, parts: [...m.parts, { marbleId: p0.marbleId, steps: 1 }] },
        { ...m, parts: [{ ...p0, extra: 1 } as typeof p0, ...m.parts.slice(1)] },
      ];
      for (const t of tampered) {
        const isListed = listedKeys.has(JSON.stringify(t));
        expect(applyMove(s, 0, t, createSeededRng(1)).ok, JSON.stringify(t)).toBe(isListed);
      }
    }
  }, 60_000);
});
