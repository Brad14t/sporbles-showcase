// The running game inside a Room (phase-4-online §5): the shared game core plus who sits where, the dedupe memory for
// repeated action ids, and the per-seat messages. Pure: no clock, storage or sockets. Seat comes from the socket's
// bound player (the protocol has no seat field), never from a message (§5.1).
import { eventsFor, turnStatus, viewFor, type Settings } from '../../engine/index';
import type { Color } from '../../lobby/colorFight';
import { createGameCore, type GameCore, type LogEntry, type Seed } from '../../shared/gameCore';
import type { Batch, BotLevel, ClientMsg, Snapshot } from '../../shared/protocol';
import { isBotLevel } from '../../bots/decide';
import type { ActResult, GameMeta, SeatInfo } from '../../session/local/types';
import type { RoomDeps } from './deps';
import { nearEnd } from './devStarts';
import { botLevelOf, botsOf, countsOf, isBotId, type LobbyState } from './lobby';

/** §5.1: how many recent action ids per player are remembered, so a retry after a reconnect applies once. */
export const ACTION_ID_MEMORY = 8;

export interface RoomGame {
  core: GameCore;
  code: string;
  seats: SeatInfo[];
  /** Player ID per seat. */
  players: string[];
  meta: GameMeta;
  gameId: string;
  /** Four crypto words, never sent to any phone (§5.2). */
  seed: Seed;
  settings: Settings;
  /** Last 8 accepted action ids per player and the result each got. */
  actionIds: Record<string, { id: string; result: ActResult }[]>;
  /** online-bots §4.6: the bots' own randomness (botRng). SERVER ONLY, never sent. Missing = no bots (older saves too). */
  botSeed?: number;
  /** R-15.5 v1.7: each bot seat's level. Missing (no bots, or a save from before levels) = Easy. */
  botLevels?: Record<number, BotLevel>;
}

/** What is stored for a game (a RoomGame minus the live core; Task 7.4 splits the log into one key per entry). */
export interface StoredGame {
  code: string;
  seats: SeatInfo[];
  players: string[];
  meta: GameMeta;
  gameId: string;
  seed: Seed;
  settings: Settings;
  actionIds: RoomGame['actionIds'];
  botSeed?: number;
  botLevels?: Record<number, BotLevel>;
  state: ReturnType<GameCore['state']>;
  draws: number;
  log: LogEntry[];
}

export function storedOf(g: RoomGame): StoredGame {
  const { core, ...rest } = g;
  // actionIds is copied: the live game keeps changing it in place, and a stored copy must not follow (alarm rollback).
  return { ...rest, actionIds: JSON.parse(JSON.stringify(rest.actionIds)) as RoomGame['actionIds'], state: core.state(), draws: core.draws(), log: [...core.log()] };
}

/** R-15.5 v1.7: the level a bot seat plays at; Easy for a save from before levels. */
export const levelOfSeat = (g: Pick<RoomGame, 'botLevels'>, seat: number): BotLevel => (isBotLevel(g.botLevels?.[seat]) ? g.botLevels![seat]! : 'easy');

/** online-bots §4.1: the seats a bot plays, in seat order. A game saved before bots has none. */
export const botSeatsOf = (g: Pick<RoomGame, 'seats'>): number[] => g.seats.filter((s) => s.controller === 'bot').map((s) => s.seat);

/** §7.4: the core is rebuilt from (state, draws, log); the next deal comes out the same. */
export function gameOf(s: StoredGame): RoomGame {
  const { state, draws, log, ...rest } = s;
  return { ...rest, core: createGameCore({ settings: s.settings, seed: s.seed, state, draws, log }) };
}

/**
 * R-4.2, R-3.1, R-2.3: seats in lobby order with the colours the lobby settled. `start: 'nearEnd'` and OPEN_HANDS are
 * dev-only (§5.2): refused unless `deps.dev`; such a game is `dev: true` and never recorded.
 */
