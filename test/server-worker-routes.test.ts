// Backlog (later.md): no tests on the Worker's routes. phase-4-online §2.4, §3, §4.1, §7.3; leaderboard L1, §7.1; v1.1 §4.
// The real `fetch` handler runs over the real Directory (in memory) behind fake Durable Object bindings. No games, no network.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDirectory, type Directory } from '../src/server/directory/directory';
import { hashToken } from '../src/shared/hash';
import { getAdminPlayers } from '../src/app/leaderboardClient';
import { MemoryStore } from './helpers/roomRig';

// `cloudflare:workers` exists only inside the Workers runtime; the route handler needs none of it.
vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
// Imported through a variable so the app's tsc project (which leaves src/server/worker out: no Workers types) does not follow it.
const workerPath = '../src/server/worker/index';
const { default: worker } = (await import(/* @vite-ignore */ workerPath)) as { default: { fetch(request: Request, env: unknown): Promise<Response> } };

const TOKEN = 'a'.repeat(32);
const ADMIN = '#0001';
const OTHER = '#0002';

interface Rig {
  dir: Directory;
  store: MemoryStore;
  roomCalls: string[];
  roomStarts: boolean;
  call(path: string, init?: RequestInit, env?: { ADMIN_PLAYER_ID?: string }): Promise<Response>;
}

function makeRig(): Rig {
  const store = new MemoryStore();
  const dir = createDirectory({ store, clock: { now: () => 1 }, random: () => 0 });
  const rig: Rig = {
    dir,
    store,
    roomCalls: [],
    roomStarts: true,
    call: (path, init, env = { ADMIN_PLAYER_ID: ADMIN }) => {
      const directoryStub = {
        hello: (r: Parameters<Directory['hello']>[0]) => dir.hello(r),
        create: (r: Parameters<Directory['create']>[0]) => dir.create(r),
        cancelCreate: (...a: Parameters<Directory['cancelCreate']>) => (rig.roomCalls.push('cancelCreate'), dir.cancelCreate(...a)),
        me: (r: Parameters<Directory['me']>[0]) => dir.me(r),
        leaderboard: () => dir.leaderboard(),
        lbAdmin: (c: Parameters<Directory['admin']>[0], op: Parameters<Directory['admin']>[1]) => dir.admin(c, op),
        checkJoin: (r: Parameters<Directory['checkJoin']>[0]) => dir.checkJoin(r),
      };
      const roomStub = { init: async () => rig.roomStarts, leave: async () => void rig.roomCalls.push('leave'), fetch: async () => new Response('room') };
      const bindings = { DIRECTORY: { idFromName: (n: string) => n, get: () => directoryStub }, ROOM: { idFromName: (n: string) => n, get: () => roomStub }, ...env };
      return worker.fetch(new Request(`https://game.test${path}`, init), bindings);
    },
  };
  return rig;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const who = (playerId: string, token = TOKEN) => ({ 'x-player-id': playerId, 'x-token': token });
const hello = (playerId: string, name = 'Name') => ({ playerId, token: TOKEN, name, confirmed: false });

let r: Rig;
beforeEach(() => {
  r = makeRig();
});

describe('§2.4: every answer is private; unknown paths are refused', () => {
  it('§2.4: an unknown path or a wrong method is 404 notFound, with no-store and noindex headers', async () => {
    const res = await r.call('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: 'notFound' });
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    expect((await r.call('/api/hello')).status).toBe(404); // GET on a POST route
    expect((await r.call('/api/leaderboard/admin/import')).status).toBe(404);
  });
});

describe('§3: POST /api/hello', () => {
  it('§3: a good hello is 200 ok; a bad body, token, id, name or colour is 400 badRequest and changes nothing', async () => {
    expect((await r.call('/api/hello', post(hello('#0003')))).status).toBe(200);
    const stored = new Map(r.store.data);
    const bad: unknown[] = [
      'not json',
      '[]',
      { ...hello('#0003'), token: 'short' },
      { ...hello('#0003'), playerId: '0003' },
      { ...hello('#0003'), name: 'x'.repeat(100) },
      { ...hello('#0003'), confirmed: 'yes' },
      { ...hello('#0003'), color: 'Plaid' },
      { ...hello('#0003'), pad: 'x'.repeat(2000) }, // over the 1 KB body limit
    ];
    for (const b of bad) {
      const res = await r.call('/api/hello', post(b));
      expect([res.status, ((await res.json()) as { error?: string }).error], JSON.stringify(b).slice(0, 40)).toEqual([400, 'badRequest']);
    }
    expect(r.store.data).toEqual(stored);
  });
});

describe('§7.3: GET /api/me', () => {
  it('§7.3: missing or malformed credentials are 400; a hello-ed player gets 200', async () => {
    expect((await r.call('/api/me')).status).toBe(400);
    expect((await r.call('/api/me', { headers: who('#0003', 'short') })).status).toBe(400);
    await r.call('/api/hello', post(hello('#0003')));
    const ok = await r.call('/api/me', { headers: who('#0003') });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true });
  });
});

