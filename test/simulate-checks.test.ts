import { describe, expect, it } from 'vitest';
import type { Move, Settings, State } from '../src/engine/index';
import { checkAction, checkInvariants, checkKillStats, playGame } from './helpers/simulate';
import { scenario } from './helpers/scenario';

const ffa3: Settings = { playerCount: 3, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };

describe('simulation checks catch broken states (spec §6)', () => {
  it('spec §6: a folded seat holding cards is caught', () => {
    const s = scenario({ n: 3, hands: { 0: ['2'] } });
    const bad: State = { ...s, round: { ...s.round, folded: [true, false, false] } };
    expect(() => checkInvariants(s, bad)).toThrow(/folded/);
  });

  it('spec §6: a result whose winner is not all home is caught', () => {
    const s = scenario({ n: 3, marbles: { 0: ['H1', 'H2', 'H3', 40] } });
    const bad: State = { ...s, result: { kind: 'seat', seat: 0 }, phase: 'over' };
    expect(() => checkInvariants(s, bad)).toThrow(/winner/);
  });

  it('spec §6: a normal move that passed a Blocker is caught', () => {
    // Seat 0 at 15 "moved" 5 to 20, past seat 1's Blocker on 18.
    const before = scenario({ n: 3, marbles: { 0: [15], 1: [18] }, hands: { 0: ['5'] } });
    const move: Move = { type: 'forward', cardId: before.hands[0]![0]!.id, marbleId: 'm0-0', steps: 5 };
    expect(() => checkAction(before, 0, move)).toThrow(/Blocker/);
  });

  it('spec §6: with HOME_LOCK ON a track move past its own Home Entry is caught', () => {
    // n=3 seat 0: entry 52. From 50, a 5 kept on the track would pass it.
    const before = scenario({ n: 3, settings: { homeLock: true }, marbles: { 0: [50] }, hands: { 0: ['5'] } });
    const move: Move = { type: 'forward', cardId: before.hands[0]![0]!.id, marbleId: 'm0-0', steps: 5 };
    expect(() => checkAction(before, 0, move)).toThrow(/HOME_LOCK/);
  });

  it('spec §6: a 7 that does not use exactly 7 over 1–3 distinct marbles is caught', () => {
    const before = scenario({ n: 3, marbles: { 0: [5, 20] }, hands: { 0: ['7'] } });
    const card = before.hands[0]![0]!.id;
    expect(() => checkAction(before, 0, { type: 'split7', cardId: card, parts: [{ marbleId: 'm0-0', steps: 6 }] })).toThrow(/7/);
    expect(() => checkAction(before, 0, { type: 'split7', cardId: card, parts: [{ marbleId: 'm0-0', steps: 3 }, { marbleId: 'm0-0', steps: 4 }] })).toThrow(/7/);
  });

  it('R-15.3: a state whose total kills differ from total deaths is caught', () => {
    const s = scenario({ n: 3 });
    const bad: State = { ...s, stats: [{ kills: 1, eliminations: 0, deaths: 0 }, ...s.stats.slice(1)] };
    expect(() => checkInvariants(s, bad)).toThrow(/kills/);
  });

  it('R-15.3: an elimination count above the kill count is caught', () => {
    const s = scenario({ n: 3 });
    const bad: State = { ...s, stats: [{ kills: 1, eliminations: 2, deaths: 0 }, { kills: 0, eliminations: 0, deaths: 1 }, s.stats[2]!] };
    expect(() => checkInvariants(s, bad)).toThrow(/elimination/);
  });

  it('R-15.3: stats that do not match the move’s kill events are caught', () => {
    const s = scenario({ n: 3 });
    const next: State = { ...s, stats: [{ kills: 1, eliminations: 0, deaths: 0 }, { kills: 0, eliminations: 0, deaths: 1 }, s.stats[2]!] };
    expect(() => checkKillStats(s, next, [])).toThrow(/stats/);
    expect(() => checkKillStats(s, s, [])).not.toThrow();
  });

  it('spec §6: a game that stalls without play turns fails on the total-step cap instead of hanging', () => {
    const r = playGame(ffa3, 1, { stepCap: 5 });
    expect(r.ended).toBe(false);
    expect(r.reason).toMatch(/step cap/);
  });
});
