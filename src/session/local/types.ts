// The local game session's public types (phase-3-ui §3). The UI talks only to this.
import type { GameEvent, Move, MovePreview, NoMoveReason, SeatView, Settings, State, TurnStatus } from '../../engine/index';
import type { Color } from '../../lobby/colorFight';

/** Engine types the UI needs. The UI imports them from here, never from src/engine (phase-3-ui §2.1). */
export type { Card, EliminationType, GameEvent, Location, Mode, Move, MovePreview, NoMoveReason, Phase, Rank, SeatView, Settings, State, TurnStatus } from '../../engine/index';
/** The 8 marble colours (R-2.3), for the UI. */
export { COLORS, type Color } from '../../lobby/colorFight';
/** Bot seats for Play vs AI (bots-easy §3.6). The session runs the bots, so the UI gets them from here (R2 M9). */
export { botSeats } from '../../bots/easy';
/** R-15.5, bot-levels §5: the bot levels; Play vs AI picks one for every bot. */
export { BOT_LEVELS, type BotLevel } from '../../bots/decide';
import type { BotLevel } from '../../bots/decide';
/** R-5.3 turn bar helpers (read-only, no rng). */
export { nextRoundLeader, turnOrder } from '../../engine/index';

export type Controller = 'human' | 'bot';

/** Seat colours live in the session; the engine stores none (rules-engine spec §3). */
export interface SeatInfo {
  seat: number;
  name: string;
  color: Color;
  controller: Controller;
  team: number | null;
}

export type SessionAction =
  | { kind: 'move'; move: Move }
  | { kind: 'discard'; cardId: string }
  | { kind: 'pass'; cardId: string }
  | { kind: 'timeout' };

export type ActResult = { ok: true; seq: number; events: GameEvent[] } | { ok: false; reason: string };

/**
 * An action as one seat may see it: another seat's pass pick is hidden (cardId null)
 * unless OPEN_HANDS is ON (R-6.2.1, R-5.4).
 */
export type LoggedAction = Exclude<SessionAction, { kind: 'pass' }> | { kind: 'pass'; cardId: string | null };

/** One accepted action. It feeds the Moves log (16) (§3.5). */
export interface MoveLogEntry {
  seq: number;
  seat: number;
  action: LoggedAction;
  /** The action's events as this seat sees them (R-5.4: same filter as the live batches). */
  events: GameEvent[];
  /** A discard's no-move reason when it was made (R-6.4.1, R-8.1: "Blockaded" in Moves); null otherwise. */
  noMove: NoMoveReason | null;
}

/** Saved after every accepted action; resume replays it from the seed (§3.5, local stand-in for C-166). */
export interface SavedGame {
  version: 1;
  settings: Settings;
  seed: number;
  botSeed: number;
  seats: SeatInfo[];
  actions: { seat: number; action: SessionAction }[];
  /** A game with bot seats (Play vs AI): it never counts on the Leaderboard. */
  bot: boolean;
  /** Dev-only open table (§3.3). */
  open: boolean;
  /** Started in a dev build (open table, autoplay or #/new): never recorded (Blake, R1 item 9). */
  dev: boolean;
  /** C-182: who started a collusion vote in which round, so leave + rejoin keeps 🚨 used; null when none yet
   *  (and for saves from before this field). */
  collusion: { round: number; started: number[] } | null;
  /** bot-levels §5: every bot's level (R-15.5: one for all offline). Missing in saves from before levels = 'easy'. */
  botLevel?: BotLevel;
}

/** Whether a finished game may count on the Leaderboard (C-184, R-12.5). */
export interface GameMeta {
  bot: boolean;
  dev: boolean;
  /** v1.1 R-12.5: the host's "Counts on leaderboard" switch. Missing (a local game, or saved before v1.1) = true. */
  counts?: boolean;
}

/** Injectable so tests never wait (§3.4). */
export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

/** Where the game is saved. The app supplies it (src/app/storage savedGameSlot), so the session imports no app code (R1). */
export interface SaveSlot {
  /** The stored value, or null; the session checks its shape. */
  read(): unknown;
  write(value: unknown): void;
  clear(): void;
}

export interface SessionDeps {
  clock: Clock;
  slot: SaveSlot;
}

