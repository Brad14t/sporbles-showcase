// The lobby reducer (RULES R-3.1–R-3.3, R-2.3, C-169, C-173; phase-4-online §4.4, §4.6). Pure: every function takes a
// LobbyState and returns a new one (or an error). The Room decides who is asking and what to send.
import type { Mode } from '../../engine/index';
import { BOT_NAMES } from '../../bots/easy';
import { COLORS, type Color, type LobbyPlayer } from '../../lobby/colorFight';
import type { BotLevel, JoinError, LobbyRules, LobbyRulesMsg, LobbyStage, LobbyView, RematchWait } from '../../shared/protocol';
import { isBotLevel } from '../../bots/decide';

export interface LobbyState {
  code: string;
  host: string;
  /** Players in the order they joined. Host hand-off follows it (§4.6); seats can be swapped, this never is. */
  joinOrder: string[];
  /** Player ID per seat index (Seat 1 = index 0). Host swaps change this only (C-169). */
  seats: string[];
  players: Record<string, { name: string; color: Color }>;
  mode: Mode | null;
  /** §4.4 (Blake, 2026-12-07): everyone sees 05 or 06 together; the host's Next and Back move it. Missing in older saves = 'waiting'. */
  stage: LobbyStage;
  rules: LobbyRules;
  createdAt: number;
  /** R-15.5 v1.7: each bot's level, by bot ID. A bot with none (new, or from an older save) is on 'easy'. */
  botLevels?: Record<string, BotLevel>;
}

export type LobbyError = JoinError | 'notHost' | 'badMode' | 'badRules' | 'badSeat' | 'notWaiting' | 'notBot';
export type LobbyResult = { ok: true; l: LobbyState } | { ok: false; error: LobbyError };

export const MAX_PLAYERS = 8;
/** Q11: the host's turn timer, in seconds. */
export const TIMER_MIN_S = 10;
export const TIMER_MAX_S = 600;

export const DEFAULT_RULES: LobbyRules = { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true }; // v1.1 §3.1: on by default

/** R-3.1: which modes each player count allows (a test keeps this equal to the engine's table). */
export const MODES_FOR_COUNT: Readonly<Record<number, readonly Mode[]>> = {
  3: ['FFA'],
  4: ['2v2'],
  5: ['FFA'],
  6: ['2v2v2', '3v3', 'FFA'],
  7: ['FFA'],
  8: ['FFA'],
};

export const modeFits = (mode: Mode, count: number): boolean => MODES_FOR_COUNT[count]?.includes(mode) ?? false;

/** A new lobby with the host in Seat 1 (R-3.3). */
export function newLobby(code: string, host: { playerId: string; name: string; color: Color }, createdAt: number): LobbyState {
  return {
    code,
    host: host.playerId,
    joinOrder: [host.playerId],
    seats: [host.playerId],
    players: { [host.playerId]: { name: host.name, color: host.color } },
    mode: null,
    stage: 'waiting',
    rules: { ...DEFAULT_RULES },
    createdAt,
  };
}

const firstUnused = (l: LobbyState): Color => COLORS.find((c) => !Object.values(l.players).some((p) => p.color === c)) ?? COLORS[0];

/** TEAMMATE_CONTROL means nothing outside the team modes (§4.4). */
const normalizeRules = (rules: LobbyRules, mode: Mode | null): LobbyRules => (mode === 'FFA' || mode === null ? { ...rules, teammateControl: false } : rules);

/**
 * C-169, R-3.3: the next seat clockwise, in the order players join. `color: null` takes the first unused colour; a
 * colour another player holds is allowed (R-2.3: shared colours are settled by the colour fight). Joining again is a no-op,
 * and the name the player first joined with is kept (C-173).
 */
