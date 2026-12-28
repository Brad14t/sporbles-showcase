import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { marbleById } from '../src/engine/query';
import { createSeededRng } from '../src/engine/rng';
import type { Move, State } from '../src/engine/types';
import { boardEvents } from './helpers/events';
import { scenario } from './helpers/scenario';

const rng = createSeededRng(1);
type Split = Extract<Move, { type: 'split7' }>;
const splits = (s: State, seat: number) => listLegalMoves(s, seat).filter((m): m is Split => m.type === 'split7');
const shape = (m: Split) => m.parts.map((p) => `${p.marbleId}:${p.steps}`).join(' ');
const find = (s: State, seat: number, want: string) => {
  const m = splits(s, seat).find((x) => shape(x) === want);
  expect(m, want).toBeDefined();
  return m!;
};
const play = (s: State, seat: number, m: Move) => {
  const r = applyMove(s, seat, m, rng);
  if (!r.ok) throw new Error(r.reason);
  return r;
};

describe('the Seven (R-10.7)', () => {
  it('R-10.7: a single marble may take all 7', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['7'] } });
    expect(splits(s, 0).map(shape)).toEqual(['m0-0:7']);
    const r = play(s, 0, find(s, 0, 'm0-0:7'));
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'track', index: 10 });
  });

  it('C-080: a 7 kills every opponent or teammate it passes or lands on', () => {
    // 2v2: seat 2 is a teammate, seats 1 and 3 opponents.
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5], 2: [7], 3: [10] }, hands: { 0: ['7'] } });
    const r = play(s, 0, find(s, 0, 'm0-0:7'));
    for (const id of ['m1-0', 'm2-0', 'm3-0']) expect(marbleById(r.state, id).loc).toEqual({ kind: 'base' });
    expect(boardEvents(r.events)).toEqual([
      { type: 'kill', marbleId: 'm1-0' },
      { type: 'kill', marbleId: 'm2-0' },
      { type: 'kill', marbleId: 'm3-0' },
    ]);
    expect(r.state.turn.last?.kills).toEqual(['m1-0', 'm2-0', 'm3-0']);
  });

  it('C-081: a 7 part cannot pass a same-owner marble (wall)', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 6] }, hands: { 0: ['7'] } });
    const all = splits(s, 0).map(shape);
    expect(all).not.toContain('m0-0:7'); // would pass m0-1 at 6
    expect(all).toContain('m0-0:2 m0-1:5'); // stops short of the wall
    expect(all.some((x) => /m0-0:[3-7]( |$)/.test(x) && !x.startsWith('m0-1'))).toBe(false);
  });

  it('C-082: a 7 part cannot pass a Blocker', () => {
    const s = scenario({ n: 4, marbles: { 0: [14], 1: [18] }, hands: { 0: ['7'] } });
    expect(splits(s, 0)).toEqual([]);
  });

  it('C-083: no way to use all 7 means no 7 move', () => {
    // Two own marbles, each walled in by Blockers: 2 + 2 spaces available, not 7.
    const s = scenario({ n: 4, marbles: { 0: [15, 33], 1: [18], 2: [36] }, hands: { 0: ['7'] } });
    expect(splits(s, 0)).toEqual([]);
  });

  it('C-084: part 1 kills, part 2 moves through the emptied space', () => {
    // Part 1: m0-0 (at 10) moves 3 to 13, killing the opponent it passes at 12.
    // Part 2: m0-1 (at 8) moves 4 through 10 (vacated) onto 12 (emptied by the kill).
    const s = scenario({ n: 4, marbles: { 0: [10, 8], 1: [12] }, hands: { 0: ['7'] } });
    expect(splits(s, 0).map(shape)).not.toContain('m0-1:4 m0-0:3'); // the other order walls on m0-0
    const r = play(s, 0, find(s, 0, 'm0-0:3 m0-1:4'));
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'base' });
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'track', index: 13 });
    expect(marbleById(r.state, 'm0-1').loc).toEqual({ kind: 'track', index: 12 });
    expect(r.state.turn.last?.kills).toEqual(['m1-0']);
  });

  it('C-085: no split uses 4 marbles', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 20, 40, 60] }, hands: { 0: ['7'] } });
    const all = splits(s, 0);
    expect(all.length).toBeGreaterThan(0);
    expect(Math.max(...all.map((m) => m.parts.length))).toBe(3);
    for (const m of all) {
      expect(m.parts.reduce((t, p) => t + p.steps, 0)).toBe(7);
      for (const p of m.parts) expect(p.steps).toBeGreaterThanOrEqual(1);
    }
  });

  it('C-092: no split has two parts on one marble', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 20, 40] }, hands: { 0: ['7'] } });
    for (const m of splits(s, 0)) {
      expect(new Set(m.parts.map((p) => p.marbleId)).size).toBe(m.parts.length);
    }
  });

  it('R-10.7.2: crowded 8-player board lists 7 splits in <300 ms with no duplicate moves', () => {
    const s = scenario({
      n: 8,
      marbles: { 0: [3, 25, 47, 69], 1: [5, 30], 2: [8, 50], 3: [11, 75], 4: [14, 90], 5: [27, 100], 6: [44, 120], 7: [60, 140] },
      hands: { 0: ['7', '7', '7'] },
    });
    const t0 = performance.now();
    const moves = listLegalMoves(s, 0);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(300);
    const keys = moves.map((m) => JSON.stringify(m));
    expect(new Set(keys).size).toBe(keys.length);
    expect(moves.length).toBeGreaterThan(100);
  });
});

