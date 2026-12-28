// Leaderboard Task 2.3: admin import, link and re-link (leaderboard spec L1, §10.3, §10.4, §10.6, Q13, §7.3).
// The Worker passes env.ADMIN_PLAYER_ID; the Directory checks the token and the ID. No games are played.
import { describe, expect, it } from 'vitest';
import { createDirectory, type Directory } from '../src/server/directory/directory';
import { parseAdminOp, type AdminOp } from '../src/server/directory/leaderboardAdmin';
import { rebuildStored } from '../src/server/directory/lbStore';
import { LEGACY_SCORES, parseLegacy } from '../src/shared/legacyScores';
import { NO_LINKS, rebuildSummary, viewFor, type LbSummary } from '../src/shared/leaderboard';
import type { ResultRecord } from '../src/shared/results';
import { MemoryStore } from './helpers/roomRig';
import { ffa, rec, times } from './helpers/lbRecords';

const ADMIN = '#0001';
function setup(store = new MemoryStore()) {
  const d = createDirectory({ store, clock: { now: () => 1 }, random: () => 0 });
  for (const id of ['#0001', '#0002', '#0003', '#0004']) d.hello({ playerId: id, tokenHash: `h${id}`, name: `Name${id}`, confirmed: false });
  return { store, d };
}
const as = (d: Directory, op: AdminOp, playerId = ADMIN, adminId: string | null = ADMIN, tokenHash = `h${playerId}`) => d.admin({ playerId, tokenHash, adminId }, op);
const OPS: AdminOp[] = [
  { op: 'players' },
  { op: 'import' },
  { op: 'link', name: 'Remy', playerId: '#0002' },
  { op: 'unlink', name: 'Remy' },
  { op: 'alias', newId: '#0003', targetId: '#0002' },
  { op: 'unalias', newId: '#0003' },
];
const snapshot = (s: MemoryStore) => new Map(s.data);

describe('L1: only the admin Player ID', () => {
  it('L1: a non-admin Player ID is refused for every admin call', () => {
    const { store, d } = setup();
    const before = snapshot(store);
    for (const op of OPS) expect(as(d, op, '#0002')).toEqual({ ok: false, error: 'notAdmin', reason: null });
    expect(snapshot(store)).toEqual(before);
  });

  it('L1: no secret set refuses everyone', () => {
    const { store, d } = setup();
    const before = snapshot(store);
    for (const op of OPS) {
      expect(as(d, op, ADMIN, null)).toEqual({ ok: false, error: 'notAdmin', reason: null });
      expect(as(d, op, ADMIN, '')).toEqual({ ok: false, error: 'notAdmin', reason: null });
    }
    expect(snapshot(store)).toEqual(before);
  });

  it('L1: the secret matches with or without "#" and stray spaces (Blake, 2026-12-08)', () => {
    const { d } = setup();
    for (const secret of ['0001', '#0001', ' 0001\n', '#0001 ']) expect(as(d, { op: 'players' }, ADMIN, secret).ok).toBe(true);
    expect(as(d, { op: 'players' }, '#0002', '0001')).toEqual({ ok: false, error: 'notAdmin', reason: null });
    expect(as(d, { op: 'players' }, ADMIN, '#')).toEqual({ ok: false, error: 'notAdmin', reason: null });
    expect(as(d, { op: 'players' }, ADMIN, '   ')).toEqual({ ok: false, error: 'notAdmin', reason: null });
  });

  it('L1: the admin ID with a wrong token is refused', () => {
    const { d } = setup();
    for (const op of OPS) expect(as(d, op, ADMIN, ADMIN, 'wrong')).toEqual({ ok: false, error: 'badToken', reason: null });
  });

  it('L1: the players list has every known Player ID with its latest name', () => {
    const { d } = setup();
    d.hello({ playerId: '#0002', tokenHash: 'h#0002', name: 'Renamed', confirmed: true });
    expect(as(d, { op: 'players' })).toEqual({
      ok: true,
      players: [
        { playerId: '#0001', name: 'Name#0001' },
        { playerId: '#0002', name: 'Renamed' },
        { playerId: '#0003', name: 'Name#0003' },
        { playerId: '#0004', name: 'Name#0004' },
      ],
    });
  });
});

