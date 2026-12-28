// Leaderboard v1.1 §2, §4.1, §5: the Directory's admin list, Remove and Restore (RULES R-12.4, R-12.5; leaderboard L1).
// Hand-made records only: no games are played.
import { describe, expect, it } from 'vitest';
import { createDirectory, type Directory } from '../src/server/directory/directory';
import { parseAdminOp, type AdminOp } from '../src/server/directory/leaderboardAdmin';
import { COUNT, SUMMARY } from '../src/server/directory/lbStore';
import { TEST_CLEAR_MARKER, type Marker } from '../src/server/directory/lbTestClear';
import { NO_LINKS, rebuildSummary } from '../src/shared/leaderboard';
import type { AdminGame } from '../src/shared/protocol';
import type { ResultRecord } from '../src/shared/results';
import { MemoryStore } from './helpers/roomRig';
import { rec, times } from './helpers/lbRecords';

const ADMIN = '#0001';
const IDS = ['#0001', '#0002', '#0003', '#0004'];
function setup(results: ResultRecord[] = [], store = new MemoryStore()) {
  const d = createDirectory({ store, clock: { now: () => 1 }, random: () => 0 });
  for (const id of IDS) d.hello({ playerId: id, tokenHash: `h${id}`, name: `Name${id}`, confirmed: false });
  for (const r of results) d.recordResult(r, r.players.map((p) => ({ playerId: p.playerId, name: p.name })));
  return { store, d };
}
const as = (d: Directory, op: AdminOp, playerId = ADMIN, adminId: string | null = ADMIN, tokenHash = `h${playerId}`) => d.admin({ playerId, tokenHash, adminId }, op);
const game = (gameId: string, endedAt: number, winner = '#0001', counts?: boolean): ResultRecord => {
  const r = rec('FFA', ['#0001', '#0002', '#0003'].map((id) => ({ id, won: id === winner, kills: 1 })), endedAt, gameId);
  return counts === undefined ? r : { ...r, counts };
};
const remove = (d: Directory, gameId: string) => as(d, { op: 'count', gameId, counts: false });
const restore = (d: Directory, gameId: string) => as(d, { op: 'count', gameId, counts: true });
const list = (d: Directory, before: { endedAt: number; gameId: string } | null = null) => {
  const r = as(d, { op: 'games', before });
  if (!r.ok || !('games' in r)) throw new Error(`games refused: ${JSON.stringify(r)}`);
  return r;
};
const summaryOf = (d: Directory) => d.leaderboard().summary;
const rebuilt = (results: ResultRecord[]) => rebuildSummary({ results, legacy: [], ...NO_LINKS, overrides: {} });
const snapshot = (s: MemoryStore) => new Map(s.data);

