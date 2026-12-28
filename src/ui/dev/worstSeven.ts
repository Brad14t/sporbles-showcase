// The 7 with the most legal splits in a seeded 1,000-game Easy-bot simulation (Task 5.3, addendum Q7):
// findWorstSeven(2v2 with Teammate control ON, 1,000 games, seeds 70001–71000). Desktop Node: 35.7 ms median.
// RULES v1.8 (C-105, 2026-12-13): with no own-colour Jack switches the same replay takes another path and reaches
// a 3,932-split 7 at action 103. The 6,946-split position itself is kept in test/fixtures/worst-seven.json.
// Finding the new worst would need the 1,000-game search again (not run: CLAUDE.md Testing).
import type { SevenCase } from './sevenBench';

export const WORST_SEVEN: SevenCase = {
  settings: { playerCount: 4, mode: '2v2', teammateControl: true, homeLock: false, openHands: false, turnTimerSeconds: null },
  seed: 70267,
  botSeed: 491870,
  actions: 103,
  seat: 3,
  splits: 3932,
};