describe('the Seven and home (Task 11)', () => {
  // n=4, seat 1: starter 18, home entry 16.
  const s1 = (marbles: (number | 'H1' | 'H2' | 'H3' | 'H4')[], extra: Record<number, number[]> = {}, homeLock = false) =>
    scenario({ n: 4, settings: { homeLock }, marbles: { 1: marbles, ...extra }, hands: { 1: ['7'] }, turn: 1 });
  const shapes = (s: State) =>
    listLegalMoves(s, 1)
      .filter((m): m is Split => m.type === 'split7')
      .map((m) => m.parts.map((p) => `${p.marbleId}:${p.steps}${p.goHome === undefined ? '' : p.goHome ? 'H' : 'T'}`).join(' '));

  it('C-086: 7 parts move home marbles without passing each other', () => {
    const all = shapes(s1(['H1', 'H3', 30]));
    expect(all).toContain('m1-0:1 m1-2:6'); // H1 → H2
    expect(all).toContain('m1-1:1 m1-2:6'); // H3 → H4
    // While H3 is occupied, H1 can't land on it or pass it.
    expect(all.some((x) => /^m1-0:[23]/.test(x))).toBe(false);
    // Parts happen in order (R-10.7.7): once H3 moves to H4, H1 may move into H3.
    expect(all).toContain('m1-1:1 m1-0:2 m1-2:4');
    expect(all).not.toContain('m1-0:2 m1-1:1 m1-2:4');
  });

  it('C-089: a 7 part overshooting home keeps going (OFF) or is illegal (ON)', () => {
    // From 11 the entry is 5 away, so 7 leaves 2: fits H2, and OFF also offers keep-going.
    expect(shapes(s1([11]))).toEqual(expect.arrayContaining(['m1-0:7H', 'm1-0:7T']));
    // From 4 the entry is out of reach: a plain track part.
    expect(shapes(s1([4]))).toEqual(['m1-0:7']);
    // From 14 the entry is 2 away, so 5 would be left: no H5. OFF keeps going; ON is illegal.
    expect(shapes(s1([14]))).toEqual(['m1-0:7']);
    expect(shapes(s1([14], {}, true))).toEqual([]);
  });

  it('R-10.7.3: a 7 part heading home kills marbles it passes on the track', () => {
    const s = s1([11], { 2: [13] });
    const move = listLegalMoves(s, 1).find(
      (m): m is Split => m.type === 'split7' && m.parts.length === 1 && m.parts[0]!.goHome === true,
    )!;
    const r = play(s, 1, move);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'home', slot: 2 });
    expect(marbleById(r.state, 'm2-0').loc).toEqual({ kind: 'base' });
    expect(r.events).toContainEqual({ type: 'enterHome', marbleId: 'm1-0' });
  });
});

