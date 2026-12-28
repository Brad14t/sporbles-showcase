// Result records and the player-name directory in the Directory's store (phase-4-online §1, Q13). Kept forever.
import type { RoomStore } from '../room/deps';
import type { ResultRecord } from '../../shared/results';
import { addRecord, gameCounts, type LbSummary } from '../../shared/leaderboard';
import { readLinks, readOverrides, rebuildStored, RESULT, SUMMARY } from './lbStore';
import { isClearedTestResult } from './lbTestClear';

const NAME = 'name:';

/**
 * R-12.4: written once per game id (a repeat changes nothing); the latest name of each player is kept.
 * Leaderboard §7.2: the summary row changes in the same transaction. If it is missing (results written before the
 * leaderboard existed), it is rebuilt from every stored record, this one included. If the update fails, the result
 * still lands and the summary row is dropped (rebuilt on the next read).
 * v1.1 §2, §5: a game that doesn't count (the host's switch, or an admin row) is stored without touching the summary.
 */
export function storeResult(store: RoomStore, rec: ResultRecord, names: { playerId: string; name: string }[]): void {
  // Leaderboard Step 4 Task 1, R4 finding 1: a test result cleared from the live board is never stored again.
  // v1.1 counts §2, §5: the guard is checked first, then the repeat check (the same outcome either way: nothing is written).
  if (isClearedTestResult(store, rec)) return;
  if (store.get(RESULT + rec.gameId) !== null) return;
  store.transaction(() => {
    store.put(RESULT + rec.gameId, rec);
    for (const n of names) store.put(NAME + n.playerId, n.name);
    // R2 finding 1: a leaderboard error must never cost the result (kept forever, R-12.4). The summary is dropped
    // instead, and the next board read rebuilds it from the records.
    try {
      const sum = store.get<LbSummary>(SUMMARY);
      const overrides = readOverrides(store);
      if (sum === null) rebuildStored(store);
      else if (gameCounts(rec, overrides)) store.put(SUMMARY, addRecord(sum, rec, readLinks(store), overrides));
    } catch {
      console.error('leaderboard summary update failed; dropped for rebuild');
      store.delete(SUMMARY);
    }
  });
}
