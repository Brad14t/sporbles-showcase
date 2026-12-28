// The live lobby screens' decisions, pure (phase-4-online §4; DESIGN-SPEC §6.E, §20; R-3.1, R-2.3, C-169, C-176, C-177).
import type { Color, Mode } from '../../session/local/types';
import type { LeaderboardBody } from '../../shared/protocol';
import { flairOf } from './menu';
import { COLORS } from '../../session/local/types';
import type { BotLevel, FightView, LobbyRules, LobbyStage, LobbyView } from '../../shared/protocol';
import { DIFFICULTIES } from './playVsAi';
import type { ColorCardPickProps } from '../screens/07-color-card-pick/ColorCardPick';
import type { ModeFixture, WaitingFixture } from '../fixtures/lobby';

export const seatOf = (l: LobbyView, you: string): number => l.seats.findIndex((s) => s.playerId === you);
export const isHost = (l: LobbyView, you: string): boolean => l.host === you;

/** 05: the seats from the lobby snapshot (C-169: seat order is the server's). */
export function waitingView(l: LobbyView, you: string, swapFrom: number | null, board: LeaderboardBody | null = null): WaitingFixture {
  // Leaderboard Q9, DESIGN-SPEC §6.E: the chips of the players ranked 1st and last by win rate (saved board, §5).
  const flair = flairOf(board);
  const seatWith = (f: 'fire' | 'poop') => {
    const i = l.seats.findIndex((s) => flair(s.playerId) === f);
    return i < 0 ? null : i;
  };
  return { players: l.seats.map((s) => ({ name: s.name, color: s.color, id: s.playerId, ...(s.bot ? { bot: true } : {}), ...(s.bot && DIFFICULTIES.includes(s.botLevel as BotLevel) ? { level: s.botLevel } : {}) })), host: isHost(l, you), selected: l.mode, swapFrom, fire: seatWith('fire'), poop: seatWith('poop'), botLevel: l.botLevel ?? null };
}

/** C-169: Enter or Space starts a swap only when pressed on the row itself, not on the level chip or ✕ inside it (those are buttons with their own keys). */
export const rowKeySwaps = (key: string, target: unknown, currentTarget: unknown): boolean => (key === 'Enter' || key === ' ') && target === currentTarget;

/** bot-levels §5: the host's tap on a bot's level chip sends the next level (Easy → Medium → Hard → Impossible → Easy); a guest sends nothing. */
export function botLevelTap(botId: string, level: BotLevel, host: boolean): { botId: string; level: BotLevel } | null {
  return host ? { botId, level: DIFFICULTIES[(DIFFICULTIES.indexOf(level) + 1) % DIFFICULTIES.length]! } : null;
}

/**
 * C-169, DESIGN-SPEC §20: the host taps one player, then another, and their seats swap; tapping the same one again cancels.
 * Anyone but the host can't start a swap.
 */
export function swapTap(from: number | null, tapped: number, host: boolean): { swapFrom: number | null; send: { a: number; b: number } | null } {
  if (!host) return { swapFrom: null, send: null };
  if (from === null) return { swapFrom: tapped, send: null };
  if (from === tapped) return { swapFrom: null, send: null };
  return { swapFrom: null, send: { a: from, b: tapped } };
}

/** DESIGN 06: the timer row shows seconds up to 59 and minutes after; the host edits a value and a unit. */
export function timerParts(seconds: number): { value: number; unit: 'sec' | 'min' } {
  return seconds % 60 === 0 && seconds >= 60 ? { value: seconds / 60, unit: 'min' } : { value: seconds, unit: 'sec' };
}

/** Q11: 10 s – 10 min; a value outside is moved to the nearest end, not refused. */
export const TIMER_MIN_S = 10;
export const TIMER_MAX_S = 600;
export function timerSeconds(value: number, unit: 'sec' | 'min'): number {
  const s = Math.round(value) * (unit === 'min' ? 60 : 1);
  return Math.min(TIMER_MAX_S, Math.max(TIMER_MIN_S, Number.isFinite(s) ? s : TIMER_MIN_S));
}

/** The timer rule is OFF (null) or a length. The first tap ON gives the design's 60 s. */
export const DEFAULT_TIMER_S = 60;

/** 06: the lobby as the mode screen draws it. The timer row shows the length even while OFF (design frames: 60). */
export function modeView(l: LobbyView, you: string): ModeFixture | null {
  if (l.mode === null) return null;
  return { mode: l.mode, players: l.seats.map((s) => ({ name: s.name, color: s.color, ...(s.bot ? { bot: true } : {}) })), timerSeconds: l.rules.turnTimerSeconds ?? DEFAULT_TIMER_S, viewer: seatOf(l, you), bots: l.seats.some((s) => s.bot), people: l.seats.filter((s) => !s.bot).length };
}

