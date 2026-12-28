import { describe, expect, it } from 'vitest';
import { isBlocker, marbleAt, marbleById } from '../src/engine/query';
import { walk } from '../src/engine/walk';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { createSeededRng } from '../src/engine/rng';
import type { Move, State } from '../src/engine/types';
import { boardEvents } from './helpers/events';
import { scenario } from './helpers/scenario';

// Seat s: starter 18s, home entry 18s−2. With n=4 the track is 0..71.

/** The track locations a walk steps through (addendum A2: `path` excludes the start, includes the end). */
const track = (...indices: number[]) => indices.map((index) => ({ kind: 'track' as const, index }));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('forward movement (track)', () => {
  it('R-7.2: a move of N ends exactly N spaces away', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] } });
    for (const steps of [1, 2, 5, 13]) {
      const w = walk(s, 'm0-0', steps, 'fwd', 'normal');
      expect(w).toEqual({ ok: true, end: { kind: 'track', index: 3 + steps }, path: track(...range(4, 3 + steps)), passed: [], landedOn: null });
    }
  });

  it('C-040: passing a non-Blocker marble is allowed', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 5], 1: [6] } });
    const w = walk(s, 'm0-0', 5, 'fwd', 'normal'); // passes own m0-1 at 5 and m1-0 at 6
    expect(w).toEqual({ ok: true, end: { kind: 'track', index: 8 }, path: track(4, 5, 6, 7, 8), passed: ['m0-1', 'm1-0'], landedOn: null });
  });

  it('C-043: passing or landing on any Blocker, own included, is illegal', () => {
    // Seat 1 Blocker on its starter (18). Seat 0 Blocker on its starter (0).
    const s = scenario({ n: 4, marbles: { 0: [15, 0, 70, 22], 1: [18, 21] } });
    const blocked = { ok: false, reason: expect.stringMatching(/Blocker/) };
    expect(walk(s, 'm0-0', 5, 'fwd', 'normal')).toMatchObject(blocked); // passes 18
    expect(walk(s, 'm0-0', 3, 'fwd', 'normal')).toMatchObject(blocked); // lands on 18
    expect(walk(s, 'm1-1', 4, 'back', 'normal')).toMatchObject(blocked); // passes own Blocker at 18
    expect(walk(s, 'm1-1', 3, 'back', 'normal')).toMatchObject(blocked); // lands back on own Blocker at 18
    expect(walk(s, 'm0-3', 4, 'back', 'normal')).toMatchObject(blocked); // passes another player's Blocker backward
    expect(walk(s, 'm0-3', 4, 'back', 'seven')).toMatchObject(blocked); // a 7 is stopped too (R-10.7.5)
    expect(walk(s, 'm0-2', 3, 'fwd', 'normal')).toMatchObject(blocked); // own Blocker at 0
    expect(walk(s, 'm0-0', 2, 'fwd', 'normal').ok).toBe(true); // stops short
  });

  it('C-042: landing on own marble is illegal', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 8] } });
    const own = { ok: false, reason: expect.stringMatching(/own marble/) };
    expect(walk(s, 'm0-0', 5, 'fwd', 'normal')).toMatchObject(own);
    expect(walk(s, 'm0-1', 5, 'back', 'normal')).toMatchObject(own);
  });

  it('C-041: landing on an opponent reports landedOn', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [8] } });
    expect(walk(s, 'm0-0', 5, 'fwd', 'normal')).toEqual({
      ok: true,
      end: { kind: 'track', index: 8 },
      path: track(4, 5, 6, 7, 8),
      passed: [],
      landedOn: 'm1-0',
    });
  });

  it('R-8.6: a marble on another player\'s starter is not a Blocker', () => {
    const s = scenario({ n: 4, marbles: { 0: [15], 2: [18] } });
    expect(isBlocker(s, marbleById(s, 'm2-0'))).toBe(false);
    expect(walk(s, 'm0-0', 3, 'fwd', 'normal')).toMatchObject({ ok: true, landedOn: 'm2-0' });
    expect(walk(s, 'm0-0', 5, 'fwd', 'normal')).toMatchObject({ ok: true, passed: ['m2-0'] });
  });

  it('C-048: passing another player\'s home entry stays on the track', () => {
    const s = scenario({ n: 4, marbles: { 0: [10] } }); // seat 1 home entry is 16
    expect(walk(s, 'm0-0', 8, 'fwd', 'normal')).toMatchObject({ ok: true, end: { kind: 'track', index: 18 } });
  });

  it('C-049: landing exactly on own home entry stays on the track', () => {
    const s = scenario({ n: 4, marbles: { 1: [10] } }); // seat 1 home entry is 16
    expect(walk(s, 'm1-0', 6, 'fwd', 'normal')).toMatchObject({ ok: true, end: { kind: 'track', index: 16 } });
  });

  it('C-050: arriving around the track onto own empty starter makes it a Blocker', () => {
    // Position decides (R-8.2, R-7.9): a marble reaching its starter from behind is a Blocker.
    const s = scenario({ n: 4, marbles: { 1: [10] } });
    const w = walk(s, 'm1-0', 8, 'fwd', 'normal'); // 10 → 18, passing its own home entry at 16
    expect(w).toMatchObject({ ok: true, end: { kind: 'track', index: 18 } });
    if (!w.ok) return;
    const moved = { ...marbleById(s, 'm1-0'), loc: w.end };
    expect(isBlocker(s, moved)).toBe(true);
  });

  it('R-2.2: forward and backward moves wrap across index 0 for n=3..8', () => {
    for (const n of [3, 4, 5, 6, 7, 8]) {
      const L = 18 * n;
      // Seat 1 marbles at L−2 and 1; a seat 2 marble at L−1 and one at 2.
      const s = scenario({ n, marbles: { 1: [L - 2, 1], 2: [L - 1, 2] } });
      expect(walk(s, 'm1-0', 5, 'fwd', 'normal'), `n=${n}`).toEqual({
        ok: true,
        end: { kind: 'track', index: 3 },
        path: track(L - 1, 0, 1, 2, 3),
        passed: ['m2-0', 'm1-1', 'm2-1'],
        landedOn: null,
      });
      expect(walk(s, 'm1-0', 4, 'fwd', 'normal'), `n=${n}`).toMatchObject({ ok: true, landedOn: 'm2-1' });
      expect(walk(s, 'm1-1', 4, 'back', 'normal'), `n=${n}`).toEqual({
        ok: true,
        end: { kind: 'track', index: L - 3 },
        path: track(0, L - 1, L - 2, L - 3),
        passed: ['m2-0', 'm1-0'],
        landedOn: null,
      });
      expect(marbleAt(s, L - 2)?.id).toBe('m1-0');
    }
  });

  it('R-2.2 / C-043: Seat 1\'s Blocker on index 0 stops moves crossing 0 for n=3..8', () => {
    for (const n of [3, 4, 5, 6, 7, 8]) {
      const L = 18 * n;
      const s = scenario({ n, marbles: { 0: [0], 1: [L - 2, 2] } });
      expect(walk(s, 'm1-0', 3, 'fwd', 'normal'), `n=${n}`).toMatchObject({ ok: false, reason: expect.stringMatching(/Blocker/) });
      expect(walk(s, 'm1-1', 3, 'back', 'normal'), `n=${n}`).toMatchObject({ ok: false, reason: expect.stringMatching(/Blocker/) });
    }
  });

  it('R-2.2 / R-10.7.4: a seven walk crossing 0 is walled by a same-owner marble for n=3..8', () => {
    for (const n of [3, 4, 5, 6, 7, 8]) {
      const L = 18 * n;
      const s = scenario({ n, marbles: { 1: [L - 1, 1], 2: [0] } });
      expect(walk(s, 'm1-0', 3, 'fwd', 'seven'), `n=${n}`).toMatchObject({ ok: false, reason: expect.stringMatching(/wall/) });
      expect(walk(s, 'm1-0', 1, 'fwd', 'seven'), `n=${n}`).toMatchObject({ ok: true, landedOn: 'm2-0' });
    }
  });

  it('C-053 / C-054: a normal-card landing is judged by the moved marble\'s owner', () => {
    // 2v2: seats 0 and 2 are teammates. Moving seat 2's marble m2-0 (at 3).
    const s = scenario({ n: 4, marbles: { 0: [10], 2: [3, 8] } });
    expect(walk(s, 'm2-0', 7, 'fwd', 'normal')).toMatchObject({ ok: true, landedOn: 'm0-0' }); // C-053: kill
    expect(walk(s, 'm2-0', 5, 'fwd', 'normal')).toMatchObject({ ok: false, reason: expect.stringMatching(/own marble/) }); // C-054
    const back = scenario({ n: 4, marbles: { 0: [3], 2: [7, 4] } }); // the 4 too
    expect(walk(back, 'm2-0', 4, 'back', 'normal')).toMatchObject({ ok: true, landedOn: 'm0-0' });
    expect(walk(back, 'm2-0', 3, 'back', 'normal')).toMatchObject({ ok: false, reason: expect.stringMatching(/own marble/) });
  });

  it('R-10.7.4: in seven mode a same-owner marble is a wall; others are passed', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 6], 1: [5] } });
    expect(walk(s, 'm0-0', 4, 'fwd', 'seven')).toMatchObject({ ok: false, reason: expect.stringMatching(/wall/) });
    expect(walk(s, 'm0-0', 2, 'fwd', 'seven')).toMatchObject({ ok: true, landedOn: 'm1-0' });
    expect(walk(s, 'm0-0', 4, 'fwd', 'normal')).toMatchObject({ ok: true, passed: ['m1-0', 'm0-1'] });
  });

  it('R-7.1: only a marble on the track can walk', () => {
    const s = scenario({ n: 4, marbles: { 0: ['base', 'H1'] } });
    expect(walk(s, 'm0-0', 3, 'fwd', 'normal').ok).toBe(false);
    expect(walk(s, 'm0-1', 1, 'back', 'normal').ok).toBe(false);
  });
});

