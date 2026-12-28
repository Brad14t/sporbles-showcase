import { describe, expect, it } from 'vitest';
import { teamsFor } from '../src/engine/setup';
import { boardMode, devSeats, playVsAiSeats, shownName, teamOf } from '../src/ui/logic/seats';
import { settingsOf } from './helpers/sessionDriver';

describe('local game seats (phase-3-ui §3.2, §3.3)', () => {
  it("R-3.2: team seating matches the engine's", () => {
    for (const [n, mode] of [[3, 'FFA'], [4, '2v2'], [6, '2v2v2'], [6, '3v3'], [8, 'FFA']] as const) {
      expect(Array.from({ length: n }, (_, s) => teamOf(mode, s))).toEqual(teamsFor(mode, n));
    }
  });

  it('R-2.3: Play vs AI puts the human in seat 0 and Easy bots everywhere else, in COLORS order', () => {
    const seats = playVsAiSeats('Blake', 'Lime', settingsOf(4, '2v2'));
    expect(seats.map((s) => [s.name, s.color, s.controller, s.team])).toEqual([
      ['Blake', 'Lime', 'human', 0],
      ['Pip', 'Red', 'bot', 1],
      ['Dot', 'Orange', 'bot', 0],
      ['Ziggy', 'Lemon', 'bot', 1],
    ]);
  });

  it('dev games: open table = every seat human; autoplay = every seat a bot; otherwise like Play vs AI', () => {
    const s = settingsOf(5, 'FFA');
    expect(devSeats({ open: true, autoplay: false }, 'Blake', 'Lime', s).every((x) => x.controller === 'human')).toBe(true);
    expect(devSeats({ open: false, autoplay: true }, 'Blake', 'Lime', s).every((x) => x.controller === 'bot')).toBe(true);
    expect(devSeats({ open: false, autoplay: false }, 'Blake', 'Lime', s)).toEqual(playVsAiSeats('Blake', 'Lime', s));
  });

  it('a game comes back in the mode it was played in', () => {
    const s = settingsOf(5, 'FFA');
    expect(boardMode(devSeats({ open: true, autoplay: false }, 'B', 'Lime', s), true)).toBe('open');
    expect(boardMode(devSeats({ open: false, autoplay: true }, 'B', 'Lime', s), false)).toBe('autoplay');
    expect(boardMode(playVsAiSeats('B', 'Lime', s), false)).toBe('human');
  });

  it('R-3.4: before a name is set, the game shows "You" (Blake, 2026-12-04)', () => {
    expect(shownName('')).toBe('You');
    expect(shownName('   ')).toBe('You');
    expect(shownName('Blake')).toBe('Blake');
  });
});
