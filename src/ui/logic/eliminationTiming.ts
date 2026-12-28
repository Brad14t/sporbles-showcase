// 18 Eliminations: which one, its copy, and how long it plays (R-15.1; DESIGN-SPEC §6.F Eliminations, §14.5;
// C-179; Blake 2026-12-05: §14.5 speeds up the effect only, and a 7's 2nd elimination starts where its wind-up
// ends). Lengths and wind-ups are read from the six animation sources embedded in the 18 frames. Pure.

import type { EliminationType } from '../../session/local/types';
import { ELIMINATION_MS, ELIMINATION_WINDUP_MS } from '../../shared/animation';

export type { EliminationType };

export interface EliminationInfo {
  name: 'Lightning' | 'TNT' | 'Fireball' | 'Anvil' | 'Blade' | 'Vortex';
  /** The comic word burst. */
  word: string;
  /** Ranged fires from where the attacker starts; short strikes from 1 space short (§6.F). */
  range: 'ranged' | 'short';
  /** Effect length in ms (§6.F table; "approach +" for short ones: the walk is separate). */
  ms: number;
  /** When the charge-up ends (ms): a 7's second elimination starts here (C-179). */
  windup: number;
  /** Bubble text without its emoji, and the emoji (§6.F table; Anvil has none). */
  say(name: string): string;
  emoji: string;
  /** Bubble text, emoji included (§6.F table). */
  bubble(name: string): string;
  /** The Moves log's verb phrase (Blake 2026-12-05: "Moved 9 · zapped Max"). */
  moves(name: string): string;
}

export const ELIMINATIONS: Record<EliminationType, EliminationInfo> = {
  1: { name: 'Lightning', word: 'KRAKOOM!', range: 'ranged', ms: ELIMINATION_MS[1], windup: ELIMINATION_WINDUP_MS[1], say: (n) => `Zapped ${n}`, emoji: '⚡', bubble: (n) => `Zapped ${n} ⚡`, moves: (n) => `zapped ${n}` },
  2: { name: 'TNT', word: 'BOOM!', range: 'ranged', ms: ELIMINATION_MS[2], windup: ELIMINATION_WINDUP_MS[2], say: (n) => `Blew up ${n}`, emoji: '🧨', bubble: (n) => `Blew up ${n} 🧨`, moves: (n) => `blew up ${n}` },
  3: { name: 'Fireball', word: 'FWOOSH!', range: 'ranged', ms: ELIMINATION_MS[3], windup: ELIMINATION_WINDUP_MS[3], say: (n) => `Torched ${n}`, emoji: '🔥', bubble: (n) => `Torched ${n} 🔥`, moves: (n) => `torched ${n}` },
  4: { name: 'Anvil', word: 'CLANG!', range: 'short', ms: ELIMINATION_MS[4], windup: ELIMINATION_WINDUP_MS[4], say: (n) => `Dropped an anvil on ${n}`, emoji: '', bubble: (n) => `Dropped an anvil on ${n}`, moves: (n) => `anvil'd ${n}` },
  5: { name: 'Blade', word: 'SHING!', range: 'short', ms: ELIMINATION_MS[5], windup: ELIMINATION_WINDUP_MS[5], say: (n) => `Sliced ${n} in half`, emoji: '⚔️', bubble: (n) => `Sliced ${n} in half ⚔️`, moves: (n) => `sliced ${n}` },
  6: { name: 'Vortex', word: 'SHLOOP!', range: 'ranged', ms: ELIMINATION_MS[6], windup: ELIMINATION_WINDUP_MS[6], say: (n) => `Sent ${n} into the void`, emoji: '🌀', bubble: (n) => `Sent ${n} into the void 🌀`, moves: (n) => `voided ${n}` },
};

/** DESIGN-SPEC §14.5: 1 − 0.2 × min(1, totalHome ÷ (2 × players)) — the same progress as the R-15.1 chance. */
export function eliminationSpeed(v: { settings: { playerCount: number }; marbles: readonly { loc: { kind: string } }[] }): number {
  const home = v.marbles.filter((m) => m.loc.kind === 'home').length;
  return 1 - 0.2 * Math.min(1, home / (2 * v.settings.playerCount));
}

/** Reduce Motion (§6.F): no dim or effect; the victim fades out on its space and in at base, 300 ms each. */
const FADE_MS = 300;

/**
 * How one elimination plays: `startAt` = where in its timeline it starts (a 7's 2nd skips the wind-up, C-179),
 * `ms` = how long it takes on screen after the §14.5 speed-up, `rate` = playback speed for the effect.
 */
export function eliminationTiming(
  t: EliminationType,
  o: { speed: number; second: boolean; reduced: boolean },
): { effect: boolean; startAt: number; ms: number; rate: number; fadeMs: number } {
  if (o.reduced) return { effect: false, startAt: 0, ms: 2 * FADE_MS, rate: 1, fadeMs: FADE_MS };
  const e = ELIMINATIONS[t];
  const startAt = o.second ? e.windup : 0;
  return { effect: true, startAt, ms: (e.ms - startAt) * o.speed, rate: 1 / o.speed, fadeMs: FADE_MS };
}
