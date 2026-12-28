// The wire protocol between a phone and a Room (phase-4-online §5.3, §9). Pure types and a strict parser:
// every incoming message is size-capped and shape-checked before it reaches a room (§9).
// Optional fields are null, never undefined (Phase 3 rule). No message names a seat to act as (§5.1).
import type { Mode, Move, SeatView, TurnStatus } from '../engine/index';
import { COLORS, type Color } from '../lobby/colorFight';
import type { LB_API_VERSION, LbSummary } from './leaderboard';
import type { ActResult, ChatMessage, CollusionShown, GameEvent, GameMeta, LoggedAction, MoveLogEntry, NoMoveReason, Presence, SeatInfo, SessionAction } from '../session/local/types';

export const PROTOCOL_VERSION = 1;
/** §9: an incoming message over this many UTF-8 bytes is dropped. */
export const MAX_MSG_BYTES = 8192;
/** §8.1, Q15. */
export const CHAT_MAX = 200;
/** Same cap as the profile's name field (src/app/profile NAME_MAX); shared code may not import src/app. */
export const NAME_MAX_LEN = 16;
const ACTION_ID_MAX = 64;

/** POST /api/hello (§3): the device's own ID and token; the Worker hashes the token before the Directory sees it. */
export interface HelloBody {
  playerId: string;
  token: string;
  name: string;
  /** The phone already had a server-confirmed ID (R-3.4). */
  confirmed: boolean;
  /** Leaderboard Q12: the default marble colour (null = none chosen). Older phones leave it out. */
  color?: Color | null;
}
export type HelloResult = { ok: true; playerId: string; changed: boolean } | { ok: false; error: 'badToken' | 'idSpaceFull' };
/** Leaderboard L1: the admin calls (GET /api/leaderboard/admin/players, POST /api/leaderboard/admin/<op>). */
export type AdminOp =
  | { op: 'players' }
  | { op: 'import' }
  | { op: 'link'; name: string; playerId: string }
  | { op: 'unlink'; name: string }
  | { op: 'alias'; newId: string; targetId: string }
  | { op: 'unalias'; newId: string }
  /** v1.1 §4.2, Q3: one page of stored online games, newest first, after `before` (null = the first page). */
  | { op: 'games'; before: { endedAt: number; gameId: string } | null }
  /** v1.1 §4.1: Remove (false) or Restore (true); a plain "set to", never a flip. */
  | { op: 'count'; gameId: string; counts: boolean };
/** The admin ops that change something (a POST); `players` and `games` are reads. */
export type AdminChange = Exclude<AdminOp, { op: 'players' } | { op: 'games' }>;
export type AdminError = 'badToken' | 'notAdmin' | 'alreadyImported' | 'refused';
/** v1.1 §2, §4.2: one row of the admin's Recent games. Nothing hidden: no seed, deck, hands, moves, kills or names. */
export interface AdminGame {
  gameId: string;
  endedAt: number;
  mode: Mode;
  playerCount: number;
  players: { playerId: string; team: number | null; won: boolean }[];
  counts: boolean;
  /** Q4: 'lobby' = the host's switch, 'admin' = Removed; null when it counts. */
  why: 'lobby' | 'admin' | null;
}
export type AdminRes =
  | { ok: true }
  | { ok: true; players: { playerId: string; name: string }[] }
  | { ok: true; games: AdminGame[]; more: boolean }
  | { ok: false; error: AdminError; reason: string | null };

/** GET /api/leaderboard (leaderboard spec §7.1): the whole board for every mode; the phone filters, ranks and caches it. */
export { LB_API_VERSION } from './leaderboard';
export interface LeaderboardBody {
  v: typeof LB_API_VERSION;
  summary: LbSummary;
  /** §10.6: re-linked Player ID → the row's Player ID. */
  aliases: Record<string, string>;
  /** L4: each Player ID's latest name, for the IDs on the board. */
  names: Record<string, string>;
  /** Q12 (changed 2026-12-09): each board Player ID's default marble colour, if one is chosen. */
  colors: Record<string, Color>;
  /** §10.4: the legacy scores have been imported. */
  imported: boolean;
}

export type JoinError = 'unknown' | 'full' | 'started' | 'closed' | 'rateLimited' | 'badToken' | 'otherGame';

