import { describe, it } from 'vitest';
import { GAMES, games, TITLE } from './helpers/autoplay';

/** RULES §0: every combination of the four lobby settings (TURN_TIMER OFF / 30 s). */
const COMBOS = [0, 1].flatMap((tc) =>
  [0, 1].flatMap((hl) => [0, 1].flatMap((oh) => ['', '&timer=30'].map((t) => `teammateControl=${tc}&homeLock=${hl}&openHands=${oh}${t}`))),
);

// The other player counts and modes run in ui-autoplay-*.test.ts (split for parallel workers).
describe('dev autoplay (phase-3-ui §8)', () => {
  it.each(['n=3', 'n=4&mode=2v2'])(`${TITLE} — %s`, (q) => games(q, GAMES, 1000), 600_000);

  it.each(COMBOS)(`${TITLE} — 3v3 and FFA 5, %s`, async (combo) => {
    await games(`n=6&mode=3v3&${combo}`, 2, 5000);
    await games(`n=5&${combo}`, 2, 6000);
  }, 600_000);
});
