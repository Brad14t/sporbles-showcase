// Leaderboard Step 4, Task 1 (Blake, 2026-12-08): the live test results were cleared once (run on live
// 2026-12-09); that code is gone. Its marker row stays: { at: clear time, gameIds: the cleared games }.
// R4 finding 1: a finished room re-sends its result on wake and at its 30-day purge (R-12.4), so storeResult (results.ts)
// skips the cleared games, and anything that ended before the clear, for good.
import type { RoomStore } from '../room/deps';

export const TEST_CLEAR_MARKER = 'lbclear:2026-12-08';
export type Marker = { at: number; gameIds: string[] };

/** True for a result the clear removed (by id), or any result that ended before the clear (a lost record call sent late). */
export function isClearedTestResult(store: RoomStore, rec: { gameId: string; endedAt: number }): boolean {
  const m = store.get<Marker>(TEST_CLEAR_MARKER);
  return m !== null && (rec.endedAt <= m.at || m.gameIds.includes(rec.gameId));
}
