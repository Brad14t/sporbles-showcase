// The phone's leaderboard fetch and offline copy (leaderboard spec §5, §11.2). The screen fetches on every open; the
// last good answer and its time are saved, so offline shows that copy ("Offline · showing scores from 3:42 PM"), and the
// Main Menu and Pre-Lobby read their flair from it.
import { COLORS } from '../session/local/types';
import { LB_API_VERSION } from '../shared/leaderboard';
import type { AdminChange, AdminError, AdminGame, AdminRes, LeaderboardBody } from '../shared/protocol';
import { KEYS, load, save } from './storage';

export type LbLoad = { state: 'live' | 'offline'; body: LeaderboardBody; at: number } | { state: 'error' };
export interface LbSaved {
  body: LeaderboardBody;
  at: number;
}
const VERSION = 1;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** A shallow shape check: ours, and this version. Anything else (the static host's HTML, an old server) is not a board. */
export function parseBody(x: unknown): LeaderboardBody | null {
  if (!isRecord(x) || x.v !== LB_API_VERSION || typeof x.imported !== 'boolean' || !isRecord(x.aliases) || !isRecord(x.names)) return null;
  const s = x.summary;
  if (!isRecord(s) || s.v !== 1 || !isRecord(s.players) || !isRecord(s.games) || !isRecord(s.pairs) || !isRecord(s.matchups)) return null;
  // R3: every row is read by viewFor on the Main Menu (outside the screen's error boundary), so a row it can't read
  // refuses the whole body rather than blanking the app on every launch.
  if (!Object.values(s.players).every(rowOk)) return null;
  // §7.1 Q12: a board saved before colours existed has none; a colour this app doesn't know is dropped.
  const colors = Object.fromEntries(Object.entries(isRecord(x.colors) ? x.colors : {}).filter(([, c]) => (COLORS as readonly unknown[]).includes(c)));
  return { ...(x as unknown as LeaderboardBody), colors: colors as LeaderboardBody['colors'] };
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const TOTALS = ['games', 'wins', 'kills', 'eliminations', 'deaths', 'online'] as const;
function rowOk(e: unknown): boolean {
  if (!isRecord(e) || !isRecord(e.modes) || !isRecord(e.ffa) || !isRecord(e.colors)) return false;
  if (e.legacyName !== null && typeof e.legacyName !== 'string') return false;
  if (!Object.values(e.modes).every((t) => isRecord(t) && TOTALS.every((k) => isNum(t[k])))) return false;
  if (!Object.values(e.ffa).every((f) => isRecord(f) && isNum(f.games) && isNum(f.wins))) return false;
  if (!Object.values(e.colors).every((c) => isRecord(c) && isNum(c.n) && isNum(c.last))) return false;
  return e.last === null || (isRecord(e.last) && isNum(e.last.at) && typeof e.last.id === 'string' && typeof e.last.name === 'string');
}

const parseSaved = (x: unknown): LbSaved | null => {
  if (!isRecord(x) || typeof x.at !== 'number') return null;
  const body = parseBody(x.body);
  return body ? { body, at: x.at } : null;
};

export function cachedLeaderboard(store: Storage): LbSaved | null {
  return load(store, KEYS.leaderboard, VERSION, parseSaved);
}

/** §5: live and saved, or the saved copy when the server can't be reached, or `error` with nothing saved. */
export async function loadLeaderboard(fetcher: typeof fetch, store: Storage, now: () => number): Promise<LbLoad> {
  try {
    const res = await fetcher('/api/leaderboard', { cache: 'no-store' });
    const body = res.ok ? parseBody(await res.json()) : null;
    if (body) {
      const saved = { body, at: now() };
      save(store, KEYS.leaderboard, VERSION, saved);
      return { state: 'live', ...saved };
    }
  } catch {
    // offline, or not JSON: fall through to the saved copy
  }
  const saved = cachedLeaderboard(store);
  return saved ? { state: 'offline', ...saved } : { state: 'error' };
}

// ---------- Admin calls (spec L1, §11.1). The server checks the ID, token and ADMIN_PLAYER_ID on every one. ----------

type Who = { playerId: string; token: string };
const ADMIN_ERRORS: readonly AdminError[] = ['badToken', 'notAdmin', 'alreadyImported', 'refused'];

/** Every known Player ID and its latest name, or null when this phone isn't the admin (or is offline). */
export async function getAdminPlayers(fetcher: typeof fetch, who: Who): Promise<{ playerId: string; name: string }[] | null> {
  try {
    const res = await fetcher('/api/leaderboard/admin/players', { headers: { 'x-player-id': who.playerId, 'x-token': who.token } });
    if (!res.ok) return null;
    const x: unknown = await res.json();
    if (!isRecord(x) || x.ok !== true || !Array.isArray(x.players)) return null;
    return x.players.filter((p): p is { playerId: string; name: string } => isRecord(p) && typeof p.playerId === 'string' && typeof p.name === 'string').map((p) => ({ playerId: p.playerId, name: p.name }));
  } catch {
    return null;
  }
}

/** v1.1 §4.2, Q3: one page of stored online games, newest first; null when this phone isn't the admin or is offline. */
export async function getAdminGames(fetcher: typeof fetch, who: Who, before: { endedAt: number; gameId: string } | null): Promise<{ games: AdminGame[]; more: boolean } | null> {
  try {
    const q = before ? `?before=${encodeURIComponent(`${before.endedAt}:${before.gameId}`)}` : '';
    const res = await fetcher(`/api/leaderboard/admin/games${q}`, { headers: { 'x-player-id': who.playerId, 'x-token': who.token } });
    if (!res.ok) return null;
    const x: unknown = await res.json();
    if (!isRecord(x) || x.ok !== true || !Array.isArray(x.games) || typeof x.more !== 'boolean') return null;
    return { games: x.games as AdminGame[], more: x.more };
  } catch {
    return null;
  }
}

/** One admin change. The server's answer as it gave it; null when it can't be reached. */
export async function postAdmin(fetcher: typeof fetch, who: Who, op: AdminChange): Promise<AdminRes | null> {
  const args: Record<string, string | boolean> =
    op.op === 'link' ? { name: op.name, linkTo: op.playerId } : op.op === 'unlink' ? { name: op.name } : op.op === 'alias' ? { newId: op.newId, targetId: op.targetId } : op.op === 'unalias' ? { newId: op.newId } : op.op === 'count' ? { gameId: op.gameId, counts: op.counts } : {};
  try {
    const res = await fetcher(`/api/leaderboard/admin/${op.op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playerId: who.playerId, token: who.token, ...args }) });
    const x: unknown = await res.json();
    if (!isRecord(x)) return null;
    if (x.ok === true) return { ok: true };
    if (x.ok === false && ADMIN_ERRORS.includes(x.error as AdminError)) return { ok: false, error: x.error as AdminError, reason: typeof x.reason === 'string' ? x.reason : null };
    return null;
  } catch {
    return null;
  }
}
