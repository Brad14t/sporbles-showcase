// Dev gallery catalog: every screen × state × theme from docs/design/INDEX.md (phase-3-ui §2.4). Pure.
import type { ScreenId } from '../../app/screens';
import { THEMES, type ThemeId } from '../../app/theme/themes';

export interface CatalogEntry {
  /** '22-crash' and '23-notice' are gallery-only: the crash screen and the Notice card are not routed screens (phase-3-ui §2.2, patch-2). */
  screen: Exclude<ScreenId, 'gallery' | 'new' | 'seven-bench'> | '22-crash' | '23-notice';
  states: readonly string[];
  /** Patch-2: states drawn in some themes only (the INDEX.md Themes cell, "clean only: ..."). Every other state has all four. */
  only?: Readonly<Record<string, readonly ThemeId[]>>;
}

const CLEAN: readonly ThemeId[] = ['clean'];

/** The four themes before Regal: a state drawn in Clean only (patch-2) is Clean only here, and Regal adds its own frame to every state. */
export const PRE_REGAL: readonly ThemeId[] = THEMES.filter((t) => t !== 'regal');

/** The themes a state is drawn in. */
export function themesOf(e: CatalogEntry, state: string): readonly ThemeId[] {
  return [...(e.only?.[state] ?? PRE_REGAL), 'regal'];
}

export const CATALOG: readonly CatalogEntry[] = [
  { screen: '01-main-menu', states: ['default', 'no-name', 'first-place', 'last-place', 'game-ended'] },
  { screen: '02-join-game', states: ['default', 'error-not-found', 'error-full', 'error-started', 'error-closed'] },
  { screen: '03-settings', states: ['default', 'all-off', 'theme-picker', 'color-picker'] },
  { screen: '04-play-vs-ai', states: ['default', 'free-for-all', 'bot-level', 'replace-confirm'], only: { 'replace-confirm': CLEAN } },
  { screen: '05-lobby-waiting', states: ['default', 'three-players', 'mode-selected', 'guest', 'first-place', 'last-place', 'swap-seats', 'bots', 'bot-levels'], only: { bots: CLEAN } },
  { screen: '06-lobby-mode', states: ['default', 'mode-2v2v2', 'free-for-all-8', 'long-names', 'color-conflict', 'counts-on', 'counts-off', 'counts-locked'], only: { 'counts-on': CLEAN, 'counts-off': CLEAN, 'counts-locked': CLEAN } },
  { screen: '07-color-card-pick', states: ['default', 'result'] },
  { screen: '08-game-starting', states: ['default', 'not-counted'], only: { 'not-counted': CLEAN } },
  {
    screen: '09-game-board',
    states: ['default', 'first-turn', 'card-selected', 'marble-selected', 'after-move', 'timer', 'new-round', 'three-players', 'six-players', 'eight-players', 'five-players', 'seven-players', 'leave-confirm'],
  },
  { screen: '10-card-choices', states: ['ace-or-king', 'jack', 'joker', 'home-choice', 'crowded-pick', 'crowded-home-choice', 'joker-do-nothing'] },
  { screen: '11-seven-split', states: ['seven-split', 'seven-numbers', 'seven-split-parts'] },
  { screen: '12-kills-and-home', states: ['confirm-kill', 'kill', 'kill-marker', 'seven-double-kill', 'home', 'all-home'] },
  { screen: '13-discard-and-fold', states: ['discard', 'blockaded', 'folded'] },
  { screen: '14-pass-phase', states: ['pass-pick', 'pass-phase', 'pass-waiting', 'pass-received', 'pass-timeout'] },
  { screen: '15-chat', states: ['empty', 'default', 'bubble'] },
  { screen: '16-game-info', states: ['kills', 'deaths', 'recent-plays', 'recent-plays-empty', 'open-hands-button', 'open-hands'] },
  { screen: '17-collusion', states: ['button', 'button-card-selected', 'pick-players', 'vote', 'passed'] },
  { screen: '18-eliminations', states: ['lightning', 'tnt', 'fireball', 'anvil', 'blade', 'vortex'] },
  { screen: '19-connection', states: ['player-offline', 'reconnecting', 'no-server', 'player-offline-timer'] },
  { screen: '20-game-over', states: ['default', 'team-win', 'everyone-else', 'not-counted'], only: { 'not-counted': CLEAN } },
  {
    screen: '21-leaderboard',
    states: ['default', 'empty', 'admin-list', 'admin-removed', 'admin-empty', 'admin-error', 'admin-show-more'],
    only: { empty: CLEAN, 'admin-list': CLEAN, 'admin-removed': CLEAN, 'admin-empty': CLEAN, 'admin-error': CLEAN, 'admin-show-more': CLEAN },
  },
  { screen: '22-crash', states: ['default'] },
  { screen: '23-notice', states: ['rematch-cancelled', 'updating', 'cant-join', 'connecting', 'rematch-waiting'] },
];

export interface GalleryFrame {
  /** Unique: '<screen>/<state>/<theme>'. */
  id: string;
  screen: CatalogEntry['screen'];
  state: string;
  theme: ThemeId;
  /** Design file base name in docs/design/screens/<screen>/: '<slug>--<state>--<theme>'. */
  design: string;
}

export function galleryFrames(): GalleryFrame[] {
  return CATALOG.flatMap((e) => {
    const slug = e.screen.slice(3);
    return e.states.flatMap((state) =>
      themesOf(e, state).map((theme) => ({ id: `${e.screen}/${state}/${theme}`, screen: e.screen, state, theme, design: `${slug}--${state}--${theme}` })),
    );
  });
}
