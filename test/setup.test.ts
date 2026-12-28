import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import { MODES_BY_COUNT, setupGame, teamsFor } from '../src/engine/setup';
import type { Mode, Settings } from '../src/engine/types';

function settings(playerCount: number, mode: Mode): Settings {
  return { playerCount, mode, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };
}

describe('setup', () => {
  it('R-3.1: allowed modes per player count', () => {
    expect(MODES_BY_COUNT).toEqual({
      3: ['FFA'],
      4: ['2v2'],
      5: ['FFA'],
      6: ['2v2v2', '3v3', 'FFA'],
      7: ['FFA'],
      8: ['FFA'],
    });
    const rng = createSeededRng(1);
    expect(() => setupGame(settings(4, 'FFA'), rng)).toThrow();
    expect(() => setupGame(settings(5, '2v2'), rng)).toThrow();
    expect(() => setupGame(settings(9, 'FFA'), rng)).toThrow();
    expect(() => setupGame(settings(2, 'FFA'), rng)).toThrow();
  });

  it('R-3.2: 2v2 teams seats 0&2 / 1&3; 2v2v2 0&3,1&4,2&5; 3v3 0,2,4 / 1,3,5; FFA all null', () => {
    expect(teamsFor('2v2', 4)).toEqual([0, 1, 0, 1]);
    expect(teamsFor('2v2v2', 6)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(teamsFor('3v3', 6)).toEqual([0, 1, 0, 1, 0, 1]);
    expect(teamsFor('FFA', 5)).toEqual([null, null, null, null, null]);
  });

  it('R-4.1: all 4n marbles start in base', () => {
    for (const [n, mode] of [[3, 'FFA'], [4, '2v2'], [8, 'FFA']] as const) {
      const s = setupGame(settings(n, mode), createSeededRng(3));
      expect(s.marbles).toHaveLength(4 * n);
      expect(s.marbles.every((m) => m.loc.kind === 'base')).toBe(true);
      for (let seat = 0; seat < n; seat++) {
        expect(s.marbles.filter((m) => m.owner === seat).map((m) => m.id)).toEqual(
          [0, 1, 2, 3].map((k) => `m${seat}-${k}`),
        );
      }
    }
  });

  it('R-4.2: first dealer comes from rng', () => {
    const dealers = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      dealers.add(setupGame(settings(8, 'FFA'), createSeededRng(seed)).round.dealer);
    }
    expect(dealers.size).toBeGreaterThan(1);
    const a = setupGame(settings(8, 'FFA'), createSeededRng(99)).round.dealer;
    const b = setupGame(settings(8, 'FFA'), createSeededRng(99)).round.dealer;
    expect(a).toBe(b);
  });

  it('R-4.3: leader is dealer+1 mod n', () => {
    for (let seed = 0; seed < 20; seed++) {
      const s = setupGame(settings(5, 'FFA'), createSeededRng(seed));
      expect(s.round.leader).toBe((s.round.dealer + 1) % 5);
      expect(s.turn.seat).toBe(s.round.leader);
    }
  });
});