describe('§4.1: POST /api/rooms', () => {
  it('§4.1: a bad colour or body is 400 and makes nothing', async () => {
    await r.call('/api/hello', post(hello('#0003')));
    const before = new Map(r.store.data);
    for (const b of [{ ...hello('#0003'), color: 'Plaid' }, { playerId: '#0003', token: TOKEN, name: 'N' }, 'nope']) {
      expect((await r.call('/api/rooms', post(b))).status).toBe(400);
    }
    expect(r.store.data).toEqual(before);
  });

  it('§4.1: a new lobby answers its 4-letter code', async () => {
    await r.call('/api/hello', post(hello('#0003')));
    const res = await r.call('/api/rooms', post({ ...hello('#0003'), color: 'Lime' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, code: expect.stringMatching(/^[A-Z]{4}$/) });
  });

  it('R3 finding 5: if the room cannot start, the answer is 500 and the player\'s active record is put back', async () => {
    await r.call('/api/hello', post(hello('#0003')));
    r.roomStarts = false;
    const res = await r.call('/api/rooms', post({ ...hello('#0003'), color: 'Lime' }));
    expect([res.status, ((await res.json()) as { error: string }).error]).toEqual([500, 'unknown']);
    expect(r.roomCalls).toContain('cancelCreate');
  });
});

describe('leaderboard §7.1: GET /api/leaderboard is open to everyone', () => {
  it('§7.1: no credentials needed; the body is the board', async () => {
    const res = await r.call('/api/leaderboard');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ v: expect.any(Number), summary: expect.any(Object) });
  });
});

describe('L1: the admin routes', () => {
  beforeEach(async () => {
    await r.call('/api/hello', post(hello(ADMIN)));
    await r.call('/api/hello', post(hello(OTHER)));
  });

  it('L1: GET players: the admin is 200; another player is 403; a wrong token is 401; no credentials is 400', async () => {
    expect((await r.call('/api/leaderboard/admin/players', { headers: who(ADMIN) })).status).toBe(200);
    expect((await r.call('/api/leaderboard/admin/players', { headers: who(OTHER) })).status).toBe(403);
    expect((await r.call('/api/leaderboard/admin/players', { headers: who(ADMIN, 'b'.repeat(32)) })).status).toBe(401);
    expect((await r.call('/api/leaderboard/admin/players')).status).toBe(400);
  });

  it('L1: with no ADMIN_PLAYER_ID secret every admin call is refused, even for the admin\'s own ID', async () => {
    expect((await r.call('/api/leaderboard/admin/players', { headers: who(ADMIN) }, {})).status).toBe(403);
    expect((await r.call('/api/leaderboard/admin/import', post({ playerId: ADMIN, token: TOKEN }), {})).status).toBe(403);
    expect(r.store.list('legacy:')).toEqual([]);
  });

  it('v1.1 §4.2: GET games: a bad `before` is 400; the admin gets 200 and a page', async () => {
    expect((await r.call('/api/leaderboard/admin/games?before=junk', { headers: who(ADMIN) })).status).toBe(400);
    const ok = await r.call('/api/leaderboard/admin/games', { headers: who(ADMIN) });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, games: [] });
  });

  it('L1: POST import works for the admin once (409 the second time) and is 403 for anyone else, writing nothing', async () => {
    const creds = { playerId: ADMIN, token: TOKEN };
    expect((await r.call('/api/leaderboard/admin/import', post({ playerId: OTHER, token: TOKEN }))).status).toBe(403);
    expect(r.store.list('legacy:')).toEqual([]);
    expect((await r.call('/api/leaderboard/admin/import', post(creds))).status).toBe(200);
    expect((await r.call('/api/leaderboard/admin/import', post(creds))).status).toBe(409);
  });

  it('§11.1: an admin route accepts a caller aliased to ADMIN_PLAYER_ID, so that phone gets the Link family names button', async () => {
    await r.call('/api/hello', post(hello('#0003')));
    const asNew = { headers: who('#0003') };
    expect((await r.call('/api/leaderboard/admin/players', asNew)).status).toBe(403);
    expect(await getAdminPlayers((u, i) => r.call(String(u), i), { playerId: '#0003', token: TOKEN })).toBeNull(); // no button yet
    expect((await r.call('/api/leaderboard/admin/alias', post({ playerId: ADMIN, token: TOKEN, newId: '#0003', targetId: ADMIN }))).status).toBe(200);
    expect((await r.call('/api/leaderboard/admin/players', asNew)).status).toBe(200);
    // The button's rule (App.tsx: shown when this list comes back) now holds for the moved phone too.
    expect(await getAdminPlayers((u, i) => r.call(String(u), i), { playerId: '#0003', token: TOKEN })).not.toBeNull();
  });

  it('L1: POST with a bad op body (missing fields, bad id, too big, not JSON) is 400', async () => {
    const creds = { playerId: ADMIN, token: TOKEN };
    for (const [op, b] of [['link', creds], ['link', { ...creds, name: 'Remy', linkTo: 'x' }], ['count', { ...creds, gameId: 'g1' }], ['count', { ...creds, gameId: 'g1', counts: false, pad: 'x'.repeat(2000) }], ['import', 'nope']] as const) {
      expect((await r.call(`/api/leaderboard/admin/${op}`, post(b))).status, `${op} ${JSON.stringify(b).slice(0, 30)}`).toBe(400);
    }
  });
});

describe('§5: GET /api/rooms/:code/ws', () => {
  it('§5: without an upgrade the answer is 426', async () => {
    const res = await r.call('/api/rooms/KQWZ/ws');
    expect(res.status).toBe(426);
  });
});

describe('hash (the Directory never sees the token)', () => {
  it('§3: the Directory stores the token\'s hash, not the token', async () => {
    await r.call('/api/hello', post(hello('#0003')));
    const all = [...r.store.data.values()].join('\n');
    expect(all).toContain(await hashToken(TOKEN));
    expect(all).not.toContain(TOKEN);
  });
});
