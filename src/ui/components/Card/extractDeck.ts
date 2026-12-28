// Reads a deck sheet (docs/design/assets/cards/deck--*.html) into per-card markup and hand-state art.
// Used by scripts/gen-card-decks.ts and test/ui-card-face.test.ts only; the app imports the generated decks.
// Pure string work: no DOM, no Node APIs. Imports only cardFace.ts (with its extension), so Node can run
// the generator straight from the .ts files.
import type { Color } from '../../../lobby/colorFight';
import { CARD_RANKS, type CardRank } from '../../logic/cardFace.ts';

export type DeckId = 'none-clean' | 'retro' | 'christmas' | 'regal';
export type OverlayState = 'burn' | 'cantPlay' | 'received';

export interface Size {
  w: number;
  h: number;
}

export type CardLook = 'hand' | 'large';

export interface Overlays {
  /** Size the art is drawn at. */
  size: Size;
  html: Partial<Record<OverlayState, string>>;
}

export interface ExtractedDeck {
  /** Size each face is drawn at on the sheet. */
  size: Size;
  /** `${rank}|${color}`; No theme / Clean also has `back|${color}`. */
  cards: Map<string, string>;
  /** Retro and Christmas: one back for every colour. */
  back: string | null;
  backSize: Size;
  /** Art layered over a card in a hand state. `hand`: the 13 Discard frame at 58 px (Blake, 2026-12-04: the
   *  board frames win in the hand). `large`: the deck sheet's own hand-state examples. */
  overlays: Record<CardLook, Overlays>;
  /** `@keyframes card-*` used by the overlays and by the state styles in card.css. */
  keyframes: string[];
}

/** Every animation in the card art is renamed card-<name>, so it can't clash with a screen's keyframes. */
export const ANIMATION_PREFIX = 'card-';

/** Index just past the element that opens at `start` (balanced on `tag`). */
export function elementEnd(src: string, start: number, tag = 'div'): number {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    depth += m[1] === '' ? 1 : -1;
    if (depth === 0) return re.lastIndex;
  }
  throw new Error(`unbalanced <${tag}> at ${start}`);
}

const element = (src: string, start: number) => src.slice(start, elementEnd(src, start));

function allElements(src: string, opening: string, from = 0): string[] {
  const out: string[] = [];
  for (let i = src.indexOf(opening, from); i >= 0; i = src.indexOf(opening, i + 1)) out.push(element(src, i));
  return out;
}

function after(src: string, marker: string): number {
  const i = src.indexOf(marker);
  if (i < 0) throw new Error(`marker not found: ${marker}`);
  return i;
}

/** Children of an element after its first `skip` child <div>s (the face), as markup. */
function afterChildren(el: string, skip: number): string {
  let i = el.indexOf('>') + 1;
  for (let k = 0; k < skip; k++) {
    i = el.indexOf('<div', i);
    i = elementEnd(el, i);
  }
  return el.slice(i, el.lastIndexOf('</div>'));
}

const renameAnimations = (html: string) => html.replace(/animation: ([a-z]+)/g, `animation: ${ANIMATION_PREFIX}$1`);

function keyframes(src: string, names: readonly string[]): string[] {
  return names.map((n) => {
    const m = new RegExp(`@keyframes ${n}\\{(?:[^{}]*\\{[^{}]*\\})*[^{}]*\\}`).exec(src);
    if (!m) throw new Error(`keyframes ${n} not found`);
    return m[0].replace(`@keyframes ${n}`, `@keyframes ${ANIMATION_PREFIX}${n}`);
  });
}

const animationNames = (html: string) => [...new Set([...html.matchAll(new RegExp(`animation: ${ANIMATION_PREFIX}([a-z]+)`, 'g'))].map((m) => m[1]!))];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Retro, Christmas and Regal sheets have one row per colour, labelled with its name, holding the 14 faces in CARD_RANKS order. */
function grid(src: string, opening: string, labelClose = '</span>'): Map<string, string> {
  const cards = new Map<string, string>();
  const rows = [...src.matchAll(new RegExp(`>([A-Z][a-z]+)${labelClose}${escapeRe(opening)}`, 'g'))];
  if (rows.length !== 8) throw new Error(`expected 8 colour rows, found ${rows.length}`);
  for (const row of rows) {
    let i = row.index + row[0].length - opening.length;
    for (const r of CARD_RANKS) {
      i = src.indexOf(opening, i);
      const end = elementEnd(src, i);
      cards.set(`${r}|${row[1] as Color}`, src.slice(i, end));
      i = end;
    }
  }
  return cards;
}

const CLEAN_NAMES: Record<string, CardRank | 'back'> = { Ace: 'A', Jack: 'J', Queen: 'Q', King: 'K', Joker: 'JOKER', 'Card back': 'back' };

/** Burn at hand size: the ember (or hearth) edge and sparks around the first card in the 13 Discard frame. */
function handBurn(frame: string): { overlays: Overlays; keyframes: string[] } {
  const start = /<div style="position: relative; border-radius: 8px; animation: ([a-z]+)/.exec(frame);
  if (!start) throw new Error('13 Discard frame: no burning card');
  const burn = renameAnimations(afterChildren(element(frame, start.index), 1));
  return { overlays: { size: { w: 58, h: 81.1 }, html: { burn } }, keyframes: keyframes(frame, [start[1]!, ...animationNames(burn)]) };
}