export interface SessionInit {
  settings: Settings;
  seed: number;
  botSeed: number;
  seats: SeatInfo[];
  open: boolean;
  /** A dev-build game (open table, autoplay, #/new): never recorded. */
  dev: boolean;
  /** bot-levels §5 (R-15.5): the one level of every bot. Missing = 'easy'. */
  botLevel?: BotLevel;
  /** Dev only (#/new?nearEnd=1): rewrites the dealt state. Such a game cannot be replayed from its seed, so it is never saved. */
  start?: (s: State) => State;
}

/** One accepted action and its events, as the viewer may see them (R-5.4: another seat's pass pick is hidden). */
export type EventBatch = { seq: number; seat: number; action: LoggedAction; events: GameEvent[] };

export interface ChatMessage {
  seat: number;
  text: string;
  at: number;
}

export type Presence = 'online' | 'offline';
export type Connection = 'connected' | 'reconnecting' | 'unreachable';
export type CollusionShown =
  /** `deadline` is on the session's own clock (the network session converts the server's). */
  | { kind: 'open'; starter: number; accused: number[]; deadline: number }
  | { kind: 'passed'; accused: number[] }
  | { kind: 'closed' };

/** What the UI talks to (phase-3-ui §3.1, Q18): LocalSession today, NetworkSession online. */
export interface GameSession {
  view(seat: number): SeatView;
  /** Only for the seat to act; [] for anyone else. */
  legalMoves(seat: number): Move[];
  status(seat: number): TurnStatus;
  /**
   * Engine previewMove on `seat`'s own view (R-6.4.3, addendum A2), or on an earlier view `on` the UI kept
   * (the board draws the last move's trail from the board it was played on).
   */
  preview(seat: number, move: Move, on?: SeatView): MovePreview | null;
  /** Engine noMoveReason on `seat`'s own view (R-6.4.1, R-8.1, addendum A4). */
  noMoveReason(seat: number): NoMoveReason | null;
  act(seat: number, action: SessionAction): Promise<ActResult>;
  /** Batches already filtered with eventsFor for the viewer (R-5.4, addendum A3). */
  subscribe(fn: (batch: EventBatch) => void): () => void;
  /** The accepted actions as `seat` may see them (R-6.2.1, R-5.4). */
  history(seat: number): MoveLogEntry[];
  seats(): SeatInfo[];
  meta(): GameMeta;
  /** The UI's event queue has drained: bot delays and turn timers start now (bots-easy §6; Blake 2026-12-04). */
  idle(): void;
  /** Checks the turn timer against the clock, e.g. when the app returns from the background (C-163). */
  resync(): void;
  /** When `seat`'s turn timer runs out (clock ms), or null (timer OFF or not running). */
  deadline(seat: number): number | null;
  /** Cancels every pending bot and timer (the board left the screen). The next idle() schedules them again (Rejoin). */
  stop(): void;
  /** C-187: chat has no game effect. */
  chat(seat: number, text: string): void;
  /** C-182: this seat has started a collusion vote this round (kept across leave + rejoin). */
  collusionUsed(seat: number): boolean;
  /** R-15.4 / Q7: start a vote; bots vote no at once. Shaming only: never changes the game. */
  startCollusion(seat: number, accused: number[]): Promise<{ ok: boolean; outcome: 'passed' | 'failed' | null }>;
  /** R-15.4: cast a vote in the open collusion vote. */
  vote(seat: number, yes: boolean): Promise<void>;
  onCollusion(fn: (c: CollusionShown) => void): () => void;
  /** §8.2: the vote open right now, for a phone that joined or reconnected after it opened. Absent locally (bots vote no, silently). */
  openCollusion?(): Extract<CollusionShown, { kind: 'open' }> | null;
  /** R-15.4: this phone has voted in the open vote (a vote is final, also across a reconnect). */
  collusionVoted?(): boolean;
  onChat(fn: (m: ChatMessage) => void): () => void;
  /** Q9: whether `seat` has a connection. Always online locally. */
  presence(seat: number): Presence;
  /** Q9, §7.1: a seat's presence changed (the board redraws ⌛). Never fires locally. */
  onPresence(fn: (seat: number) => void): () => void;
  /** §7.3: the link to the server. Never fires locally. */
  onConnection(fn: (c: Connection) => void): () => void;
}

export interface LocalSession extends GameSession {
  /** Sync path for bots, timers and test drivers; the UI never calls it. */
  actNow(seat: number, action: SessionAction): ActResult;
  /** bot-levels §5: the level every bot plays at (Play again keeps it). */
  botLevel(): BotLevel;
}
