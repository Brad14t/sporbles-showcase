import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { resolvePasses } from '../src/engine/pass';
import { createSeededRng } from '../src/engine/rng';
import { newGame } from '../src/engine/setup';
import { discard, pass, timeout, turnStatus } from '../src/engine/turn';
import type { Result, Settings, State } from '../src/engine/types';
import { scenario } from './helpers/scenario';

const ok = (r: Result): State => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const ffa = (n: number): Settings => ({ playerCount: n, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null });

describe('turn flow entry points (Checkpoint D)', () => {
  it('R-6.3.1: newGame settles the first turn, so the seat to move never has to fold', () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = newGame(ffa(3), createSeededRng(seed));
      expect(turnStatus(s, s.turn.seat), `seed ${seed}`).not.toBe('fold');
      expect(s.round.folded[s.turn.seat]).toBe(false);
    }
  });

  it('R-6.2.1 / R-6.3.1: pass resolves on the last pick and settles the first turn', () => {
    // 2v2: the leader (seat 0) ends up with nothing to do and must fold once play begins.
    let s = scenario({ n: 4, phase: 'pass', marbles: { 1: [30] }, hands: { 0: ['A', '2'], 1: ['3', '5'], 2: ['6', '8'], 3: ['9', '10'] } });
    const rng = createSeededRng(1);
    for (const seat of [0, 1, 2]) s = ok(pass(s, seat, s.hands[seat]![0]!.id, rng));
    expect(s.phase).toBe('pass');
    const r = pass(s, 3, s.hands[3]![0]!.id, rng);
    const t = ok(r);
    expect(t.phase).toBe('play');
    expect(t.round.folded[0]).toBe(true); // received the 6, still no starter: folds at once
    expect(t.turn.seat).toBe(1);
    expect(r.ok && r.events).toContainEqual({ type: 'passesResolved' });
  });

  it('C-174: the last pass-phase timeout settles the first turn too', () => {
    let s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, phase: 'pass', marbles: { 1: [30] }, hands: { 0: ['A', '2'], 1: ['3', '5'], 2: ['6', '8'], 3: ['9', '10'] } });
    const rng = createSeededRng(1);
    for (const seat of [1, 2, 3]) s = ok(pass(s, seat, s.hands[seat]![0]!.id, rng));
    const t = ok(timeout(s, 0, createSeededRng(4)));
    expect(t.phase).toBe('play');
    expect(turnStatus(t, t.turn.seat)).not.toBe('fold');
  });

  it('C-163: a rejected timeout does not use up any randomness', () => {
    const s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, marbles: { 0: [10] }, hands: { 0: ['2'], 1: ['3'] } });
    const used = createSeededRng(9);
    expect(timeout(s, 1, used).ok).toBe(false); // not seat 1's turn
    const fresh = createSeededRng(9);
    expect(used.next()).toBe(fresh.next());
  });

  it('R-6.3.7: discard and timeout are refused for a seat that must fold', () => {
    const s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, marbles: { 1: [30] }, hands: { 0: ['2', '5'], 1: ['3'] } }); // seat 0 should fold
    expect(discard(s, 0, s.hands[0]![0]!.id, createSeededRng(1)).ok).toBe(false);
    expect(timeout(s, 0, createSeededRng(1)).ok).toBe(false);
  });

  it('R-5.4: after a discard the last move is cleared, not left showing the previous move', () => {
    // Seat 1 moves (setting turn.last); seat 0 is stuck at 16 behind seat 1's Blocker and must discard.
    const s = scenario({ n: 4, marbles: { 0: [16], 1: [18, 30] }, hands: { 0: ['2', '3'], 1: ['5', '6'] }, turn: 1 });
    const rng = createSeededRng(1);
    const moved = ok(applyMove(s, 1, listLegalMoves(s, 1).find((m) => m.type === 'forward' && m.marbleId === 'm1-1')!, rng));
    expect(moved.turn.seat).toBe(0);
    expect(moved.turn.last?.seat).toBe(1);
    const t = ok(discard(moved, 0, moved.hands[0]![0]!.id, rng));
    expect(t.turn.last).toBeNull();
  });

  it('R-6.2.6: resolvePasses on a Free-for-All state is refused, not thrown', () => {
    const s = scenario({ n: 3, phase: 'pass', hands: { 0: ['A'] } });
    expect(() => resolvePasses(s)).not.toThrow();
    expect(resolvePasses(s).ok).toBe(false);
  });
});
