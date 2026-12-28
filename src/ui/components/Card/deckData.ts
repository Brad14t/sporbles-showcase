// Shape of a generated deck (src/ui/components/Card/decks/*.ts, from scripts/gen-card-decks.ts).
import type { Color } from '../../../session/local/types';
import type { CardRank } from '../../logic/cardFace';
import type { CardLook, Overlays, Size } from './extractDeck';

export interface DeckData {
  /** Size each face is drawn at; the Card component scales it. */
  size: Size;
  backSize: Size;
  /** Markup per rank and back, with {{n}} palette slots and {{id}} for SVG ids. */
  faces: Record<CardRank | 'back', string>;
  /** Slot values per colour. */
  palettes: Record<Color, string[]>;
  /** Hand-state art: hand size (board frames) and large (deck sheet). */
  overlays: Record<CardLook, Overlays>;
}
