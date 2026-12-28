import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { previewMove } from '../src/engine/preview';
import { isBlocker, marbleById } from '../src/engine/query';
import { createSeededRng } from '../src/engine/rng';
import type { Move, State } from '../src/engine/types';
import { boardEvents } from './helpers/events';
import { scenario } from './helpers/scenario';

const rng = createSeededRng(1);
type Switch = Extract<Move, { type: 'switch' }>;
const switches = (s: State, seat: number) =>
  listLegalMoves(s, seat).filter((m): m is Switch => m.type === 'switch');
const pairs = (s: State, seat: number) => switches(s, seat).map((m) => `${m.marbleId}>${m.targetId}`).sort();

describe('the Jack (R-10.5)', () => {
  it('C-100: Jack offers both 11 and switch', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [30] }, hands: { 0: ['J'] } });
    expect(listLegalMoves(s, 0).map((m) => m.type).sort()).toEqual(['forward', 'switch']);
  });

  it('C-101: switch with any allowed track marble', () => {
    // Opponent, teammate (2v2: seat 2), and a marble on another player's starter (not a Blocker).
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [30], 2: [50], 3: [18] }, hands: { 0: ['J'] } });
    expect(pairs(s, 0)).toEqual(['m0-0>m1-0', 'm0-0>m2-0', 'm0-0>m3-0']);
  });

  it('C-102: switch your own Blocker', () => {
    const s = scenario({ n: 4, marbles: { 0: [0], 1: [30] }, hands: { 0: ['J'] } });
    expect(pairs(s, 0)).toEqual(['m0-0>m1-0']);
    const r = applyMove(s, 0, switches(s, 0)[0]!, rng);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'track', index: 30 });
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 0 });
  });

  it('C-103: switching an opponent\'s Blocker is illegal', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [18], 3: [40] }, hands: { 0: ['J'] } });
    expect(pairs(s, 0)).toEqual(['m0-0>m3-0']);
  });

  it('C-104: base and home marbles cannot be switched', () => {
    const s = scenario({ n: 4, marbles: { 0: [5, 'H1', 'base'], 1: ['base', 'H3'] }, hands: { 0: ['J'] } });
    expect(switches(s, 0)).toEqual([]);
  });

  it('C-105: switching two of your own marbles is illegal', () => {
    const s = scenario({ n: 4, marbles: { 0: [5, 40] }, hands: { 0: ['J'] } });
    expect(switches(s, 0)).toEqual([]);
    const own: Move = { type: 'switch', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', targetId: 'm0-1' };
    expect(applyMove(s, 0, own, rng).ok).toBe(false);
    expect(previewMove(s, 0, own)).toBeNull();
  });

  it('C-105: switching two of a teammate\'s marbles you control is illegal (R-9.3)', () => {
    // 2v2: seat 2 is seat 0's partner; seat 0's marbles are all home, so it controls seat 2's.
    const s = scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 2: [5, 40], 1: [20] }, hands: { 0: ['J'] } });
    expect(pairs(s, 0)).toEqual(['m2-0>m1-0', 'm2-1>m1-0']);
    const same: Move = { type: 'switch', cardId: s.hands[0]![0]!.id, marbleId: 'm2-0', targetId: 'm2-1' };
    expect(applyMove(s, 0, same, rng).ok).toBe(false);
    expect(previewMove(s, 0, same)).toBeNull();
  });

  it('C-101 / C-105: your own marble may still switch with a teammate\'s or an opponent\'s', () => {
    const s = scenario({ n: 4, marbles: { 0: [5, 40], 1: [20], 2: [50] }, hands: { 0: ['J'] } });
    expect(pairs(s, 0)).toEqual(['m0-0>m1-0', 'm0-0>m2-0', 'm0-1>m1-0', 'm0-1>m2-0']);
  });

  it('C-106: no switch and no 11 means the Jack offers no move', () => {
    // Seat 0's only marble at 10, seat 1's Blocker at 18 stops the 11; nothing else on the track.
    const s = scenario({ n: 4, marbles: { 0: [10], 1: [18] }, hands: { 0: ['J'] } });
    expect(listLegalMoves(s, 0)).toEqual([]);
  });

  it('R-10.5: a switch kills nothing and ignores Blockers between the two marbles', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [18], 2: [30] }, hands: { 0: ['J'] } });
    const move = switches(s, 0).find((m) => m.targetId === 'm2-0')!;
    const r = applyMove(s, 0, move, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(boardEvents(r.events)).toEqual([]);
    expect(r.state.turn.last?.kills).toEqual([]);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 18 });
  });

  it('C-107: a switch onto your starter leaves the other marble unprotected', () => {
    // Seat 0's marble sits on its own starter (0) as a Blocker; switching it with seat 1's marble
    // puts seat 1's marble on seat 0's starter, where it is not a Blocker.
    const s = scenario({ n: 4, marbles: { 0: [0], 1: [30] }, hands: { 0: ['J'] } });
    const r = applyMove(s, 0, switches(s, 0)[0]!, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(isBlocker(r.state, marbleById(r.state, 'm1-0'))).toBe(false);
  });

  it('R-8.2: a switch onto its own starter makes a Blocker', () => {
    // Seat 1's marble sits on seat 0's starter; seat 0 switches its marble onto its own starter.
    const s = scenario({ n: 4, marbles: { 0: [30], 1: [0] }, hands: { 0: ['J'] } });
    const r = applyMove(s, 0, switches(s, 0)[0]!, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(isBlocker(r.state, marbleById(r.state, 'm0-0'))).toBe(true);
  });
});
