import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { submitPass } from '../src/engine/pass';
import { createSeededRng } from '../src/engine/rng';
import { timeout } from '../src/engine/turn';
import type { Move, Result, State } from '../src/engine/types';
import { scenario } from './helpers/scenario';

describe('app-facing engine rules (§13 H)', () => {
  it('C-162: A, K, J, Joker, 7 splits and the home fit are each listed as separate options', () => {
    const types = (rank: string, marbles: (number | 'base')[]) => {
      const s = scenario({ n: 4, marbles: { 0: marbles, 1: [40] }, hands: { 0: [rank] } });
      return listLegalMoves(s, 0).map((m) => m.type).sort();
    };
    expect(types('A', [5])).toEqual(['forward', 'start']);
    expect(types('K', [5])).toEqual(['forward', 'start']);
    expect(types('J', [5])).toEqual(['forward', 'switch']);
    expect(types('JOKER', [5])).toEqual(['jokerNothing', 'start', 'start']); // 2v2: own start + teammate start (C-023)
    expect(types('7', [5, 20]).length).toBeGreaterThan(1);
    // Home fit with HOME_LOCK OFF: two forward options for one card and marble.
    const home = scenario({ n: 4, marbles: { 1: [13] }, hands: { 1: ['5'] }, turn: 1 });
    expect(listLegalMoves(home, 1).map((m) => (m.type === 'forward' ? m.goHome : null)).sort()).toEqual([false, true]);
  });
});

describe('timeouts and rejected moves (§13 H, R-6.4.4)', () => {
  const rng = () => createSeededRng(7);
  const ok = (r: Result): State => {
    if (!r.ok) throw new Error(r.reason);
    return r.state;
  };

  it('C-163 / C-165: timeout discards a random card', () => {
    const s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, marbles: { 0: [10], 1: [30] }, hands: { 0: ['2', '3', '5'], 1: ['5'] } });
    const r = timeout(s, 0, rng());
    const t = ok(r);
    expect(t.hands[0]).toHaveLength(2);
    const gone = s.hands[0]!.find((c) => !t.hands[0]!.some((x) => x.id === c.id))!;
    expect(t.played).toContainEqual(gone);
    expect(r.ok && r.events).toContainEqual({ type: 'discard', seat: 0, cardId: gone.id, timeout: true });
    expect(t.turn.seat).toBe(1);
    // Same seed, same card.
    expect(ok(timeout(s, 0, rng())).hands[0]).toEqual(t.hands[0]);
  });

  it('C-174: a pass-phase timeout passes a random card', () => {
    const s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, phase: 'pass', hands: { 0: ['A', '2'], 1: ['3', '5'], 2: ['6', '8'], 3: ['9', '10'] } });
    const r = timeout(s, 0, rng());
    const t = ok(r);
    expect(s.hands[0]!.map((c) => c.id)).toContain(t.round.passes[0]);
    expect(r.ok && r.events).toContainEqual({ type: 'pass', seat: 0, timeout: true });
    expect(t.phase).toBe('pass'); // others haven't picked yet
  });

  it('C-174: the last pass-phase timeout resolves the passes and play begins', () => {
    let s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, phase: 'pass', marbles: { 0: [10], 1: [30], 2: [50], 3: [60] }, hands: { 0: ['A', '2'], 1: ['3', '5'], 2: ['6', '8'], 3: ['9', '10'] } });
    for (const seat of [1, 2, 3]) s = ok(submitPass(s, seat, s.hands[seat]![0]!.id));
    const t = ok(timeout(s, 0, rng()));
    expect(t.phase).toBe('play');
    expect(t.hands.every((h) => h.length === 2)).toBe(true);
  });

  it('C-175: a timeout discards even when a Joker is held', () => {
    const s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, hands: { 0: ['JOKER'] , 1: ['5'] }, marbles: { 1: [30] } });
    const t = ok(timeout(s, 0, rng()));
    expect(t.hands[0]).toEqual([]);
    expect(t.played.map((c) => c.rank)).toContain('JOKER');
  });

  it('R-6.4.4: applyMove rejects off-turn, unknown-card, folded-seat, pass-phase and post-game moves unchanged', () => {
    const s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, marbles: { 0: [3], 1: [30] }, hands: { 0: ['5'], 1: ['5'] } });
    const mine = listLegalMoves(s, 0)[0]!;
    const theirs = { type: 'forward', cardId: s.hands[1]![0]!.id, marbleId: 'm1-0', steps: 5 } as const;
    const cases: [State, number, Move][] = [
      [s, 1, theirs], // off-turn
      [s, 0, { ...mine, cardId: 'nope' } as Move], // unknown card
      [{ ...s, round: { ...s.round, folded: [true, false, false, false] } }, 0, mine], // folded seat
      [{ ...s, phase: 'pass' }, 0, mine], // pass phase
      [{ ...s, phase: 'over', result: { kind: 'seat', seat: 1 } }, 0, mine], // game over
    ];
    for (const [state, seat, move] of cases) {
      const before = JSON.stringify(state);
      expect(applyMove(state, seat, move, rng()).ok).toBe(false);
      expect(JSON.stringify(state)).toBe(before);
    }
    expect(timeout({ ...s, phase: 'over', result: { kind: 'seat', seat: 1 } }, 0, rng()).ok).toBe(false);
    expect(timeout(s, 1, rng()).ok).toBe(false); // not seat 1's turn
  });
});

describe('no undo (C-161)', () => {
  it('C-161: index.ts exports no undo, and a resolved move cannot be re-applied', async () => {
    const engine = await import('../src/engine/index');
    expect(Object.keys(engine).filter((k) => /undo|revert|rollback/i.test(k))).toEqual([]);
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [30] }, hands: { 0: ['5', '6'], 1: ['5'] } });
    const move = listLegalMoves(s, 0).find((m) => m.type === 'forward' && m.steps === 5)!;
    const r = applyMove(s, 0, move, createSeededRng(1));
    if (!r.ok) throw new Error(r.reason);
    expect(applyMove({ ...r.state, turn: { ...r.state.turn, seat: 0 } }, 0, move, createSeededRng(1)).ok).toBe(false);
  });
});
