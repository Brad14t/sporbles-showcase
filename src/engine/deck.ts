// Decks, dealing and reshuffling — RULES.md R-5.1–R-5.3, R-6.2.6, C-167.
import { shuffle, type Rng } from './rng';
import type { Card, GameEvent, Rank, Result, State, Suit } from './types';

const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

/** R-5.1: decks per player count. */
export function decksFor(n: number): 1 | 2 {
  return n === 5 || n === 7 || n === 8 ? 2 : 1;
}

/** 54 cards per deck (52 + 2 Jokers), each with a unique id. */
export function createDeck(decks: number): Card[] {
  const cards: Card[] = [];
  for (let d = 1; d <= decks; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) cards.push({ id: `${d}-${rank}${suit}`, rank, suit, deck: d });
    }
    cards.push({ id: `${d}-JOKER-1`, rank: 'JOKER', suit: null, deck: d });
    cards.push({ id: `${d}-JOKER-2`, rank: 'JOKER', suit: null, deck: d });
  }
  return cards;
}

/**
 * Starts the next round (§6): rotates the dealer (R-5.3; not before round 1),
 * reshuffles every card if the draw pile can't give each player a full 4-card
 * hand (R-5.2, C-167), then deals 5 right after a reshuffle and 4 otherwise.
 * Together these reproduce the R-5.1 hand-pattern table for every player count.
 */
export function startRound(state: State, rng: Rng): Result {
  const n = state.settings.playerCount;
  if (state.hands.some((h) => h.length > 0)) {
    return { ok: false, reason: 'cannot start a round while hands still hold cards' };
  }
  const events: GameEvent[] = [];

  let drawPile = state.drawPile;
  let played = state.played;
  let foldedPile = state.foldedPile;
  let handSize: 4 | 5 = 4;

  if (drawPile.length < 4 * n) {
    const pool = [...drawPile, ...played, ...foldedPile];
    if (pool.length > 0) events.push({ type: 'reshuffle' });
    drawPile = shuffle(pool.length > 0 ? pool : createDeck(decksFor(n)), rng);
    played = [];
    foldedPile = [];
    handSize = 5;
  }

  const number = state.round.number + 1;
  const dealer = number === 1 ? state.round.dealer : (state.round.dealer + 1) % n;
  const leader = (dealer + 1) % n;

  // Deal one card at a time, starting with the leader.
  const hands: Card[][] = Array.from({ length: n }, () => []);
  let top = 0;
  for (let i = 0; i < handSize; i++) {
    for (let k = 0; k < n; k++) hands[(leader + k) % n]!.push(drawPile[top++]!);
  }
  drawPile = drawPile.slice(top);

  events.push({ type: 'roundStart', number });
  const teamMode = state.settings.mode !== 'FFA';
  return {
    ok: true,
    events,
    state: {
      ...state,
      drawPile,
      hands,
      played,
      foldedPile,
      phase: teamMode ? 'pass' : 'play', // R-6.2.5, R-6.2.6
      round: {
        number,
        dealer,
        leader,
        handSize,
        folded: Array.from({ length: n }, () => false),
        passes: Array.from({ length: n }, () => null),
        passTimedOut: Array.from({ length: n }, () => false),
        lastActor: null, // R-5.3: a new round starts with no one having played (addendum A1)
      },
      turn: { ...state.turn, seat: leader },
    },
  };
}
