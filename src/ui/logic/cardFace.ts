// What each card face shows, per deck (DESIGN-SPEC §3.3, Cards · Retro / Christmas; deck sheets in
// docs/design/assets/cards/). Pure. The art itself comes from the sheets (src/ui/components/Card/).
import type { ThemeAssets } from '../../app/theme/themes';
import type { Card, Color } from '../../session/local/types';

/** A card's own state in the hand. "Someone else is playing" dims the whole hand and belongs to the
 *  hand box (Step 4, 14 frames), not to a card. */
export type HandState = 'normal' | 'selected' | 'cantPlay' | 'burn' | 'received';
export type CardRank = Card['rank'];

/** R-10.9: every rank in the deck, Joker included. */
export const CARD_RANKS: readonly CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'JOKER'];

export interface CardFace {
  /** Corner index text. */
  corner: string;
  /** Key for the centre art. */
  center: string;
  /** Move badge (Christmas and Regal: J ⇄ switch, Joker ★ any, 4 ↩ back, 7 ✂ split). */
  badge: string | null;
}

const NUMBERS = new Set<CardRank>(['2', '3', '4', '5', '6', '7', '8', '9', '10']);

const CLEAN: Partial<Record<CardRank, string>> = { A: 'spoon-medallion', J: 'figure-jack', Q: 'figure-queen', K: 'figure-king', JOKER: 'jester-hat' };
const RETRO: Partial<Record<CardRank, string>> = { A: 'pixel-spoon', J: 'sprite-cap', Q: 'sprite-tiara', K: 'sprite-crown', JOKER: 'sprite-jester' };
const CHRISTMAS: Partial<Record<CardRank, string>> = {
  A: 'star', '4': 'gingerbread', '7': 'candy-cane', J: 'elf', Q: 'mrs-claus', K: 'santa', JOKER: 'reindeer',
};
const CHRISTMAS_BADGES: Partial<Record<CardRank, string>> = { J: '⇄ switch', JOKER: '★ any', '4': '↩ back', '7': '✂ split' };
/** Regal (regal.md §1): flat heraldic court; 2–10 are one big Cinzel numeral. Same move badges as Christmas. */
const REGAL: Partial<Record<CardRank, string>> = { A: 'crown-a', J: 'knight', Q: 'queen', K: 'king', JOKER: 'jester' };

/** `color` doesn't change what a face shows, only how it's painted. */
export function cardFace(card: Pick<Card, 'rank'>, _color: Color, deck: ThemeAssets['deck']): CardFace {
  const r = card.rank;
  switch (deck) {
    case 'none-clean':
      return { corner: r, center: CLEAN[r] ?? `pips-${r}`, badge: null };
    case 'retro':
      return { corner: r === 'JOKER' ? '★' : r, center: RETRO[r] ?? `pixel-rank-${r}`, badge: null };
    case 'christmas':
      return { corner: r === 'JOKER' ? '★' : r, center: CHRISTMAS[r] ?? (NUMBERS.has(r) ? `tree-${r}` : r), badge: CHRISTMAS_BADGES[r] ?? null };
    case 'regal':
      return { corner: r === 'JOKER' ? '★' : r, center: REGAL[r] ?? `numeral-${r}`, badge: CHRISTMAS_BADGES[r] ?? null };
  }
}

const NAMES: Partial<Record<CardRank, string>> = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King', JOKER: 'Joker' };

const STATE_WORDS: Record<HandState, string | null> = {
  normal: null,
  selected: 'selected',
  cantPlay: "can't play",
  burn: 'burn',
  received: 'passed to you',
};

/** Accessible name: "7, Lime", "Joker, Red", "9, Lime, can't play". VoiceOver hears what the eye sees. */
export function cardLabel(card: Pick<Card, 'rank'>, color: Color, state: HandState = 'normal'): string {
  const word = STATE_WORDS[state];
  return `${NAMES[card.rank] ?? card.rank}, ${color}${word ? `, ${word}` : ''}`;
}