describe('v1.1 §4.1: Remove and Restore', () => {
  it('v1.1 §4.1: Remove then Restore gives the same summary as before', () => {
    const [a, b] = [game('g1', 1000), game('g2', 2000, '#0002')];
    const { d, store } = setup([a, b]);
    const before = summaryOf(d);
    expect(remove(d, 'g2')).toEqual({ ok: true });
    expect(summaryOf(d)).toEqual(rebuilt([a]));
    expect(store.get(SUMMARY)).toEqual(rebuilt([a]));
    expect(store.get(COUNT + 'g2')).toBe(false);
    expect(restore(d, 'g2')).toEqual({ ok: true });
    expect(summaryOf(d)).toEqual(before);
  });

  it('v1.1 §4.1: Restore brings back a game the host turned off', () => {
    const [a, b] = [game('g1', 1000), game('g2', 2000, '#0002', false)];
    const { d } = setup([a, b]);
    expect(summaryOf(d)).toEqual(rebuilt([a]));
    expect(restore(d, 'g2')).toEqual({ ok: true });
    expect(summaryOf(d)).toEqual(rebuilt([a, { ...b, counts: true }]));
  });

  it('v1.1 §4.1: Remove and Restore twice change nothing more', () => {
    const { d, store } = setup([game('g1', 1000), game('g2', 2000)]);
    remove(d, 'g2');
    const once = snapshot(store);
    expect(remove(d, 'g2')).toEqual({ ok: true });
    expect(snapshot(store)).toEqual(once);
    restore(d, 'g2');
    const back = snapshot(store);
    expect(restore(d, 'g2')).toEqual({ ok: true });
    expect(snapshot(store)).toEqual(back);
  });

  it('v1.1 R-12.4: a re-sent result doesn\'t undo a Remove', () => {
    const [a, b] = [game('g1', 1000), game('g2', 2000)];
    const { d, store } = setup([a, b]);
    remove(d, 'g2');
    const after = snapshot(store);
    d.recordResult(b, []);
    d.recordResult({ ...b, counts: true }, []);
    expect(snapshot(store)).toEqual(after);
    expect(summaryOf(d)).toEqual(rebuilt([a]));
  });

  it('v1.1 Task 1: a cleared game is never stored, never listed, and Restore of it is refused', () => {
    const store = new MemoryStore();
    store.put(TEST_CLEAR_MARKER, { at: 500, gameIds: ['gcleared'] } satisfies Marker);
    const { d } = setup([game('gold', 400), game('gcleared', 900), game('g1', 1000)], store);
    expect(store.get('result:gcleared')).toBeNull();
    expect(list(d).games.map((g) => g.gameId)).toEqual(['g1']);
    // Even a cleared record still in the store (written by hand) is never listed and can't be restored.
    store.put('result:gold', game('gold', 400));
    expect(list(d).games.map((g) => g.gameId)).toEqual(['g1']);
    const before = snapshot(store);
    for (const id of ['gold', 'gcleared']) expect(restore(d, id)).toMatchObject({ ok: false, error: 'refused' });
    expect(snapshot(store)).toEqual(before);
  });

  it('v1.1 Review 3: Restore of an unknown game id is refused and writes nothing', () => {
    const { d, store } = setup([game('g1', 1000)]);
    const before = snapshot(store);
    for (const id of ['g9', 'gnope']) {
      expect(restore(d, id)).toMatchObject({ ok: false, error: 'refused' });
      expect(remove(d, id)).toMatchObject({ ok: false, error: 'refused' });
    }
    expect(snapshot(store)).toEqual(before);
  });
});

describe('v1.1 L1, §2: who sees what', () => {
  it('v1.1 L1: only the admin Player ID can list, Remove or Restore', () => {
    const { d, store } = setup([game('g1', 1000)]);
    const before = snapshot(store);
    const ops: AdminOp[] = [{ op: 'games', before: null }, { op: 'count', gameId: 'g1', counts: false }, { op: 'count', gameId: 'g1', counts: true }];
    for (const op of ops) {
      expect(as(d, op, '#0002')).toEqual({ ok: false, error: 'notAdmin', reason: null });
      expect(as(d, op, ADMIN, ADMIN, 'wrong')).toEqual({ ok: false, error: 'badToken', reason: null });
      expect(as(d, op, ADMIN, null)).toEqual({ ok: false, error: 'notAdmin', reason: null });
    }
    expect(snapshot(store)).toEqual(before);
  });

  it('v1.1 §2: the admin list has no seed, deck, hands, moves or kills', () => {
    const { d } = setup([game('g1', 1000)]);
    const g = list(d).games[0]!;
    expect(Object.keys(g).sort()).toEqual(['counts', 'endedAt', 'gameId', 'mode', 'playerCount', 'players', 'why']);
    for (const p of g.players) expect(Object.keys(p).sort()).toEqual(['playerId', 'team', 'won']);
    expect(g).toEqual({ gameId: 'g1', endedAt: 1000, mode: 'FFA', playerCount: 3, players: [{ playerId: '#0001', team: null, won: true }, { playerId: '#0002', team: null, won: false }, { playerId: '#0003', team: null, won: false }], counts: true, why: null } satisfies AdminGame);
  });

  it('v1.1 §2: GET /api/leaderboard has no games that don\'t count and no list of them', () => {
    const [a, b, c] = [game('g1', 1000), game('g2', 2000, '#0002', false), game('g3', 3000, '#0003')];
    const { d } = setup([a, b, c]);
    remove(d, 'g3');
    const body = d.leaderboard();
    expect(Object.keys(body).sort()).toEqual(['aliases', 'colors', 'imported', 'names', 'summary', 'v']);
    expect(body.summary).toEqual(rebuilt([a]));
    expect(JSON.stringify(body)).not.toMatch(/g2|g3|lbcount/);
  });
});

