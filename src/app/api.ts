// The phone's calls to the server (phase-4-online §2.4). Each returns null when the server can't be reached or
// answers with something that isn't ours (e.g. the static host's HTML fallback), so callers treat it as offline.
import type { HelloBody, HelloResult, JoinError } from '../shared/protocol';
import type { Mode } from '../session/local/types';

export async function postHello(fetcher: typeof fetch, body: HelloBody): Promise<HelloResult | null> {
  try {
    const res = await fetcher('/api/hello', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) return null;
    const x: unknown = await res.json();
    if (typeof x !== 'object' || x === null) return null;
    const r = x as { ok?: unknown; playerId?: unknown; changed?: unknown; error?: unknown };
    if (r.ok === true && typeof r.playerId === 'string' && /^#\d{4}$/.test(r.playerId) && typeof r.changed === 'boolean') return { ok: true, playerId: r.playerId, changed: r.changed };
    if (r.ok === false && (r.error === 'badToken' || r.error === 'idSpaceFull')) return { ok: false, error: r.error };
    return null;
  } catch {
    return null;
  }
}

/** POST /api/rooms (§4.1): a fresh lobby code, or why not (otherGame = Q12, rateLimited = §9). Null when offline. */
export async function postCreate(fetcher: typeof fetch, body: { playerId: string; token: string; name: string; color: string }): Promise<{ ok: true; code: string } | { ok: false; error: JoinError } | null> {
  try {
    const res = await fetcher('/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const x: unknown = await res.json();
    if (typeof x !== 'object' || x === null) return null;
    const r = x as { ok?: unknown; code?: unknown; error?: unknown };
    if (r.ok === true && typeof r.code === 'string' && /^[A-Z]{4}$/.test(r.code)) return { ok: true, code: r.code };
    if (r.ok === false && typeof r.error === 'string' && JOIN_ERRORS.includes(r.error as JoinError)) return { ok: false, error: r.error as JoinError };
    return null;
  } catch {
    return null;
  }
}

/** The player's open online game (§7.3), or the "ended while you were away" notice; `null` game = none. Null when offline. */
export type MeGame = { code: string; mode: Mode | null; phase: 'lobby' | 'game' | 'ended'; rematch?: true };
export async function getMe(fetcher: typeof fetch, who: { playerId: string; token: string }): Promise<{ game: MeGame | null } | null> {
  try {
    const res = await fetcher('/api/me', { headers: { 'x-player-id': who.playerId, 'x-token': who.token } });
    const x: unknown = await res.json();
    if (typeof x !== 'object' || x === null) return null;
    const r = x as { ok?: unknown; game?: unknown };
    if (r.ok !== true) return null;
    if (r.game === null) return { game: null };
    const g = r.game as { code?: unknown; mode?: unknown; phase?: unknown; rematch?: unknown };
    if (typeof g?.code !== 'string' || !/^[A-Z]{4}$/.test(g.code) || (g.phase !== 'lobby' && g.phase !== 'game' && g.phase !== 'ended')) return null;
    const mode = typeof g.mode === 'string' && (MODES as readonly string[]).includes(g.mode) ? (g.mode as Mode) : null;
    return { game: { code: g.code, mode, phase: g.phase, ...(g.rematch === true ? { rematch: true as const } : {}) } };
  } catch {
    return null;
  }
}

const JOIN_ERRORS: readonly JoinError[] = ['unknown', 'full', 'started', 'closed', 'rateLimited', 'badToken', 'otherGame'];
const MODES: readonly string[] = ['FFA', '2v2', '2v2v2', '3v3'];
