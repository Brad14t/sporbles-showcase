// Theme ids and per-theme assets that CSS can't carry (phase-3-ui §2.4). Pure.
export type ThemeId = 'none' | 'clean' | 'retro' | 'christmas' | 'regal';

/** Settings picker order (Q12; Regal last, docs/themes/regal.md §5). */
export const THEMES: readonly ThemeId[] = ['none', 'clean', 'retro', 'christmas', 'regal'];
/** DESIGN-SPEC §6.A. */
export const DEFAULT_THEME: ThemeId = 'clean';

export interface ThemeAssets {
  deck: 'none-clean' | 'retro' | 'christmas' | 'regal';
  killMarker: 'gravestone' | 'tombstone' | 'present' | 'crown';
  killWord: string | null;
  startWord: string | null;
  /** Runtime <meta name="theme-color">: the theme's --sp-color-background. */
  themeColor: string;
  /** 16 sheets: the two row shades (--sp-ui-sh-row, --sp-ui-sh-row-alt) and the ink on them (--sp-ui-sh-text); a test keeps them equal to screen-tokens.css. */
  sheetRows: [string, string];
  sheetInk: string;
}

const ASSETS: Record<ThemeId, ThemeAssets> = {
  none: { deck: 'none-clean', killMarker: 'gravestone', killWord: null, startWord: null, themeColor: '#FFFFFF', sheetRows: ['#FFFFFF', '#F7F7F7'], sheetInk: '#111111' },
  clean: { deck: 'none-clean', killMarker: 'gravestone', killWord: null, startWord: null, themeColor: '#F6F5F2', sheetRows: ['#FFFFFF', '#F1EFEA'], sheetInk: '#1B2333' },
  retro: { deck: 'retro', killMarker: 'tombstone', killWord: 'K.O.!', startWord: 'GO!', themeColor: '#0B0524', sheetRows: ['#140930', '#1E0F45'], sheetInk: '#F4EEFF' },
  christmas: { deck: 'christmas', killMarker: 'present', killWord: 'NAUGHTY!', startWord: 'SLEIGH!', themeColor: '#081A2E', sheetRows: ['#FFFFFF', '#F7F7F7'], sheetInk: '#1B2B38' },
  // Regal (docs/themes/regal.md).
  regal: {
    deck: 'regal',
    killMarker: 'crown', // a cracked gold crown with a gem in the victim's colour (cracked-crown--regal.svg)
    killWord: 'BANISHED!',
    startWord: 'CHARGE!',
    themeColor: '#0B3A2C',
    sheetRows: ['#FFFFFF', '#FFFFFF'], // screen-tokens.css (Task 11, batch 3)
    sheetInk: '#13241D', // --sp-ui-sh-text
  },
};

export function themeAssets(t: ThemeId): ThemeAssets {
  return ASSETS[t];
}

export function parseTheme(x: unknown): ThemeId {
  return typeof x === 'string' && (THEMES as readonly string[]).includes(x) ? (x as ThemeId) : DEFAULT_THEME;
}
