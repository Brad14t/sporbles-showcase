// The leaderboard's rows in the Directory's store (leaderboard spec §7.2, §10.3, §10.4, §10.6):
//   lb:summary          the one summary row a board read returns
//   legacy:<gameId>     one legacy game (§10.2); `legacy:imported` = the import marker
//   link:<legacyName>   = Player ID (§10.3)
//   alias:<newId>       = the row's Player ID (§10.6, Q13)
//   lbcount:<gameId>    = the admin's Remove (false) / Restore (true) (v1.1 §2)
// Records are never rewritten; the summary is rebuilt from them.
import type { RoomStore } from '../room/deps';
import { rebuildSummary, type CountOverrides, type LbSummary, type Links } from '../../shared/leaderboard';
import type { LegacyRecord } from '../../shared/legacyScores';
import type { ResultRecord } from '../../shared/results';

export const SUMMARY = 'lb:summary';
export const RESULT = 'result:';
export const LEGACY = 'legacy:';
export const IMPORTED = 'legacy:imported';
export const LINK = 'link:';
export const ALIAS = 'alias:';
export const COUNT = 'lbcount:';

function table(store: RoomStore, prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of store.list(prefix)) {
    const v = store.get<string>(k);
    if (v !== null) out[k.slice(prefix.length)] = v;
  }
  return out;
}

export const readLinks = (store: RoomStore): Links => ({ links: table(store, LINK), aliases: table(store, ALIAS) });

/** v1.1 §2: every admin Remove / Restore, gameId → counts. */
export function readOverrides(store: RoomStore): CountOverrides {
  const out: Record<string, boolean> = {};
  for (const k of store.list(COUNT)) {
    const v = store.get<boolean>(k);
    if (typeof v === 'boolean') out[k.slice(COUNT.length)] = v;
  }
  return out;
}

export function readLegacy(store: RoomStore): LegacyRecord[] {
  return store
    .list(LEGACY)
    .filter((k) => k !== IMPORTED)
    .map((k) => store.get<LegacyRecord>(k)!)
    .filter((r) => r !== null);
}

/** §7.2: the summary from every stored record and the link tables; written back. */
export function rebuildStored(store: RoomStore): LbSummary {
  const results = store.list(RESULT).map((k) => store.get<ResultRecord>(k)!).filter((r) => r !== null);
  const sum = rebuildSummary({ overrides: readOverrides(store), results, legacy: readLegacy(store), ...readLinks(store) });
  store.put(SUMMARY, sum);
  return sum;
}
