// 16 mini cards (Recent plays, Everyone's hands): a thin edge in the player's own card colour that reads on the
// sheet's rows. Blake's iPhone check (2026-12-05): a Lemon player's mini card didn't show — pale yellow (#FFF04D)
// on a near-white row is about 1.1:1. Pure.
import type { ThemeId } from '../../app/theme/themes';
import { themeAssets } from '../../app/theme/themes';
import type { Color } from '../../session/local/types';
import { DECKS } from '../components/Card/render';

/** The sheet's two row shades per theme (theme assets; a test keeps them equal to the sheet tokens). */
export const SHEET_ROWS: Record<ThemeId, [string, string]> = {
  none: themeAssets('none').sheetRows,
  clean: themeAssets('clean').sheetRows,
  regal: themeAssets('regal').sheetRows,
  retro: themeAssets('retro').sheetRows,
  christmas: themeAssets('christmas').sheetRows,
};

const lum = (hex: string) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((u) => (u <= 0.03928 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
};
/** WCAG contrast ratio of two #RRGGBB colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** WCAG 1.4.11: a card's edge needs 3:1 against what it sits on. */
const MIN = 3;

/**
 * The edge for a mini card: the tone of the player's card colour (from the theme's deck) that reads best on both row
 * shades; if none reaches 3:1, the theme's ink (dark on light rows, light on dark ones).
 */
export function miniCardEdge(theme: ThemeId, color: Color): string {
  const rows = SHEET_ROWS[theme];
  const tones = DECKS[themeAssets(theme).deck].palettes[color].filter((c) => /^#[0-9A-Fa-f]{6}$/.test(c));
  const score = (c: string) => Math.min(...rows.map((r) => contrast(c, r)));
  const best = [...tones].sort((a, b) => score(b) - score(a))[0];
  if (best && score(best) >= MIN) return best;
  return themeAssets(theme).sheetInk;
}
