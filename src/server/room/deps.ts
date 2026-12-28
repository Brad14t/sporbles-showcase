// What a Room needs from the outside (phase-4-online §2.4). The Worker adapter implements these with Cloudflare
// APIs; tests implement them in memory. Nothing here imports Cloudflare.
import type { Mode } from '../../engine/index';
import type { ServerMsg } from '../../shared/protocol';
import type { ResultRecord } from '../../shared/results';
import type { RematchSpec } from './rematch';

/** Synchronous key/value storage with one alarm (a DO's SQLite store behind `transactionSync`). */
export interface RoomStore {
  get<T>(key: string): T | null;
  put(key: string, value: unknown): void;
  delete(key: string): void;
  /** Keys starting with `prefix`, in key order. */
  list(prefix: string): string[];
  /** All writes inside `fn` land together, or none do if it throws. */
  transaction(fn: () => void): void;
  setAlarm(at: number | null): void;
}

export interface SocketHub {
  send(socketId: string, msg: ServerMsg): void;
  close(socketId: string): void;
  /**
   * `playerId` is null until the socket has said hello. `verified` is the Player ID the Worker checked against the
   * Directory (ID + token) before it accepted the socket (§3); null where nothing was checked (tests).
   */
  sockets(): { id: string; playerId: string | null; verified: string | null }[];
  bind(socketId: string, playerId: string): void;
  /** Q9 heartbeat: when this socket was last heard (its last auto-answered ping, or when it opened); null = unknown. */
  lastSeen(socketId: string): number | null;
}

/** The Room's side of the Directory (identity, active-game index, result records). */
export interface DirectoryPort {
  setActive(playerId: string, game: { code: string; mode: Mode | null; phase: 'lobby' | 'game'; rematch?: true } | null): void;
  /** §7.5: the game ended while players were away (abandoned): the player's Rejoin box says so instead of offering it. */
  setEnded(playerId: string, code: string): void;
  freeCode(code: string): void;
  recordResult(r: ResultRecord, names: { playerId: string; name: string }[]): void;
}

/**
 * Q17: the host tapped Rematch. The adapter gets a code from the Directory, makes the new Room from the spec, then calls
 * `rematchAllocated(code)` (before making the room) and `rematchReady(code)` on the old Room.
 */
export interface RematchPort {
  /** `code`: the one already handed out for this rematch, when there is one (a retry). */
  start(spec: RematchSpec, code?: string): void;
}

export interface RoomDeps {
  clock: { now(): number };
  store: RoomStore;
  hub: SocketHub;
  /** A uint32. The Worker adapter backs it with crypto.getRandomValues; the server never uses the global random. */
  random(): number;
  directory: DirectoryPort;
  rematch: RematchPort;
  /** DEV_STARTS = "1": near-end starts and open table are allowed (never in production). */
  dev: boolean;
}
