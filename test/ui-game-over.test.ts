// Task 7.1: 20 Game over (R-12.1, R-12.2, R-12.5, C-141, C-145, C-146, C-184) and 21 Leaderboard fixtures (Q8).
// No full games (CLAUDE.md Testing): results come from scenario positions and short near-end runs.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { GameOver } from '../src/ui/screens/20-game-over/GameOver';
import { createSeededRng, viewFor, type State } from '../src/engine/index';
import type { SeatInfo } from '../src/session/local/types';
import { finishGame, gameOverView, ordinal } from '../src/ui/logic/gameOver';
import { scenario } from './helpers/scenario';
import { NEAR_END_STEPS, nearEnd, run } from './helpers/shortRuns';

const ffaSeats: SeatInfo[] = [
  { seat: 0, name: 'Blake', color: 'Lime', controller: 'human', team: null },
  { seat: 1, name: 'Jo', color: 'Cyan', controller: 'bot', team: null },
  { seat: 2, name: 'Max', color: 'Orange', controller: 'bot', team: null },
  { seat: 3, name: 'Sam', color: 'Magenta', controller: 'bot', team: null },
  { seat: 4, name: 'Kim', color: 'Royal', controller: 'bot', team: null },
];
// FFA needs 3 or 5–8 players (R-3.1), so the FFA frames' 4 players become 5 here.
const teamSeats: SeatInfo[] = ffaSeats.slice(0, 4).map((s) => ({ ...s, team: s.seat % 2 }));
const H = ['H1', 'H2', 'H3', 'H4'] as const;
const meta = { bot: true, dev: false };

/** The Game-over frames' position: Blake 4/4, Jo 3/4, Max 1/4, Sam and Kim 0/4. */
function ffaOver(): State {
  const s = scenario({ n: 5, mode: 'FFA', marbles: { 0: [...H], 1: ['H1', 'H2', 'H3'], 2: ['H1'] } });
  const none = { kills: 0, eliminations: 0, deaths: 0 };
  return { ...s, phase: 'over', result: { kind: 'seat', seat: 0 }, turn: { ...s.turn, number: 31 }, stats: [{ kills: 3, eliminations: 1, deaths: 1 }, { kills: 1, eliminations: 0, deaths: 2 }, none, { kills: 4, eliminations: 0, deaths: 3 }, none] };
}
/** The team frame's shape: Team A (Blake, Max) 8/8, Team B (Jo 3, Sam 2) 5/8. */
function teamOver(): State {
  const s = scenario({ n: 4, mode: '2v2', marbles: { 0: [...H], 2: [...H], 1: ['H1', 'H2', 'H3'], 3: ['H1', 'H2'] } });
  return { ...s, phase: 'over', result: { kind: 'team', team: 0, seats: [0, 2] }, turn: { ...s.turn, number: 38 } };
}

