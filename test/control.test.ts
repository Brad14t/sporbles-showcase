import { describe, expect, it } from 'vitest';
import { allHome, controllableMarbles } from '../src/engine/control';
import { listLegalMoves } from '../src/engine/legal';
import { scenario } from './helpers/scenario';

const owners = (ids: { owner: number }[]) => [...new Set(ids.map((m) => m.owner))].sort();

describe('control (§9)', () => {
  it('R-9.6: FFA controls only own marbles', () => {
    const s = scenario({ n: 3, settings: { teammateControl: true }, marbles: { 0: [5], 1: [20] } });
    expect(owners(controllableMarbles(s, 0))).toEqual([0]);
  });

  it('R-9.1: control ON includes teammates', () => {
    const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [5], 2: [40] } });
    expect(owners(controllableMarbles(s, 0))).toEqual([0, 2]);
  });

  it('R-9.1: control OFF excludes teammates until all your marbles are home', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 2: [40] } });
    expect(owners(controllableMarbles(s, 0))).toEqual([0]);
  });

  it('R-9.5: all home means all 4 marbles anywhere in H1–H4', () => {
    expect(allHome(scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 'H4'] } }), 0)).toBe(true);
    expect(allHome(scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 60] } }), 0)).toBe(false);
  });

  it('R-9.3: once all yours are home you control your teammates\' marbles (control OFF)', () => {
    const s = scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 2: [40] } });
    expect(owners(controllableMarbles(s, 0))).toEqual([0, 2]);
  });
});

describe('control rules named in spec §6', () => {
  it('R-9.2: with control OFF a Joker is the only card that starts a teammate; A and K start only your own', () => {
    const starts = (rank: string) =>
      listLegalMoves(scenario({ n: 4, hands: { 0: [rank] } }), 0).flatMap((m) => (m.type === 'start' ? [m.marbleId] : []));
    expect(starts('JOKER')).toEqual(['m0-0', 'm2-0']);
    expect(starts('A')).toEqual(['m0-0']);
    expect(starts('K')).toEqual(['m0-0']);
  });

  it('R-9.4: in 3v3 with all your marbles home you may play on either teammate', () => {
    const s = scenario({ n: 6, mode: '3v3', marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 2: [40], 4: [80] } });
    expect(owners(controllableMarbles(s, 0))).toEqual([0, 2, 4]);
  });
});
