import { WAITING_COPY } from '../src/ui/screens/copy';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import { availableColors, runColorFight } from '../src/lobby/colorFight';
import { COLOR_FIGHT, MODE_STATES, WAITING_STATES } from '../src/ui/fixtures/lobby';
import { canChangeColor, modeTiles, seatingDiagram, swapSeats, teamTag } from '../src/ui/logic/lobby';

describe('07 colour fight fixtures', () => {
  it('C-176: the 07 default fixture equals runColorFight on its seed', () => {
    const r = runColorFight(COLOR_FIGHT.players, createSeededRng(COLOR_FIGHT.seed));
    expect(r.fights).toHaveLength(1);
    expect(r.fights[0]!.color).toBe(COLOR_FIGHT.color);
    expect(r.fights[0]!.rounds).toEqual([COLOR_FIGHT.draws]);
    expect(r.fights[0]!.keeper).toBe(COLOR_FIGHT.keeper);
  });

  it("C-177: the result fixture's repick order equals mustRepick", () => {
    const r = runColorFight(COLOR_FIGHT.players, createSeededRng(COLOR_FIGHT.seed));
    expect(COLOR_FIGHT.mustRepick).toEqual(r.mustRepick);
    // The picker offers exactly the colours nobody else holds (frames: Orange, Lime, Magenta crossed out).
    expect(COLOR_FIGHT.free).toEqual(availableColors(COLOR_FIGHT.players, r.mustRepick));
  });
});

describe('05 waiting room fixtures', () => {
  it('lobby fixtures: swap-seats fixture is a valid permutation', () => {
    const s = WAITING_STATES['swap-seats']!;
    const n = s.players.length;
    expect(s.swapFrom).not.toBeNull();
    const after = swapSeats(
      s.players.map((_, i) => i),
      s.swapFrom!,
      2,
    );
    expect([...after].sort()).toEqual(Array.from({ length: n }, (_, i) => i));
    expect(after[s.swapFrom!]).toBe(2);
    expect(after[2]).toBe(s.swapFrom);
  });

  it('R-3.1: mode tiles light the modes the player count allows and say how many more the rest need', () => {
    // R-3.1: 4 players is 2v2 only; Free-for-All needs one more (Blake, 2026-12-04).
    expect(modeTiles(4)).toEqual([
      { mode: '2v2', available: true, need: 0 },
      { mode: 'FFA', available: false, need: 1 },
      { mode: '2v2v2', available: false, need: 2 },
      { mode: '3v3', available: false, need: 2 },
    ]);
    for (const n of [3, 5, 6, 7, 8]) expect(modeTiles(n).find((t) => t.mode === 'FFA')!.available, String(n)).toBe(true);
    expect(modeTiles(3)).toEqual([
      { mode: 'FFA', available: true, need: 0 },
      { mode: '2v2', available: false, need: 1 },
      { mode: '2v2v2', available: false, need: 3 },
      { mode: '3v3', available: false, need: 3 },
    ]);
    // Over the count: a team mode is unavailable but nobody is "needed".
    expect(modeTiles(5).find((t) => t.mode === '2v2')).toEqual({ mode: '2v2', available: false, need: 0 });
  });

  it('R-3.1: every waiting fixture matches its player count', () => {
    expect(WAITING_STATES['three-players']!.players).toHaveLength(3);
    expect(WAITING_STATES['default']!.players).toHaveLength(4);
  });
});

describe('06 mode & settings fixtures', () => {
  it('R-3.2: team tags follow seats (2v2/3v3 alternate A/B; 2v2v2 A/B/C; FFA none)', () => {
    expect([0, 1, 2, 3].map((s) => teamTag('2v2', s))).toEqual(['A', 'B', 'A', 'B']);
    expect([0, 1, 2, 3, 4, 5].map((s) => teamTag('2v2v2', s))).toEqual(['A', 'B', 'C', 'A', 'B', 'C']);
    expect([0, 1, 2, 3, 4, 5].map((s) => teamTag('3v3', s))).toEqual(['A', 'B', 'A', 'B', 'A', 'B']);
    expect(teamTag('FFA', 0)).toBeNull();
  });

  it('R-3.1: every mode fixture has a legal player count for its mode', () => {
    const counts: Record<string, number[]> = { '2v2': [4], '3v3': [6], '2v2v2': [6], FFA: [3, 4, 5, 6, 7, 8] };
    for (const [name, s] of Object.entries(MODE_STATES)) {
      expect(counts[s.mode], name).toContain(s.players.length);
    }
  });

  it('R-2.3: only the color-conflict fixture has a shared colour', () => {
    for (const [name, s] of Object.entries(MODE_STATES)) {
      const shared = new Set(s.players.map((p) => p.color)).size < s.players.length;
      expect(shared, name).toBe(name === 'color-conflict');
    }
  });
});

describe('06 seating diagram', () => {
  it('R-2.1: the 4-player diagram matches the frame (cross, Seat 1 at the top, clockwise)', () => {
    const d = seatingDiagram(4);
    expect(d.outline.slice(0, 4).map(([x, y]) => [x.toFixed(1), y.toFixed(1)])).toEqual([
      ['63.8', '60.4'],
      ['63.8', '21.3'],
      ['86.2', '21.3'],
      ['86.2', '60.4'],
    ]);
    expect(d.seats.map((s) => [s.x.toFixed(1), s.y.toFixed(1)])).toEqual([
      ['75.0', '21.3'],
      ['128.7', '75.0'],
      ['75.0', '128.7'],
      ['21.3', '75.0'],
    ]);
  });

  it('R-2.1: 3–8 players give one arm per seat, every seat inside the 150 px box', () => {
    for (let n = 3; n <= 8; n++) {
      const d = seatingDiagram(n);
      expect(d.outline).toHaveLength(4 * n);
      expect(d.seats).toHaveLength(n);
      for (const s of d.seats) {
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(150);
        expect(s.y).toBeGreaterThan(0);
        expect(s.y).toBeLessThan(150);
      }
    }
  });
});

describe('06 seat rows', () => {
  it('R-2.3: a player changes only their own colour (DESIGN-SPEC §6.E; Blake, 2026-12-04)', () => {
    expect(canChangeColor(0, 0)).toBe(true);
    expect(canChangeColor(0, 2)).toBe(false);
    expect(canChangeColor(3, 3)).toBe(true);
  });

  it('R-2.3: every 06 fixture names the viewer whose row has the picker', () => {
    for (const [name, s] of Object.entries(MODE_STATES)) {
      expect(s.viewer, name).toBeGreaterThanOrEqual(0);
      expect(s.viewer, name).toBeLessThan(s.players.length);
    }
  });

  it('R-3.1: the lobby Free-for-all tile says "3 or 5–8 players" in every theme (Blake, 2026-12-04)', () => {
    for (const th of ['none', 'clean', 'retro', 'christmas'] as const) expect(WAITING_COPY[th].modeSub.FFA, th).toBe('3 or 5–8 players');
  });
});
