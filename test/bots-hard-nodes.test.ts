// Hard CPU guard (bot-levels spec §4, plan Task 4.4). Counts every position scored, follow-ups included (not only the
// 12 kept), never milliseconds, so the result is the same on any device. Stored positions only, no games.
import { describe, expect, it, vi } from 'vitest';

const scored = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/bots/score', async (orig) => {
  const real = await orig<typeof import('../src/bots/score')>();
  return { ...real, scoreBoard: (...a: Parameters<typeof real.scoreBoard>) => (scored.n++, real.scoreBoard(...a)) };
});

const threat = vi.hoisted(() => ({ boards: [] as string[] }));
vi.mock('../src/bots/threat', async (orig) => {
  const real = await orig<typeof import('../src/bots/threat')>();
  return {
    ...real,
    killChances: (...a: Parameters<typeof real.killChances>) => (threat.boards.push(JSON.stringify(a[2].marbles)), real.killChances(...a)),
  };
});

import { HARD_NODE_CAP, hardDecide, hardPlan } from '../src/bots/hard';
import { createSeededRng, listLegalMoves, viewFor } from '../src/engine/index';
import { botPositions } from './helpers/botPositions';
import { scenario } from './helpers/scenario';

type Position = ReturnType<typeof botPositions>[number];

/** Positions scored by one Hard decision for the position's bot seat (every scoreBoard call, kept or not). */
function nodesFor(p: Position, seed = 1) {
  const view = viewFor(p.state, p.seat);
  scored.n = 0;
  const action = hardDecide(view, p.seat, listLegalMoves(view, p.seat), createSeededRng(seed));
  return { nodes: scored.n, action };
}

describe('Hard node-count guard (bot-levels §4, plan Task 4.4)', () => {
  const all = botPositions();
  const worst = all.filter((p) => p.worst);

  it('bot-levels §4: one total cap on positions scored per Hard decision, follow-ups included', () => {
    expect(HARD_NODE_CAP).toBe(1_000);
  });

  it('bot-levels §4: the worst stored positions score no more than the cap, and are really scored', () => {
    expect(worst.length).toBeGreaterThan(0);
    for (const p of worst) {
      const { nodes } = nodesFor(p);
      expect(nodes, p.id).toBeGreaterThan(0);
      expect(nodes, p.id).toBeLessThanOrEqual(HARD_NODE_CAP);
    }
  }, 60_000);

  it('bot-levels §4: every stored position, play and pass, scores no more than the cap', () => {
    for (const p of all) expect(nodesFor(p).nodes, p.id).toBeLessThanOrEqual(HARD_NODE_CAP);
  }, 120_000);

  it('bot-levels §2.2 / §4: with the cap hit, no kept candidate is starved of the follow-ups its non-7 cards give', () => {
    for (const p of worst.filter((q) => q.state.phase === 'play')) {
      const view = viewFor(p.state, p.seat);
      const own = view.hands[p.seat];
      if (!Array.isArray(own)) continue;
      for (const c of hardPlan(view, p.seat, listLegalMoves(view, p.seat))) {
        if (!Number.isFinite(c.score)) continue;
        const plain = own.filter((x) => x.id !== c.m.cardId && x.rank !== '7');
        const next = { ...view, ...c.after, hands: view.hands.map((h, i) => (i === p.seat ? plain : h)) };
        if (plain.length > 0 && listLegalMoves(next, p.seat).length > 0) expect(c.follow.length, `${p.id} ${c.m.cardId}`).toBeGreaterThan(0);
      }
    }
  }, 60_000);

  it('bot-levels §2.2 / §4: the follow-up budget is shared, so the 12th candidate gets follow-ups too (R4 finding 1)', () => {
    // n = 8 FFA (track 144): four marbles per seat on the track, hand J J 2 3 5 (240+ moves, many Jack switches).
    const marbles = Object.fromEntries(Array.from({ length: 8 }, (_, k) => [k, [1, 5, 9, 13].map((d) => k * 18 + d)]));
    const s = scenario({ n: 8, marbles, hands: { 0: ['J', 'J', '2', '3', '5'] } });
    const view = viewFor(s, 0);
    const plan = hardPlan(view, 0, listLegalMoves(view, 0));
    expect(plan).toHaveLength(12);
    for (const c of plan) expect(c.follow.length, c.m.cardId).toBeGreaterThan(0);
  });

  it('bot-levels §4: an 8-seat multi-deck hand of five 7s, many marbles out, stays within the cap (later.md R4, device-test T2)', () => {
    // n = 8 FFA (track 144): four marbles per seat on the track, so each 7 has ~250 splits (1,295 moves; it scored 1,012).
    const marbles = Object.fromEntries(Array.from({ length: 8 }, (_, k) => [k, [1, 5, 9, 13].map((d) => k * 18 + d)]));
    const s = scenario({ n: 8, marbles, hands: { 0: ['7', '7', '7', '7', '7'] } });
    const view = viewFor(s, 0);
    scored.n = 0;
    const action = hardDecide(view, 0, listLegalMoves(view, 0), createSeededRng(1));
    expect(action?.kind).toBe('move');
    expect(scored.n).toBeLessThanOrEqual(HARD_NODE_CAP);
  });

  it('bot-levels §4: a pass with two 7s and many marbles out stays within the cap', () => {
    // 2v2, n = 4: own and partner marbles spread on the track, so every 7 has hundreds of splits.
    const s = scenario({
      n: 4, mode: '2v2', phase: 'pass',
      marbles: { 0: [2, 9, 15, 30], 1: [20, 40], 2: [5, 12, 25, 44], 3: [60] },
      hands: { 0: ['7', '7', '4', 'J', '9'], 1: ['2', '3'], 2: ['6', '8'], 3: ['9', '10'] },
    });
    scored.n = 0;
    const action = hardDecide(viewFor(s, 0), 0, [], createSeededRng(1));
    expect(action?.kind).toBe('pass');
    expect(scored.n).toBeLessThanOrEqual(HARD_NODE_CAP);
  });

  it('bot-levels §4: a Hard pass works out the threat model once per board (R4 finding 2: 3v3 pass was ~120 ms)', () => {
    // 3v3, n = 6: four marbles per seat on the track, hand 7 J 4 9 5. Each card's keep-probe reaches mostly the same boards.
    const marbles = Object.fromEntries(Array.from({ length: 6 }, (_, k) => [k, [1, 5, 9, 13].map((d) => k * 18 + d)]));
    const s = scenario({ n: 6, mode: '3v3', phase: 'pass', marbles, hands: { 0: ['7', 'J', '4', '9', '5'] } });
    threat.boards = [];
    expect(hardDecide(viewFor(s, 0), 0, [], createSeededRng(1))?.kind).toBe('pass');
    expect(threat.boards.length).toBeGreaterThan(0);
    expect(threat.boards.length - new Set(threat.boards).size).toBe(0);
  });

  it('bot-levels §4 / determinism: with the cap hit, the same seed and position still give the same action', () => {
    for (const p of worst) expect(nodesFor(p, 7).action, p.id).toEqual(nodesFor(p, 7).action);
  }, 60_000);
});
