// Test-only bot for the invariant simulation (plan Task 17).
import { resolveBoard } from '../../src/engine/apply';
import { controlledOwners } from '../../src/engine/control';
import { listLegalMoves } from '../../src/engine/legal';
import { randomInt, type Rng } from '../../src/engine/rng';
import { turnStatus } from '../../src/engine/turn';
import type { Move, State } from '../../src/engine/types';

export type BotAction =
  | { kind: 'move'; move: Move }
  | { kind: 'discard'; cardId: string }
  | { kind: 'pass'; cardId: string }
  | { kind: 'timeout' };

export const PROGRESS_RATE = 0.7;
export const TIMEOUT_RATE = 0.02;

/**
 * Sum over the given owners' marbles: base = 0; track = 1 + steps travelled from the
 * owner's starter (0..18n−1); home slot k = 18n + k. Higher = closer to finished.
 */
export function progressScore(s: State, owners: number[]): number {
  const L = s.board.trackLength;
  let score = 0;
  for (const m of s.marbles) {
    if (!owners.includes(m.owner)) continue;
    if (m.loc.kind === 'track') score += 1 + ((m.loc.index - s.board.starter[m.owner]! + L) % L);
    else if (m.loc.kind === 'home') score += L + m.loc.slot;
  }
  return score;
}

/** A legal move after which the seat's (pre-move) controlled owners score higher. */
export function isProgress(s: State, seat: number, move: Move): boolean {
  const owners = controlledOwners(s, seat);
  return progressScore(resolveBoard(s, move).state, owners) > progressScore(s, owners);
}

const pick = <T>(rng: Rng, items: readonly T[]): T => items[randomInt(rng, items.length)]!;

/** One decision for `seat`. Passes and discards are uniform random. */
export function botStep(s: State, seat: number, rng: Rng): BotAction {
  const hand = s.hands[seat]!;
  if (s.phase === 'pass') return { kind: 'pass', cardId: pick(rng, hand).id };
  if (s.settings.turnTimerSeconds !== null && rng.next() < TIMEOUT_RATE) return { kind: 'timeout' };
  const moves = listLegalMoves(s, seat);
  if (moves.length === 0) {
    if (turnStatus(s, seat) !== 'discard') throw new Error('bot: seat to move can neither play nor discard');
    return { kind: 'discard', cardId: pick(rng, hand).id };
  }
  if (rng.next() < PROGRESS_RATE) {
    // Scan in a random order and take the first progress move: still a uniform pick among
    // progress moves, without scoring every option (a 7 can have thousands).
    const order = moves.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = randomInt(rng, i + 1);
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    for (const i of order) if (isProgress(s, seat, moves[i]!)) return { kind: 'move', move: moves[i]! };
  }
  return { kind: 'move', move: pick(rng, moves) };
}