export interface LobbyRules {
  teammateControl: boolean;
  homeLock: boolean;
  openHands: boolean;
  turnTimerSeconds: number | null;
  /** v1.1 R-12.5, spec §3.1: the host's "Counts on leaderboard" switch. Never reaches the engine. */
  countsOnLeaderboard: boolean;
}
/** v1.1 Review 1: a phone built before v1.1 sends the rules without the switch; the lobby then keeps its value. */
export type LobbyRulesMsg = Omit<LobbyRules, 'countsOnLeaderboard'> & { countsOnLeaderboard?: boolean };
/** R-15.5 v1.7, bot-levels §5: the bot levels, in the 05 chip's cycle order. Same list as src/bots/decide.ts (a test keeps them equal). */
export const BOT_LEVELS = ['easy', 'medium', 'hard', 'impossible'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
/** bot-levels §5: the host's tap on a bot's chip: Easy → Medium → Hard → Impossible → Easy. */
export const nextBotLevel = (l: BotLevel): BotLevel => BOT_LEVELS[(BOT_LEVELS.indexOf(l) + 1) % BOT_LEVELS.length]!;
export interface LobbySeat {
  seat: number;
  playerId: string;
  name: string;
  color: Color;
  online: boolean;
  /** online-bots §3.2: a bot seat (always online). Missing from an older server = false. */
  bot?: boolean;
  /** R-15.5 v1.7: a bot seat's level (public); none on a person's seat. Missing from an older server = no level shown. */
  botLevel?: BotLevel;
}
export interface LobbyView {
  code: string;
  host: string;
  seats: LobbySeat[];
  mode: Mode | null;
  /** §4.4 (Blake, 2026-12-07): 05 or 06 for everyone; only the host's Next and Back move it. */
  stage: LobbyStage;
  rules: LobbyRules;
  phase: 'lobby' | 'fight' | 'starting';
  /** Kept for builds from before per-bot levels (they read it as "a bot is seated"): the first bot seat's level; null with no bots. New builds read `seats[].botLevel`. */
  botLevel?: BotLevel | null;
  /** Q17b: during a rematch wait only (phase 'starting'), the seat Player IDs that are back. IDs only; bots from the start. */
  back?: string[];
  /** Q17b (Blake, 2026-12-10): when the rematch wait ends, on the server's clock. Sent with `back`. */
  waitEndsAt?: number;
  /** Q17b: the server's time when this message was made, so the phone counts down on server time. Sent with `back`. */
  serverNow?: number;
}
/** Q17b: the three rematch-wait fields of a LobbyView, together. */
export interface RematchWait {
  back: string[];
  waitEndsAt: number;
  serverNow: number;
}
export type LobbyStage = 'waiting' | 'mode';
export interface FightView {
  fights: { color: Color; shown: { playerId: string; rank: number | null }[][]; keeper: string | null }[];
  picking: string | null;
  pickDeadline: number | null;
  drawDeadline: number | null;
  taken: Color[];
}

export type ClientMsg =
  | { t: 'hello'; v: number; playerId: string; token: string; name: string; lastSeq: number | null }
  | { t: 'lobby.mode'; mode: Mode }
  | { t: 'lobby.stage'; stage: LobbyStage }
  | { t: 'lobby.rules'; rules: LobbyRulesMsg }
  | { t: 'lobby.swap'; a: number; b: number }
  | { t: 'lobby.color'; color: Color }
  | { t: 'lobby.leave' }
  | { t: 'lobby.start' }
  /** online-bots §3.1: host only, Waiting stage only. */
  | { t: 'lobby.addBot' }
  | { t: 'lobby.removeBot'; id: string }
  /** R-15.5 v1.7, bot-levels §5: host only, Waiting stage only, a bot seat only. */
  | { t: 'lobby.setBotLevel'; botId: string; level: BotLevel }
  | { t: 'fight.draw' }
  | { t: 'fight.pick'; color: Color }
  | { t: 'act'; id: string; seq: number; action: SessionAction }
  | { t: 'idle'; seq: number }
  | { t: 'chat'; text: string }
  | { t: 'collusion.start'; accused: number[] }
  | { t: 'collusion.vote'; yes: boolean }
  | { t: 'rematch' };

/**
 * Q20: no `legalMoves`. The phone lists its own moves from `view`; the server only validates the one move sent.
 * `status` stays (turnStatus stops at the first legal move, so it is cheap).
 */
export interface Batch {
  seq: number;
  seat: number;
  action: LoggedAction;
  events: GameEvent[];
  /** A discard's no-move reason (R-6.4.1, R-8.1: public), for the Moves log; null otherwise. Same value as `history[].noMove`. */
  noMove: NoMoveReason | null;
  view: SeatView;
  status: TurnStatus;
  deadline: number | null;
  serverNow: number;
}
export interface Snapshot extends Omit<Batch, 'seat' | 'action' | 'events' | 'noMove'> {
  you: number;
  history: MoveLogEntry[];
  seats: SeatInfo[];
  presence: Presence[];
  chat: ChatMessage[];
  collusion: CollusionShown | null;
  collusionUsed: boolean;
  meta: GameMeta;
  code: string;
  /** Q17a: the seat of the host (it passes on after 2 minutes offline). Missing from an older server. */
  host?: number;
}

export type ServerMsg =
  | { t: 'joinError'; error: JoinError }
  | { t: 'updateRequired' }
  | { t: 'lobby'; lobby: LobbyView; you: string }
  | { t: 'fight'; fight: FightView }
  | { t: 'snapshot'; snap: Snapshot }
  | { t: 'batch'; batch: Batch }
  | { t: 'actResult'; id: string; result: ActResult }
  | { t: 'deadline'; seat: number; at: number | null; serverNow: number }
  | { t: 'presence'; seat: number; online: boolean }
  | { t: 'chat'; m: ChatMessage }
  | { t: 'collusion'; c: CollusionShown }
  | { t: 'ended'; reason: 'abandoned' | 'over' | 'noRematch'; code: string }
  | { t: 'rematch'; code: string }
  /** Q17a: the host passed on (a finished game only). */
  | { t: 'host'; seat: number };

// ---- Parsing ----------------------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
/** The object has exactly these keys: an extra field (e.g. a `seat`) makes the message invalid. */
const exact = (o: Obj, keys: readonly string[]): boolean => {
  const have = Object.keys(o);
  return have.length === keys.length && keys.every((k) => k in o);
};
const str = (x: unknown, max = 256): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;
const nat = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER;
const bool = (x: unknown): x is boolean => typeof x === 'boolean';
const MODES: readonly string[] = ['FFA', '2v2', '2v2v2', '3v3'];
const isMode = (x: unknown): x is Mode => typeof x === 'string' && MODES.includes(x);
const isColor = (x: unknown): x is Color => typeof x === 'string' && (COLORS as readonly string[]).includes(x);

function rulesOk(r: unknown): r is LobbyRulesMsg {
  const keys = ['teammateControl', 'homeLock', 'openHands', 'turnTimerSeconds'];
  return isObj(r) && exact(r, 'countsOnLeaderboard' in r ? [...keys, 'countsOnLeaderboard'] : keys) && (!('countsOnLeaderboard' in r) || bool(r.countsOnLeaderboard)) && bool(r.teammateControl) && bool(r.homeLock) && bool(r.openHands) && (r.turnTimerSeconds === null || nat(r.turnTimerSeconds));
}

/** The shape of a Move only; whether it is legal is the engine's call (validateMove). */
function moveOk(m: unknown): m is Move {
  if (!isObj(m)) return false;
  switch (m.type) {
    case 'start':
    case 'back4':
      return exact(m, ['type', 'cardId', 'marbleId']) && str(m.cardId) && str(m.marbleId);
    case 'forward': {
      const keys = 'goHome' in m ? ['type', 'cardId', 'marbleId', 'steps', 'goHome'] : ['type', 'cardId', 'marbleId', 'steps'];
      return exact(m, keys) && str(m.cardId) && str(m.marbleId) && nat(m.steps) && (!('goHome' in m) || bool(m.goHome));
    }
    case 'switch':
      return exact(m, ['type', 'cardId', 'marbleId', 'targetId']) && str(m.cardId) && str(m.marbleId) && str(m.targetId);
    case 'jokerNothing':
      return exact(m, ['type', 'cardId']) && str(m.cardId);
    case 'split7':
      return (
        exact(m, ['type', 'cardId', 'parts']) &&
        str(m.cardId) &&
        Array.isArray(m.parts) &&
        m.parts.length >= 1 &&
        m.parts.length <= 7 &&
        m.parts.every((p) => isObj(p) && exact(p, 'goHome' in p ? ['marbleId', 'steps', 'goHome'] : ['marbleId', 'steps']) && str(p.marbleId) && nat(p.steps) && (!('goHome' in p) || bool(p.goHome)))
      );
    default:
      return false;
  }
}

function actionOk(a: unknown): a is SessionAction {
  if (!isObj(a)) return false;
  switch (a.kind) {
    case 'move':
      return exact(a, ['kind', 'move']) && moveOk(a.move);
    case 'discard':
    case 'pass':
      return exact(a, ['kind', 'cardId']) && str(a.cardId);
    case 'timeout':
      return exact(a, ['kind']);
    default:
      return false;
  }
}

/** null if over MAX_MSG_BYTES, not JSON, or the wrong shape (§9). */
export function parseClientMsg(raw: string): ClientMsg | null {
  // A string of N chars is at least N bytes, so a long one is refused before it is measured or parsed.
  if (typeof raw !== 'string' || raw.length > MAX_MSG_BYTES || new TextEncoder().encode(raw).length > MAX_MSG_BYTES) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(m) || typeof m.t !== 'string') return null;
  switch (m.t) {
    case 'hello':
      return exact(m, ['t', 'v', 'playerId', 'token', 'name', 'lastSeq']) && nat(m.v) && str(m.playerId, 16) && str(m.token, 64) && typeof m.name === 'string' && m.name.length <= NAME_MAX_LEN && (m.lastSeq === null || nat(m.lastSeq))
        ? (m as ClientMsg)
        : null;
    case 'lobby.mode':
      return exact(m, ['t', 'mode']) && isMode(m.mode) ? (m as ClientMsg) : null;
    case 'lobby.stage':
      return exact(m, ['t', 'stage']) && (m.stage === 'waiting' || m.stage === 'mode') ? (m as ClientMsg) : null;
    case 'lobby.rules':
      return exact(m, ['t', 'rules']) && rulesOk(m.rules) ? (m as ClientMsg) : null;
    case 'lobby.swap':
      return exact(m, ['t', 'a', 'b']) && nat(m.a) && nat(m.b) ? (m as ClientMsg) : null;
    case 'lobby.color':
    case 'fight.pick':
      return exact(m, ['t', 'color']) && isColor(m.color) ? (m as ClientMsg) : null;
    case 'lobby.removeBot':
      return exact(m, ['t', 'id']) && str(m.id, 16) ? (m as ClientMsg) : null;
    case 'lobby.setBotLevel':
      return exact(m, ['t', 'botId', 'level']) && str(m.botId, 16) && (BOT_LEVELS as readonly unknown[]).includes(m.level) ? (m as ClientMsg) : null;
    case 'lobby.leave':
    case 'lobby.start':
    case 'lobby.addBot':
    case 'fight.draw':
    case 'rematch':
      return exact(m, ['t']) ? (m as ClientMsg) : null;
    case 'act':
      return exact(m, ['t', 'id', 'seq', 'action']) && str(m.id, ACTION_ID_MAX) && nat(m.seq) && actionOk(m.action) ? (m as ClientMsg) : null;
    case 'idle':
      return exact(m, ['t', 'seq']) && nat(m.seq) ? (m as ClientMsg) : null;
    case 'chat':
      return exact(m, ['t', 'text']) && typeof m.text === 'string' && m.text.length <= CHAT_MAX ? (m as ClientMsg) : null;
    case 'collusion.start':
      return exact(m, ['t', 'accused']) && Array.isArray(m.accused) && m.accused.length <= 8 && m.accused.every(nat) ? (m as ClientMsg) : null;
    case 'collusion.vote':
      return exact(m, ['t', 'yes']) && bool(m.yes) ? (m as ClientMsg) : null;
    default:
      return null;
  }
}

/** At most 8 seats (R-3.1), so `back` never has more than 8 IDs. */
const MAX_SEATS = 8;
/**
 * Q17b: the rematch wait from a lobby message, checked: a list of non-empty string IDs plus two times. null when the
 * lobby is not in its rematch wait (or came from an older server), or any field has the wrong shape.
 */
export function readRematchWait(lobby: unknown): RematchWait | null {
  if (!isObj(lobby) || lobby.phase !== 'starting') return null;
  const { back, waitEndsAt, serverNow } = lobby;
  if (!Array.isArray(back) || back.length > MAX_SEATS || !back.every((id) => str(id, 16))) return null;
  if (!nat(waitEndsAt) || !nat(serverNow)) return null;
  return { back: [...back] as string[], waitEndsAt, serverNow };
}
