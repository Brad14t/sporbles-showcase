// Screen IDs match the folders in docs/design/screens (phase-3-ui §1).
export const SCREEN_IDS = [
  '01-main-menu',
  '02-join-game',
  '03-settings',
  '04-play-vs-ai',
  '05-lobby-waiting',
  '06-lobby-mode',
  '07-color-card-pick',
  '08-game-starting',
  '09-game-board',
  '10-card-choices',
  '11-seven-split',
  '12-kills-and-home',
  '13-discard-and-fold',
  '14-pass-phase',
  '15-chat',
  '16-game-info',
  '17-collusion',
  '18-eliminations',
  '19-connection',
  '20-game-over',
  '21-leaderboard',
  // Dev builds only (phase-3-ui §2.4, §3.2).
  'gallery',
  'new',
  /** Task 5.3: the 7-picker speed bench (addendum Q7). */
  'seven-bench',
] as const;

export type ScreenId = (typeof SCREEN_IDS)[number];

export function isScreenId(x: string): x is ScreenId {
  return (SCREEN_IDS as readonly string[]).includes(x);
}
