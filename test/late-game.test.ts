import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { createSeededRng } from '../src/engine/rng';
import type { Move, State } from '../src/engine/types';
import { scenario } from './helpers/scenario';

// n=4 2v2: seats 0 & 2 are teammates. Seat 0 home entry 70; seat 2 starter 36.
const rng = createSeededRng(1);
const movedOwners = (s: State, seat: number) =>
  [...new Set(listLegalMoves(s, seat).flatMap((m) => ('marbleId' in m ? [Number(m.marbleId[1])] : [])))].sort();

describe('late game and control (§13 G)', () => {
  it('C-140: 4th marble home mid-round, from then on you play on teammates', () => {
    const s = scenario({ n: 4, marbles: { 0: ['H2', 'H3', 'H4', 69], 2: [40] }, hands: { 0: ['2', '5'] } });
    const home = listLegalMoves(s, 0).find((m): m is Extract<Move, { type: 'forward' }> => m.type === 'forward' && m.goHome === true)!;
    expect(home).toMatchObject({ marbleId: 'm0-3', steps: 2 });
    const r = applyMove(s, 0, home, rng);
    if (!r.ok) throw new Error(r.reason);
    const again = { ...r.state, turn: { ...r.state.turn, seat: 0 } };
    expect(movedOwners(again, 0)).toEqual([2]);
  });

  it('C-141: 3v3 all home, either teammate', () => {
    // 3v3: seats 0, 2, 4 vs 1, 3, 5.
    const s = scenario({ n: 6, mode: '3v3', marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 2: [40], 4: [80] }, hands: { 0: ['5'] } });
    expect(movedOwners(s, 0)).toEqual([2, 4]);
  });

  it('C-142: 3v3 two finished, both play on the last teammate', () => {
    const done = ['H1', 'H2', 'H3', 'H4'] as const;
    const s = scenario({ n: 6, mode: '3v3', marbles: { 0: [...done], 2: [...done], 4: [80] }, hands: { 0: ['5'], 2: ['5'] } });
    expect(movedOwners(s, 0)).toEqual([4]);
    expect(movedOwners({ ...s, turn: { ...s.turn, seat: 2 } }, 2)).toEqual([4]);
  });

  it('C-143: all home, control OFF, A/K starts a teammate\'s marble', () => {
    for (const rank of ['A', 'K']) {
      const s = scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 'H4'] }, hands: { 0: [rank] } });
      const starts = listLegalMoves(s, 0).filter((m) => m.type === 'start');
      expect(starts.map((m) => m.type === 'start' && m.marbleId), rank).toEqual(['m2-0']);
    }
  });

  it('C-144: a teammate switches your Blocker only with control ON or all home', () => {
    // Seat 0's Blocker on 0. Seat 2 (teammate) holds a Jack and has a marble at 40.
    const base = { n: 4, hands: { 2: ['J'] }, turn: 2 };
    const targets = (s: State) => listLegalMoves(s, 2).flatMap((m) => (m.type === 'switch' ? [m.marbleId, m.targetId] : []));
    expect(targets(scenario({ ...base, marbles: { 0: [0], 2: [40] } }))).not.toContain('m0-0');
    expect(targets(scenario({ ...base, settings: { teammateControl: true }, marbles: { 0: [0], 2: [40] } }))).toContain('m0-0');
    expect(targets(scenario({ ...base, marbles: { 0: [0], 2: ['H1', 'H2', 'H3', 'H4'], 1: [20] } }))).toContain('m0-0');
  });
});
