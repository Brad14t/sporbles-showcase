// 21 Leaderboard on live data (leaderboard spec §3, §3.1, §3.2, §6). The numbers come from the shared pure functions
// (src/shared/leaderboard.ts) over GET /api/leaderboard's body; this file only picks the view and the sections.
import { LB_API_VERSION, NO_LINKS, rebuildSummary, resolveId, viewFor, type LbBoard, type LbView } from '../../shared/leaderboard';
import { LEGACY_SCORES, parseLegacy } from '../../shared/legacyScores';
import type { LeaderboardBody } from '../../shared/protocol';

/** The chips, in design order, and the view each one shows. */
export const FILTERS: readonly { label: string; view: LbView }[] = [
  { label: 'All', view: 'All' },
  { label: '2v2', view: '2v2' },
  { label: '3v3', view: '3v3' },
  { label: '2v2v2', view: '2v2v2' },
  { label: 'Free-for-all', view: 'FFA' },
];

export function boardFor(body: LeaderboardBody, view: LbView): LbBoard {
  return viewFor(body.summary, view, body.names, body.colors);
}

/** §3.1 Q5: the FFA section on All and Free-for-all only; Partnerships and Matchups never on Free-for-all. */
export function sectionsFor(view: LbView): { ffa: boolean; partners: boolean; matchups: boolean } {
  return { ffa: view === 'All' || view === 'FFA', partners: view !== 'FFA', matchups: view !== 'FFA' };
}

/** §3.2, Q13: the viewer's row key (a re-linked phone resolves to the row it was linked to). */
export const viewerKey = (body: LeaderboardBody, viewerId: string | null): string | null => (viewerId === null ? null : resolveId(viewerId, body.aliases));

/** Q7: the table sizes that have games; the picker starts on 5 when it has any, else the smallest. */
export function ffaSizes(board: LbBoard): { sizes: number[]; initial: number | null } {
  const sizes = Object.keys(board.ffaBySize).map(Number).sort((a, b) => a - b);
  return { sizes, initial: sizes.includes(5) ? 5 : (sizes[0] ?? null) };
}

export const percent = (wins: number, games: number): number => (games === 0 ? 0 : Math.round((100 * wins) / games));

/** The one-line summary under the title: the 1st ranked row of Win rate (§3). */
export function leaderboardTitle(b: LbBoard): string {
  const top = b.winRate[0];
  if (top) return `${top.name} has the best win rate at ${percent(top.wins, top.games)}%.`;
  return b.players.length === 0 ? 'No games yet.' : 'Nobody has 5 games yet.';
}

let sample: LeaderboardBody | null = null;
/** The gallery's board: Blake's real legacy scores, nobody linked (§10.5). Built on first use, not at every app start. */
export function leaderboardSample(): LeaderboardBody {
  return (sample ??= {
    v: LB_API_VERSION,
    summary: rebuildSummary({ overrides: {}, results: [], legacy: parseLegacy(LEGACY_SCORES), ...NO_LINKS }),
    aliases: {},
    names: {},
    colors: {},
    imported: true,
  });
}

/** §5, §11.2: what the screen is showing. `offline` = the saved board, fetched at `at`. */
export type LbStatus = { k: 'live' } | { k: 'loading' } | { k: 'offline'; at: number; now: number } | { k: 'error' };

/** §11.2: the phone's local time of the saved board; the date is added when it isn't today ("Dec 7, 3:42 PM"). */
export function savedTime(at: number, now: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const sameDay = d.toDateString() === new Date(now).toDateString();
  return sameDay ? time : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}
