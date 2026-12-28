// Color fight — RULES.md R-2.3, C-176, C-177. A pure lobby module: it never sees game state (spec v1.0 §5).
// Phase 4 runs it when the host taps Start, before newGame, with its own rng (never the game's).
import { shuffle, type Rng } from '../engine/rng';

/** R-2.3: the color list, in rulebook order. Conflicts settle in this order. */
export const COLORS = ['Red', 'Orange', 'Lemon', 'Lime', 'Cyan', 'Royal', 'Magenta', 'Brown'] as const;
export type Color = (typeof COLORS)[number];

/** `id` is the player's user ID (R-3.4). */
export interface LobbyPlayer {
  id: string;
  color: Color;
}
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export interface Draw {
  playerId: string;
  rank: Rank;
}
/** `rounds[0]` is everyone in the conflict; each later round is the players tied for the top of the round before. */
export interface Fight {
  color: Color;
  rounds: Draw[][];
  keeper: string;
  mustRepick: string[];
}
/** `mustRepick` lists every repicker: fights in COLORS order, each in draw order. */
export interface FightResult {
  fights: Fight[];
  mustRepick: string[];
}
export interface FightDeck {
  cards: Rank[];
}

const RANKS: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10];

/** A shuffled deck of number cards 2–10 in four suits: 36 cards, so ties can happen (spec v1.0 §8 Q1). */
export function newFightDeck(rng: Rng): FightDeck {
  return { cards: shuffle(RANKS.flatMap((r) => [r, r, r, r]), rng) };
}

/** Takes the top card. An empty deck is replaced by a fresh shuffled one first. */
export function drawCard(deck: FightDeck, rng: Rng): { rank: Rank; deck: FightDeck } {
  const from = deck.cards.length > 0 ? deck : newFightDeck(rng);
  return { rank: from.cards[0]!, deck: { cards: from.cards.slice(1) } };
}

function validate(players: readonly LobbyPlayer[]): void {
  const ids = new Set<string>();
  for (const pl of players) {
    if (ids.has(pl.id)) throw new RangeError(`colorFight: duplicate player id ${pl.id}`);
    ids.add(pl.id);
    if (!(COLORS as readonly string[]).includes(pl.color)) throw new RangeError(`colorFight: unknown color ${pl.color}`);
  }
}

/**
 * Every color held by two or more players, in COLORS order, each with its players in input (draw) order.
 * Throws RangeError on a duplicate player id or an unknown color.
 */
export function findConflicts(players: readonly LobbyPlayer[]): { color: Color; playerIds: string[] }[] {
  validate(players);
  return COLORS.map((color) => ({ color, playerIds: players.filter((pl) => pl.color === color).map((pl) => pl.id) })).filter(
    (c) => c.playerIds.length >= 2,
  );
}

/** One conflict: everyone draws; while the top is tied, only the tied players draw again (C-176, C-177). */
function fight(color: Color, playerIds: string[], rng: Rng): Fight {
  let deck = newFightDeck(rng);
  const rounds: Draw[][] = [];
  let drawing = playerIds;
  for (;;) {
    const round: Draw[] = drawing.map((playerId) => {
      const d = drawCard(deck, rng);
      deck = d.deck;
      return { playerId, rank: d.rank };
    });
    rounds.push(round);
    const top = Math.max(...round.map((d) => d.rank));
    drawing = round.filter((d) => d.rank === top).map((d) => d.playerId);
    if (drawing.length === 1) break;
  }
  const keeper = drawing[0]!;
  return { color, rounds, keeper, mustRepick: playerIds.filter((id) => id !== keeper) };
}

/**
 * R-2.3: settles every shared color. Players are passed in the order they drew (tap order, spec v1.0 §8 Q2).
 * Throws RangeError on a duplicate player id or an unknown color.
 */
export function runColorFight(players: readonly LobbyPlayer[], rng: Rng): FightResult {
  const fights = findConflicts(players).map((c) => fight(c.color, c.playerIds, rng));
  return { fights, mustRepick: fights.flatMap((f) => f.mustRepick) };
}

/**
 * Colors a repicker may choose: those not held by any player outside `mustRepick` (everyone else keeps their
 * color, keepers included). Repickers choose one at a time: after each pick, update that player's color AND
 * remove them from `mustRepick` (pass only those who have not repicked yet), or two repickers could take the
 * same color (R-2.3). Throws RangeError on a duplicate player id or an unknown color.
 */
export function availableColors(players: readonly LobbyPlayer[], mustRepick: readonly string[]): Color[] {
  validate(players);
  const held = new Set(players.filter((pl) => !mustRepick.includes(pl.id)).map((pl) => pl.color));
  return COLORS.filter((c) => !held.has(c));
}
