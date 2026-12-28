import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { beginTurn } from '../src/engine/turn';
import { createSeededRng } from '../src/engine/rng';
import type { Result, State } from '../src/engine/types';
import { scenario } from './helpers/scenario';

const rng = createSeededRng(1);
const ok = (r: Result): State => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe('round flow (§6)', () => {
  it('R-6.3.7: folded seats are skipped; teammates play on', () => {
    // 2v2: seat 0 folded; its teammate seat 2 still plays.
    const s = scenario({ n: 4, marbles: { 1: [30], 2: [50] }, hands: { 1: ['5'], 2: ['5'], 3: ['A'] }, turn: 1 });
    const folded = { ...s, round: { ...s.round, folded: [true, false, false, false] } };
    const t = ok(applyMove(folded, 1, listLegalMoves(folded, 1)[0]!, rng));
    expect(t.turn.seat).toBe(2);
  });

  it('R-6.5 / C-009: the round ends when every hand is empty or folded, then the next round is dealt', () => {
    // Seat 1 plays the last card in anyone's hand.
    const s = scenario({ n: 4, marbles: { 1: [30] }, hands: { 1: ['5'] }, turn: 1 });
    const r = applyMove(s, 1, listLegalMoves(s, 1)[0]!, rng);
    const t = ok(r);
    expect(t.round.number).toBe(s.round.number + 1);
    expect(t.round.dealer).toBe((s.round.dealer + 1) % 4); // R-5.3
    expect(r.ok && r.events).toContainEqual({ type: 'roundStart', number: s.round.number + 1 });
    expect(t.phase).toBe('pass'); // 2v2 starts each round with a pass (R-6.2.5)
  });

  it('R-6.4: a successful move advances the turn clockwise and counts it', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [30] }, hands: { 0: ['5'], 1: ['5'] } });
    const t = ok(applyMove(s, 0, listLegalMoves(s, 0)[0]!, rng));
    expect(t.turn.seat).toBe(1);
    expect(t.turn.number).toBe(s.turn.number + 1);
  });
});

describe('next round (Checkpoint D)', () => {
  it('R-5.3 / R-6.5: in Free-for-All play carries on into the next round from the dealer\'s left', () => {
    // Seat 1 plays the round's last card. Seats with a marble on the track can always discard, so nobody folds.
    const s = scenario({ n: 3, marbles: { 0: [10], 1: [30], 2: [45] }, hands: { 1: ['5'] }, turn: 1 });
    const t = ok(applyMove(s, 1, listLegalMoves(s, 1)[0]!, rng));
    expect(t.round.number).toBe(s.round.number + 1);
    expect(t.phase).toBe('play');
    expect(t.turn.seat).toBe(t.round.leader);
    expect(t.round.leader).toBe((t.round.dealer + 1) % 3);
  });

  it('R-6.3.5: all yours home, playing for a teammate whose marbles are all in base, no starter: fold', () => {
    const s = scenario({ n: 4, marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 1: [30] }, hands: { 0: ['2', '5'], 1: ['5'] } });
    const t = ok(beginTurn(s, rng));
    expect(t.round.folded[0]).toBe(true);
    expect(t.turn.seat).toBe(1);
  });
});

describe('turn-flow safety limit', () => {
  it('R-6.4.4: beginTurn returns a refusal instead of throwing when its step limit is reached', () => {
    // Seat 0 must fold and seats 1–2 are empty, so settling the turn takes several steps.
    const s = scenario({ n: 4, marbles: { 3: [30] }, hands: { 0: ['2'], 3: ['5'] } });
    let r: ReturnType<typeof beginTurn> | undefined;
    expect(() => (r = beginTurn(s, rng, 2))).not.toThrow();
    expect(r!.ok).toBe(false);
    expect(beginTurn(s, rng).ok).toBe(true); // the normal limit is far above any real need
  });
});
