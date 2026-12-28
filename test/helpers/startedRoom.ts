// Shared by the room game tests: a Room with a game already started, and short ways to read and drive it.
import type { Mode, State } from '../../src/engine/index';
import { createSeededRng } from '../../src/engine/rng';
import type { StoredGame } from '../../src/server/room/game';
import { readGame, writeGame } from '../../src/server/room/persist';
import { DEFAULT_RULES } from '../../src/server/room/lobby';
import type { LobbyRules } from '../../src/shared/protocol';
import type { SessionAction } from '../../src/session/local/types';
import { botStep } from './bot';
import { roomRig, type RoomRig } from './roomRig';
import { actorOf } from './shortRuns';

export const IDS = ['#0001', '#0002', '#0003', '#0004', '#0005', '#0006'];

/** A started game: n players joined, the host picked `mode` and started (no shared colours, so no fight). */
export function started(n: number, mode: Mode, opts: { dev?: boolean; rules?: Partial<LobbyRules> } = {}) {
  const r = roomRig({ dev: opts.dev });
  const ids = IDS.slice(0, n);
  const socks = ids.map((id) => r.join(id));
  r.say(socks[0]!, { t: 'lobby.mode', mode });
  if (opts.rules) r.say(socks[0]!, { t: 'lobby.rules', rules: { ...DEFAULT_RULES, ...opts.rules } });
  r.say(socks[0]!, { t: 'lobby.start' });
  return { r, ids, socks };
}

export const stored = (r: RoomRig): StoredGame => readGame(r.store)!;
export const logLen = (r: RoomRig) => stored(r).log.length;
export const act = (r: RoomRig, sock: string, id: string, action: SessionAction, seq = logLen(r)) => r.say(sock, { t: 'act', id, seq, action });
export const results = (r: RoomRig, sock: string) => r.to(sock).filter((m) => m.t === 'actResult');
export const batches = (r: RoomRig, sock: string) => r.to(sock).filter((m) => m.t === 'batch');

/** The next decision of the first seat still to act, as a test bot would make it. */
export function next(r: RoomRig, rng = createSeededRng(9)): { seat: number; action: SessionAction } {
  const s: State = stored(r).state;
  const seat = actorOf(s);
  return { seat, action: botStep(s, seat, rng) as SessionAction };
}

/** Edits the stored game and wakes the room from it (a restart): the shortest way to reach a position. */
export function tamper(r: RoomRig, fn: (g: StoredGame) => void): void {
  const g = stored(r);
  fn(g);
  writeGame(r.store, g);
  r.restart();
}
