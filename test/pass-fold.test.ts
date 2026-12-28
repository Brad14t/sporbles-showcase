import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { resolvePasses, submitPass } from '../src/engine/pass';
import { createSeededRng } from '../src/engine/rng';
import { beginTurn, discard, turnStatus } from '../src/engine/turn';
import type { Result, State } from '../src/engine/types';
import { scenario } from './helpers/scenario';

// n=4 2v2: seats 0 & 2 vs 1 & 3. Seat 0 starter 0; seat 1 starter 18 (a Blocker there stops seat 0 at 16).
const rng = createSeededRng(1);
const ok = (r: Result): State => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const ranks = (s: State, seat: number) => s.hands[seat]!.map((c) => c.rank);

describe('fold check and discard (§6.3, §6.4)', () => {
  it('C-001: no controllable marble on the track, no home move, no usable starter: fold', () => {
    const s = scenario({ n: 4, marbles: { 1: [30] }, hands: { 0: ['2', '5'], 1: ['3'] } }); // seat 1 can play, so the round goes on
    expect(turnStatus(s, 0)).toBe('fold');
    const r = beginTurn(s, rng);
    const t = ok(r);
    expect(t.round.folded[0]).toBe(true);
    expect(t.hands[0]).toEqual([]);
    expect(t.foldedPile.map((c) => c.rank).sort()).toEqual(['2', '5']);
    expect(r.ok && r.events).toContainEqual({ type: 'fold', seat: 0 });
    expect(t.turn.seat).toBe(1);
  });

  it('C-002: a passed card that is a starter saves you: play normally', () => {
    // Seat 0 holds no starter; seat 2 passes it an Ace.
    let s = scenario({ n: 4, phase: 'pass', hands: { 0: ['2', '3'], 1: ['5', '6'], 2: ['A', '8'], 3: ['9', '10'] } });
    for (const [seat, rank] of [[0, '2'], [1, '5'], [2, 'A'], [3, '9']] as const) {
      s = ok(submitPass(s, seat, s.hands[seat]!.find((c) => c.rank === rank)!.id));
    }
    const t = ok(beginTurn(ok(resolvePasses(s)), rng));
    expect(t.round.folded[0]).toBe(false);
    expect(t.turn.seat).toBe(0);
    expect(turnStatus(t, 0)).toBe('play');
  });

  it('C-003: nothing on the track, but a home marble can move deeper: no fold', () => {
    const s = scenario({ n: 4, marbles: { 0: ['H1'] }, hands: { 0: ['2'] } });
    expect(turnStatus(s, 0)).toBe('play');
  });

  it('C-004: a controllable marble on the track but no legal move: discard one card of your choice', () => {
    // Seat 0 at 16, seat 1's Blocker at 18: a 2 lands on it, a 3 passes it.
    const s = scenario({ n: 4, marbles: { 0: [16], 1: [18] }, hands: { 0: ['2', '3'], 1: ['5'] } });
    expect(turnStatus(s, 0)).toBe('discard');
    const three = s.hands[0]![1]!;
    const r = discard(s, 0, three.id, rng);
    const t = ok(r);
    expect(ranks(t, 0)).toEqual(['2']);
    expect(t.played).toContainEqual(three); // discards are face up (R-5.4)
    expect(r.ok && r.events).toContainEqual({ type: 'discard', seat: 0, cardId: three.id, timeout: false });
    expect(t.turn.seat).toBe(1);
  });

  it('C-005: passing away your only starter, then folding if nothing comes back', () => {
    let s = scenario({ n: 4, phase: 'pass', hands: { 0: ['A', '2'], 1: ['5', '6'], 2: ['3', '8'], 3: ['9', '10'] } });
    for (const [seat, rank] of [[0, 'A'], [1, '5'], [2, '3'], [3, '9']] as const) {
      s = ok(submitPass(s, seat, s.hands[seat]!.find((c) => c.rank === rank)!.id));
    }
    const t = ok(beginTurn(ok(resolvePasses(s)), rng));
    expect(t.round.folded[0]).toBe(true);
  });

  it('C-006: all yours home, teammates\' marbles in base, no starter: fold', () => {
    const s = scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 'H4'] }, hands: { 0: ['2', '5'] } });
    expect(turnStatus(s, 0)).toBe('fold');
  });

  it('C-007: control ON, your marbles in base, teammate has a marble on the track: no fold', () => {
    const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 2: [40] }, hands: { 0: ['5'] } });
    expect(turnStatus(s, 0)).not.toBe('fold');
    // Even when that marble can't move, it is a discard, not a fold.
    const stuck = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 2: [52], 3: [54] }, hands: { 0: ['2', '3'] } });
    expect(turnStatus(stuck, 0)).toBe('discard');
  });

  it('C-008: a folded player\'s turn is skipped', () => {
    // Seat 2 has already folded this round; seat 3 can play. After seat 1 moves, seat 3 is next.
    const s = scenario({ n: 4, marbles: { 1: [30], 3: [60] }, hands: { 1: ['5'], 3: ['5'] }, turn: 1 });
    const folded = { ...s, round: { ...s.round, folded: [false, false, true, false] } };
    const t = ok(applyMove(folded, 1, listLegalMoves(folded, 1)[0]!, rng));
    expect(t.turn.seat).toBe(3);
  });

  it('C-009: every player folds: the round ends and the next deal starts', () => {
    const s = scenario({ n: 3, hands: { 0: ['2'], 1: ['3'], 2: ['5'] } });
    const r = beginTurn(s, rng);
    const t = ok(r);
    expect(t.round.number).toBeGreaterThan(s.round.number);
    // All three fold, then the next round is dealt (its own seats may fold in turn).
    expect(r.ok && r.events.slice(0, 4)).toEqual([
      { type: 'fold', seat: 0 },
      { type: 'fold', seat: 1 },
      { type: 'fold', seat: 2 },
      { type: 'roundStart', number: s.round.number + 1 },
    ]);
  });

  it('C-010: all your marbles killed mid-round, no legal move, no starter: fold on your next turn', () => {
    // Seat 1 kills seat 0's only marble with a 5; seat 0's next turn has no starter and nothing on the track.
    const s = scenario({ n: 4, marbles: { 0: [10], 1: [5] }, hands: { 0: ['2', '3'], 1: ['5', '6'] }, turn: 1 });
    const kill = listLegalMoves(s, 1)[0]!;
    const r = applyMove(s, 1, kill, rng);
    const t = ok(r);
    expect(t.marbles.find((m) => m.id === 'm0-0')!.loc).toEqual({ kind: 'base' });
    // Seats 2 and 3 have empty hands and are skipped; seat 0 folds at the start of its turn.
    expect(t.round.folded[0]).toBe(true);
  });

  it('C-011: you fold, then your teammate starts a marble you would control: you stay folded', () => {
    const s = scenario({ n: 4, settings: { teammateControl: true }, hands: { 0: ['2'], 2: ['A', '5'] } });
    const t = ok(beginTurn(s, rng)); // seat 0 folds; seats 1 has no cards; seat 2 to move
    expect(t.round.folded[0]).toBe(true);
    expect(t.turn.seat).toBe(2);
    const started = ok(applyMove(t, 2, listLegalMoves(t, 2).find((m) => m.type === 'start')!, rng));
    expect(started.round.folded[0]).toBe(true);
  });

  it('C-012: holding a Joker never folds or discards', () => {
    expect(turnStatus(scenario({ n: 4, hands: { 0: ['JOKER', '2'] } }), 0)).toBe('play');
    // Free-for-All (in 2v2 the Joker could also start a teammate): own Blocker on 0, stuck at 16 behind seat 1's Blocker.
    const blocked = scenario({ n: 3, marbles: { 0: [16, 0], 1: [18] }, hands: { 0: ['JOKER'] } });
    expect(turnStatus(blocked, 0)).toBe('play');
    expect(listLegalMoves(blocked, 0).map((m) => m.type)).toEqual(['jokerNothing']);
  });

  it('R-6.3.1: fold is applied at the start of the seat\'s turn and the hand goes to foldedPile', () => {
    // Seat 1 moves; seat 2 then has nothing to do and folds as its turn begins.
    const s = scenario({ n: 4, marbles: { 1: [30] }, hands: { 1: ['5'], 2: ['2', '3'], 3: ['A'] }, turn: 1 });
    const t = ok(applyMove(s, 1, listLegalMoves(s, 1)[0]!, rng));
    expect(t.round.folded).toEqual([false, false, true, false]);
    expect(t.foldedPile.map((c) => c.rank).sort()).toEqual(['2', '3']);
    expect(t.turn.seat).toBe(3);
  });

  it('R-6.4.1: discard is refused while a legal move exists, and off-turn', () => {
    const s = scenario({ n: 4, marbles: { 0: [10] }, hands: { 0: ['2'], 1: ['3'] } });
    expect(discard(s, 0, s.hands[0]![0]!.id, rng).ok).toBe(false);
    expect(discard(s, 1, s.hands[1]![0]!.id, rng).ok).toBe(false);
  });
});