export function join(l: LobbyState, p: { playerId: string; name: string; color: Color | null }): LobbyResult {
  if (l.players[p.playerId]) return { ok: true, l };
  if (l.seats.length >= MAX_PLAYERS) return { ok: false, error: 'full' };
  const seats = [...l.seats, p.playerId];
  // R-3.1: a mode that no longer fits the count is cleared, so the host picks again (Blake, R1 2026-12-06).
  const mode = l.mode !== null && modeFits(l.mode, seats.length) ? l.mode : null;
  return {
    ok: true,
    l: {
      ...l,
      // The first player into an emptied lobby hosts it (§4.6).
      host: l.host === '' ? p.playerId : l.host,
      joinOrder: [...l.joinOrder, p.playerId],
      seats,
      players: { ...l.players, [p.playerId]: { name: p.name, color: p.color ?? firstUnused(l) } },
      mode,
      stage: mode === null ? 'waiting' : l.stage,
      rules: normalizeRules(l.rules, mode),
    },
  };
}

/**
 * Leaving frees the seat and later players move up one (Q7). The host passes to the next by join order (§4.6). A mode
 * that no longer fits the count is cleared (R-3.1, §4.4), and TEAMMATE_CONTROL goes with it.
 */
export function leave(l: LobbyState, playerId: string): LobbyState {
  if (!l.players[playerId]) return l;
  const { [playerId]: _gone, ...players } = l.players;
  const joinOrder = l.joinOrder.filter((id) => id !== playerId);
  // online-bots §3.2 (Q6): the last person gone, the bots go too, so the lobby is empty and closes as one does.
  if (joinOrder.length === 0) return { ...l, joinOrder, seats: [], players: {}, host: '', mode: null, stage: 'waiting', rules: normalizeRules(l.rules, null) };
  const seats = l.seats.filter((id) => id !== playerId);
  const mode = l.mode !== null && modeFits(l.mode, seats.length) ? l.mode : null;
  return { ...l, joinOrder, seats, players, host: l.host === playerId ? (joinOrder[0] ?? '') : l.host, mode, stage: mode === null ? 'waiting' : l.stage, rules: normalizeRules(l.rules, mode) };
}

/** §4.4 (Blake, 2026-12-07): the host's Next (to 06, once a mode is picked) or Back (to 05) moves everyone. */
export function setStage(l: LobbyState, by: string, stage: LobbyStage): LobbyResult {
  if (by !== l.host) return { ok: false, error: 'notHost' };
  if (stage === 'mode' && l.mode === null) return { ok: false, error: 'badMode' };
  return { ok: true, l: { ...l, stage } };
}

/** C-169: the host swaps two seats; teams follow the seats (R-3.2). */
export function swap(l: LobbyState, by: string, a: number, b: number): LobbyResult {
  if (by !== l.host) return { ok: false, error: 'notHost' };
  const ok = (i: number) => Number.isInteger(i) && i >= 0 && i < l.seats.length;
  if (!ok(a) || !ok(b) || a === b) return { ok: false, error: 'badSeat' };
  const seats = [...l.seats];
  [seats[a], seats[b]] = [seats[b]!, seats[a]!];
  return { ok: true, l: { ...l, seats } };
}

/** R-3.1: only a mode that fits the count. Choosing Free-for-All drops TEAMMATE_CONTROL. */
export function setMode(l: LobbyState, by: string, mode: Mode): LobbyResult {
  if (by !== l.host) return { ok: false, error: 'notHost' };
  if (!modeFits(mode, l.seats.length)) return { ok: false, error: 'badMode' };
  return { ok: true, l: { ...l, mode, rules: normalizeRules(l.rules, mode) } };
}

/**
 * §4.4, Q11: host only; the timer is off or 10 s – 10 min; TEAMMATE_CONTROL only in a team mode (OFF otherwise).
 * v1.1 Review 1: rules without the leaderboard switch (a phone built before v1.1) keep the lobby's current value.
 */
