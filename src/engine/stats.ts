// Kills and deaths per seat — RULES.md R-15.3, C-186.
import type { SeatStats } from './types';

/** Shared and read-only: copy it (`{ ...ZERO_STATS }`) for each seat. */
export const ZERO_STATS: Readonly<SeatStats> = Object.freeze({ kills: 0, eliminations: 0, deaths: 0 });

/**
 * Adds one card's kills (R-15.3): each is a kill for the seat that played and a death for the
 * victim's owner; an elimination also counts as an elimination (C-186). Own-team kills count too.
 * Returns a new array; the input is untouched.
 */
export function countKills(
  stats: readonly SeatStats[],
  attackerSeat: number,
  kills: readonly { victimSeat: number; eliminated: boolean }[],
): SeatStats[] {
  const next = stats.map((st) => ({ ...st }));
  for (const k of kills) {
    next[attackerSeat]!.kills++;
    if (k.eliminated) next[attackerSeat]!.eliminations++;
    next[k.victimSeat]!.deaths++;
  }
  return next;
}
