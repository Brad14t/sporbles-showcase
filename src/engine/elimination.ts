// Eliminations — RULES.md R-15.1, C-178, C-179.
import { randomInt, type Rng } from './rng';
import type { EliminationType, State } from './types';

const BASE_CHANCE = 0.25;
const RISE = 0.41; // 25% + 41% = the 66% maximum

/** min(1, totalHome ÷ 2n): how far the game is, by every player's marbles in home (R-15.1). */
export function progress(s: Pick<State, 'settings' | 'marbles'>): number {
  const totalHome = s.marbles.filter((m) => m.loc.kind === 'home').length;
  return Math.min(1, totalHome / (2 * s.settings.playerCount));
}

/** R-15.1: 25% + 41% × progress, so 66% at most. Never goes down, because home marbles never leave. */
export function eliminationChance(s: Pick<State, 'settings' | 'marbles'>): number {
  return BASE_CHANCE + RISE * progress(s);
}

/**
 * C-178: one roll for one kill. A hit is `rng.next() < chance`; only a hit draws the type,
 * one of the 6 eliminations (DESIGN-SPEC §6.F). The roll never changes where marbles end up.
 */
export function rollKill(rng: Rng, chance: number): { eliminated: boolean; eliminationType: EliminationType | null } {
  if (rng.next() >= chance) return { eliminated: false, eliminationType: null };
  return { eliminated: true, eliminationType: (randomInt(rng, 6) + 1) as EliminationType };
}