export function setRules(l: LobbyState, by: string, msg: LobbyRulesMsg): LobbyResult {
  // online-bots §3.5: while a bot is seated the switch is locked; the host's stored choice is kept.
  const locked = botsOf(l).length > 0;
  const rules: LobbyRules = { ...msg, countsOnLeaderboard: locked ? l.rules.countsOnLeaderboard !== false : (msg.countsOnLeaderboard ?? countsOf(l)) };
  if (by !== l.host) return { ok: false, error: 'notHost' };
  const t = rules.turnTimerSeconds;
  if (t !== null && !(Number.isInteger(t) && t >= TIMER_MIN_S && t <= TIMER_MAX_S)) return { ok: false, error: 'badRules' };
  if (rules.teammateControl && (l.mode === 'FFA' || l.mode === null)) return { ok: false, error: 'badRules' };
  return { ok: true, l: { ...l, rules: { ...rules } } };
}

/**
 * v1.1 §3.1: a lobby saved before v1.1 has no switch: on. online-bots §3.5 (R-12.5, Q1): off while any bot is seated;
 * the stored switch is left alone, so removing the last bot restores the host's choice.
 */
export const countsOf = (l: Pick<LobbyState, 'rules'> & Partial<Pick<LobbyState, 'seats'>>): boolean =>
  l.rules.countsOnLeaderboard !== false && !(l.seats ?? []).some(isBotId);

// ---- Bots (online-bots §3) ----------------------------------------------------------------------------------

const BOT_ID = /^bot:[1-7]$/;
/** §3.2: `bot:1` … `bot:7`, IDs the identity server never issues. */
export const isBotId = (id: string): boolean => BOT_ID.test(id);
/** Bot seats' IDs in seat order. Derived from the seats, so older saves need no field. */
export const botsOf = (l: Pick<LobbyState, 'seats'>): string[] => l.seats.filter(isBotId);
export const peopleCount = (l: Pick<LobbyState, 'seats'>): number => l.seats.filter((id) => !isBotId(id)).length;
/** R-15.5 v1.7: a bot's level; new bots, and every bot of an older save, are on Easy. */
export const botLevelOf = (l: Pick<LobbyState, 'botLevels'>, id: string): BotLevel => (isBotLevel(l.botLevels?.[id]) ? l.botLevels![id]! : 'easy');

/** R-15.5 Q5: a mode that fits the seat count (R-3.1) and at least 2 people. */
export const canStart = (l: LobbyState): boolean => l.mode !== null && modeFits(l.mode, l.seats.length) && peopleCount(l) >= 2;

/** C-176 (Q7): the colour fight is among people only; bots never share a colour with anyone. */
export const peopleOf = (l: LobbyState): LobbyPlayer[] => l.seats.filter((id) => !isBotId(id)).map((id) => ({ id, color: l.players[id]!.color }));

/** The count changed: a mode that no longer fits is cleared and everyone goes back to Waiting (R-3.1). */
function refit(l: LobbyState, seats: string[]): Pick<LobbyState, 'seats' | 'mode' | 'stage' | 'rules'> {
  const mode = l.mode !== null && modeFits(l.mode, seats.length) ? l.mode : null;
  return { seats, mode, stage: mode === null ? 'waiting' : l.stage, rules: normalizeRules(l.rules, mode) };
}

/**
 * R-3.3, §3.1: the host adds a bot in the Waiting stage. It takes the next seat (not the join order, §3.2), the next free
 * `bot:N`, the first unused name of BOT_NAMES (Q8) and the first unused colour (R-2.3).
 */
