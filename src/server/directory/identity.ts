// Player identity on the server (RULES R-3.4 v1.3, C-170–C-173; phase-4-online §3). Pure: the Directory owns storage.
// The server only makes the #NNNN unique; it stores a hash of the device token, never the token.
import { COLORS, type Color } from '../../lobby/colorFight';

export interface PlayerRec {
  tokenHash: string;
  name: string;
  confirmedAt: number;
  /** Leaderboard Q12 (changed 2026-12-09): the default marble colour from Settings; absent when none is chosen. */
  color?: Color;
}

/** `confirmed` = the phone already had a server-confirmed ID (R-3.4: an ID changes once, only before that). */
/** `color`: missing = keep the stored one (older phones), null = none chosen, else the default marble colour (Q12). */
export type HelloReq = { playerId: string; tokenHash: string; name: string; confirmed: boolean; color?: Color | null };

/** Q12: the hello body's `color`: missing → keep, null → clear, a known colour → it; anything else is a bad request. */
export function helloColor(x: unknown): { ok: true; color: Color | null | undefined } | { ok: false } {
  if (x === undefined || x === null) return { ok: true, color: x };
  return typeof x === 'string' && (COLORS as readonly string[]).includes(x) ? { ok: true, color: x as Color } : { ok: false };
}

/** Q12: the record's colour after this hello. */
function withColor(rec: PlayerRec, color: Color | null | undefined): PlayerRec {
  if (color === undefined) return rec;
  const { color: _old, ...rest } = rec;
  return color === null ? rest : { ...rest, color };
}
export type HelloRes = { ok: true; playerId: string; changed: boolean } | { ok: false; error: 'badToken' | 'idSpaceFull' };

/** §3: the Directory refuses new IDs past 90% of #0000–#9999. */
export const ID_LIMIT = 9000;
const ID_SPACE = 10_000;

const idOf = (n: number): string => `#${String(n).padStart(4, '0')}`;

/** A hash compare that doesn't stop at the first difference. */
function sameHash(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function verify(players: ReadonlyMap<string, PlayerRec>, playerId: string, tokenHash: string): boolean {
  const p = players.get(playerId);
  return p !== undefined && tokenHash !== '' && sameHash(p.tokenHash, tokenHash);
}

/** A free ID: random draws first (the space is at most 90% full, so a few tries find one), then a scan. */
function freeId(players: ReadonlyMap<string, PlayerRec>, random: () => number): string {
  for (let i = 0; i < 64; i++) {
    const id = idOf(random() % ID_SPACE);
    if (!players.has(id)) return id;
  }
  for (let n = 0; n < ID_SPACE; n++) if (!players.has(idOf(n))) return idOf(n);
  throw new Error('freeId: no free ID'); // unreachable below ID_LIMIT
}

/**
 * Confirms the phone's ID or gives it a new one (R-3.4, Q3):
 *  - the ID is free → it is confirmed and stored;
 *  - it is owned by this token → confirmed again, name updated (C-172);
 *  - it is owned by another token and the phone never had it confirmed → a new free ID (the one allowed change);
 *  - it is owned by another token and the phone had it confirmed → badToken. A confirmed ID is never reassigned.
 */
export function hello(players: ReadonlyMap<string, PlayerRec>, req: HelloReq, now: number, random: () => number): { res: HelloRes; put: [string, PlayerRec] | null } {
  const mine = players.get(req.playerId);
  if (mine && sameHash(mine.tokenHash, req.tokenHash)) {
    return { res: { ok: true, playerId: req.playerId, changed: false }, put: [req.playerId, withColor({ ...mine, name: req.name }, req.color)] };
  }
  if (mine && req.confirmed) return { res: { ok: false, error: 'badToken' }, put: null };
  // A new ID (free, or a collision that needs another) is refused once the space is 90% used.
  if (players.size >= ID_LIMIT) return { res: { ok: false, error: 'idSpaceFull' }, put: null };
  const playerId = mine ? freeId(players, random) : req.playerId;
  return { res: { ok: true, playerId, changed: playerId !== req.playerId }, put: [playerId, withColor({ tokenHash: req.tokenHash, name: req.name, confirmedAt: now }, req.color)] };
}
