// Impossible CPU guard (bot-levels spec §4, plan Task 5.3). Counts positions, never milliseconds, so the result is the
// same on any device. Stored positions only, no games.
import { describe, expect, it, vi } from 'vitest';

/** Positions the engine makes for one decision: every board after a move (boardAfter) and every simulated card or burn. */
const made = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/engine/index', async (orig) => {
  const real = await orig<typeof import('../src/engine/index')>();
  const count =
    <A extends unknown[], R>(fn: (...a: A) => R) =>
    (...a: A): R => (made.n++, fn(...a));
  return { ...real, applyMove: count(real.applyMove), boardAfter: count(real.boardAfter), discard: count(real.discard) };
});

import { IMPOSSIBLE_NODE_CAP, IMPOSSIBLE_TOP, impossibleDecide, impossibleSearch } from '../src/bots/impossible';
import { createSeededRng, listLegalMoves } from '../src/engine/index';
import { botPositions } from './helpers/botPositions';

type Position = ReturnType<typeof botPositions>[number];
const legal = (p: Position) => (p.state.phase === 'play' ? listLegalMoves(p.state, p.seat) : []);
function madeFor(p: Position, seed = 1) {
  const moves = legal(p);
  made.n = 0;
  const action = impossibleDecide(p.state, p.seat, moves, createSeededRng(seed));
  return { made: made.n, action };
}

describe('Impossible node-count guard (bot-levels §4, plan Task 5.3)', () => {
  const all = botPositions();
  const worst = all.filter((p) => p.worst);
  const worstPlay = worst.filter((p) => p.state.phase === 'play');

  it('bot-levels §4: one cap on positions counted per Impossible decision (Blake, 2026-12-10: sized for 200 ms)', () => {
    expect(IMPOSSIBLE_NODE_CAP).toBe(2_000);
    expect(IMPOSSIBLE_TOP).toBe(12);
  });

  it('bot-levels §4: on the worst stored positions the search counts no more than the cap, and makes no more positions than it counts', () => {
    expect(worstPlay.length).toBeGreaterThan(0);
    for (const p of worstPlay) {
      const moves = legal(p);
      made.n = 0;
      const r = impossibleSearch(p.state, p.seat, moves);
      expect(r.nodes, p.id).toBeGreaterThan(0);
      expect(r.nodes, p.id).toBeLessThanOrEqual(IMPOSSIBLE_NODE_CAP);
      expect(made.n, p.id).toBeLessThanOrEqual(r.nodes); // R5 finding 3: every position made is counted
    }
  }, 120_000);

  it('bot-levels §4: every stored position, play and pass, makes no more positions than the cap', () => {
    for (const p of all) expect(madeFor(p).made, p.id).toBeLessThanOrEqual(IMPOSSIBLE_NODE_CAP);
  }, 240_000);

  it('bot-levels §2.3 / §4: deeper plies search only Medium\'s top 12 root moves, so most crowded boards get past one ply', () => {
    let deeper = 0;
    for (const p of worstPlay) {
      const r = impossibleSearch(p.state, p.seat, legal(p));
      if (r.depth >= 2) {
        deeper++;
        expect(r.options.length, p.id).toBeLessThanOrEqual(IMPOSSIBLE_TOP);
      }
    }
    expect(deeper).toBeGreaterThanOrEqual(Math.ceil((2 * worstPlay.length) / 3)); // at the cap, 7 of the 10 (5.3)
  }, 120_000);

  it('bot-levels §4 / determinism: with the cap hit, the same seed and position still give the same action', () => {
    for (const p of worst) expect(madeFor(p, 7).action, p.id).toEqual(madeFor(p, 7).action);
  }, 120_000);
});