describe('the Seven and teammates (Task 12)', () => {
  // n=4 2v2: seats 0 & 2 are teammates. Seat 0 home entry 70.
  const all = (s: State) =>
    listLegalMoves(s, 0)
      .filter((m): m is Split => m.type === 'split7')
      .map((m) => m.parts.map((p) => `${p.marbleId}:${p.steps}${p.goHome === undefined ? '' : p.goHome ? 'H' : 'T'}`).join(' '));

  it('C-088: after a part brings your last marble home (control OFF), the rest may move a teammate', () => {
    const s = scenario({ n: 4, marbles: { 0: ['H2', 'H3', 'H4', 68], 2: [10] }, hands: { 0: ['7'] } });
    const shapes = all(s);
    expect(shapes).toContain('m0-3:3H m2-0:4');
    expect(shapes.some((x) => x.startsWith('m2-0'))).toBe(false); // not before your last marble is home
  });

  it('C-090: a 7 on a teammate\'s marble kills your marble it passes', () => {
    const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [12], 2: [10] }, hands: { 0: ['7'] } });
    const move = listLegalMoves(s, 0).find((m): m is Split => m.type === 'split7' && shape(m) === 'm2-0:7')!;
    const r = play(s, 0, move);
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'base' });
    expect(r.state.turn.last?.kills).toEqual(['m0-0']);
  });

  it('C-091: a 7 on a teammate\'s marble is walled by that teammate\'s other marbles', () => {
    const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [50], 2: [10, 13] }, hands: { 0: ['7'] } });
    expect(all(s)).not.toContain('m2-0:7');
  });

  it('R-10.7.2: crowded teammate-control board lists 7 splits in <500 ms with no duplicates', () => {
    const s = scenario({
      n: 4,
      settings: { teammateControl: true },
      marbles: { 0: [3, 20, 44, 60], 2: [8, 26, 50, 66], 1: [5, 30], 3: [12, 57] },
      hands: { 0: ['7', '7', '7'] },
    });
    const t0 = performance.now();
    const moves = listLegalMoves(s, 0);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(500);
    const keys = moves.map((m) => JSON.stringify(m));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('the Seven: event order and the last marble (Checkpoint C)', () => {
  it('R-10.7.7: events follow the order of the parts', () => {
    // n=4, seat 1's entry is 16. Part 1: m1-0 from 14 by 3 → H1. Part 2: m1-1 from 30 by 4, killing seat 2's marble at 32.
    const s = scenario({ n: 4, marbles: { 1: [14, 30], 2: [32] }, hands: { 1: ['7'] }, turn: 1 });
    const move = listLegalMoves(s, 1).find(
      (m): m is Split => m.type === 'split7' && shape(m) === 'm1-0:3 m1-1:4' && m.parts[0]!.goHome === true,
    )!;
    const r = play(s, 1, move);
    expect(boardEvents(r.events)).toEqual([
      { type: 'enterHome', marbleId: 'm1-0' },
      { type: 'kill', marbleId: 'm2-0' },
    ]);
  });

  it('C-093: a split that finishes the last marble with count left over and no legal remainder is not offered', () => {
    // FFA, n=3, seat 0: H2–H4 full, last marble at 51 (entry 52). 2 steps → H1 leaves 5 with nothing to move.
    const s = scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', 51] }, hands: { 0: ['7'] } });
    const all = splits(s, 0);
    expect(all.some((m) => m.parts.some((p) => p.goHome))).toBe(false);
    expect(all.map(shape)).toEqual(['m0-3:7']); // the whole 7 keeps going around instead
  });

  it('R-10.7: listed 7 moves do not share part arrays between cards', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['7', '7'] } });
    const [a, b] = splits(s, 0);
    expect(a!.parts).not.toBe(b!.parts);
  });
});

describe('the Seven inside a home lane (C-094)', () => {
  it('C-094: a later 7 part may move a home marble into a space an earlier part vacated', () => {
    // n=4, seat 1 has marbles in H1 and H3 and one on the track at 30.
    const s = scenario({ n: 4, marbles: { 1: ['H1', 'H3', 30] }, hands: { 1: ['7'] }, turn: 1 });
    const move = splits(s, 1).find((m) => shape(m) === 'm1-1:1 m1-0:2 m1-2:4')!;
    expect(move).toBeDefined();
    const r = play(s, 1, move);
    expect(marbleById(r.state, 'm1-1').loc).toEqual({ kind: 'home', slot: 4 });
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'home', slot: 3 });
    // The other order would pass H3 while it is still occupied.
    expect(splits(s, 1).some((m) => shape(m) === 'm1-0:2 m1-1:1 m1-2:4')).toBe(false);
  });
});
