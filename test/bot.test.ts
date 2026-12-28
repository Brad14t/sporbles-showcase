import { describe, expect, it } from 'vitest';
import { resolveBoard } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { createSeededRng } from '../src/engine/rng';
import { botStep, isProgress, progressScore } from './helpers/bot';
import { scenario } from './helpers/scenario';

describe('simulation bot', () => {
  it('bot: progressScore rises for a start, a forward move and a home entry, and falls for a kill-free back 4', () => {
    const s = scenario({ n: 4, marbles: { 0: [10, 67] }, hands: { 0: ['A', '5', '4'] } });
    const moves = listLegalMoves(s, 0);
    const score = (m: (typeof moves)[number]) => progressScore(resolveBoard(s, m).state, [0]) - progressScore(s, [0]);
    const start = moves.find((m) => m.type === 'start')!;
    const fwd = moves.find((m) => m.type === 'forward' && m.marbleId === 'm0-0' && m.steps === 5)!;
    const home = moves.find((m) => m.type === 'forward' && m.marbleId === 'm0-1' && m.goHome === true)!; // 67 → 70 → H2
    const back = moves.find((m) => m.type === 'back4' && m.marbleId === 'm0-0')!;
    expect(score(start)).toBeGreaterThan(0);
    expect(score(fwd)).toBe(5);
    expect(score(home)).toBeGreaterThan(0);
    expect(score(back)).toBe(-4);
    expect(isProgress(s, 0, back)).toBe(false);
  });

  it('bot: with a fixed seed, progress moves are picked at 0.7 + 0.3 × their share when both kinds exist', () => {
    // One progress move (forward 5) and one that isn't (back 4): expected rate 0.7 + 0.3 × 1/2 = 0.85.
    const s = scenario({ n: 4, marbles: { 0: [10] }, hands: { 0: ['5', '4'] } });
    const rng = createSeededRng(17);
    let progress = 0;
    for (let i = 0; i < 1000; i++) {
      const a = botStep(s, 0, rng);
      if (a.kind === 'move' && a.move.type === 'forward') progress++;
    }
    expect(progress / 1000).toBeGreaterThan(0.81);
    expect(progress / 1000).toBeLessThan(0.89);
  });
});
