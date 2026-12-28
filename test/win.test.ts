import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { createSeededRng } from '../src/engine/rng';
import { discard, pass, timeout } from '../src/engine/turn';
import type { Move, Result, State } from '../src/engine/types';
import { checkWin } from '../src/engine/win';
import { scenario } from './helpers/scenario';

const rng = createSeededRng(1);
const ok = (r: Result): State => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const homeMove = (s: State, seat: number, marbleId: string) =>
  listLegalMoves(s, seat).find((m) => m.type === 'forward' && m.marbleId === marbleId && m.goHome !== false)!;

// n=3 FFA: seat 0 home entry 52. n=4 2v2: seat 0 entry 70, seat 2 entry 34; seats 0 & 2 are teammates.

describe('winning (§12)', () => {
  it('R-12.2 / C-145: FFA, the first seat with all 4 home wins and the game is over', () => {
    const s = scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', 50], 1: [10] }, hands: { 0: ['3', '5'], 1: ['5'] } });
    expect(checkWin(s)).toBeNull();
    const t = ok(applyMove(s, 0, homeMove(s, 0, 'm0-3'), rng)); // 50 → 52 (entry) → H1
    expect(t.result).toEqual({ kind: 'seat', seat: 0 });
    expect(t.phase).toBe('over');
    expect(t.turn.seat).toBe(0); // the turn does not pass on after a win
    expect(t.turn.number).toBe(s.turn.number);
    expect(checkWin(t)).toEqual({ kind: 'seat', seat: 0 });
  });

  it('R-12.1 / C-146: a team wins only when every teammate is all home; no further moves', () => {
    const notYet = scenario({ n: 4, marbles: { 0: ['H2', 'H3', 'H4', 68], 2: [10], 1: [30] }, hands: { 0: ['3', '5'], 1: ['5'] } });
    const a = ok(applyMove(notYet, 0, homeMove(notYet, 0, 'm0-3'), rng));
    expect(a.result).toBeNull(); // seat 0 is all home, seat 2 is not
    expect(a.phase).not.toBe('over');

    const done = ['H1', 'H2', 'H3', 'H4'] as const;
    const s = scenario({ n: 4, marbles: { 0: ['H2', 'H3', 'H4', 68], 2: [...done], 1: [30] }, hands: { 0: ['3', '5'], 1: ['5'] } });
    const t = ok(applyMove(s, 0, homeMove(s, 0, 'm0-3'), rng));
    expect(t.result).toEqual({ kind: 'team', team: 0, seats: [0, 2] });
    expect(t.phase).toBe('over');
    expect(listLegalMoves({ ...t, turn: { ...t.turn, seat: 1 } }, 1)).toEqual([]);
  });

  it('C-146: a team win completed by moving a teammate\'s marble ends the game for everyone', () => {
    // Seat 0 is all home (so controls seat 2) and takes seat 2's last marble home: 32 → 34 (entry) → H1.
    const done = ['H1', 'H2', 'H3', 'H4'] as const;
    const s = scenario({ n: 4, marbles: { 0: [...done], 2: ['H2', 'H3', 'H4', 32], 1: [30] }, hands: { 0: ['3'], 1: ['5'] } });
    const t = ok(applyMove(s, 0, homeMove(s, 0, 'm2-3'), rng));
    expect(t.result).toEqual({ kind: 'team', team: 0, seats: [0, 2] });
  });

  it('R-12.3 / C-087: a winning 7 counts only when all 7 are used', () => {
    // FFA: the last marble is 6 short of its entry, so the whole 7 takes it to H1.
    const s = scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', 46], 1: [10] }, hands: { 0: ['7'], 1: ['5'] } });
    const seven = listLegalMoves(s, 0).find(
      (m): m is Extract<Move, { type: 'split7' }> => m.type === 'split7' && m.parts.length === 1 && m.parts[0]!.goHome === true,
    )!;
    expect(seven.parts).toEqual([{ marbleId: 'm0-3', steps: 7, goHome: true }]);
    const t = ok(applyMove(s, 0, seven, rng));
    expect(t.result).toEqual({ kind: 'seat', seat: 0 });
  });

  it('R-12.3 / C-087: in a team game a 7 can finish both partners, and the win is checked after the last part', () => {
    // Control OFF: part 1 takes seat 0's last marble home (then seat 0 controls seat 2, C-088);
    // part 2 takes seat 2's last marble home.
    const s = scenario({ n: 4, marbles: { 0: ['H2', 'H3', 'H4', 68], 2: ['H2', 'H3', 'H4', 31], 1: [50] }, hands: { 0: ['7'], 1: ['5'] } });
    const seven = listLegalMoves(s, 0).find(
      (m): m is Extract<Move, { type: 'split7' }> =>
        m.type === 'split7' && m.parts.length === 2 && m.parts[0]!.marbleId === 'm0-3' && m.parts[0]!.goHome === true && m.parts[1]!.marbleId === 'm2-3' && m.parts[1]!.goHome === true,
    )!;
    expect(seven).toBeDefined();
    const t = ok(applyMove(s, 0, seven, rng));
    expect(t.result).toEqual({ kind: 'team', team: 0, seats: [0, 2] });
  });

  it('C-093: a split that finishes the last marble with count left over and no legal remainder is not offered, so it cannot win', () => {
    // FFA: the last marble is 2 short of H1; a 7 would leave 5 with nothing to move.
    const s = scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', 51], 1: [10] }, hands: { 0: ['7'], 1: ['5'] } });
    const sevens = listLegalMoves(s, 0).filter((m) => m.type === 'split7');
    expect(sevens.every((m) => m.type === 'split7' && m.parts.every((p) => !p.goHome))).toBe(true);
    const t = ok(applyMove(s, 0, sevens[0]!, rng));
    expect(t.result).toBeNull();
  });

  it('R-6.4.4: no move, discard, pass or timeout is accepted after the game is over', () => {
    const s = scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', 50], 1: [16], 2: [30] }, hands: { 0: ['3', '5'], 1: ['2', '3'], 2: ['5'] } });
    const over = ok(applyMove(s, 0, homeMove(s, 0, 'm0-3'), rng));
    const before = JSON.stringify(over);
    const at = (seat: number) => ({ ...over, turn: { ...over.turn, seat } });
    expect(applyMove(at(2), 2, { type: 'forward', cardId: over.hands[2]![0]!.id, marbleId: 'm2-0', steps: 5 }, rng).ok).toBe(false);
    expect(discard(at(1), 1, over.hands[1]![0]!.id, rng).ok).toBe(false);
    expect(timeout(at(1), 1, rng).ok).toBe(false);
    expect(pass({ ...over, phase: 'pass' }, 0, over.hands[0]![0]!.id, rng).ok).toBe(false);
    expect(JSON.stringify(over)).toBe(before);
  });
});
