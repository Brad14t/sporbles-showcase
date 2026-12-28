// Easy bot — bots-easy spec, RULES.md R-15.5 ("random legal moves"). Pure and synchronous: no timers,
// React or session. It sees only its own SeatView, its legalMoves and its own rng (§2, §5).
import { createSeededRng, type Move, type Rng, type SeatView } from '../engine/index';
import { COLORS, type Color } from '../lobby/colorFight';

export type BotAction =
  | { kind: 'move'; move: Move } // a Move taken from legalMoves, unchanged
  | { kind: 'discard'; cardId: string }
  | { kind: 'pass'; cardId: string };

/** Same mapping as the engine's randomInt, which the engine index doesn't export (§5). */
const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng.next() * items.length)]!;

/**
 * bots-easy §3.1: what is due, read from the view.
 * - pass phase, no pick yet, cards in hand → pass a random own card (R-6.2.1, R-6.2.3);
 * - its play turn with legal moves → a random card, then a random move of that card (§3.2, Q1; R-6.4.2:
 *   never a discard while a move exists; Joker "do nothing" is just one of the Joker's moves, R-10.1, Q2);
 * - its play turn with none → discard a random own card (R-6.4.1, C-004);
 * - anything else → null. Folding is never a bot decision: the engine does it (R-6.3.7).
 * Reads only its own hand (R-5.4), never another seat's hand, drawCount or foldedCount.
 */
export function easyDecide(view: SeatView, seat: number, legalMoves: Move[], rng: Rng): BotAction | null {
  if (view.result || view.phase === 'over') return null;
  const own = view.hands[seat];
  const hand = Array.isArray(own) ? own : [];
  if (view.phase === 'pass') {
    if (view.round.myPass !== null || hand.length === 0) return null;
    return { kind: 'pass', cardId: pick(hand, rng).id };
  }
  if (view.turn.seat !== seat) return null;
  if (legalMoves.length > 0) {
    const byCard = new Map<string, Move[]>(); // first-appearance order (§3.2)
    for (const m of legalMoves) {
      let group = byCard.get(m.cardId);
      if (!group) byCard.set(m.cardId, (group = []));
      group.push(m);
    }
    const moves = pick([...byCard.values()], rng);
    return { kind: 'move', move: pick(moves, rng) };
  }
  if (hand.length === 0) return null;
  return { kind: 'discard', cardId: pick(hand, rng).id };
}

/** R-15.4 (Q7): bots always vote no, at once. They never start a vote. */
export function easyVote(): false {
  return false;
}

/** FNV-1a over the five 32-bit ints, each as 4 little-endian bytes (§5 `mix`). */
function mix(...ints: number[]): number {
  let h = 0x811c9dc5;
  for (const v of ints) {
    for (let b = 0; b < 4; b++) {
      h ^= (v >>> (8 * b)) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h;
}

/**
 * bots-easy §5: a fresh rng per decision, keyed by the position (one actor per play turn, one pick per
 * seat per pass phase), so a choice never depends on timing or call order. phaseCode: 0 pass, 1 play.
 * Never the game rng.
 */
export function botRng(botSeed: number, seat: number, round: number, turn: number, phaseCode: 0 | 1): Rng {
  return createSeededRng(mix(botSeed, seat, round, turn, phaseCode));
}

/** bots-easy §3.6 (Q3): fixed names by bot index; 7 = the most bots (n = 8). */
export const BOT_NAMES = ['Pip', 'Dot', 'Ziggy', 'Bingo', 'Rusty', 'Clank', 'Nova'] as const;

/**
 * R-2.3, bots-easy §3.6: every seat but the human's is a bot. Bots take the next colour in COLORS
 * order that isn't the human's, so there is never a colour conflict.
 */
export function botSeats(humanSeat: number, humanColor: Color, n: number): { seat: number; name: string; color: Color }[] {
  const colors = COLORS.filter((c) => c !== humanColor);
  const seats = Array.from({ length: n }, (_, s) => s).filter((s) => s !== humanSeat);
  return seats.map((seat, i) => ({ seat, name: BOT_NAMES[i]!, color: colors[i]! }));
}
