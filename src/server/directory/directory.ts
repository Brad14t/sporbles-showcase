// The Directory's state over a store (phase-4-online §2.4): players keyed `player:#NNNN`, live codes `code:ABCD`,
// each player's open game `active:#NNNN` and the rate-limit buckets `bucket:…`. The Worker's DirectoryDO wires a
// SQLite-backed RoomStore to this; result records `result:<gameId>` and names `name:<playerId>` (Task 10.1).
import type { Mode } from '../../engine/index';
import type { Color } from '../../lobby/colorFight';
import { LB_API_VERSION, type JoinError, type LeaderboardBody } from '../../shared/protocol';
import type { RoomStore } from '../room/deps';
import { canCreate, type ActiveGame } from './active';
import { allocateCode, resolveJoin } from './codes';
import { hello, verify, type HelloReq, type HelloRes, type PlayerRec } from './identity';
import { storeResult } from './results';
import type { ResultRecord } from '../../shared/results';
import type { LbSummary } from '../../shared/leaderboard';
import { ALIAS, IMPORTED, rebuildStored, SUMMARY } from './lbStore';
import { changeLinks, importLegacy, listGames, setCount, type AdminOp, type AdminRes } from './leaderboardAdmin';
import { CREATE_LIMIT, HELLO_LIMIT, JOIN_LIMIT, takeAll, type Bucket } from './rateLimit';

const PREFIX = 'player:';
const CODE = 'code:';
const ACTIVE = 'active:';
const BUCKET = 'bucket:';

export interface DirectoryDeps {
  store: RoomStore;
  clock: { now(): number };
  /** A uint32 (the Worker adapter uses crypto.getRandomValues). */
  random(): number;
}

export type CreateReq = { playerId: string; tokenHash: string; ip: string };
export type JoinReq = { code: string; playerId: string; tokenHash: string; ip: string };
export type MeReq = { playerId: string; tokenHash: string };

export interface Directory {
  /** R3 finding 3: `ip` (when given) is limited per network before anything is read or written. */
  hello(req: HelloReq & { ip?: string }): HelloRes | { ok: false; error: 'rateLimited' };
  verify(playerId: string, tokenHash: string): boolean;
  /** The display name last sent with hello (§1 player directory). */
  nameOf(playerId: string): string | null;

  /**
   * §4.1: a fresh code for a lobby this player will host (token and rate limit checked). The code is live at once and is the
   * player's active game from now on. Q12 (Blake, 2026-12-07): creating is always allowed; `previous` is the game they were
   * in, so the Worker can free a lobby seat (a started game keeps the seat and waits, C-164).
   */
  create(req: CreateReq): { ok: true; code: string; previous: ActiveGame | null } | { ok: false; error: JoinError };
  /**
   * R3 finding 5: the Room for a code `create` handed out could not start. The code is freed and, if it is still the player's
   * active game, the record goes back to what it was (`previous`, Q12) or is cleared: they are not left on a dead code.
   */
  cancelCreate(playerId: string, code: string, previous: ActiveGame | null): void;
  /** Q17: a fresh live code for a rematch room (the host's room asked; no per-player limit, the room allows one rematch per game). */
  rematchCode(): string;
  /** §4.2, §9, Q12: may this player open a socket to this code? Whether the room is full, started or closed is the room's call. */
  checkJoin(req: JoinReq): { ok: true; code: string } | { ok: false; error: JoinError };
  /** §7.3: the player's open game, or the "ended while you were away" notice (read once), or null. */
  me(req: MeReq): { ok: true; game: ActiveGame | null } | { ok: false; error: 'badToken' };

  // The Room's side (DirectoryPort). `from` is the calling room's code: a room that is no longer the player's active game
  // (they created another, Q12) cannot change the record. Left out by trusted callers (tests of the index itself).
  setActive(playerId: string, game: { code: string; mode: Mode | null; phase: 'lobby' | 'game'; rematch?: true } | null, from?: string): void;
  setEnded(playerId: string, code: string, from?: string): void;
  freeCode(code: string): void;
  /** R-12.4, §1: one result record per game id, and each player's latest name. */
  recordResult(r: ResultRecord, names: { playerId: string; name: string }[]): void;
  /** Leaderboard §7.1, §7.3: the board body. One store read (the summary row); aliases, names and the import flag are in memory. */
  leaderboard(): LeaderboardBody;
  /**
   * Leaderboard L1: import, link and re-link. The caller's token is checked, then its Player ID against `adminId` (the
   * Worker's ADMIN_PLAYER_ID secret; null or empty refuses everyone), directly or through an alias (§11.1). Never trusted from the client.
   */
  admin(caller: { playerId: string; tokenHash: string; adminId: string | null }, op: AdminOp): AdminRes;
}