describe('§10.4: the import', () => {
  it('§10.4: import writes the 43 games and the marker, and the board shows them', () => {
    const { store, d } = setup();
    const r = as(d, { op: 'import' });
    expect(r.ok).toBe(true);
    const keys = store.list('legacy:');
    expect(keys).toHaveLength(44);
    expect(keys).toContain('legacy:imported');
    expect(d.leaderboard().imported).toBe(true);
    const board = viewFor(d.leaderboard().summary, 'All', {});
    expect(board.winRate.map((x) => [x.name, x.wins, x.games])).toEqual([
      ['Kim', 23, 43],
      ['Ari', 14, 32],
      ['Blake', 17, 43],
      ['Remy', 16, 43],
      ['Kit', 7, 20],
    ]);
  });

  it('§10.4: importing twice changes nothing', () => {
    const { store, d } = setup();
    as(d, { op: 'import' });
    const once = snapshot(store);
    expect(as(d, { op: 'import' })).toEqual({ ok: false, error: 'alreadyImported', reason: null });
    expect(snapshot(store)).toEqual(once);
  });

  it('§10.4: a failed import writes nothing', () => {
    const { store, d } = setup();
    const before = snapshot(store);
    const put = store.put.bind(store);
    let n = 0;
    store.put = (k, v) => {
      if (k.startsWith('legacy:') && ++n === 30) throw new Error('disk full');
      put(k, v);
    };
    expect(() => as(d, { op: 'import' })).toThrow('disk full');
    expect(snapshot(store)).toEqual(before);
    expect(d.leaderboard().imported).toBe(false);
  });

  it('§10.4: a partial earlier copy (no marker) is overwritten by fixed game id, never doubled', () => {
    const { store, d } = setup();
    const first = parseLegacy(LEGACY_SCORES)[0]!;
    store.put('legacy:' + first.gameId, first);
    as(d, { op: 'import' });
    expect(store.list('legacy:')).toHaveLength(44);
  });
});

describe('L3: link and unlink', () => {
  it('§10.3: linking moves the name’s games to that Player ID; L3: unlinking moves them back', () => {
    const { d } = setup();
    as(d, { op: 'import' });
    expect(as(d, { op: 'link', name: 'Remy', playerId: '#0002' }).ok).toBe(true);
    let s = d.leaderboard().summary;
    expect(s.players['#0002']!.modes['2v2']!.wins).toBe(14);
    expect(s.players['legacy:Remy']).toBeUndefined();
    expect(as(d, { op: 'unlink', name: 'Remy' }).ok).toBe(true);
    s = d.leaderboard().summary;
    expect(s.players['#0002']).toBeUndefined();
    expect(s.players['legacy:Remy']!.modes['2v2']!.wins).toBe(14);
  });

  it('L3: one name ↔ one Player ID', () => {
    const { d } = setup();
    as(d, { op: 'link', name: 'Remy', playerId: '#0002' });
    expect(as(d, { op: 'link', name: 'Kim', playerId: '#0002' })).toMatchObject({ ok: false, error: 'refused' });
  });

  it('§10.4: linking a name a second time replaces the link and never adds games', () => {
    const { d } = setup();
    as(d, { op: 'import' });
    as(d, { op: 'link', name: 'Remy', playerId: '#0002' });
    as(d, { op: 'link', name: 'Remy', playerId: '#0003' });
    const s = d.leaderboard().summary;
    expect(s.players['#0002']).toBeUndefined();
    expect(s.players['#0003']!.modes['2v2']!.games).toBe(34);
  });

  it('L3: an unknown name, an unknown Player ID and unlinking an unlinked name are refused', () => {
    const { store, d } = setup();
    const before = snapshot(store);
    expect(as(d, { op: 'link', name: 'Zed', playerId: '#0002' })).toMatchObject({ ok: false, error: 'refused' });
    expect(as(d, { op: 'link', name: 'Remy', playerId: '#0999' })).toMatchObject({ ok: false, error: 'refused' });
    expect(as(d, { op: 'unlink', name: 'Remy' })).toMatchObject({ ok: false, error: 'refused' });
    expect(snapshot(store)).toEqual(before);
  });
});

