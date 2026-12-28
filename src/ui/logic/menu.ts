// Main Menu and Join logic (DESIGN-SPEC §6.B, phase-3-ui §1, §3.2). Pure.
import type { Mode, Phase } from '../../session/local/types';
import { flairFor, resolveId, viewFor } from '../../shared/leaderboard';
import type { LeaderboardBody } from '../../shared/protocol';

/** R-3.4 / DESIGN 01: Create and Join need a name. */
export function canCreateOrJoin(name: string): boolean {
  return name.trim().length > 0;
}

const MODE_LABEL: Record<Mode, string> = { FFA: 'Free-for-all', '2v2': '2v2', '2v2v2': '2v2v2', '3v3': '3v3' };

/**
 * Q15: the Rejoin box shows while the saved local game is unfinished.
 * Phase 3 games are local (vs AI) and have no join code, so the line names the mode only.
 */
export function rejoinBox(game: { phase: Phase; mode: Mode } | null): { line: string } | null {
  if (!game || game.phase === 'over') return null;
  return { line: `${MODE_LABEL[game.mode]} · vs AI` };
}

/**
 * DESIGN §6.B.1: letters only, auto-uppercase, 4 long; Join is enabled at 4.
 * A pasted invite link (…/join/<CODE>, §6.B.2) gives the code after /join/.
 */
export function joinCodeInput(raw: string): { code: string; canJoin: boolean } {
  const link = /\/join\/([A-Za-z]{1,4})/.exec(raw);
  const code = (link ? link[1]! : raw).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  return { code, canJoin: code.length === 4 };
}

/** 'coming-soon' is Phase 3's only live answer; the four errors are the designed states (gallery-only until Phase 4). */
export type JoinError = 'not-found' | 'full' | 'started' | 'closed' | 'rate-limited' | 'other-game' | 'bad-token' | 'offline' | 'coming-soon';

/** phase-3-ui §1: no server in Phase 3, so every code says online games are coming (Blake, 2026-12-03). */
export function joinLocal(_code: string): JoinError {
  return 'coming-soon';
}

export type Flair = 'fire' | 'poop' | 'none';

/**
 * Leaderboard §3.3, Q2, Q4, DESIGN-SPEC §6.B.0: 🔥 for the player ranked 1st by win rate in All, 💩 for the last ranked;
 * Unranked (under 5 games), no saved board or no confirmed ID → none. A re-linked phone resolves to its row (Q13).
 */
export function menuFlair(body: LeaderboardBody | null, playerId: string | null): Flair {
  if (body === null || playerId === null) return 'none';
  return flairFor(body.summary, playerId, body.aliases, body.names);
}

/** The same answer for many players at once (lobby chips): the board is ranked once. */
export function flairOf(body: LeaderboardBody | null): (playerId: string) => Flair {
  if (body === null) return () => 'none';
  const ranked = viewFor(body.summary, 'All', body.names).winRate;
  const fire = ranked[0]?.key;
  const poop = ranked.length > 1 ? ranked[ranked.length - 1]!.key : undefined;
  return (id) => {
    const key = resolveId(id, body.aliases);
    return key === fire ? 'fire' : key === poop ? 'poop' : 'none';
  };
}
