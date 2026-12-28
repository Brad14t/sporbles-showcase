// 04 Play vs AI and 08 Game starting: every decision, pure (phase-3-ui §1, §3.2; DESIGN-SPEC §14.8).
import type { ThemeId } from '../../app/theme/themes';
import type { Color, Mode, Settings } from '../../session/local/types';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'impossible';

export interface PlayVsAiConfig {
  mode: Mode;
  playerCount: number;
  color: Color;
  /** bot-levels §5 (R-15.5): one level for every bot. */
  difficulty: Difficulty;
}

/** Tile order in the 04 frames. */
export const MODES: readonly Mode[] = ['2v2', '3v3', '2v2v2', 'FFA'];
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'impossible'];

/** R-3.1: Free-for-All is played by 3, 5, 6, 7 or 8 (4 players is 2v2 only). */
export const FFA_COUNTS: readonly number[] = [3, 5, 6, 7, 8];
export const FFA_MIN = 3;
export const FFA_MAX = 8;
/** Blake, 2026-12-04: the stepper skips 4, so it starts at 5. */
export const FFA_DEFAULT = 5;

/** R-3.1: FFA takes the stepper count (3–8); team modes have a fixed count. */
export function playerCountFor(mode: Mode, ffaCount: number): number {
  switch (mode) {
    case '2v2':
      return 4;
    case '2v2v2':
    case '3v3':
      return 6;
    case 'FFA':
      return FFA_COUNTS.find((c) => c >= ffaCount) ?? FFA_MAX;
  }
}

/** R-3.1: the FFA stepper moves through 3, 5, 6, 7, 8 and stops at the ends. */
export function stepPlayers(n: number, delta: -1 | 1): number {
  const i = FFA_COUNTS.indexOf(playerCountFor('FFA', n));
  return FFA_COUNTS[Math.min(FFA_COUNTS.length - 1, Math.max(0, i + delta))]!;
}

/** The 04 frames open on 2v2 and Lime; a colour picked in Settings wins (DESIGN-SPEC §6.C). bot-levels §5: the last level picked, else Easy. */
export function defaultConfig(settingsColor: Color | null, lastLevel: Difficulty | null = null): PlayVsAiConfig {
  return { mode: '2v2', playerCount: 4, color: settingsColor ?? 'Lime', difficulty: lastLevel ?? 'easy' };
}

/** Play again: the finished game's own setup (a Rejoin leaves the menu's config at its defaults). */
export function configFromGame(seats: readonly { seat: number; color: Color; controller: 'human' | 'bot' }[], settings: Settings, level: Difficulty = 'easy'): PlayVsAiConfig {
  const human = seats.find((s) => s.controller === 'human') ?? seats[0]!;
  return { mode: settings.mode, playerCount: settings.playerCount, color: human.color, difficulty: level };
}

export function withMode(c: PlayVsAiConfig, mode: Mode, ffaCount: number): PlayVsAiConfig {
  return { ...c, mode, playerCount: playerCountFor(mode, ffaCount) };
}

/** RULES §0 / phase-3-ui §3.2: screen 04 has no settings, so all four lobby settings are OFF. */
export function settingsFor(c: PlayVsAiConfig): Settings {
  return {
    playerCount: c.playerCount,
    mode: c.mode,
    teammateControl: false,
    homeLock: false,
    openHands: false,
    turnTimerSeconds: null,
  };
}

/** Q15: starting a new game asks before replacing an unfinished saved one. */
export function startAction(hasUnfinishedSave: boolean): 'confirm-replace' | 'start' {
  return hasUnfinishedSave ? 'confirm-replace' : 'start';
}

/** 08 frames: 1 s per number; Retro, Christmas and Regal add a fourth second for GO! / SLEIGH! / CHARGE! (Regal: 4 s, handoff §8). */
export function countdownSteps(theme: ThemeId): { label: string; ms: number }[] {
  const steps = ['3', '2', '1'].map((label) => ({ label, ms: 1000 }));
  if (theme === 'retro') steps.push({ label: 'GO!', ms: 1000 });
  if (theme === 'christmas') steps.push({ label: 'SLEIGH!', ms: 1000 });
  if (theme === 'regal') steps.push({ label: 'CHARGE!', ms: 1000 });
  return steps;
}

export interface SeatName {
  name: string;
  color: Color;
}

/**
 * R-3.2: the 08 seat line, one group per team in seat order (Seat 1 = index 0).
 * 2v2 / 3v3 alternate seats; 2v2v2 partners sit opposite; FFA is one player per group.
 * Same layout as the engine's teamsFor, which the UI can't import (phase-3-ui §2.1).
 */
export function seatLine(mode: Mode, seats: readonly SeatName[]): SeatName[][] {
  const teams = mode === 'FFA' ? seats.length : mode === '2v2v2' ? 3 : 2;
  const groups: SeatName[][] = Array.from({ length: teams }, () => []);
  seats.forEach((s, i) => groups[i % teams]!.push({ name: s.name, color: s.color }));
  return groups;
}
