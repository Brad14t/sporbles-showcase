// Room persistence (phase-4-online §7.4). Three kinds of key, so no stored value grows with the game (DO values are
// capped at 2 MB; Review Focus 4):
//   'room'        phase, lobby, fight, timers, jobs, presence (small, rewritten on every save)
//   'game'        a StoredGame head: settings, seed, state snapshot, seats, action ids (rewritten when the game changes)
//   'log:000000'  one LogEntry per key (written once, when the action is accepted)
// The snapshot is authoritative, never a replay from the seed (§7.4). Pure: it only talks to a RoomStore.
import type { State } from '../../engine/index';
import { ZERO_STATS } from '../../engine/stats';
import type { LogEntry } from '../../shared/gameCore';
import type { RoomStore } from './deps';
import type { StoredGame } from './game';
import { newCollusion } from '../../session/collusion';
import { emptyChat } from './chat';
import { emptyPresence } from './presence';
import type { RoomMeta, RoomPhase } from './room';
import { emptyTimer } from './timer';

/** 0 was the first layout (no `stats` in the State, R-15.3). Each bump needs a migration and a test. */
export const SCHEMA_VERSION = 1;

export const ROOM_KEY = 'room';
export const GAME_KEY = 'game';
export const LOG_PREFIX = 'log:';
export const logKey = (index: number): string => `${LOG_PREFIX}${String(index).padStart(6, '0')}`;

/** What 'game' holds: a StoredGame without its log, plus the version and how many log keys belong to it. */
export type GameHead = Omit<StoredGame, 'log'> & { schemaVersion: number; logLength: number };
/** What 'room' holds: the room without its game. */
export type RoomRecord = Omit<RoomMeta, 'game'>;

/** What was last written, so a save writes only what changed (a game is replaced as a whole object, never edited). */
export interface Persisted {
  game: StoredGame | null;
  logLength: number;
}
export const persistedOf = (m: Pick<RoomMeta, 'game'>): Persisted => ({ game: m.game, logLength: m.game?.log.length ?? 0 });

/** One accepted action (or any other change) is one transaction: room, game head and the new log entries land together. */
export function saveAction(store: RoomStore, meta: RoomMeta, prev: Persisted): void {
  const { game, ...record } = meta;
  store.transaction(() => {
    store.put(ROOM_KEY, record);
    if (game === prev.game) return;
    if (game === null) {
      store.delete(GAME_KEY); // §7.5: purged
      for (const k of store.list(LOG_PREFIX)) store.delete(k);
      return;
    }
    const { log, ...rest } = game;
    const head: GameHead = { ...rest, schemaVersion: SCHEMA_VERSION, logLength: log.length };
    store.put(GAME_KEY, head);
    for (let i = prev.logLength; i < log.length; i++) store.put(logKey(i), log[i]);
    for (let i = log.length; i < prev.logLength; i++) store.delete(logKey(i));
  });
}

/** Writes a whole game (head and every entry), for tests and tools that set a position up. */
export function writeGame(store: RoomStore, game: StoredGame): void {
  const { log, ...rest } = game;
  store.put(GAME_KEY, { ...rest, schemaVersion: SCHEMA_VERSION, logLength: log.length } satisfies GameHead);
  for (const k of store.list(LOG_PREFIX)) store.delete(k);
  log.forEach((e, i) => store.put(logKey(i), e));
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const PHASES: readonly string[] = ['lobby', 'fight', 'starting', 'game', 'closed', 'abandoned'];

/**
 * R-15.3, §7.4: a State from any earlier layout, or null if it is not one. Version 0 had no `stats`: every seat gets zeros.
 * The shape check is deliberately coarse (what the engine would crash on), not a second engine.
 */
export function migrateState(raw: unknown): State | null {
  if (!isObj(raw)) return null;
  const ok =
    Array.isArray(raw.hands) &&
    raw.hands.every(Array.isArray) &&
    Array.isArray(raw.marbles) &&
    Array.isArray(raw.drawPile) &&
    Array.isArray(raw.played) &&
    Array.isArray(raw.foldedPile) &&
    Array.isArray(raw.team) &&
    isObj(raw.settings) &&
    isObj(raw.board) &&
    isObj(raw.round) &&
    isObj(raw.turn) &&
    typeof raw.phase === 'string';
  if (!ok) return null;
  const n = (raw.hands as unknown[]).length;
  let stats = raw.stats;
  if (stats === undefined) stats = Array.from({ length: n }, () => ({ ...ZERO_STATS }));
  if (!Array.isArray(stats) || stats.length !== n || !stats.every((s) => isObj(s) && ['kills', 'eliminations', 'deaths'].every((k) => typeof s[k] === 'number'))) return null;
  return { ...(raw as unknown as State), stats: stats as State['stats'] };
}

export type Loaded = { ok: true; room: RoomRecord; game: StoredGame | null } | { ok: false; reason: string; code: string | null };

/** §7.4: reads a room back. A value that fails its shape check or migration is a failure to report, never a crash. */
export function loadRoom(store: RoomStore): Loaded {
  const raw = store.get<Record<string, unknown>>(ROOM_KEY);
  const code = isObj(raw) && typeof raw.code === 'string' ? raw.code : null;
  const bad = (reason: string): Loaded => ({ ok: false, reason, code });
  if (!isObj(raw) || typeof raw.code !== 'string' || typeof raw.phase !== 'string' || !PHASES.includes(raw.phase) || !isObj(raw.lobby) || !Array.isArray(raw.jobs)) return bad('room record');
  const room = { ...raw, timer: raw.timer ?? emptyTimer(), presence: raw.presence ?? emptyPresence(), chat: raw.chat ?? emptyChat(), collusion: raw.collusion ?? newCollusion() } as unknown as RoomRecord;
  const phase = room.phase as RoomPhase;
  const head = store.get<Record<string, unknown>>(GAME_KEY);
  if (head === null) return phase === 'game' ? bad('missing game') : { ok: true, room, game: null };
  if (!isObj(head)) return bad('game record');
  const version = head.schemaVersion === undefined ? 0 : head.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0 || version > SCHEMA_VERSION) return bad('schema version');
  const state = migrateState(head.state);
  if (state === null) return bad('state shape');
  const length = head.logLength;
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0) return bad('log length');
  const log: LogEntry[] = [];
  for (let i = 0; i < length; i++) {
    const e = store.get<LogEntry>(logKey(i));
    if (!isObj(e) || !Array.isArray(e.events) || typeof e.seat !== 'number') return bad(`log entry ${i}`);
    log.push(e);
  }
  const { schemaVersion: _v, logLength: _l, state: _s, ...rest } = head;
  if (!Array.isArray(rest.players) || !Array.isArray(rest.seats) || !isObj(rest.settings) || !isObj(rest.actionIds) || typeof rest.draws !== 'number' || rest.seed === undefined) return bad('game fields');
  return { ok: true, room, game: { ...(rest as unknown as Omit<StoredGame, 'state' | 'log'>), state, log } };
}

/** The stored game as one object (head + every entry), or null. For tests and tools; the Room uses loadRoom. */
export function readGame(store: RoomStore): StoredGame | null {
  const r = loadRoom(store);
  return r.ok ? r.game : null;
}