/** R-2.3 (DESIGN-SPEC §19): players sharing a colour fight at Start. */
export function hasClash(l: LobbyView): boolean {
  const people = l.seats.filter((s) => !s.bot); // R-2.3 C-176: a bot never fights
  return new Set(people.map((s) => s.color)).size < people.length;
}

export type RuleKey = 'counts' | 'homeLock' | 'teammate' | 'openHands' | 'timer';

/** The next rules after the host flips one switch (§4.4: TEAMMATE_CONTROL only in team modes is the server's check). */
export function toggled(r: LobbyRules, key: RuleKey): LobbyRules {
  switch (key) {
    case 'counts': // v1.1 §3.2
      return { ...r, countsOnLeaderboard: !r.countsOnLeaderboard };
    case 'homeLock':
      return { ...r, homeLock: !r.homeLock };
    case 'teammate':
      return { ...r, teammateControl: !r.teammateControl };
    case 'openHands':
      return { ...r, openHands: !r.openHands };
    case 'timer':
      return { ...r, turnTimerSeconds: r.turnTimerSeconds === null ? DEFAULT_TIMER_S : null };
  }
}

/** 07 countdowns: "Auto-draw in 12s" (C-188, 15 s) and "Auto-pick in 7s" (C-189, 20 s). */
export function countdown(kind: 'draw' | 'pick', deadline: number | null, now: number): string | null {
  if (deadline === null) return null;
  const s = Math.max(0, Math.ceil((deadline - now) / 1000));
  return `${kind === 'draw' ? 'Auto-draw' : 'Auto-pick'} in ${s}s`;
}

export interface FightLive {
  /** The 07 screen's props. */
  pick: ColorCardPickProps;
  /** It is my turn to draw (I am in the open round and have not drawn) / to pick a colour. */
  canDraw: boolean;
  canPick: boolean;
  /** "Auto-draw in 12s", "Auto-pick in 7s" or null. */
  clock: string | null;
}

/**
 * 07 from the fight view (R-2.3, C-176, C-177): the conflict I am in (else the first), the newest round's cards with a rank
 * only once revealed (the deck order is never sent), the keeper and who picks once the draws are done, and the colours
 * nobody holds (taken ones are crossed out).
 */
export function fightLive(f: FightView, l: LobbyView, you: string, now: number): FightLive | null {
  if (f.fights.length === 0) return null;
  const nameOf = (id: string) => l.seats.find((s) => s.playerId === id)?.name ?? id;
  const mine = f.fights.find((x) => x.shown.some((r) => r.some((d) => d.playerId === you))) ?? f.fights[0]!;
  const round = mine.shown[mine.shown.length - 1] ?? [];
  const draws = round.map((d) => ({ name: nameOf(d.playerId), rank: d.rank }));
  const drawing = f.drawDeadline !== null;
  const settled = !drawing && mine.keeper !== null;
  const free = COLORS.filter((c) => !f.taken.includes(c));
  const result = settled ? { keeper: nameOf(mine.keeper!), repick: nameOf(f.picking ?? mine.keeper!), free } : null;
  const canDraw = drawing && round.some((d) => d.playerId === you && d.rank === null);
  const canPick = !drawing && f.picking === you;
  return {
    pick: { color: mine.color as Color, draws, result },
    canDraw,
    canPick,
    clock: drawing ? countdown('draw', f.drawDeadline, now) : countdown('pick', f.pickDeadline, now),
  };
}

export const modeLabel = (m: Mode | null): string => (m === null ? '' : m);

export type { LobbyStage };

/** The screen an online room shows (05, 06, 07, 08, 09), for the router and the update gate. */
export function onlineScreen(s: { started: boolean; fresh: boolean; starting: boolean; fight: boolean; stage: LobbyStage; mode: Mode | null }): '05-lobby-waiting' | '06-lobby-mode' | '07-color-card-pick' | '08-game-starting' | '09-game-board' {
  if (s.started) return s.fresh && s.starting ? '08-game-starting' : '09-game-board';
  if (s.fight) return '07-color-card-pick';
  return s.stage === 'mode' && s.mode !== null ? '06-lobby-mode' : '05-lobby-waiting';
}

/**
 * §4.4 (Blake, 2026-12-07): the screen follows the lobby's stage, which only the host's Next and Back move. Returns the
 * new stage when it changed (taken now, never in a later React updater: the earlier guest bug), else null.
 */
export function followStage(prev: { current: LobbyStage }, stage: LobbyStage): LobbyStage | null {
  if (stage === prev.current) return null;
  prev.current = stage;
  return stage;
}
