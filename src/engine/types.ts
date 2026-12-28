// Shared engine types. State is plain JSON: no classes, Maps or functions.
import type { Board } from './board';

export type { Board, HoleRole } from './board';

export type Mode = 'FFA' | '2v2' | '2v2v2' | '3v3';

/** Lobby settings (RULES.md §0) plus player count and mode (R-3.1). */
export interface Settings {
  playerCount: number;
  mode: Mode;
  teammateControl: boolean; // TEAMMATE_CONTROL
  homeLock: boolean; // HOME_LOCK
  openHands: boolean; // OPEN_HANDS
  turnTimerSeconds: number | null; // TURN_TIMER (null = OFF)
}

export type HomeSlot = 1 | 2 | 3 | 4;

export type Location =
  | { kind: 'base' }
  | { kind: 'track'; index: number }
  | { kind: 'home'; slot: HomeSlot };

/** id = `m${seat}-${k}`, k 0..3. */
export interface Marble {
  id: string;
  owner: number;
  loc: Location;
}

export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'JOKER';
export type Suit = 'S' | 'H' | 'D' | 'C';

/** id = `${deck}-${rank}${suit}`, or `${deck}-JOKER-1` / `-2`. */
export interface Card {
  id: string;
  rank: Rank;
  suit: Suit | null;
  deck: number;
}

export type Phase = 'pass' | 'play' | 'over';

export interface RoundState {
  /** 0 before the first deal; 1 for the first round. */
  number: number;
  dealer: number;
  leader: number;
  handSize: 4 | 5;
  folded: boolean[];
  /** Hidden pass picks (card ids), team modes only (R-6.2.1). */
  passes: (string | null)[];
  /** C-174 (addendum A3): which seats' current picks were made by `timeout`. Hidden, like `passes`. */
  passTimedOut: boolean[];
  /** R-5.3 (addendum A1): the seat that last played a card (a Joker "do nothing" included) or burned one, this round. Null at round start. */
  lastActor: number | null;
}

export interface SplitPart {
  marbleId: string;
  steps: number;
  goHome?: boolean;
}

/** One legal option for one card (C-162: each use of a card is its own Move). */
export type Move =
  | { type: 'start'; cardId: string; marbleId: string }
  | { type: 'forward'; cardId: string; marbleId: string; steps: number; goHome?: boolean }
  | { type: 'back4'; cardId: string; marbleId: string }
  | { type: 'switch'; cardId: string; marbleId: string; targetId: string }
  | { type: 'split7'; cardId: string; parts: SplitPart[] }
  | { type: 'jokerNothing'; cardId: string };

export interface ResolvedMove {
  seat: number;
  move: Move;
  kills: string[];
}

export type Winner = { kind: 'seat'; seat: number } | { kind: 'team'; team: number; seats: number[] };

export interface State {
  settings: Settings;
  board: Board;
  /** Team id per seat (R-3.2); null in Free-for-All. */
  team: (number | null)[];
  marbles: Marble[];
  drawPile: Card[];
  hands: Card[][];
  /** Face up: played and discarded cards (R-5.4). */
  played: Card[];
  /** Face down: folded hands (R-6.3.7). */
  foldedPile: Card[];
  phase: Phase;
  round: RoundState;
  turn: { seat: number; number: number; last: ResolvedMove | null };
  result: Winner | null;
  /** Per seat (index = seat). Public: viewFor shows it to everyone, so it survives a rejoin (R-15.3). */
  stats: SeatStats[];
}

/** R-15.3 / C-186: an elimination counts as a kill and also as an elimination. */
export interface SeatStats {
  kills: number;
  eliminations: number;
  deaths: number;
}

/** One of the 6 eliminations, numbered as in the DESIGN-SPEC §6.F table (1 Lightning … 6 Vortex). */
export type EliminationType = 1 | 2 | 3 | 4 | 5 | 6;

/** A kill, with what the UI needs to show it (R-15.2, C-185) and its elimination roll (R-15.1, C-178). */
export interface KillEvent {
  type: 'kill';
  /** The victim. */
  marbleId: string;
  /** Owner of the victim. */
  victimSeat: number;
  /** The seat that played the card (not always the moved marble's owner). */
  attackerSeat: number;
  /** The marble that moved. */
  attackerMarbleId: string;
  /** Track index where the victim died: its spot before the kill. */
  index: number;
  /** True if the attacker ended on `index`; false if a 7 passed over it. */
  attackerOnSpace: boolean;
  /** 0-based 7 part; null for other cards. */
  part: number | null;
  eliminated: boolean;
  eliminationType: EliminationType | null;
}

export type GameEvent =
  | KillEvent
  | { type: 'enterHome'; marbleId: string }
  | { type: 'fold'; seat: number }
  | { type: 'discard'; seat: number; cardId: string; timeout: boolean }
  | { type: 'pass'; seat: number; timeout: true }
  | { type: 'passesResolved' }
  /** Private to the sender (addendum A3, R-6.2.1, C-174): see `eventsFor`. */
  | { type: 'passSent'; seat: number; to: number; cardId: string; timeout: boolean }
  /** Private to the receiver (addendum A3, R-6.2.1): see `eventsFor`. */
  | { type: 'passReceived'; seat: number; from: number; cardId: string }
  | { type: 'reshuffle' }
  | { type: 'roundStart'; number: number };

export type Result = { ok: true; state: State; events: GameEvent[] } | { ok: false; reason: string };

/** Why a seat has to burn a card (addendum A4, R-6.4.1, R-8.1). */
export type NoMoveReason = 'blockaded' | 'other';

/**
 * The public board fields (addendum A2). Board code takes this, so it can't read a hand, the draw
 * pile, passes or folded cards (R-5.4). A `State` and a `SeatView` both satisfy it.
 */
export type BoardView = Pick<State, 'settings' | 'board' | 'team' | 'marbles'>;

/** What a move will do on the board (addendum A2, R-6.4.3). Kills carry no elimination roll (R-15.1). */
export interface MovePreview {
  /** One entry per marble that moves, in resolve order (a 7: part order; a J: mover, then target). */
  marbles: { marbleId: string; from: Location; to: Location; path: Location[]; part: number | null }[];
  /** Same fields as KillEvent, without the roll (eliminated / eliminationType). In event order. */
  kills: { marbleId: string; victimSeat: number; attackerMarbleId: string; index: number; attackerOnSpace: boolean; part: number | null }[];
  /** Marbles that end the move in home, in event order. */
  enterHome: string[];
}
