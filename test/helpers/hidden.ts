// Hidden-card helpers for the bot-level tests (R-5.4). Small scenario edits only, no play.
import { createSeededRng, type Rank, type State } from '../../src/engine/index';

/** Every card outside `seat`'s hand and the face-up pile, dealt again at random into the same places and counts. */
export function reshuffleHidden(s: State, seat: number, seed: number): State {
  const rng = createSeededRng(seed);
  const hidden = [...s.drawPile, ...s.foldedPile, ...s.hands.flatMap((h, i) => (i === seat ? [] : h))];
  for (let i = hidden.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [hidden[i], hidden[j]] = [hidden[j]!, hidden[i]!];
  }
  const take = (n: number) => hidden.splice(0, n);
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === seat ? h : take(h.length))),
    drawPile: take(s.drawPile.length),
    foldedPile: take(s.foldedPile.length),
  };
}

/** Moves every card of `ranks` (each listed rank, all copies) from the draw pile to the face-up pile. */
export function playAll(s: State, ranks: Rank[]): State {
  const out = s.drawPile.filter((c) => ranks.includes(c.rank));
  return { ...s, drawPile: s.drawPile.filter((c) => !ranks.includes(c.rank)), played: [...s.played, ...out] };
}

/** Deals `count` cards from the top of the draw pile to each seat in `seats` (hidden hands for the other players). */
export function dealHidden(s: State, seats: number[], count: number): State {
  const draw = [...s.drawPile];
  const hands = s.hands.map((h, i) => (seats.includes(i) ? [...h, ...draw.splice(0, count)] : h));
  return { ...s, hands, drawPile: draw };
}
