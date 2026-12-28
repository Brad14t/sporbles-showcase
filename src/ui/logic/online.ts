// Online play's menu decisions, pure (phase-4-online §4.1, §4.3, §7.3; Q12, Q15). Mirrors logic/menu.ts for Play vs AI.
import type { Mode } from '../../session/local/types';

/** The shape /api/me gives (src/app/api.ts MeGame). */
export interface OnlineGame {
  code: string;
  mode: Mode | null;
  phase: 'lobby' | 'game' | 'ended';
  /** Q17: a rematch was made and has not begun. */
  rematch?: true;
}

const MODE_LABEL: Record<Mode, string> = { FFA: 'Free-for-all', '2v2': '2v2', '2v2v2': '2v2v2', '3v3': '3v3' };

/** §7.3: "Rejoin game · 2v2 · Code KQWZ" (the box's heading is "Rejoin game"; this is the line under it). A lobby with no mode yet says so. */
export function rejoinOnline(g: OnlineGame | null): { line: string } | null {
  if (!g || g.phase === 'ended') return null;
  return { line: `${g.rematch ? 'Rematch started · ' : ''}${g.mode === null ? 'Lobby' : MODE_LABEL[g.mode]} · Code ${g.code}` };
}

/** DESIGN-SPEC §6.F: "🏁 Game #KQWZ ended while you were away" (the 🏁 is drawn by the menu). */
export function endedNotice(g: OnlineGame | null): string | null {
  return g?.phase === 'ended' ? `Game #${g.code} ended while you were away` : null;
}

/**
 * Q12: one online game at a time. Creating while in a lobby or game asks first; the one thing a phone can do about a game it
 * is in is rejoin it (Leave game keeps the seat, §7.3), so the question is "Rejoin it instead?".
 */
export function createAction(g: OnlineGame | null): 'create' | 'ask' {
  return g !== null && g.phase !== 'ended' ? 'ask' : 'create';
}

/**
 * §4.3, Q5: /join/KQWZ in the installed app goes straight to the lobby (05); with no name saved the Main Menu comes first,
 * with the code filled in. In Safari it is the landing page (joinLanding), never a join.
 */
export function inviteRoute(path: string, standalone: boolean, hasName: boolean): { kind: 'join'; code: string } | { kind: 'menu'; code: string } | null {
  const m = /^\/join\/([A-Za-z]{4})\/?$/.exec(path);
  if (!m || !standalone) return null;
  return { kind: hasName ? 'join' : 'menu', code: m[1]!.toUpperCase() };
}

/** online-bots §6.F, C-184: Game starting says "Not counted on the leaderboard" when the host switched it off or a bot is seated. */
export function startingNotCounted(meta: { bot: boolean; dev: boolean; counts?: boolean }): boolean {
  return !meta.dev && (meta.bot || meta.counts === false);
}