export function createDirectory(deps: DirectoryDeps): Directory {
  // Players are loaded once per wake: at most ~10,000 small records.
  const players = new Map<string, PlayerRec>();
  for (const key of deps.store.list(PREFIX)) {
    const rec = deps.store.get<PlayerRec>(key);
    if (rec) players.set(key.slice(PREFIX.length), rec);
  }
  const live = new Set(deps.store.list(CODE).map((k) => k.slice(CODE.length)));
  // Leaderboard §7.3: the small tables a board read needs, loaded once per wake and kept in step by the admin calls.
  const loadLb = () => ({
    aliases: Object.fromEntries(deps.store.list(ALIAS).map((k) => [k.slice(ALIAS.length), deps.store.get<string>(k)!])) as Record<string, string>,
    imported: deps.store.get(IMPORTED) !== null,
  });
  let lb = loadLb();

  /** Spends one try from every key's bucket, or none if any is empty (§9). */
  const spend = (keys: string[], limit: typeof JOIN_LIMIT): boolean => {
    const buckets = new Map<string, Bucket>();
    for (const k of keys) {
      const b = deps.store.get<Bucket>(BUCKET + k);
      if (b) buckets.set(k, b);
    }
    const r = takeAll(buckets, keys, deps.clock.now(), limit);
    for (const [k, b] of r.put) deps.store.put(BUCKET + k, b);
    return r.ok;
  };
  const activeOf = (playerId: string): ActiveGame | null => deps.store.get<ActiveGame>(ACTIVE + playerId);
  /** Q12: `from` may change the record when it has none, an ended notice, or the same room's. */
  const current = (playerId: string, from: string): boolean => {
    const a = activeOf(playerId);
    return a === null || a.phase === 'ended' || a.code === from;
  };

  return {
    hello(req) {
      if (req.ip !== undefined && !spend([`hello:ip:${req.ip}`], HELLO_LIMIT)) return { ok: false, error: 'rateLimited' };
      const r = hello(players, req, deps.clock.now(), deps.random);
      if (r.put) {
        const [id, rec] = r.put;
        deps.store.put(PREFIX + id, rec);
        players.set(id, rec);
      }
      return r.res;
    },
    verify: (playerId, tokenHash) => verify(players, playerId, tokenHash),
    nameOf: (playerId) => players.get(playerId)?.name ?? null,

    create({ playerId, tokenHash }) {
      if (!verify(players, playerId, tokenHash)) return { ok: false, error: 'badToken' };
      if (!spend([`create:${playerId}`], CREATE_LIMIT)) return { ok: false, error: 'rateLimited' };
      const old = activeOf(playerId);
      const previous = canCreate(old) === 'otherGame' ? old : null;
      const code = allocateCode(live, deps.random);
      deps.store.put(CODE + code, 1);
      live.add(code);
      deps.store.put(ACTIVE + playerId, { code, mode: null, phase: 'lobby' } satisfies ActiveGame);
      return { ok: true, code, previous };
    },

    rematchCode() {
      const code = allocateCode(live, deps.random);
      deps.store.put(CODE + code, 1);
      live.add(code);
      return code;
    },

    cancelCreate(playerId, code, previous) {
      this.freeCode(code);
      if (activeOf(playerId)?.code !== code) return;
      if (previous) deps.store.put(ACTIVE + playerId, previous);
      else deps.store.delete(ACTIVE + playerId);
    },

    checkJoin({ code, playerId, tokenHash, ip }) {
      if (!verify(players, playerId, tokenHash)) return { ok: false, error: 'badToken' };
      const active = activeOf(playerId);
      const resolved = resolveJoin(code, live);
      // Q12: seated in another lobby or game is "otherGame"; the same room is a rejoin, not another game.
      const seatedHere = resolved.ok && active !== null && active.phase !== 'ended' && active.code === resolved.code;
      // §9: every other try spends one from the token's and the IP's bucket, whatever the answer, so guessing codes costs
      // tries. A seat holder coming back (reconnect after a drop) is not guessing and is not counted.
      if (!seatedHere && !spend([`join:t:${tokenHash}`, `join:ip:${ip}`], JOIN_LIMIT)) return { ok: false, error: 'rateLimited' };
      if (!resolved.ok) return resolved;
      if (!seatedHere && active !== null && active.phase !== 'ended') return { ok: false, error: 'otherGame' };
      return resolved;
    },

    me({ playerId, tokenHash }) {
      if (!verify(players, playerId, tokenHash)) return { ok: false, error: 'badToken' };
      const g = activeOf(playerId);
      // The ended notice is shown once; it is cleared as it is read.
      if (g?.phase === 'ended') deps.store.delete(ACTIVE + playerId);
      return { ok: true, game: g };
    },

    setActive(playerId, game, from) {
      if (from !== undefined && !current(playerId, from)) return;
      if (game === null) deps.store.delete(ACTIVE + playerId);
      else deps.store.put(ACTIVE + playerId, { code: game.code, mode: game.mode, phase: game.phase, ...(game.rematch ? { rematch: true as const } : {}) } satisfies ActiveGame);
    },
    setEnded(playerId, code, from) {
      if (from !== undefined && !current(playerId, from)) return;
      deps.store.put(ACTIVE + playerId, { code, mode: null, phase: 'ended' } satisfies ActiveGame);
    },
    recordResult: (r, names) => storeResult(deps.store, r, names),
    leaderboard() {
      let summary = deps.store.get<LbSummary>(SUMMARY);
      // §7.2: results written before the leaderboard existed: the summary is built once, then kept with each result.
      if (summary === null) {
        let built: LbSummary | null = null;
        deps.store.transaction(() => {
          built = rebuildStored(deps.store);
        });
        summary = built!;
      }
      const names: Record<string, string> = {};
      const colors: Record<string, Color> = {};
      const name = (id: string) => {
        const p = players.get(id);
        if (p === undefined) return;
        // §6: a blank app name is never shown; the row falls back to its record or legacy name.
        if (p.name.trim() !== '') names[id] = p.name;
        if (p.color !== undefined) colors[id] = p.color;
      };
      for (const [key, e] of Object.entries(summary.players)) {
        name(key);
        if (e.last) name(e.last.id);
      }
      return { v: LB_API_VERSION, summary, aliases: { ...lb.aliases }, names, colors, imported: lb.imported };
    },
    admin({ playerId, tokenHash, adminId }, op) {
      if (!verify(players, playerId, tokenHash)) return { ok: false, error: 'badToken', reason: null };
      // Blake, 2026-12-08: the secret may be set with or without "#" (and stray spaces); both sides compare as bare digits.
      const bare = (id: string) => id.trim().replace(/^#/, '').trim();
      const admin = adminId === null ? '' : bare(adminId);
      // §11.1 (Approved 2026-12-10): the admin's moved phone counts too: an ID the alias table (§10.6) maps to the admin's.
      // Read only after the token check above; the table is written only by the admin, never from the request.
      const alias = lb.aliases[playerId];
      const isAdmin = bare(playerId) === admin || (alias !== undefined && bare(alias) === admin);
      if (admin === '' || !isAdmin) return { ok: false, error: 'notAdmin', reason: null };
      if (op.op === 'players') return { ok: true, players: [...players].map(([id, p]) => ({ playerId: id, name: p.name })).sort((a, b) => (a.playerId < b.playerId ? -1 : 1)) };
      if (op.op === 'games') return listGames(deps.store, op.before);
      try {
        if (op.op === 'count') return setCount(deps.store, op.gameId, op.counts);
        return op.op === 'import' ? importLegacy(deps.store) : changeLinks(deps.store, op, (id) => players.has(id));
      } finally {
        lb = loadLb(); // the in-memory copies follow the store, also after a failed write
      }
    },
    freeCode(code) {
      deps.store.delete(CODE + code);
      live.delete(code);
    },
  };
}
