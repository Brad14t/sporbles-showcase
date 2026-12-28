// Medium CPU guard (bot-levels spec §4, plan Task 3.5). Counts positions scored, never milliseconds, so the result is
// the same on any device. Stored positions only, no games.
import { describe, expect, it, vi } from 'vitest';

const scored = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/bots/score', async (orig) => {
  const real = await orig<typeof import('../src/bots/score')>();
  return { ...real, scoreBoard: (...a: Parameters<typeof real.scoreBoard>) => (scored.n++, real.scoreBoard(...a)) };
});

import { mediumDecide, mediumNodeCap, SPLIT_CAP } from '../src/bots/medium';
import { createSeededRng, listLegalMoves, viewFor } from '../src/engine/index';
import { botPositions } from './helpers/botPositions';
import { scenario } from './helpers/scenario';

/** Positions scored by one Medium decision for the position's bot seat. */
function nodesFor(p: ReturnType<typeof botPositions>[number], seed = 1) {
  const view = viewFor(p.state, p.seat);
  scored.n = 0;
  const action = mediumDecide(view, p.seat, listLegalMoves(view, p.seat), createSeededRng(seed));
  return { nodes: scored.n, action };
}
const sevensIn = (p: ReturnType<typeof botPositions>[number]) => p.state.hands[p.seat]!.filter((c) => c.rank === '7').length;

describe('Medium node-count guard (bot-levels §4, plan Task 3.5)', () => {
  const play = botPositions().filter((p) => p.state.phase === 'play');

  it('bot-levels §4: the cap is ~200 positions plus SPLIT_CAP (200) per 7 in hand', () => {
    expect(SPLIT_CAP).toBe(200);
    expect(mediumNodeCap(0)).toBe(200);
    expect(mediumNodeCap(1)).toBe(400);
    expect(mediumNodeCap(2)).toBe(600);
  });

  it('bot-levels §4: every stored play position scores no more than the cap', () => {
    for (const p of play) expect(nodesFor(p).nodes, p.id).toBeLessThanOrEqual(mediumNodeCap(sevensIn(p)));
  });

  it('bot-levels §4: the worst positions (most legal moves) stay within the cap and are really scored', () => {
    const worst = play.filter((p) => p.worst);
    expect(worst.length).toBeGreaterThan(0);
    for (const p of worst) {
      const { nodes } = nodesFor(p);
      expect(nodes, p.id).toBeGreaterThan(0);
      expect(nodes, p.id).toBeLessThanOrEqual(mediumNodeCap(sevensIn(p)));
    }
  });

  it('bot-levels §4: an 8-seat crowded board with hand J J Joker Joker Q stays within mediumNodeCap(0) (later.md R3, device-test T3)', () => {
    // n = 8 FFA (track 144): four marbles per seat on the track. Two cards of a rank give the same boards (bot-levels §4).
    const marbles = Object.fromEntries(Array.from({ length: 8 }, (_, k) => [k, [1, 5, 9, 13].map((d) => k * 18 + d)]));
    const s = scenario({ n: 8, marbles, hands: { 0: ['J', 'J', 'JOKER', 'JOKER', 'Q'] } });
    const view = viewFor(s, 0);
    scored.n = 0;
    const action = mediumDecide(view, 0, listLegalMoves(view, 0), createSeededRng(1));
    expect(action?.kind).toBe('move');
    expect(scored.n).toBeLessThanOrEqual(mediumNodeCap(0));
  });

  it('bot-levels §4: a 7 with more than SPLIT_CAP splits is cut at SPLIT_CAP per 7, not scored in full', () => {
    const capped = play.filter((p) => {
      const view = viewFor(p.state, p.seat);
      const per = new Map<string, number>();
      for (const m of listLegalMoves(view, p.seat)) if (m.type === 'split7') per.set(m.cardId, (per.get(m.cardId) ?? 0) + 1);
      return [...per.values()].some((n) => n > SPLIT_CAP);
    });
    expect(capped.length).toBeGreaterThan(0);
    for (const p of capped) {
      const total = listLegalMoves(viewFor(p.state, p.seat), p.seat).length;
      expect(nodesFor(p).nodes, p.id).toBeLessThan(total);
    }
  });

  it('bot-levels §4 / determinism: with the cap hit, the same seed and position still give the same action', () => {
    for (const p of play.filter((q) => q.worst)) {
      expect(nodesFor(p, 7).action, p.id).toEqual(nodesFor(p, 7).action);
    }
  });

  it('bot-levels §4: no node is scored in the pass phase or when there is nothing to move (burn)', () => {
    for (const p of botPositions().filter((q) => q.state.phase === 'pass' || q.tags.includes('no-move'))) {
      expect(nodesFor(p).nodes, p.id).toBe(0);
    }
  });
});
