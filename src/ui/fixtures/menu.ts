// Fixture data for screens 01–08 in the dev gallery (phase-3-ui §2.4, Q8). Pure.
import type { Profile } from '../../app/profile';
import { DEFAULT_SETTINGS, type AppSettings } from '../../app/settings';
import type { ThemeId } from '../../app/theme/themes';
import type { Flair, JoinError } from '../logic/menu';
import type { SeatName } from '../logic/playVsAi';
import type { SettingsPanel } from '../screens/03-settings/Settings';

export const SAMPLE_PROFILE: Profile = { playerId: '#4821', name: 'Blake', token: '0123456789abcdef0123456789abcdef', confirmed: true };

export interface MenuFixture {
  name: string;
  rejoin: { line: string } | null;
  notice: string | null;
  flair: Flair;
  sample: boolean;
}

/** One entry per 01 state in docs/design/INDEX.md. */
export const MAIN_MENU_STATES: Record<string, MenuFixture> = {
  default: { name: 'Blake', rejoin: { line: '2v2 · Code KQWZ' }, notice: null, flair: 'none', sample: false },
  'no-name': { name: '', rejoin: null, notice: null, flair: 'none', sample: false },
  'first-place': { name: 'Blake', rejoin: null, notice: null, flair: 'fire', sample: true },
  'last-place': { name: 'Kit', rejoin: null, notice: null, flair: 'poop', sample: true },
  'game-ended': { name: 'Blake', rejoin: null, notice: 'Game #KQWZ ended while you were away', flair: 'none', sample: false },
};

/** One entry per 02 state. Every error but not-found is gallery-only in Phase 3. */
export const JOIN_STATES: Record<string, { code: string; error: JoinError | null }> = {
  default: { code: 'KQW', error: null },
  'error-not-found': { code: 'KQWZ', error: 'not-found' },
  'error-full': { code: 'KQWZ', error: 'full' },
  'error-started': { code: 'KQWZ', error: 'started' },
  'error-closed': { code: 'KQWZ', error: 'closed' },
};

/** One entry per 03 state; the theme row shows the frame's own theme. */
export function settingsState(state: string, theme: ThemeId): { settings: AppSettings; open: SettingsPanel } {
  const base: AppSettings = { ...DEFAULT_SETTINGS, theme, color: 'Lime' };
  switch (state) {
    case 'all-off':
      return { settings: { ...base, lastMove: false, sound: false, music: false }, open: null };
    case 'theme-picker':
      return { settings: base, open: 'theme' };
    case 'color-picker':
      return { settings: base, open: 'color' };
    default:
      return { settings: base, open: null };
  }
}

/** 08 frames: "Blake & Jo vs Sam & Max" in 2v2, so seats 1–4 are Blake, Sam, Jo, Max (R-3.2: 1&3 vs 2&4). */
export const STARTING_SEATS: readonly SeatName[] = [
  { name: 'Blake', color: 'Lime' },
  { name: 'Sam', color: 'Magenta' },
  { name: 'Jo', color: 'Cyan' },
  { name: 'Max', color: 'Orange' },
];
