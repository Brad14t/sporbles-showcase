// bot-levels §2: the shared position score (plan Task 3.2). Small scenario boards only, no play.
import { describe, expect, it } from 'vitest';
import { OTHER_OPPONENT_WEIGHT, scoreBoard, seatValue } from '../src/bots/score';
import { scenario, type ScenarioSpec } from './helpers/scenario';

const board = (spec: ScenarioSpec) => {
  const s = scenario(spec);
  return { settings: s.settings, board: s.board, team: s.team, marbles: s.marbles };
};
const ALL_HOME = ['H1', 'H2', 'H3', 'H4'] as const;

describe('bots shared score (bot-levels §2)', () => {
  it('R-12.2: in Free-for-All, own win is +∞ and another seat winning is −∞', () => {
    const b = board({ n: 3, marbles: { 0: [...ALL_HOME], 1: [5] } });
    expect(scoreBoard(b, 0)).toBe(Infinity);
    expect(scoreBoard(b, 1)).toBe(-Infinity);
    expect(scoreBoard(b, 2)).toBe(-Infinity);
  });

  it('R-12.1: in team modes, the team winning is +∞ for both teammates and −∞ for the other side', () => {
    const b = board({ n: 4, mode: '2v2', marbles: { 0: [...ALL_HOME], 2: [...ALL_HOME], 1: [30] } });
    expect(scoreBoard(b, 0)).toBe(Infinity);
    expect(scoreBoard(b, 2)).toBe(Infinity);
    expect(scoreBoard(b, 1)).toBe(-Infinity);
    // One teammate home is not a team win (R-12.1).
    expect(Number.isFinite(scoreBoard(board({ n: 4, mode: '2v2', marbles: { 0: [...ALL_HOME] } }), 0))).toBe(true);
  });

  it('bot-levels §2: progress counts out of base, distance travelled and home, deeper home slots higher', () => {
    const v = (places: ScenarioSpec['marbles']) => seatValue(board({ n: 3, marbles: places }), 0);
    expect(v({ 0: [0] })).toBeGreaterThan(v({}));
    expect(v({ 0: [20] })).toBeGreaterThan(v({ 0: [10] }));
    expect(v({ 0: ['H1'] })).toBeGreaterThan(v({ 0: [52] })); // home beats the last track space before Home Entry
    expect(v({ 0: ['H4'] })).toBeGreaterThan(v({ 0: ['H1'] }));
  });

  it('bot-levels §2: a marble 1–13 spaces ahead of an opponent marble is worth less than one out of reach', () => {
    const v = (opp: number) => seatValue(board({ n: 3, marbles: { 0: [30], 1: [opp] } }), 0);
    expect(v(25)).toBeLessThan(v(10)); // 5 behind vs 20 behind
    expect(v(17)).toBeLessThan(v(10)); // 13 behind is still in reach
    expect(v(16)).toBe(v(10)); // 14 behind is out of reach
    expect(v(35)).toBe(v(10)); // an opponent ahead is no threat
  });

  it('R-8.1: a marble on its own Blocker spot counts as safe', () => {
    const v = (places: ScenarioSpec['marbles']) => seatValue(board({ n: 3, marbles: places }), 1);
    expect(v({ 1: [18], 0: [13] })).toBe(v({ 1: [18] }));
  });

  it('bot-levels §2.1: Free-for-All scores self minus every opponent, the strongest weighted highest (Blake, 2026-12-10)', () => {
    const b = board({ n: 5, marbles: { 0: [10], 1: [18 + 40], 2: [36 + 10], 3: [54 + 3] } });
    const opp = [1, 2, 3, 4].map((s) => seatValue(b, s));
    const strongest = Math.max(...opp);
    expect(strongest).toBe(seatValue(b, 1));
    const rest = opp.reduce((t, v) => t + v, 0) - strongest;
    expect(OTHER_OPPONENT_WEIGHT).toBeGreaterThan(0);
    expect(OTHER_OPPONENT_WEIGHT).toBeLessThan(1);
    expect(scoreBoard(b, 0)).toBeCloseTo(seatValue(b, 0) - strongest - OTHER_OPPONENT_WEIGHT * rest);
    const ffa = (marbles: ScenarioSpec['marbles']) => scoreBoard(board({ n: 5, marbles }), 0);
    // Spaced so that no marble is within reach of another (only progress moves).
    const base = { 0: [0], 1: [18 + 70], 2: [36 + 20] };
    // A kill of a trailing opponent counts (R-7.6) ...
    expect(ffa({ ...base, 2: [] })).toBeGreaterThan(ffa(base));
    // ... but taking 10 from the leader helps more than taking 10 from a trailing opponent.
    expect(ffa({ ...base, 1: [18 + 60] })).toBeGreaterThan(ffa({ ...base, 2: [36 + 10] }));
  });

  it('bot-levels §2: team modes score own + teammates − the best opponent team', () => {
    const b = board({ n: 6, mode: '2v2v2', marbles: { 0: [5], 3: [54 + 8], 1: [18 + 30], 4: [72 + 2], 2: [36 + 1] } });
    const team = (seats: number[]) => seats.reduce((t, s) => t + seatValue(b, s), 0);
    expect(scoreBoard(b, 0)).toBeCloseTo(team([0, 3]) - Math.max(team([1, 4]), team([2, 5])));
    expect(scoreBoard(b, 3)).toBe(scoreBoard(b, 0));
  });

  it('R-9.3: teammate marbles count like own with TEAMMATE_CONTROL ON, and when own marbles are all home', () => {
    const on = (marbles: ScenarioSpec['marbles']) => scoreBoard(board({ n: 4, mode: '2v2', settings: { teammateControl: true }, marbles }), 0);
    // Seat 2 is seat 0's teammate (R-3.2). Moving the teammate's marble 6 is worth what moving its own 6 is.
    expect(on({ 0: [10], 2: [36 + 16] }) - on({ 0: [4], 2: [36 + 16] })).toBeCloseTo(on({ 0: [4], 2: [36 + 22] }) - on({ 0: [4], 2: [36 + 16] }));
    const home = (mate: number) => scoreBoard(board({ n: 4, mode: '2v2', marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 2: [mate] } }), 0);
    expect(home(36 + 20)).toBeGreaterThan(home(36 + 10));
  });
});
