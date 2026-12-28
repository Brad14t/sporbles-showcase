// Card markup from the generated decks (Task 3.1). Pure.
import type { ThemeAssets } from '../../../app/theme/themes';
import type { Color } from '../../../session/local/types';
import type { CardRank } from '../../logic/cardFace';
import type { DeckData } from './deckData';
import { DECK as CHRISTMAS } from './decks/christmas';
import { DECK as NONE_CLEAN } from './decks/none-clean';
import { DECK as REGAL } from './decks/regal';
import { DECK as RETRO } from './decks/retro';
import type { CardLook, OverlayState, Size } from './extractDeck';

export type DeckId = ThemeAssets['deck'];

export const DECKS: Record<DeckId, DeckData> = { 'none-clean': NONE_CLEAN, retro: RETRO, christmas: CHRISTMAS, regal: REGAL };

/** `idSuffix` keeps SVG ids unique when the same card shows twice on a screen. */
export function faceHtml(deck: DeckId, key: CardRank | 'back', color: Color, idSuffix: string): string {
  const d = DECKS[deck];
  const palette = d.palettes[color];
  const face = deck === 'retro' && key === 'JOKER' ? biggerRetroJokerStar(d.faces[key]) : d.faces[key];
  return face.replace(/\{\{(\w+)\}\}/g, (_, k: string) => (k === 'id' ? idSuffix : palette[Number(k)]!));
}

/** Blake, 2026-12-05 (decided difference from the deck sheet): the Retro Joker's corner star at 20 px, not 12. */
const biggerRetroJokerStar = (html: string) => html.replace(/font-size: 12px; line-height: 1; (color: [^"]*">★)/g, 'font-size: 20px; line-height: 1; $1');

/** Widest card that still counts as a hand card (hand cards are 58 px: 09 frames). */
export const HAND_LOOK_MAX_WIDTH = 72;

/** Blake, 2026-12-04: cards at hand size follow the board frames (09/13); bigger cards the deck sheet. */
export function cardLook(width: number): CardLook {
  return width <= HAND_LOOK_MAX_WIDTH ? 'hand' : 'large';
}

/**
 * R-6.4.4, Blake 2026-12-04 (replaces the Step 3 guess): at hand size a card that can't be played looks as
 * in each theme's 09 frame — the frame's own wrapper opacity and filter, no overlay art.
 */
export const HAND_CANT_PLAY: Record<DeckId, { opacity: number; filter: string }> = {
  'none-clean': { opacity: 0.38, filter: 'grayscale(0.6)' },
  retro: { opacity: 0.38, filter: 'grayscale(0.6)' },
  christmas: { opacity: 0.55, filter: 'saturate(0.4) brightness(1.15) blur(0.3px)' },
  // Regal draws can't play on the face (grey face, ink at 45 %: card.css), never as a filter on the scaled card.
  regal: { opacity: 1, filter: 'none' },
};

/** A state the frames don't draw at hand size falls back to the sheet's art, scaled. Can't play is drawn
 *  by the 09 frames (HAND_CANT_PLAY), so at hand size it has none. */
export function overlay(deck: DeckId, look: CardLook, state: OverlayState): { html: string; size: Size } | null {
  if (look === 'hand' && state === 'cantPlay') return null;
  for (const l of look === 'hand' ? (['hand', 'large'] as const) : (['large'] as const)) {
    const o = DECKS[deck].overlays[l];
    const html = o.html[state];
    if (html) return { html, size: o.size };
  }
  return null;
}

export function overlayHtml(deck: DeckId, look: CardLook, state: OverlayState): string | null {
  return overlay(deck, look, state)?.html ?? null;
}