describe('v1.1 Q3, Q4: the list', () => {
  it('v1.1 Q3: the list is newest first, 50 per page, more = true until the last page', () => {
    const rs = times(120, (i) => game(`g${String(i).padStart(3, '0')}`, 1000 + i * 10));
    const { d } = setup(rs);
    const p1 = list(d);
    expect(p1.games).toHaveLength(50);
    expect(p1.more).toBe(true);
    expect(p1.games[0]!.gameId).toBe('g119');
    const p2 = list(d, p1.games.at(-1)!);
    const p3 = list(d, p2.games.at(-1)!);
    expect([p2.games.length, p2.more, p3.games.length, p3.more]).toEqual([50, true, 20, false]);
    const all = [...p1.games, ...p2.games, ...p3.games].map((g) => g.endedAt);
    expect(all).toEqual([...all].sort((x, y) => y - x));
    expect(new Set(all).size).toBe(120);
    expect(list(setup().d)).toEqual({ ok: true, games: [], more: false });
  });

  it('v1.1 Review 4: two games with the same endedAt on a page boundary are each listed once', () => {
    // 49 newer games, then three that ended at the same moment: two fall on either side of the page boundary.
    const rs = [...times(49, (i) => game(`gn${String(i).padStart(2, '0')}`, 5000 + i)), game('gtieA', 4000), game('gtieB', 4000), game('gtieC', 4000), game('gold', 100)];
    const { d } = setup(rs);
    const p1 = list(d);
    const p2 = list(d, p1.games.at(-1)!);
    const ids = [...p1.games, ...p2.games].map((g) => g.gameId);
    expect(ids).toHaveLength(53);
    expect(new Set(ids).size).toBe(53);
    expect(ids.slice(49, 52)).toEqual(['gtieC', 'gtieB', 'gtieA']);
    expect(p2.more).toBe(false);
  });

  it('v1.1 Q4: why = \'lobby\' for a switched-off game, \'admin\' for a removed one, null when it counts', () => {
    const { d } = setup([game('g1', 1000), game('g2', 2000, '#0002', false), game('g3', 3000), game('g4', 4000, '#0001', false)]);
    remove(d, 'g3');
    restore(d, 'g4');
    const by = Object.fromEntries(list(d).games.map((g) => [g.gameId, [g.counts, g.why]]));
    expect(by).toEqual({ g1: [true, null], g2: [false, 'lobby'], g3: [false, 'admin'], g4: [true, null] });
  });
});

describe('v1.1 L1: admin request shapes (Worker)', () => {
  it('v1.1 L1: games and count read only their own fields', () => {
    expect(parseAdminOp('games', {})).toEqual({ op: 'games', before: null });
    expect(parseAdminOp('games', { before: '1000:g0.abc12' })).toEqual({ op: 'games', before: { endedAt: 1000, gameId: 'g0.abc12' } });
    expect(parseAdminOp('count', { gameId: 'g0.abc12', counts: false })).toEqual({ op: 'count', gameId: 'g0.abc12', counts: false });
    expect(parseAdminOp('count', { gameId: 'sample-1', counts: true })).toEqual({ op: 'count', gameId: 'sample-1', counts: true }); // local seed (Task 3.1)
    for (const bad of [{ gameId: 'g1' }, { gameId: 'g1', counts: 'no' }, { gameId: '1g', counts: true }, { gameId: 'G1', counts: true }, { gameId: 'g1:2', counts: true }, { gameId: `g${'a'.repeat(64)}`, counts: true }])
      expect(parseAdminOp('count', bad)).toBeNull();
    for (const before of ['1000', 'x:g1', '1000:', '-1:g1', '1000:G!', '1000:g1:g2']) expect(parseAdminOp('games', { before })).toBeNull();
  });
});
