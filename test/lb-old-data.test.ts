// Backlog (later.md): old-data cases and the storeResult check order. Leaderboard v1.1 counts §2, §5; v1 §10.2 (legacy shape).
// No migration: every test only reads or writes hand-made rows. No games are played.
import { describe, expect, it } from 'vitest';
import { createDirectory, type Directory } from '../src/server/directory/directory';
import type { AdminOp } from '../src/server/directory/leaderboardAdmin';
import { LEGACY } from '../src/server/directory/lbStore';
import { TEST_CLEAR_MARKER, type Marker } from '../src/server/directory/lbTestClear';
import type { RoomStore } from '../src/server/room/deps';
import { MemoryStore } from './helpers/roomRig';
import { rec } from './helpers/lbRecords';

const ADMIN = '#0001';
const as = (d: Directory, op: AdminOp) => d.admin({ playerId: ADMIN, tokenHash: `h${ADMIN}`, adminId: ADMIN }, op);
function setup(store = new MemoryStore()) {
  const d = createDirectory({ store, clock: { now: () => 1 }, random: () => 0 });
  d.hello({ playerId: ADMIN, tokenHash: `h${ADMIN}`, name: 'Admin', confirmed: false });
  return { store, d };
}
const three = (gameId: string, endedAt: number) => rec('FFA', [{ id: '#0001', won: true }, { id: '#0002' }, { id: '#0003' }], endedAt, gameId);
const games = (d: Directory) => {
  const r = as(d, { op: 'games', before: null });
  if (!r.ok || !('games' in r)) throw new Error('games failed');
  return r.games;
};

describe('v1.1 §5: storeResult checks the clear guard first (R-12.4)', () => {
  it('v1.1 §5: the clear guard is the first thing storeResult reads, before the repeat check', () => {
    const store = new MemoryStore();
    store.put(TEST_CLEAR_MARKER, { at: 500, gameIds: ['gcleared'] } satisfies Marker);
    const reads: string[] = [];
    const spy: RoomStore = {
      get: (k) => (reads.push(k), store.get(k)),
      put: (k, v) => store.put(k, v),
      delete: (k) => store.delete(k),
      list: (p) => store.list(p),
      transaction: (fn) => store.transaction(fn),
      setAlarm: (at) => store.setAlarm(at),
    };
    const d = createDirectory({ store: spy, clock: { now: () => 1 }, random: () => 0 });
    reads.length = 0; // only what storeResult itself reads
    d.recordResult(three('gcleared', 900), []);
    expect(reads[0]).toBe(TEST_CLEAR_MARKER);
    expect(store.list('result:')).toEqual([]);
  });
});

describe('old data (v1.1 §2; v1 §10.2): legacy-import shape and records from before v1.1', () => {
  it('v1 §10.2: the legacy rows have no end time, and a clear marker leaves the import and its numbers alone', () => {
    const plain = setup();
    const marked = setup();
    marked.store.put(TEST_CLEAR_MARKER, { at: 5_000_000, gameIds: ['gcleared'] } satisfies Marker);
    for (const t of [plain, marked]) expect(as(t.d, { op: 'import' })).toEqual({ ok: true });
    const rows = marked.store.list(LEGACY).filter((k) => k !== 'legacy:imported');
    expect(rows).toHaveLength(43);
    expect(marked.store.get<{ endedAt: unknown; legacy: boolean }>(rows[0]!)).toMatchObject({ endedAt: null, legacy: true });
    expect(marked.d.leaderboard()).toEqual(plain.d.leaderboard());
    expect(marked.d.leaderboard().summary.games.FFA).toBeGreaterThan(0);
  });

  it('v1.1 §2: a legacy game id is no stored online game: not in the admin list, and Remove or Restore of it is refused with nothing written', () => {
    const { store, d } = setup();
    as(d, { op: 'import' });
    d.recordResult(three('g1', 1000), []);
    expect(games(d).map((g) => g.gameId)).toEqual(['g1']);
    const legacyId = (store.get<{ gameId: string }>(store.list(LEGACY).find((k) => k !== 'legacy:imported')!))!.gameId;
    const before = new Map(store.data);
    for (const counts of [false, true]) expect(as(d, { op: 'count', gameId: legacyId, counts })).toMatchObject({ ok: false, error: 'refused' });
    expect(store.data).toEqual(before);
  });

  it('v1.1 §2: a result saved before v1.1 (no counts field) counts in the board and is listed as counting, and Remove then Restore round-trips', () => {
    const { store, d } = setup();
    const old = three('gold', 1000);
    expect('counts' in old).toBe(false);
    store.put('result:gold', old); // written by hand, as the pre-v1.1 server stored it
    const first = d.leaderboard().summary; // a missing summary is rebuilt from the stored rows
    expect(first.games.FFA).toBe(1);
    expect(games(d)).toMatchObject([{ gameId: 'gold', counts: true, why: null }]);
    as(d, { op: 'count', gameId: 'gold', counts: false });
    expect(d.leaderboard().summary.games.FFA ?? 0).toBe(0);
    as(d, { op: 'count', gameId: 'gold', counts: true });
    expect(d.leaderboard().summary).toEqual(first);
    expect(store.get('result:gold')).toEqual(old); // the record itself is never rewritten
  });
});
