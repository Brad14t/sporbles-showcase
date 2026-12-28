// Shared by the ui-autoplay*.test.ts files: split so Vitest runs the configs in parallel.
import { expect } from 'vitest';
import { runAutoplay } from '../../src/ui/dev/autoplay';
import { parseNewGame } from '../../src/ui/logic/newGameRoute';

export const GAMES = 50;
/** Accepted actions per autoplay run: several rounds, never a full game (CLAUDE.md Testing, Blake 2026-12-05). */
export const ACTIONS = 120;
export const TITLE =
  'R-15.5: autoplay through LocalSession and the event queue (no React) runs 50 seeded games for 120 actions each for n = 3–8, 2v2, 2v2v2 and 3v3, and each §0 setting combination via the new-game route, with no refusal, stall or timeout';

/**
 * Runs `count` autoplay games from the dev new-game route query, each for ACTIONS accepted actions (or to its
 * end if sooner): none may stall, be refused or time out. Playing on to the end is covered by the near-end runs
 * of the simulation matrix.
 */
export async function games(query: string, count: number, firstSeed: number): Promise<void> {
  const g = parseNewGame(`${query}&autoplay=1`);
  if ('error' in g) throw new Error(g.error);
  for (let k = 0; k < count; k++) {
    const seed = firstSeed + k;
    const r = await runAutoplay(g.settings, seed, seed * 7 + 1, ACTIONS);
    expect(r.actions >= ACTIONS || r.result !== null, `${query} seed ${seed}: stopped after ${r.actions} actions`).toBe(true);
    expect(r.refused, `${query} seed ${seed}`).toBe(0);
    expect(r.timeouts, `${query} seed ${seed}: bots never time out`).toBe(0);
  }
}
