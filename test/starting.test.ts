import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { marbleById } from '../src/engine/query';
import { createSeededRng } from '../src/engine/rng';
import { boardEvents } from './helpers/events';
import { scenario } from './helpers/scenario';

const rng = createSeededRng(1);

describe('starting', () => {
  it('C-020: starter on an empty own spot places a Blocker', () => {
    const s = scenario({ n: 3, marbles: { 1: [] }, hands: { 1: ['A'] }, turn: 1 });
    const start = listLegalMoves(s, 1).find((m) => m.type === 'start');
    expect(start).toEqual({ type: 'start', cardId: s.hands[1]![0]!.id, marbleId: 'm1-0' });
    const r = applyMove(s, 1, start!, rng);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 18 });
    expect(r.state.hands[1]!.some((c) => c.rank === 'A' && c.id === start!.cardId)).toBe(false); // the Ace was played
    expect(r.state.played.map((c) => c.rank)).toEqual(['A']);
  });

  it('C-021: own marble on spot makes start illegal', () => {
    for (const rank of ['A', 'K', 'JOKER']) {
      const s = scenario({ n: 3, marbles: { 0: [0] }, hands: { 0: [rank] } });
      expect(listLegalMoves(s, 0).filter((m) => m.type === 'start'), rank).toEqual([]);
    }
  });

  it('C-022: an opponent on your spot is killed by starting', () => {
    const s = scenario({ n: 3, marbles: { 2: [18] }, hands: { 1: ['K'] }, turn: 1 });
    const start = listLegalMoves(s, 1).find((m) => m.type === 'start')!;
    const r = applyMove(s, 1, start, rng);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 18 });
    expect(marbleById(r.state, 'm2-0').loc).toEqual({ kind: 'base' });
    expect(boardEvents(r.events)).toContainEqual({ type: 'kill', marbleId: 'm2-0' });
    expect(r.state.turn.last).toEqual({ seat: 1, move: start, kills: ['m2-0'] });
  });

  it('R-8.7: one start option per card, not one per base marble', () => {
    const s = scenario({ n: 3, hands: { 0: ['A'] } });
    expect(listLegalMoves(s, 0).filter((m) => m.type === 'start')).toHaveLength(1);
  });
});

describe('starting (teammate on spot)', () => {
  it('C-022: a teammate on your spot is killed by starting', () => {
    // 2v2: seats 0 and 2 are teammates; seat 2's marble sits on seat 0's starter (0).
    const s = scenario({ n: 4, marbles: { 2: [0] }, hands: { 0: ['A'] } });
    const start = listLegalMoves(s, 0).find((m) => m.type === 'start')!;
    const r = applyMove(s, 0, start, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(marbleById(r.state, 'm2-0').loc).toEqual({ kind: 'base' });
    expect(boardEvents(r.events)).toContainEqual({ type: 'kill', marbleId: 'm2-0' });
  });
});

describe('starting teammates (§9)', () => {
  // n=4 2v2: seats 0 & 2 are teammates; seat 2's starter is 36.
  const starts = (s: ReturnType<typeof scenario>, seat = 0) =>
    listLegalMoves(s, seat).flatMap((m) => (m.type === 'start' ? [m.marbleId] : []));

  it('C-023: Joker starts a teammate (control OFF)', () => {
    const s = scenario({ n: 4, hands: { 0: ['JOKER'] } });
    expect(starts(s)).toEqual(['m0-0', 'm2-0']);
    const move = listLegalMoves(s, 0).find((m) => m.type === 'start' && m.marbleId === 'm2-0')!;
    const r = applyMove(s, 0, move, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(marbleById(r.state, 'm2-0').loc).toEqual({ kind: 'track', index: 36 });
  });

  it('C-024: A/K cannot start a teammate (control OFF, not all home)', () => {
    for (const rank of ['A', 'K']) expect(starts(scenario({ n: 4, hands: { 0: [rank] } })), rank).toEqual(['m0-0']);
  });

  it('C-025: A/K/Joker start a teammate (control ON or all home)', () => {
    for (const rank of ['A', 'K', 'JOKER']) {
      const on = scenario({ n: 4, settings: { teammateControl: true }, hands: { 0: [rank] } });
      expect(starts(on), rank).toEqual(['m0-0', 'm2-0']);
      const allHome = scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 'H4'] }, hands: { 0: [rank] } });
      expect(starts(allHome), rank).toEqual(['m2-0']);
    }
  });

  it('C-026: a teammate start goes to the teammate\'s spot; illegal if the teammate\'s own marble is there; anything else is killed', () => {
    const blocked = scenario({ n: 4, marbles: { 2: [36] }, hands: { 0: ['JOKER'] } });
    expect(starts(blocked)).toEqual(['m0-0']);
    const opponent = scenario({ n: 4, marbles: { 1: [36] }, hands: { 0: ['JOKER'] } });
    const move = listLegalMoves(opponent, 0).find((m) => m.type === 'start' && m.marbleId === 'm2-0')!;
    const r = applyMove(opponent, 0, move, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(marbleById(r.state, 'm2-0').loc).toEqual({ kind: 'track', index: 36 });
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'base' });
  });

  it('R-10.1: in Free-for-All the Joker starts only your own marble', () => {
    expect(starts(scenario({ n: 3, settings: { teammateControl: true }, hands: { 0: ['JOKER'] } }))).toEqual(['m0-0']);
  });
});

describe('starting teammates: own marble on the teammate\'s spot', () => {
  it('C-026: starting a teammate kills your own marble sitting on the teammate\'s spot', () => {
    const s = scenario({ n: 4, marbles: { 0: [36] }, hands: { 0: ['JOKER'] } });
    const move = listLegalMoves(s, 0).find((m) => m.type === 'start' && m.marbleId === 'm2-0')!;
    const r = applyMove(s, 0, move, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(marbleById(r.state, 'm2-0').loc).toEqual({ kind: 'track', index: 36 });
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'base' });
  });
});