export function addBot(l: LobbyState, by: string): LobbyResult {
  if (by !== l.host) return { ok: false, error: 'notHost' };
  if ((l.stage ?? 'waiting') !== 'waiting') return { ok: false, error: 'notWaiting' };
  if (l.seats.length >= MAX_PLAYERS) return { ok: false, error: 'full' };
  const id = `bot:${[1, 2, 3, 4, 5, 6, 7].find((n) => !l.players[`bot:${n}`])!}`;
  const names = new Set(Object.values(l.players).map((p) => p.name));
  const name = BOT_NAMES.find((n) => !names.has(n)) ?? BOT_NAMES[0];
  return { ok: true, l: { ...l, ...refit(l, [...l.seats, id]), players: { ...l.players, [id]: { name, color: firstUnused(l) } } } };
}

/** §3.1: the host removes a bot in the Waiting stage; later seats move up one, as when a person leaves. */
export function removeBot(l: LobbyState, by: string, id: string): LobbyResult {
  if (by !== l.host) return { ok: false, error: 'notHost' };
  if ((l.stage ?? 'waiting') !== 'waiting') return { ok: false, error: 'notWaiting' };
  if (!isBotId(id) || !l.players[id]) return { ok: false, error: 'notBot' };
  const { [id]: _gone, ...players } = l.players;
  const { [id]: _level, ...botLevels } = l.botLevels ?? {}; // a bot added later under the same ID starts on Easy
  return { ok: true, l: { ...l, ...refit(l, l.seats.filter((s) => s !== id)), players, ...(l.botLevels ? { botLevels } : {}) } };
}

/** R-15.5 v1.7, bot-levels §5: the host sets one bot's level, in the Waiting stage only. */
export function setBotLevel(l: LobbyState, by: string, id: string, level: BotLevel): LobbyResult {
  if (by !== l.host) return { ok: false, error: 'notHost' };
  if ((l.stage ?? 'waiting') !== 'waiting') return { ok: false, error: 'notWaiting' };
  if (!isBotId(id) || !l.seats.includes(id)) return { ok: false, error: 'notBot' };
  return { ok: true, l: { ...l, botLevels: { ...l.botLevels, [id]: level } } };
}

/**
 * R-2.3: each player picks their own colour; a colour another person holds is allowed (the fight settles it). Q7: a bot
 * holding it moves at once to the person's old colour, or the first unused one if the old one is still held.
 */
export function setColor(l: LobbyState, playerId: string, color: Color): LobbyState {
  const p = l.players[playerId];
  if (!p) return l;
  let players = { ...l.players, [playerId]: { ...p, color } };
  for (const id of Object.keys(players)) {
    if (id === playerId || !isBotId(id) || players[id]!.color !== color) continue;
    const held = (c: Color) => Object.entries(players).some(([other, q]) => other !== id && q.color === c);
    players = { ...players, [id]: { ...players[id]!, color: held(p.color) ? (COLORS.find((c) => !held(c)) ?? p.color) : p.color } };
  }
  return { ...l, players };
}

/** `wait` (Q17b): the rematch wait's who-is-back list and times; added only while `phase` is 'starting'. */
export function lobbyView(l: LobbyState, online: (playerId: string) => boolean, phase: LobbyView['phase'] = 'lobby', wait?: RematchWait): LobbyView {
  return {
    code: l.code,
    host: l.host,
    seats: l.seats.map((playerId, seat) => {
      const bot = isBotId(playerId);
      return { seat, playerId, name: l.players[playerId]!.name, color: l.players[playerId]!.color, online: bot || online(playerId), bot, ...(bot ? { botLevel: botLevelOf(l, playerId) } : {}) };
    }),
    mode: l.mode,
    stage: l.mode === null ? 'waiting' : (l.stage ?? 'waiting'),
    rules: { ...l.rules, countsOnLeaderboard: countsOf(l) },
    phase,
    botLevel: botsOf(l).length > 0 ? botLevelOf(l, botsOf(l)[0]!) : null,
    // Q17b: IDs only, and only IDs already seated here.
    ...(phase === 'starting' && wait ? { back: wait.back.filter((id) => l.seats.includes(id)), waitEndsAt: wait.waitEndsAt, serverNow: wait.serverNow } : {}),
  };
}
