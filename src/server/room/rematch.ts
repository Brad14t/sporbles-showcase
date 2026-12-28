// Online rematch (phase-4-online Q17, Q17a). Pure: the old Room hands over a spec; a new Room is made from it.
import type { Mode } from '../../engine/index';
import type { Color } from '../../lobby/colorFight';
import type { BotLevel, LobbyRules } from '../../shared/protocol';
import { levelOfSeat, type RoomGame } from './game';
import type { LobbyState } from './lobby';

/** Q17: the new game's countdown waits for everyone to be back, but not longer than this. */
export const REMATCH_WAIT_MS = 30_000;

/** Same settings, same seats in the same order, same colours (Q17). No seed: the new game gets a fresh one (Q17a 2). */
export interface RematchSpec {
  host: string;
  mode: Mode;
  rules: LobbyRules;
  /** Bot seats keep their `bot:N` IDs, names, colours (online-bots §4.7) and levels (R-15.5 v1.7). */
  seats: { playerId: string; name: string; color: Color; botLevel?: BotLevel }[];
  /** People only: bots are never in the join order. */
  joinOrder: string[];
}

export function rematchSpecOf(g: Pick<RoomGame, 'seats' | 'players' | 'settings' | 'meta' | 'botLevels'>, lobby: Pick<LobbyState, 'host' | 'joinOrder'>): RematchSpec {
  const { teammateControl, homeLock, openHands, turnTimerSeconds } = g.settings;
  return {
    host: lobby.host,
    mode: g.settings.mode,
    rules: { teammateControl, homeLock, openHands, turnTimerSeconds, countsOnLeaderboard: g.meta.counts !== false }, // v1.1 §3.1
    seats: g.seats.map((s) => ({ playerId: g.players[s.seat]!, name: s.name, color: s.color, ...(s.controller === 'bot' ? { botLevel: levelOfSeat(g, s.seat) } : {}) })),
    joinOrder: [...lobby.joinOrder],
  };
}

/** The new room's lobby: the colours are already settled (no colour fight, R-2.3 was done for the first game). */
export function rematchLobby(code: string, spec: RematchSpec, createdAt: number): LobbyState {
  return {
    code,
    host: spec.host,
    joinOrder: [...spec.joinOrder],
    seats: spec.seats.map((s) => s.playerId),
    players: Object.fromEntries(spec.seats.map((s) => [s.playerId, { name: s.name, color: s.color }])),
    mode: spec.mode,
    stage: 'waiting',
    rules: { ...spec.rules },
    createdAt,
    ...(spec.seats.some((s) => s.botLevel) ? { botLevels: Object.fromEntries(spec.seats.flatMap((s) => (s.botLevel ? [[s.playerId, s.botLevel]] : []))) } : {}),
  };
}
