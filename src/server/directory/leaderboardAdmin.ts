// Admin-only leaderboard changes (leaderboard spec L1, §10.3, §10.4, §10.6, Q13; v1.1 §4 list, Remove and Restore). Pure over the store: the Directory
// checks the caller (token + ADMIN_PLAYER_ID) before any of these run. Every change rebuilds the summary in the same
// transaction (§7.2); records are never rewritten.
import type { RoomStore } from '../room/deps';
import { addAlias, addLink, gameCounts, removeAlias, removeLink, type LinkResult, type Links } from '../../shared/leaderboard';
import { LEGACY_NAMES, LEGACY_SCORES, parseLegacy } from '../../shared/legacyScores';
import { ALIAS, COUNT, IMPORTED, LEGACY, LINK, readLinks, readOverrides, rebuildStored, RESULT } from './lbStore';
import { isClearedTestResult } from './lbTestClear';
import type { ResultRecord } from '../../shared/results';

import type { AdminGame, AdminOp, AdminRes } from '../../shared/protocol';
export type { AdminError, AdminOp, AdminRes } from '../../shared/protocol';

/** §10.4: the marker's value, a hash of the file text (FNV-1a, hex). */
export function fileHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** §10.4: all 51 games and the marker in one transaction; nothing when the marker exists. Fixed game ids: a retry can't double. */
export function importLegacy(store: RoomStore): AdminRes {
  if (store.get(IMPORTED) !== null) return { ok: false, error: 'alreadyImported', reason: null };
  const games = parseLegacy(LEGACY_SCORES);
  store.transaction(() => {
    for (const g of games) store.put(LEGACY + g.gameId, g);
    store.put(IMPORTED, fileHash(LEGACY_SCORES));
    rebuildStored(store);
  });
  return { ok: true };
}

/** Writes the link tables' difference and rebuilds, all at once. */
function apply(store: RoomStore, before: Links, r: LinkResult): AdminRes {
  if (!r.ok) return { ok: false, error: 'refused', reason: r.reason };
  const after = r.value;
  store.transaction(() => {
    for (const [prefix, a, b] of [[LINK, before.links, after.links], [ALIAS, before.aliases, after.aliases]] as const) {
      for (const k of Object.keys(a)) if (b[k] === undefined) store.delete(prefix + k);
      for (const [k, v] of Object.entries(b)) if (a[k] !== v) store.put(prefix + k, v);
    }
    rebuildStored(store);
  });
  return { ok: true };
}

/** L3, Q13: link, unlink, alias, unalias. `known` = a Player ID the Directory has seen (§1). */
export function changeLinks(store: RoomStore, op: Extract<AdminOp, { op: 'link' | 'unlink' | 'alias' | 'unalias' }>, known: (id: string) => boolean): AdminRes {
  const l = readLinks(store);
  const unknown = (id: string): AdminRes => ({ ok: false, error: 'refused', reason: `${id} is not a known Player ID` });
  switch (op.op) {
    case 'link':
      if (!known(op.playerId)) return unknown(op.playerId);
      return apply(store, l, addLink(l, op.name, op.playerId, LEGACY_NAMES));
    case 'unlink':
      return apply(store, l, removeLink(l, op.name));
    case 'alias':
      if (!known(op.newId)) return unknown(op.newId);
      if (!known(op.targetId)) return unknown(op.targetId);
      return apply(store, l, addAlias(l, op.newId, op.targetId));
    case 'unalias':
      return apply(store, l, removeAlias(l, op.newId));
  }
}

/** v1.1 Q3: games per page of the admin's Recent games. */
export const GAMES_PAGE = 50;

/** Every stored result the clear guard doesn't cover, newest first by `endedAt`, then `gameId` (v1.1 Review 4). */
function storedResults(store: RoomStore): ResultRecord[] {
  return store
    .list(RESULT)
    .map((k) => store.get<ResultRecord>(k))
    .filter((r): r is ResultRecord => r !== null && !isClearedTestResult(store, r))
    .sort((a, b) => b.endedAt - a.endedAt || (a.gameId < b.gameId ? 1 : a.gameId > b.gameId ? -1 : 0));
}

