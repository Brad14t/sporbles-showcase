// Player settings, saved on the device (DESIGN-SPEC §6.C, phase-3-ui §2.4, Q9, Q12). Pure.
import { COLORS, type Color } from '../session/local/types';
import { KEYS, load, save } from './storage';
import { parseTheme, type ThemeId } from './theme/themes';

export interface AppSettings {
  theme: ThemeId;
  /** Unset until the player picks one (DESIGN-SPEC §6.C row 2b). */
  color: Color | null;
  lastMove: boolean;
  /** Q9: saved, but Phase 3 plays no audio. */
  sound: boolean;
  /** Q9: saved, but Phase 3 plays no audio. */
  music: boolean;
}

export type ToggleId = 'lastMove' | 'sound' | 'music';

export interface ToggleRow {
  id: ToggleId;
  title: string;
  descOn: string;
  descOff: string;
  default: boolean;
}

/** DESIGN-SPEC §6.C rows 4–6, top to bottom. */
export const TOGGLE_ROWS: readonly ToggleRow[] = [
  { id: 'lastMove', title: 'Highlight last move', descOn: 'The last marble moved is outlined with a trail', descOff: 'No marker on the last move', default: true },
  // Q9: no audio in Phase 3, so these two say "(coming soon)" (Blake, 2026-12-03).
  { id: 'sound', title: 'Sound effects', descOn: 'Plays sounds for moves, captures and wins (coming soon)', descOff: 'No sound effects (coming soon)', default: true },
  { id: 'music', title: 'Music', descOn: 'Music plays in the menu, pre-lobby and in game (coming soon)', descOff: 'All music is off (coming soon)', default: true },
];

export const DEFAULT_SETTINGS: AppSettings = { theme: 'clean', color: null, lastMove: true, sound: true, music: true };

const VERSION = 1;

export function toggleDesc(row: ToggleRow, on: boolean): string {
  return on ? row.descOn : row.descOff;
}

/**
 * Anything not exactly the right shape gives null, except the theme: an unknown theme (one saved by a newer
 * build, e.g. Regal, then opened by an older cached build) falls back to the default theme and keeps the
 * colour and toggles (decision D1, Blake 2026-12-15).
 */
export function parseSettings(x: unknown): AppSettings | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (o.color !== null && !(typeof o.color === 'string' && (COLORS as readonly string[]).includes(o.color))) return null;
  if (typeof o.lastMove !== 'boolean' || typeof o.sound !== 'boolean' || typeof o.music !== 'boolean') return null;
  return { theme: parseTheme(o.theme), color: o.color as Color | null, lastMove: o.lastMove, sound: o.sound, music: o.music };
}

export function loadSettings(store: Storage): AppSettings {
  return load(store, KEYS.settings, VERSION, parseSettings) ?? DEFAULT_SETTINGS;
}

export function saveSettings(store: Storage, s: AppSettings): void {
  save(store, KEYS.settings, VERSION, s);
}