describe('20 Game over (R-12.1, R-12.2, C-145, C-146)', () => {
  it('R-12.2: FFA winner view lists standings winner-first, home counts, 1st–3rd medals, turns and kills', () => {
    const v = gameOverView(viewFor(ffaOver(), 0), ffaSeats, 0, meta)!;
    expect(v.kind).toBe('ffa');
    expect(v.youWon).toBe(true);
    expect(v.headline).toBe('Blake wins!');
    expect(v.turns).toBe(31);
    expect(v.kills).toBe(3);
    expect(v.rows!.map((r) => [r.place, r.medal, r.name, r.home, r.you])).toEqual([
      [1, 'gold', 'Blake', 4, true], [2, 'silver', 'Jo', 3, false], [3, 'bronze', 'Max', 1, false], [4, null, 'Sam', 0, false], [4, null, 'Kim', 0, false],
    ]);
  });

  it('R-12.2: FFA everyone-else view says who won and your own place; your row is marked', () => {
    const v = gameOverView(viewFor(ffaOver(), 2), ffaSeats, 2, meta)!;
    expect(v.youWon).toBe(false);
    expect(v.yourPlace).toBe(3);
    expect(v.rows!.map((r) => [r.name, r.you])).toEqual([['Blake', false], ['Jo', false], ['Max', true], ['Sam', false], ['Kim', false]]);
    expect(ordinal(3)).toBe('3rd');
    expect(ordinal(1)).toBe('1st');
    expect(ordinal(2)).toBe('2nd');
    expect(ordinal(4)).toBe('4th');
  });

  it('R-12.2: a tie below the winner shares the place', () => {
    const s = scenario({ n: 5, mode: 'FFA', marbles: { 0: [...H], 1: ['H1'], 2: ['H1'] } });
    const over: State = { ...s, phase: 'over', result: { kind: 'seat', seat: 0 } };
    const v = gameOverView(viewFor(over, 0), ffaSeats, 0, meta)!;
    expect(v.rows!.map((r) => [r.name, r.place])).toEqual([['Blake', 1], ['Jo', 2], ['Max', 2], ['Sam', 4], ['Kim', 4]]);
  });

  it('R-12.1 / C-146: team win is shown to every teammate, with the team total x/8 and no individual winner', () => {
    for (const viewer of [0, 2]) {
      const v = gameOverView(viewFor(teamOver(), viewer), teamSeats, viewer, meta)!;
      expect(v.kind).toBe('team');
      expect(v.youWon).toBe(true);
      expect(v.headline).toBe('Team A wins!');
      expect(v.winners.map((w) => w.name)).toEqual(['Blake', 'Max']);
    }
    // 2v2 seats alternate (R-3.2): Blake and Max (even seats) are Team A. R-12.1 / C-146: no 2nd place, so a team game
    // lists only the winning team, and a losing player is not given a place (Blake, 2026-12-05).
    const v = gameOverView(viewFor(teamOver(), 1), teamSeats, 1, meta)!;
    expect(v.youWon).toBe(false);
    expect(v.yourPlace).toBeNull();
    expect(v.teams!.map((t) => [t.label, t.place, t.medal, t.total, t.of, t.you, t.members.map((m) => [m.name, m.home])])).toEqual([
      ['Team A', 1, 'gold', 8, 8, false, [['Blake', 4], ['Max', 4]]],
    ]);
  });

  it('R-12.1: the game is only over once phase is over', () => {
    expect(gameOverView(viewFor(scenario({ n: 5, mode: 'FFA' }), 0), ffaSeats, 0, meta)).toBeNull();
  });

  it('R-12.1 / R-12.2: a short near-end run in every mode ends with a view whose first row won', () => {
    for (const [mode, n] of [['FFA', 3], ['FFA', 8], ['2v2', 4], ['2v2v2', 6], ['3v3', 6]] as const) {
      const set = { playerCount: n, mode, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };
      let last = nearEnd(set, 5);
      for (const s of run(last, createSeededRng(5), NEAR_END_STEPS)) last = s;
      const seats: SeatInfo[] = Array.from({ length: n }, (_, seat) => ({ seat, name: `P${seat}`, color: 'Red', controller: 'bot', team: last.team[seat] ?? null }));
      const v = gameOverView(viewFor(last, 0), seats, 0, meta)!;
      expect(v).not.toBeNull();
      expect(v.kind).toBe(mode === 'FFA' ? 'ffa' : 'team');
      const first = v.rows ? v.rows[0]! : v.teams![0]!;
      expect(first.place).toBe(1);
      if (v.teams) expect(v.teams).toHaveLength(1); // R-12.1 / C-146: no 2nd place
      expect(v.winners.length).toBe(mode === 'FFA' ? 1 : n / (mode === '2v2v2' ? 3 : 2));
    }
  });
});

describe('R-12.5 / C-184: a finished bot game is not recorded', () => {
  const slot = () => {
    const calls: string[] = [];
    return { calls, read: () => ({ any: 1 }), write: () => calls.push('write'), clear: () => calls.push('clear') };
  };
  it('R-12.5 / C-184: a bot game is not recorded; the saved game is cleared so Rejoin stays hidden', () => {
    const s = slot();
    expect(finishGame({ bot: true, dev: false }, s)).toEqual({ recorded: false });
    expect(s.calls).toEqual(['clear']);
  });
  it('C-184: dev games are not recorded either; a finished game never leaves a save behind', () => {
    const s = slot();
    expect(finishGame({ bot: false, dev: true }, s)).toEqual({ recorded: false });
    expect(s.calls).toEqual(['clear']);
  });
  it('R-12.4: only a human-only, non-dev game would be recorded (Phase 4); the save is still cleared', () => {
    const s = slot();
    expect(finishGame({ bot: false, dev: false }, s)).toEqual({ recorded: true });
    expect(s.calls).toEqual(['clear']);
  });
  it('C-184: the live note says bot games do not count; the designed saved lines are for recorded games only', () => {
    const v = gameOverView(viewFor(ffaOver(), 0), ffaSeats, 0, { bot: true, dev: false })!;
    expect(v.recorded).toBe(false);
    expect(gameOverView(viewFor(ffaOver(), 0), ffaSeats, 0, { bot: false, dev: false })!.recorded).toBe(true);
  });
});

describe('R-12.4, R-12.5 (R3): the saved line follows whether the game was recorded', () => {
  const BOTS = /Bot games don.{1,6}t count/;
  const html = (meta: { bot: boolean; dev: boolean }, local: boolean) => {
    const view = gameOverView(viewFor(ffaOver(), 0), ffaSeats, 0, meta)!;
    const node = createElement(GameOver, { view, local, onRematch: () => {}, onMenu: () => {} });
    return renderToStaticMarkup(createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: node }));
  };
  it('R-12.4: an online counted game never says bot games do not count', () => {
    expect(html({ bot: false, dev: false }, false)).not.toMatch(BOTS);
    expect(html({ bot: false, dev: false }, true)).not.toMatch(BOTS); // whatever `local` says
    expect(html({ bot: false, dev: false }, false)).toContain('saved to the leaderboard');
  });
  it('R-12.5: a bot game still says so', () => {
    expect(html({ bot: true, dev: false }, true)).toMatch(BOTS);
  });
});