/** v1.1 §4.2, Q3, Q4: one page of the admin list, after `before` in the same order. Only the fields AdminGame names (§2). */
export function listGames(store: RoomStore, before: { endedAt: number; gameId: string } | null): AdminRes {
  const overrides = readOverrides(store);
  const after = (r: ResultRecord) => before === null || r.endedAt < before.endedAt || (r.endedAt === before.endedAt && r.gameId < before.gameId);
  const rest = storedResults(store).filter(after);
  const games = rest.slice(0, GAMES_PAGE).map((r): AdminGame => {
    const counts = gameCounts(r, overrides);
    return {
      gameId: r.gameId,
      endedAt: r.endedAt,
      mode: r.mode,
      playerCount: r.playerCount,
      players: r.players.map((p) => ({ playerId: p.playerId, team: p.team, won: p.won })),
      counts,
      why: counts ? null : overrides[r.gameId] === false ? 'admin' : 'lobby',
    };
  });
  return { ok: true, games, more: rest.length > GAMES_PAGE };
}

/** v1.1 §4.1, §2: Remove / Restore one stored game; refused (nothing written) for an unknown or cleared game id. */
export function setCount(store: RoomStore, gameId: string, counts: boolean): AdminRes {
  const r = store.get<ResultRecord>(RESULT + gameId);
  if (r === null) return { ok: false, error: 'refused', reason: `${gameId} is not a stored online game` };
  if (isClearedTestResult(store, r)) return { ok: false, error: 'refused', reason: `${gameId} was cleared` };
  store.transaction(() => {
    store.put(COUNT + gameId, counts);
    rebuildStored(store);
  });
  return { ok: true };
}

const ID_RE = /^#\d{4}$/;
/** v1.1: a game id as startGame makes it (`g` + base 36), or a local seed id (`sample-1`); never ':', so a page key splits cleanly. */
const GAME_ID_RE = /^[a-z][0-9a-z.-]{1,40}$/;
const LEGACY_NAME_RE = /^\w{1,32}$/;
const idArg = (x: unknown): string | null => (typeof x === 'string' && ID_RE.test(x) ? x : null);

/** L1: the op a POST /api/leaderboard/admin/<op> body asks for, shape-checked; null = bad request. Who may run it is not read from here. */
export function parseAdminOp(op: string, b: Record<string, unknown>): AdminOp | null {
  const name = typeof b.name === 'string' && LEGACY_NAME_RE.test(b.name) ? b.name : null;
  switch (op) {
    case 'import':
      return { op: 'import' };
    case 'link': {
      const to = idArg(b.linkTo);
      return name && to ? { op: 'link', name, playerId: to } : null;
    }
    case 'unlink':
      return name ? { op: 'unlink', name } : null;
    case 'alias': {
      const [newId, targetId] = [idArg(b.newId), idArg(b.targetId)];
      return newId && targetId ? { op: 'alias', newId, targetId } : null;
    }
    case 'unalias': {
      const newId = idArg(b.newId);
      return newId ? { op: 'unalias', newId } : null;
    }
    case 'games': {
      // v1.1 Q3: `before` = "<endedAt>:<gameId>" of the last row shown, or absent for the first page.
      if (b.before === undefined || b.before === null) return { op: 'games', before: null };
      const m = typeof b.before === 'string' ? /^(\d{1,16}):(.+)$/.exec(b.before) : null;
      return m && GAME_ID_RE.test(m[2]!) ? { op: 'games', before: { endedAt: Number(m[1]), gameId: m[2]! } } : null;
    }
    case 'count':
      return typeof b.gameId === 'string' && GAME_ID_RE.test(b.gameId) && typeof b.counts === 'boolean' ? { op: 'count', gameId: b.gameId, counts: b.counts } : null;
    default:
      return null;
  }
}
