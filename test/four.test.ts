import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { isBlocker, marbleById } from '../src/engine/query';
import { createSeededRng } from '../src/engine/rng';
import type { State } from '../src/engine/types';
import { boardEvents } from './helpers/events';
import { scenario } from './helpers/scenario';

const rng = createSeededRng(1);
const backs = (s: State, seat: number) => listLegalMoves(s, seat).filter((m) => m.type === 'back4');

function play4(s: State, seat: number, marbleId: string) {
  const move = backs(s, seat).find((m) => m.type === 'back4' && m.marbleId === marbleId);
  expect(move, `back4 for ${marbleId}`).toBeDefined();
  const r = applyMove(s, seat, move!, rng);
  if (!r.ok) throw new Error(r.reason);
  return r;
}

describe('the Four (R-10.6)', () => {
  it('C-060: 4 on own Blocker moves it back 4', () => {
    const s = scenario({ n: 4, marbles: { 0: [0] }, hands: { 0: ['4'] } });
    const r = play4(s, 0, 'm0-0');
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'track', index: 68 });
  });

  it('C-061: 4 crossing own home entry stays on track', () => {
    // Seat 1: starter 18, home entry 16.
    const s = scenario({ n: 4, marbles: { 1: [18] }, hands: { 1: ['4'] }, turn: 1 });
    const r = play4(s, 1, 'm1-0');
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 14 });
  });

  it('C-062: 4 onto own empty starter makes a Blocker', () => {
    const s = scenario({ n: 4, marbles: { 1: [22] }, hands: { 1: ['4'] }, turn: 1 });
    const r = play4(s, 1, 'm1-0');
    const m = marbleById(r.state, 'm1-0');
    expect(m.loc).toEqual({ kind: 'track', index: 18 });
    expect(isBlocker(r.state, m)).toBe(true);
  });

  it('C-063: 4 never offered for marbles in base or home', () => {
    const s = scenario({ n: 4, marbles: { 0: ['base', 'H2'] }, hands: { 0: ['4'] } });
    expect(backs(s, 0)).toEqual([]);
  });

  it('C-064: 4 passing or landing on any Blocker is illegal', () => {
    const passing = scenario({ n: 4, marbles: { 0: [20], 1: [18] }, hands: { 0: ['4'] } });
    expect(backs(passing, 0)).toEqual([]);
    const landing = scenario({ n: 4, marbles: { 0: [22], 1: [18] }, hands: { 0: ['4'] } });
    expect(backs(landing, 0)).toEqual([]);
    const own = scenario({ n: 4, marbles: { 0: [2, 0] }, hands: { 0: ['4'] } }); // own Blocker at 0
    expect(backs(own, 0).map((m) => m.type === 'back4' && m.marbleId)).toEqual(['m0-1']);
  });

  it('C-065: 4 landing on opponent or teammate kills only that marble', () => {
    for (const victim of [1, 2]) {
      // Seat 0 at 46; passes seat 3 at 44, lands on the victim at 42 (no Starter Spots involved).
      const s = scenario({ n: 4, marbles: { 0: [46], 3: [44], [victim]: [42] }, hands: { 0: ['4'] } });
      const r = play4(s, 0, 'm0-0');
      expect(marbleById(r.state, `m${victim}-0`).loc).toEqual({ kind: 'base' });
      expect(marbleById(r.state, 'm3-0').loc).toEqual({ kind: 'track', index: 44 });
      expect(boardEvents(r.events)).toEqual([{ type: 'kill', marbleId: `m${victim}-0` }]);
    }
  });

  it('C-066: 4 landing on own marble is illegal', () => {
    const s = scenario({ n: 4, marbles: { 0: [40, 36] }, hands: { 0: ['4'] } });
    expect(backs(s, 0).map((m) => m.type === 'back4' && m.marbleId)).toEqual(['m0-1']);
  });

  it('C-067: if a 4 behind a Blocker is the only legal move, it is the only move offered', () => {
    // Seat 0 at 16, seat 1's Blocker at 18: the 2 lands on it, the 3 passes it.
    const s = scenario({ n: 4, marbles: { 0: [16], 1: [18] }, hands: { 0: ['2', '3', '4'] } });
    const four = s.hands[0]![2]!.id;
    expect(listLegalMoves(s, 0)).toEqual([{ type: 'back4', cardId: four, marbleId: 'm0-0' }]);
  });

  it('C-068: HOME_LOCK ON, 4 may cross own home entry', () => {
    const s = scenario({ n: 4, settings: { homeLock: true }, marbles: { 1: [18] }, hands: { 1: ['4'] }, turn: 1 });
    const r = play4(s, 1, 'm1-0');
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 14 });
  });
});

describe('the Four and home (Task 11)', () => {
  it('C-063: a 4 never enters home', () => {
    // Seat 1 at 18 (starter): back 4 crosses its entry (16) and stays on the track; no home option.
    const s = scenario({ n: 4, marbles: { 1: [18, 'H1'] }, hands: { 1: ['4'] }, turn: 1 });
    const moves = listLegalMoves(s, 1);
    expect(moves).toEqual([{ type: 'back4', cardId: s.hands[1]![0]!.id, marbleId: 'm1-0' }]);
    const r = applyMove(s, 1, moves[0]!, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 14 });
  });
});

describe('the Four, named in spec §6', () => {
  it('R-10.6: a 4 moves one track marble back 4 spaces and kills only the marble it lands on', () => {
    const s = scenario({ n: 4, marbles: { 0: [46], 3: [44], 1: [42] }, hands: { 0: ['4'] } });
    expect(backs(s, 0).map((m) => m.type === 'back4' && m.marbleId)).toEqual(['m0-0']);
    const r = play4(s, 0, 'm0-0');
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'track', index: 42 });
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'base' });
    expect(marbleById(r.state, 'm3-0').loc).toEqual({ kind: 'track', index: 44 });
  });
});