describe('forward cards', () => {
  const rng = createSeededRng(1);
  const fwd = (s: State, seat: number) =>
    listLegalMoves(s, seat).filter((m): m is Extract<Move, { type: 'forward' }> => m.type === 'forward');

  it('C-041: landing on an opponent or teammate kills it', () => {
    // 2v2: seat 2 is seat 0's teammate, seat 1 an opponent.
    for (const victim of [1, 2]) {
      const s = scenario({ n: 4, marbles: { 0: [3], [victim]: [8] }, hands: { 0: ['5'] } });
      const move = fwd(s, 0)[0]!;
      expect(move).toMatchObject({ marbleId: 'm0-0', steps: 5 });
      const r = applyMove(s, 0, move, rng);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'track', index: 8 });
      expect(marbleById(r.state, `m${victim}-0`).loc).toEqual({ kind: 'base' }); // R-7.7
      expect(boardEvents(r.events)).toEqual([{ type: 'kill', marbleId: `m${victim}-0` }]);
    }
  });

  it('C-021: with own marble on spot, A/K are still offered as 1/13', () => {
    for (const [rank, steps] of [['A', 1], ['K', 13]] as const) {
      const s = scenario({ n: 3, marbles: { 0: [0] }, hands: { 0: [rank] } });
      expect(listLegalMoves(s, 0).map((m) => m.type), rank).toEqual(['forward']);
      expect(fwd(s, 0)[0]).toMatchObject({ marbleId: 'm0-0', steps });
    }
  });

  it('C-051: if the only legal move kills a teammate, it is the only move offered', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 2: [9] }, hands: { 0: ['6'] } });
    expect(listLegalMoves(s, 0)).toEqual([{ type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 6 }]);
  });

  it('R-6.4.2: harmful moves are never filtered out', () => {
    // Two marbles; one option kills the teammate, the other doesn't. Both are offered.
    const s = scenario({ n: 4, marbles: { 0: [3, 30], 2: [9] }, hands: { 0: ['6'] } });
    expect(fwd(s, 0).map((m) => m.marbleId).sort()).toEqual(['m0-0', 'm0-1']);
  });
});

describe('moving a teammate\'s marble with a normal card', () => {
  const rng = createSeededRng(1);
  it('C-053: a normal card (and a 4) moving a teammate\'s marble onto your marble kills it', () => {
    for (const [rank, from] of [['5', 5], ['4', 14]] as const) {
      const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [10], 2: [from] }, hands: { 0: [rank] } });
      const move = listLegalMoves(s, 0).find((m) => 'marbleId' in m && m.marbleId === 'm2-0')!;
      expect(move, rank).toBeDefined();
      const r = applyMove(s, 0, move, rng);
      if (!r.ok) throw new Error(r.reason);
      expect(marbleById(r.state, 'm0-0').loc, rank).toEqual({ kind: 'base' });
    }
  });

  it('C-054: a normal card (and a 4) moving a teammate\'s marble onto another of that teammate\'s marbles is illegal', () => {
    for (const [rank, from] of [['5', 5], ['4', 14]] as const) {
      const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [50], 2: [from, 10] }, hands: { 0: [rank] } });
      expect(listLegalMoves(s, 0).some((m) => 'marbleId' in m && m.marbleId === 'm2-0'), rank).toBe(false);
    }
  });
});