function noneClean(src: string, discardFrame: string): ExtractedDeck {
  const cards = new Map<string, string>();
  const re = /<div role="img" aria-label="([^"]*)"/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    const [name, color] = m[1]!.split(', ') as [string, Color];
    const rank = CLEAN_NAMES[name] ?? CLEAN_NAMES[name.replace(' of spoon', '')] ?? name.replace(' of spoon', '');
    // The accessible name comes from the Card component, not the art.
    cards.set(`${rank}|${color}`, element(src, m.index).replace(/ role="img" aria-label="[^"]*"/, ''));
  }
  // The sheet has no hand states: every size uses the board frames' art.
  const hand = handBurn(discardFrame);
  return {
    size: { w: 180, h: 252 },
    cards,
    back: null,
    backSize: { w: 180, h: 252 },
    overlays: { hand: hand.overlays, large: hand.overlays },
    keyframes: hand.keyframes,
  };
}

function retro(src: string, discardFrame: string): ExtractedDeck {
  const face = '<div style="position: relative; width: 90px; height: 126px;  filter: drop-shadow(0 0 5px #';
  const back = element(src, src.indexOf('<div style="position: relative; width: 90px; height: 126px; filter: drop-shadow(0 0 5px #FFD23F)', after(src, 'BACK')));
  // Hand states: NORMAL, SELECTED, CAN'T PLAY, BURN, RECEIVED. Only BURN adds art (the rest are filters, in card.css).
  const states = allElements(src, '<div style="position: relative; width: 90px; height: 126px;', after(src, 'HAND STATES'));
  const burn = renameAnimations(afterChildren(states[3]!, 2));
  const hand = handBurn(discardFrame);
  return {
    size: { w: 90, h: 126 },
    cards: grid(src, face),
    back,
    backSize: { w: 90, h: 126 },
    overlays: { hand: hand.overlays, large: { size: { w: 90, h: 126 }, html: { burn } } },
    keyframes: [...hand.keyframes, ...keyframes(src, animationNames(burn))],
  };
}

function christmas(src: string, discardFrame: string): ExtractedDeck {
  const face = '<div style="position: relative; width: 104px; height: 146px; flex-shrink: 0; box-shadow: 0 3px 8px';
  const back = element(src, src.indexOf('<div style="position: relative; width: 150px; height: 210px; border-radius: 14px;', after(src, '>Back<')));
  // In your hand: Selected, Can't play, Burn, Received, each a 150 × 210 card.
  const states = allElements(src, '<div style="position: relative; width: 150px; height: 210px; flex-shrink: 0;', after(src, 'In your hand'));
  const [, cantPlay, burn, received] = states.map((s) => renameAnimations(afterChildren(s, 1)));
  const html = { cantPlay: cantPlay!, burn: burn!, received: received! };
  const hand = handBurn(discardFrame);
  return {
    size: { w: 104, h: 146 },
    cards: grid(src, face),
    back,
    backSize: { w: 150, h: 210 },
    overlays: { hand: hand.overlays, large: { size: { w: 150, h: 210 }, html } },
    keyframes: [...hand.keyframes, ...keyframes(src, ['hearth', ...Object.values(html).flatMap(animationNames)])],
  };
}

/**
 * Regal: one row per colour (label in a <div>), the 14 faces then that colour's back. Hand states are drawn on the
 * face itself (border, face colour, ink opacity; regal.md §1) in card.css, so the deck has no overlay art. The 13
 * Discard frame draws burn the same way (orange edge, warm face), so it adds nothing either.
 */
function regal(src: string): ExtractedDeck {
  const face = '<div style="position: relative; width: 104px; height: 146px; flex-shrink: 0">';
  const backOpening = '<div style="position: relative; width: 104px; height: 146px; box-sizing: border-box; border: 2.1px solid #E3B43C;';
  const sheet = src.slice(0, after(src, 'Hand states'));
  const cards = grid(sheet, face, '</div>');
  for (const row of sheet.matchAll(new RegExp(`>([A-Z][a-z]+)</div>${escapeRe(face)}`, 'g'))) {
    cards.set(`back|${row[1] as Color}`, element(sheet, sheet.indexOf(backOpening, row.index)));
  }
  const none: Overlays = { size: { w: 104, h: 146 }, html: {} };
  return { size: { w: 104, h: 146 }, cards, back: null, backSize: { w: 104, h: 146 }, overlays: { hand: none, large: none }, keyframes: [] };
}

/** `discardFrame` is the theme's 13 Discard frame: it draws burn at hand size. */
export function extractDeck(deck: DeckId, sheetHtml: string, discardFrame: string): ExtractedDeck {
  switch (deck) {
    case 'none-clean':
      return noneClean(sheetHtml, discardFrame);
    case 'retro':
      return retro(sheetHtml, discardFrame);
    case 'christmas':
      return christmas(sheetHtml, discardFrame);
    case 'regal':
      return regal(sheetHtml);
  }
}
