import { describe, expect, it } from 'vitest';
import { scenario } from './helpers/scenario';

describe('scenario builder', () => {
  it('scenario: places marbles and hands by seat', () => {
    const s = scenario({
      n: 4,
      marbles: { 0: [5, 'H2'], 2: ['base', 40] },
      hands: { 0: ['A', '7', 'JOKER'], 1: ['4'] },
      turn: 1,
    });
    expect(s.settings.mode).toBe('2v2');
    expect(s.marbles.find((m) => m.id === 'm0-0')!.loc).toEqual({ kind: 'track', index: 5 });
    expect(s.marbles.find((m) => m.id === 'm0-1')!.loc).toEqual({ kind: 'home', slot: 2 });
    expect(s.marbles.find((m) => m.id === 'm0-2')!.loc).toEqual({ kind: 'base' });
    expect(s.marbles.find((m) => m.id === 'm2-1')!.loc).toEqual({ kind: 'track', index: 40 });
    expect(s.hands[0]!.map((c) => c.rank)).toEqual(['A', '7', 'JOKER']);
    expect(s.hands[1]!.map((c) => c.rank)).toEqual(['4']);
    expect(s.hands[2]).toEqual([]);
    expect(s.turn.seat).toBe(1);
    expect(s.phase).toBe('play');
    // Cards are real deck cards: unique, and the total is conserved.
    const all = [...s.drawPile, ...s.hands.flat(), ...s.played, ...s.foldedPile];
    expect(all).toHaveLength(54);
    expect(new Set(all.map((c) => c.id)).size).toBe(54);
  });

  it('scenario: rejects two marbles on one space', () => {
    expect(() => scenario({ n: 3, marbles: { 0: [7], 1: [7] } })).toThrow();
  });

  it('scenario: rejects off-board places and more than 4 marbles per seat', () => {
    expect(() => scenario({ n: 4, marbles: { 0: [72] } })).toThrow();
    expect(() => scenario({ n: 4, marbles: { 0: [-1] } })).toThrow();
    expect(() => scenario({ n: 4, marbles: { 0: [1, 2, 3, 4, 5] } })).toThrow();
  });

  it('R-4.3: scenario keeps leader = dealer+1 for the seat whose turn it is', () => {
    for (const turn of [0, 2, 4]) {
      const s = scenario({ n: 5, turn });
      expect(s.round.leader).toBe(turn);
      expect(s.round.dealer).toBe((turn + 4) % 5);
    }
  });
});
