// Leaderboard Step 4, Task 1 (Blake, 2026-12-08): the live test results were cleared once; the marker row stays.
// R4 finding 1: a finished room re-sends its result on wake and at its 30-day purge (R-12.4), so a cleared result must
// never be stored again: storeResult skips the cleared game ids and anything that ended before the clear.
import { describe, expect, it } from 'vitest';
import { TEST_CLEAR_MARKER, type Marker } from '../src/server/directory/lbTestClear';
import { createDirectory } from '../src/server/directory/directory';
import { MemoryStore } from './helpers/roomRig';
import { rec } from './helpers/lbRecords';

const AT = 5_000_000;
const cleared = rec('FFA', [{ id: '#0001', name: 'Test', won: true }, { id: '#0002', name: '3' }, { id: '#0003', name: '2' }], AT - 1000, 'g-test');
const namesOf = (r: typeof cleared) => r.players.map((p) => ({ playerId: p.playerId, name: p.name }));

function afterClear() {
  const store = new MemoryStore();
  store.put(TEST_CLEAR_MARKER, { at: AT, gameIds: ['g-test'] } satisfies Marker);
  return { store, d: createDirectory({ store, clock: { now: () => 1 }, random: () => 0 }) };
}

describe('Step 4 Task 1: cleared live test results stay cleared', () => {
  it('R4 finding 1, R-12.4: a cleared result re-sent by its room (wake or 30-day purge) is not stored again', () => {
    const { store, d } = afterClear();
    d.recordResult(cleared, namesOf(cleared)); // same game id, original end time
    d.recordResult({ ...cleared, endedAt: AT + 3_600_000 }, namesOf(cleared)); // a late purge alarm: same id, later time
    expect(store.list('result:')).toEqual([]);
    expect(d.leaderboard().summary.players).toEqual({});
  });

  it('R4 finding 1: a result that ended before the clear but never reached the Directory is not stored either', () => {
    const { store, d } = afterClear();
    d.recordResult(rec('FFA', [{ id: '#0001', won: true }, { id: '#0002' }], AT - 1, 'g-lost'), []);
    expect(store.list('result:')).toEqual([]);
  });

  it('a game that ends after the clear is recorded as usual', () => {
    const { store, d } = afterClear();
    d.recordResult(rec('FFA', [{ id: '#0001', won: true }, { id: '#0002' }, { id: '#0003' }], AT + 1, 'g-real'), []);
    expect(store.list('result:')).toEqual(['result:g-real']);
    expect(Object.keys(d.leaderboard().summary.players).sort()).toEqual(['#0001', '#0002', '#0003']);
  });

  it('without a clear marker, storeResult is unchanged', () => {
    const store = new MemoryStore();
    createDirectory({ store, clock: { now: () => 1 }, random: () => 0 }).recordResult(cleared, namesOf(cleared));
    expect(store.list('result:')).toEqual(['result:g-test']);
  });
});