export function startGame(l: LobbyState, colors: Record<string, Color>, deps: Pick<RoomDeps, 'random' | 'dev'>, start?: 'nearEnd'): RoomGame {
  if (l.mode === null) throw new Error('startGame: no mode');
  if (start === 'nearEnd' && !deps.dev) throw new Error('startGame: a near-end start is refused in production');
  if (l.rules.openHands && !deps.dev) throw new Error('startGame: the open table is refused in production');
  const { countsOnLeaderboard: _counts, ...engineRules } = l.rules; // v1.1: the engine never sees the leaderboard switch
  const settings: Settings = { playerCount: l.seats.length, mode: l.mode, ...engineRules };
  const seed: Seed = [deps.random(), deps.random(), deps.random(), deps.random()]; // 128 bits (R2 item 5)
  const gameId = `g${deps.random().toString(36)}`;
  const core = createGameCore({ settings, seed, state: null, draws: 0, log: [], start: start === 'nearEnd' ? () => nearEnd(settings, typeof seed === 'number' ? seed : seed[0]) : undefined });
  const team = core.state().team;
  // online-bots §4.1: a bot seat is played by the Room. R-12.5, C-184: any bot seat → meta.bot → no record (buildResult).
  const seats: SeatInfo[] = l.seats.map((id, seat) => ({ seat, name: l.players[id]!.name, color: colors[id] ?? l.players[id]!.color, controller: isBotId(id) ? 'bot' : 'human', team: team[seat] ?? null }));
  const bots = botsOf(l).length > 0;
  return {
    core,
    code: l.code,
    seats,
    players: [...l.seats],
    meta: { bot: bots, dev: start === 'nearEnd' || l.rules.openHands, counts: countsOf(l) }, // v1.1 R-12.5
    gameId,
    seed,
    settings,
    actionIds: {},
    ...(bots ? { botSeed: deps.random(), botLevels: Object.fromEntries(l.seats.flatMap((id, seat) => (isBotId(id) ? [[seat, botLevelOf(l, id)]] : []))) } : {}),
  };
}

/**
 * §5.1 (Blake, R2 item 1): is `seq` fresh enough for a decision of one seat? In the play phase only one seat acts, so the seq
 * must be the latest. In the pass phase every seat picks at once (R-6.2.1): another seat's pick moves the log on, so a
 * seq from anywhere in this pass phase is fine; the seat's own pick being still due is the engine's check.
 */
export function seqFresh(g: RoomGame, seq: number): boolean {
  const log = g.core.log();
  if (g.core.state().phase !== 'pass') return seq === log.length;
  // The pass phase began after the last entry that was not a pick (a pick may be changed, so picks != entries).
  let start = log.length;
  while (start > 0 && isPassEntry(log[start - 1]!)) start--;
  return seq >= start && seq <= log.length;
}

const isPassEntry = (e: LogEntry): boolean => e.action.kind === 'pass' || (e.action.kind === 'timeout' && e.events[0]?.type === 'pass');

/**
 * R-6.4.4, §5.1: one act from `seat`. Refused (nothing changes) when the seq is stale, the action is a timeout (only the
 * server's own timer calls that, C-163), or the engine says no. A repeated action id returns its first result.
 */
export function handleAct(g: RoomGame, seat: number, m: Extract<ClientMsg, { t: 'act' }>): { result: ActResult; accepted: boolean; entry: LogEntry | null } {
  const who = g.players[seat];
  if (who === undefined) return { result: { ok: false, reason: 'not seated' }, accepted: false, entry: null };
  const seen = g.actionIds[who]?.find((a) => a.id === m.id);
  if (seen) return { result: seen.result, accepted: false, entry: null };
  if (!seqFresh(g, m.seq)) return { result: { ok: false, reason: 'stale' }, accepted: false, entry: null };
  if (m.action.kind === 'timeout') return { result: { ok: false, reason: 'the server owns the turn timer' }, accepted: false, entry: null };
  const r = g.core.apply(seat, m.action);
  if (!r.ok) return { result: r, accepted: false, entry: null };
  // The sender gets the same events its batch carries (R-5.4), never the raw log entry.
  const result: ActResult = { ok: true, seq: r.entry.seq, events: eventsFor(r.entry.events, seat) };
  g.actionIds[who] = [...(g.actionIds[who] ?? []), { id: m.id, result }].slice(-ACTION_ID_MEMORY);
  return { result, accepted: true, entry: r.entry };
}

/** R-5.4, R-6.2.1: what `seat` is told about one accepted action. No legalMoves (Q20). */
export function batchFor(g: RoomGame, entry: LogEntry, seat: number, deadline: number | null, now: number): Batch {
  const state = g.core.state();
  return {
    seq: entry.seq,
    seat: entry.seat,
    action: g.core.shownAction(entry.seat, entry.action, seat),
    events: eventsFor(entry.events, seat),
    noMove: entry.noMove,
    view: viewFor(state, seat),
    status: turnStatus(state, seat),
    deadline,
    serverNow: now,
  };
}

/** §5.3: everything a phone needs on (re)connect, for one seat. */
export function snapshotFor(g: RoomGame, seat: number, extra: Pick<Snapshot, 'presence' | 'chat' | 'collusion' | 'collusionUsed' | 'deadline' | 'serverNow' | 'host'>): Snapshot {
  const state = g.core.state();
  return {
    seq: g.core.log().length,
    view: viewFor(state, seat),
    status: turnStatus(state, seat),
    deadline: extra.deadline,
    serverNow: extra.serverNow,
    you: seat,
    history: g.core.history(seat),
    seats: g.seats,
    presence: extra.presence,
    chat: extra.chat,
    collusion: extra.collusion,
    collusionUsed: extra.collusionUsed,
    meta: g.meta,
    code: g.code,
    host: extra.host,
  };
}
