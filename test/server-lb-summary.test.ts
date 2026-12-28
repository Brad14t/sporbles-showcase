// Leaderboard Task 2.1: the Directory keeps `lb:summary` with each stored result (leaderboard spec §7.2; R-12.4).
// No games are played: hand-made ResultRecords (test/helpers/lbRecords.ts).
import { describe, expect, it } from 'vitest';
import { createDirectory } from '../src/server/directory/directory';
import { storeResult } from '../src/server/directory/results';
import { addRecord, emptySummary, NO_LINKS, rebuildSummary, type LbSummary } from '../src/shared/leaderboard';
import { MemoryStore } from './helpers/roomRig';
import { duo, ffa } from './helpers/lbRecords';

const SUMMARY = 'lb:summary';
const dir = (store = new MemoryStore()) => ({ store, d: createDirectory({ store, clock: { now: () => 1 }, random: () => 0 }) });
const names = (ids: string[]) => ids.map((id) => ({ playerId: id, name: `N${id}` }));

describe('R-12.4: the summary row is kept with each result', () => {
  it('R-12.4: a stored result is in the summary', () => {
    const { store, d } = dir();
    const r = ffa(['#0001', '#0002', '#0003'], '#0002');
    d.recordResult(r, names(['#0001', '#0002', '#0003']));
    expect(store.get<LbSummary>(SUMMARY)).toEqual(addRecord(emptySummary(), r, NO_LINKS, {}));
  });

  it('R-12.4: a repeated game id is counted once', () => {
    const { store, d } = dir();
    const r = duo(['#0001', '#0002'], ['#0003', '#0004'], true);
    d.recordResult(r, []);
    d.recordResult(r, []);
    expect(store.get<LbSummary>(SUMMARY)!.games['2v2']).toBe(1);
    expect(store.get<LbSummary>(SUMMARY)).toEqual(addRecord(emptySummary(), r, NO_LINKS, {}));
  });

  it('R-12.4: a failing summary update never loses the result; the summary is dropped and rebuilt on the next read', () => {
    const store = new MemoryStore();
    const old = ffa(['#0001', '#0002', '#0003'], '#0002');
    store.put('result:' + old.gameId, old);
    store.put(SUMMARY, { v: 1, players: null }); // a broken summary row: addRecord throws on it
    const r = ffa(['#0001', '#0002', '#0003'], '#0001');
    storeResult(store, r, [{ playerId: '#0001', name: 'One' }]);
    expect(store.get('result:' + r.gameId)).toEqual(r);
    expect(store.get('name:#0001')).toBe('One');
    expect(store.get(SUMMARY)).toBeNull();
    const { d } = dir(store);
    expect(d.leaderboard().summary).toEqual(rebuildSummary({ overrides: {}, results: [old, r], legacy: [], ...NO_LINKS }));
  });

  it('R-12.5 C-184 C-168 C-190: only stored records are counted', () => {
    // buildResult decides what counts; a game it never hands over (abandoned, bot-only, dev start) adds nothing here.
    const { store, d } = dir();
    const kept = ffa(['#0001', '#0002', '#0003'], '#0001');
    d.recordResult(kept, []);
    expect(Object.keys(store.get<LbSummary>(SUMMARY)!.players).sort()).toEqual(['#0001', '#0002', '#0003']);
    expect(store.get<LbSummary>(SUMMARY)!.games).toEqual({ FFA: 1 });
  });

  it('§7.2: a missing summary is rebuilt from stored records', () => {
    const store = new MemoryStore();
    // Phase 4 wrote results with no summary row.
    const a = ffa(['#0001', '#0002', '#0003'], '#0001');
    const b = duo(['#0001', '#0002'], ['#0003', '#0004'], false);
    store.put('result:' + a.gameId, a);
    store.put('result:' + b.gameId, b);
    const { d } = dir(store);
    const c = ffa(['#0001', '#0002', '#0003'], '#0003');
    d.recordResult(c, []);
    expect(store.get<LbSummary>(SUMMARY)).toEqual(rebuildSummary({ overrides: {}, results: [a, b, c], legacy: [], ...NO_LINKS }));
  });

  it('§7.2: the summary uses stored links and re-links', () => {
    const store = new MemoryStore();
    store.put('alias:#0009', '#0001');
    const { d } = dir(store);
    const r = ffa(['#0009', '#0002', '#0003'], '#0009');
    d.recordResult(r, []);
    const s = store.get<LbSummary>(SUMMARY)!;
    expect(s.players['#0001']!.modes.FFA!.wins).toBe(1);
    expect(s.players['#0009']).toBeUndefined();
  });
});