describe('Q13: alias and unalias', () => {
  it('Q13: an aliased ID counts under the existing row; undo moves it back', () => {
    const { d } = setup();
    d.recordResult(ffa(['#0001', '#0003', '#0004'], '#0003'), []);
    expect(as(d, { op: 'alias', newId: '#0003', targetId: '#0002' }).ok).toBe(true);
    expect(d.leaderboard().aliases).toEqual({ '#0003': '#0002' });
    expect(d.leaderboard().summary.players['#0002']!.modes.FFA!.wins).toBe(1);
    expect(d.leaderboard().summary.players['#0003']).toBeUndefined();
    expect(as(d, { op: 'unalias', newId: '#0003' }).ok).toBe(true);
    expect(d.leaderboard().aliases).toEqual({});
    expect(d.leaderboard().summary.players['#0003']!.modes.FFA!.wins).toBe(1);
  });

  it('Q13: an alias of an alias points at the root', () => {
    const { store, d } = setup();
    as(d, { op: 'alias', newId: '#0003', targetId: '#0002' });
    as(d, { op: 'alias', newId: '#0004', targetId: '#0003' });
    expect(store.get('alias:#0004')).toBe('#0002');
  });

  it('Q13: alias rules: not to itself, not twice, not an unknown ID, not a legacy row', () => {
    const { store, d } = setup();
    as(d, { op: 'alias', newId: '#0003', targetId: '#0002' });
    const before = snapshot(store);
    expect(as(d, { op: 'alias', newId: '#0002', targetId: '#0002' })).toMatchObject({ ok: false, error: 'refused' });
    expect(as(d, { op: 'alias', newId: '#0003', targetId: '#0004' })).toMatchObject({ ok: false, error: 'refused' });
    expect(as(d, { op: 'alias', newId: '#0999', targetId: '#0002' })).toMatchObject({ ok: false, error: 'refused' });
    expect(as(d, { op: 'alias', newId: '#0004', targetId: 'legacy:Remy' })).toMatchObject({ ok: false, error: 'refused' });
    expect(as(d, { op: 'unalias', newId: '#0004' })).toMatchObject({ ok: false, error: 'refused' });
    expect(snapshot(store)).toEqual(before);
  });

  it('Q13: re-linking to a Player ID with no games is allowed (Blake, 2026-12-08)', () => {
    const { d } = setup();
    expect(as(d, { op: 'alias', newId: '#0004', targetId: '#0003' }).ok).toBe(true);
  });

  it('Q13: a new result from an aliased ID lands on the row', () => {
    const { d } = setup();
    as(d, { op: 'alias', newId: '#0003', targetId: '#0002' });
    d.recordResult(ffa(['#0001', '#0003', '#0004'], '#0003'), []);
    expect(d.leaderboard().summary.players['#0002']!.modes.FFA!.wins).toBe(1);
  });

  it('§7.2: every change leaves the summary equal to a rebuild', () => {
    const { store, d } = setup();
    d.recordResult(ffa(['#0002', '#0003', '#0004'], '#0003'), []);
    as(d, { op: 'import' });
    as(d, { op: 'link', name: 'Kim', playerId: '#0002' });
    as(d, { op: 'alias', newId: '#0003', targetId: '#0002' });
    const kept = store.get<LbSummary>('lb:summary');
    const copy = new MemoryStore();
    copy.data = new Map(store.data);
    copy.delete('lb:summary');
    expect(rebuildStored(copy)).toEqual(kept);
  });
});

describe('§7.3: cost', () => {
  it('§7.3: rebuilding the summary from 51 + 500 records stays under 10 ms locally (full time with store reads is logged)', () => {
    const { store, d } = setup();
    as(d, { op: 'import' });
    const ids = times(8, (i) => `#00${10 + i}`);
    for (const [i, r] of times(500, (i) => rec('FFA', ids.slice(0, 3 + (i % 6)).map((id, k) => ({ id, won: k === i % 3, kills: k, deaths: 1 })), 1000 + i, `bench${i}`)).entries()) {
      store.put('result:' + r.gameId, r);
      void i;
    }
    for (let i = 0; i < 10; i++) rebuildStored(store); // warm up the JIT
    // Best of 20 wall-clock runs (the suite runs files in parallel, so a mean measures the other files too).
    const best = (f: () => void) => {
      let ms = Infinity;
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now();
        f();
        ms = Math.min(ms, performance.now() - t0);
      }
      return ms;
    };
    const results = store.list('result:').map((k) => store.get<ResultRecord>(k)!);
    const legacy = parseLegacy(LEGACY_SCORES);
    const summary = best(() => rebuildSummary({ overrides: {}, results, legacy, ...NO_LINKS }));
    const stored = best(() => rebuildStored(store));
    // Logged for Blake (plan Task 2.3): the full rebuild includes reading and parsing every stored row.
    console.log(`§7.3 rebuild of 51 legacy + 500 results: summary ${summary.toFixed(2)} ms, with store reads ${stored.toFixed(2)} ms`);
    expect(summary).toBeLessThan(10);
  });
});

describe('L1: admin request shapes (Worker)', () => {
  it('L1: each op reads only its own fields', () => {
    expect(parseAdminOp('import', {})).toEqual({ op: 'import' });
    expect(parseAdminOp('link', { name: 'Remy', linkTo: '#0002' })).toEqual({ op: 'link', name: 'Remy', playerId: '#0002' });
    expect(parseAdminOp('unlink', { name: 'Remy' })).toEqual({ op: 'unlink', name: 'Remy' });
    expect(parseAdminOp('alias', { newId: '#0003', targetId: '#0002' })).toEqual({ op: 'alias', newId: '#0003', targetId: '#0002' });
    expect(parseAdminOp('unalias', { newId: '#0003' })).toEqual({ op: 'unalias', newId: '#0003' });
  });

  it('L1: bad shapes are refused, and nothing in the body can claim admin', () => {
    expect(parseAdminOp('players', {})).toBeNull(); // GET only
    expect(parseAdminOp('drop', {})).toBeNull();
    expect(parseAdminOp('link', { name: 'Remy', linkTo: 'legacy:Kim' })).toBeNull();
    expect(parseAdminOp('link', { name: 'a b', linkTo: '#0002' })).toBeNull();
    expect(parseAdminOp('alias', { newId: '#0003' })).toBeNull();
    expect(parseAdminOp('unalias', { newId: 3 })).toBeNull();
    expect(parseAdminOp('import', { adminId: '#0002', admin: true })).toEqual({ op: 'import' });
  });
});
