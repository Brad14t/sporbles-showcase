// Leaderboard Task 3.1: the phone's leaderboard client and offline cache (leaderboard spec §5, §11.2).
import { describe, expect, it } from 'vitest';
import { cachedLeaderboard, getAdminGames, getAdminPlayers, loadLeaderboard, postAdmin } from '../src/app/leaderboardClient';
import { addRecord, emptySummary, NO_LINKS } from '../src/shared/leaderboard';
import { LB_API_VERSION, type LeaderboardBody } from '../src/shared/protocol';
import { ffa } from './helpers/lbRecords';

function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}
const BODY: LeaderboardBody = {
  v: LB_API_VERSION,
  summary: addRecord(emptySummary(), ffa(['#0001', '#0002', '#0003'], '#0001'), NO_LINKS, {}),
  aliases: {},
  names: { '#0001': 'Ann' },
  colors: {},
  imported: false,
};
const ok = (body: unknown): typeof fetch => (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch;
const offline: typeof fetch = (async () => {
  throw new TypeError('Failed to fetch');
}) as typeof fetch;

describe('§5: leaderboard client', () => {
  it('§5: a good response is cached', async () => {
    const store = memoryStore();
    const r = await loadLeaderboard(ok(BODY), store, () => 1000);
    expect(r).toEqual({ state: 'live', body: BODY, at: 1000 });
    expect(cachedLeaderboard(store)).toEqual({ body: BODY, at: 1000 });
  });

  it('§5: offline returns the cached body and its time', async () => {
    const store = memoryStore();
    await loadLeaderboard(ok(BODY), store, () => 1000);
    expect(await loadLeaderboard(offline, store, () => 5000)).toEqual({ state: 'offline', body: BODY, at: 1000 });
  });

  it('§5: offline with no cache is an error state', async () => {
    expect(await loadLeaderboard(offline, memoryStore(), () => 1)).toEqual({ state: 'error' });
  });

  it('§5: a non-leaderboard answer (HTML fallback, server error) counts as offline and is not cached', async () => {
    const store = memoryStore();
    await loadLeaderboard(ok(BODY), store, () => 1000);
    const html: typeof fetch = (async () => new Response('<!doctype html>', { status: 200 })) as typeof fetch;
    expect(await loadLeaderboard(html, store, () => 2)).toEqual({ state: 'offline', body: BODY, at: 1000 });
    expect(await loadLeaderboard(ok({ v: 99 }), store, () => 3)).toEqual({ state: 'offline', body: BODY, at: 1000 });
    const err: typeof fetch = (async () => new Response(JSON.stringify(BODY), { status: 500 })) as typeof fetch;
    expect(await loadLeaderboard(err, store, () => 4)).toEqual({ state: 'offline', body: BODY, at: 1000 });
  });

  it('R3: a saved board whose rows are not the shape viewFor reads is refused (it would blank the Main Menu)', () => {
    const store = memoryStore();
    const bad = (players: unknown) => ({ ...BODY, summary: { ...BODY.summary, players } });
    for (const players of [{ '#0001': {} }, { '#0001': { legacyName: null, modes: {}, ffa: {}, colors: null, last: null } }, { '#0001': { legacyName: null, modes: { FFA: { games: '1' } }, ffa: {}, colors: {}, last: null } }, { '#0001': null }]) {
      store.setItem('sporbles.leaderboard', JSON.stringify({ version: 1, value: { body: bad(players), at: 1 } }));
      expect(cachedLeaderboard(store), JSON.stringify(players)).toBeNull();
    }
    store.setItem('sporbles.leaderboard', JSON.stringify({ version: 1, value: { body: BODY, at: 1 } }));
    expect(cachedLeaderboard(store)).toEqual({ body: BODY, at: 1 });
  });

  it('§7.1 Q12: a board saved before colours existed loads with no colours; unknown colours are dropped', () => {
    const store = memoryStore();
    const { colors: _none, ...old } = BODY;
    store.setItem('sporbles.leaderboard', JSON.stringify({ version: 1, value: { body: old, at: 1 } }));
    expect(cachedLeaderboard(store)).toEqual({ body: { ...BODY, colors: {} }, at: 1 });
    store.setItem('sporbles.leaderboard', JSON.stringify({ version: 1, value: { body: { ...BODY, colors: { '#0001': 'Royal', '#0002': 'Blue', '#0003': 7 } }, at: 1 } }));
    expect(cachedLeaderboard(store)!.body.colors).toEqual({ '#0001': 'Royal' });
  });

  it('§5: a broken saved copy loads as nothing', () => {
    const store = memoryStore();
    store.setItem('sporbles.leaderboard', '{not json');
    expect(cachedLeaderboard(store)).toBeNull();
  });
});

describe('L1: admin calls from the phone', () => {
  const who = { playerId: '#0001', token: 'a'.repeat(32) };
  const spy = (status: number, res: unknown) => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(res), { status });
    }) as unknown as typeof fetch;
    return { f, calls };
  };

  it('L1: the players list is fetched with the ID and token in headers; a refusal means not admin', async () => {
    const yes = spy(200, { ok: true, players: [{ playerId: '#0001', name: 'Blake' }] });
    expect(await getAdminPlayers(yes.f, who)).toEqual([{ playerId: '#0001', name: 'Blake' }]);
    expect(yes.calls[0]!.url).toBe('/api/leaderboard/admin/players');
    expect(new Headers(yes.calls[0]!.init?.headers).get('x-player-id')).toBe('#0001');
    expect(await getAdminPlayers(spy(403, { ok: false, error: 'notAdmin', reason: null }).f, who)).toBeNull();
    expect(await getAdminPlayers(offline, who)).toBeNull();
  });

  it('L1: each op posts its own fields with the ID and token', async () => {
    const s = spy(200, { ok: true });
    await postAdmin(s.f, who, { op: 'link', name: 'Remy', playerId: '#0007' });
    await postAdmin(s.f, who, { op: 'alias', newId: '#0003', targetId: '#0002' });
    expect(s.calls.map((c) => [c.url, JSON.parse(String(c.init?.body))])).toEqual([
      ['/api/leaderboard/admin/link', { playerId: '#0001', token: who.token, name: 'Remy', linkTo: '#0007' }],
      ['/api/leaderboard/admin/alias', { playerId: '#0001', token: who.token, newId: '#0003', targetId: '#0002' }],
    ]);
  });

  it('v1.1 §4.2: the games list is fetched page by page with the ID and token in headers (Q3)', async () => {
    const g = { gameId: 'g1', endedAt: 5, mode: '2v2', playerCount: 4, players: [{ playerId: '#0001', team: 0, won: true }], counts: true, why: null };
    const first = spy(200, { ok: true, games: [g], more: true });
    expect(await getAdminGames(first.f, who, null)).toEqual({ games: [g], more: true });
    expect(first.calls[0]!.url).toBe('/api/leaderboard/admin/games');
    expect(new Headers(first.calls[0]!.init?.headers).get('x-token')).toBe(who.token);
    const next = spy(200, { ok: true, games: [], more: false });
    await getAdminGames(next.f, who, { endedAt: 5, gameId: 'g1' });
    expect(next.calls[0]!.url).toBe('/api/leaderboard/admin/games?before=5%3Ag1');
    expect(await getAdminGames(spy(403, { ok: false, error: 'notAdmin', reason: null }).f, who, null)).toBeNull();
    expect(await getAdminGames(spy(200, { ok: true, games: 'x', more: false }).f, who, null)).toBeNull();
    expect(await getAdminGames(offline, who, null)).toBeNull();
  });

  it('v1.1 §4.1: Remove and Restore post the game and a plain true/false', async () => {
    const s = spy(200, { ok: true });
    await postAdmin(s.f, who, { op: 'count', gameId: 'g1', counts: false });
    expect(s.calls.map((c) => [c.url, JSON.parse(String(c.init?.body))])).toEqual([['/api/leaderboard/admin/count', { playerId: '#0001', token: who.token, gameId: 'g1', counts: false }]]);
  });

  it('L1: a refusal comes back as the server said; offline is null', async () => {
    expect(await postAdmin(spy(409, { ok: false, error: 'refused', reason: 'x' }).f, who, { op: 'import' })).toEqual({ ok: false, error: 'refused', reason: 'x' });
    expect(await postAdmin(offline, who, { op: 'import' })).toBeNull();
  });
});
