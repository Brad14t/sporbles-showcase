// The Worker (phase-4-online §2.4): `/api/*` is ours, everything else is a static asset (wrangler.jsonc run_worker_first).
//   POST /api/hello            identity (R-3.4)
//   POST /api/rooms            create a lobby (§4.1)
//   GET  /api/me               the player's open game (§7.3)
//   GET  /api/rooms/:code/ws   the WebSocket (§5, §7)
//   GET  /api/leaderboard      the board for every mode (leaderboard spec §7.1; open to all, §4)
//   GET  /api/leaderboard/admin/players                      admin only (L1): every known Player ID and name
//   POST /api/leaderboard/admin/{import,link,unlink,alias,unalias}   admin only (L1, §10.4, §10.3, §10.6)
//   GET  /api/leaderboard/admin/games?before=<endedAt>:<gameId>      admin only: Recent games, 50 a page (v1.1 §4.2, Q3)
//   POST /api/leaderboard/admin/count  { gameId, counts }            admin only: Remove / Restore (v1.1 §4.1)
import { COLORS, type Color } from '../../lobby/colorFight';
import { hashToken } from '../../shared/hash';
import { NAME_MAX_LEN, type HelloBody, type JoinError } from '../../shared/protocol';
import { helloColor } from '../directory/identity';
import { parseAdminOp, type AdminRes } from '../directory/leaderboardAdmin';
import { DIRECTORY_NAME, WS_PROTOCOL, type Env } from './env';
export { DirectoryDO } from './DirectoryDO';
export { RoomDO } from './RoomDO';

const ID_RE = /^#\d{4}$/;
const TOKEN_RE = /^[0-9a-f]{32}$/;
const MAX_BODY = 1024;

const json = (body: unknown, status = 200): Response => Response.json(body, { status, headers: { 'x-robots-tag': 'noindex', 'cache-control': 'no-store' } });

async function bodyOf(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    const x: unknown = JSON.parse(text);
    return typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function idAndToken(b: Record<string, unknown>): { playerId: string; token: string } | null {
  return typeof b.playerId === 'string' && ID_RE.test(b.playerId) && typeof b.token === 'string' && TOKEN_RE.test(b.token) ? { playerId: b.playerId, token: b.token } : null;
}

const adminStatus = (r: AdminRes): number => (r.ok ? 200 : r.error === 'notAdmin' ? 403 : r.error === 'badToken' ? 401 : 409);

const nameOf = (x: unknown): string | null => (typeof x === 'string' && x.length <= NAME_MAX_LEN ? x : null);

/** §4.2: a join the Directory refused still opens a socket, only to say why (a browser cannot read an HTTP status on a failed upgrade). */
function refusedSocket(error: JoinError): Response {
  const pair = new WebSocketPair();
  const [client, server] = [pair[0], pair[1]];
  server.accept();
  server.send(JSON.stringify({ t: 'joinError', error }));
  server.close(1000, 'refused');
  return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': WS_PROTOCOL } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const dir = env.DIRECTORY.get(env.DIRECTORY.idFromName(DIRECTORY_NAME));
    // Dev servers only: a test run can pose as another network (the join limit is per IP, §9).
    const ip = (env.DEV_STARTS === '1' ? request.headers.get('x-test-ip') : null) ?? request.headers.get('cf-connecting-ip') ?? '0.0.0.0';

    if (url.pathname === '/api/hello' && request.method === 'POST') {
      const b = await bodyOf(request);
      const who = b && idAndToken(b);
      const name = b && nameOf(b.name);
      const color = b ? helloColor(b.color) : { ok: false as const };
      if (!b || !who || name === null || typeof b.confirmed !== 'boolean' || !color.ok) return json({ ok: false, error: 'badRequest' }, 400);
      const body: HelloBody = { ...who, name, confirmed: b.confirmed };
      // The Directory never sees the token, only its hash (§3, §9). Q12: `color` is passed only when sent (missing = keep).
      const res = await dir.hello({ playerId: body.playerId, tokenHash: await hashToken(body.token), name: body.name, confirmed: body.confirmed, ip, ...(color.color === undefined ? {} : { color: color.color }) });
      return json(res, !res.ok && res.error === 'rateLimited' ? 429 : 200);
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const b = await bodyOf(request);
      const who = b && idAndToken(b);
      const name = b && nameOf(b.name);
      if (!b || !who || name === null || typeof b.color !== 'string' || !(COLORS as readonly string[]).includes(b.color)) return json({ ok: false, error: 'badRequest' }, 400);
      const made = await dir.create({ playerId: who.playerId, tokenHash: await hashToken(who.token), ip });
      if (!made.ok) return json(made);
      const room = env.ROOM.get(env.ROOM.idFromName(made.code));
      let started = false;
      try {
        started = await room.init(made.code, { playerId: who.playerId, name: name.trim() || who.playerId, color: b.color as Color });
      } catch {
        console.error('room init failed');
      }
      if (!started) {
        // R3 finding 5: the player's active record must not point at the dead code.
        await dir.cancelCreate(who.playerId, made.code, made.previous);
        return json({ ok: false, error: 'unknown' }, 500);
      }
      // Q12 (Blake, 2026-12-07): the old game is left. Its room frees a lobby seat; a started game keeps it (C-164).
      if (made.previous && made.previous.code !== made.code) {
        try {
          await env.ROOM.get(env.ROOM.idFromName(made.previous.code)).leave(who.playerId);
        } catch {
          console.error('old room leave failed');
        }
      }
      return json({ ok: true, code: made.code });
    }

    if (url.pathname === '/api/me' && request.method === 'GET') {
      const who = idAndToken({ playerId: request.headers.get('x-player-id'), token: request.headers.get('x-token') });
      if (!who) return json({ ok: false, error: 'badRequest' }, 400);
      return json(await dir.me({ playerId: who.playerId, tokenHash: await hashToken(who.token) }));
    }

    if (url.pathname === '/api/leaderboard' && request.method === 'GET') {
      // §7.1: no edge cache (json sends no-store), so a result shows right after Game over.
      return json(await dir.leaderboard());
    }

    // L1: the admin check is the Directory's, against the Worker's own secret; nothing in the request can claim it.
    const adminId = env.ADMIN_PLAYER_ID ?? null;
    if (url.pathname === '/api/leaderboard/admin/players' && request.method === 'GET') {
      const who = idAndToken({ playerId: request.headers.get('x-player-id'), token: request.headers.get('x-token') });
      if (!who) return json({ ok: false, error: 'badRequest' }, 400);
      const res = await dir.lbAdmin({ playerId: who.playerId, tokenHash: await hashToken(who.token), adminId }, { op: 'players' });
      return json(res, adminStatus(res));
    }
    if (url.pathname === '/api/leaderboard/admin/games' && request.method === 'GET') {
      const who = idAndToken({ playerId: request.headers.get('x-player-id'), token: request.headers.get('x-token') });
      const op = parseAdminOp('games', { before: url.searchParams.get('before') });
      if (!who || !op) return json({ ok: false, error: 'badRequest' }, 400);
      const res = await dir.lbAdmin({ playerId: who.playerId, tokenHash: await hashToken(who.token), adminId }, op);
      return json(res, adminStatus(res));
    }
    const adm = /^\/api\/leaderboard\/admin\/(import|link|unlink|alias|unalias|count)$/.exec(url.pathname);
    if (adm && request.method === 'POST') {
      const b = await bodyOf(request);
      const who = b && idAndToken(b);
      const op = b && parseAdminOp(adm[1]!, b);
      if (!b || !who || !op) return json({ ok: false, error: 'badRequest' }, 400);
      const res = await dir.lbAdmin({ playerId: who.playerId, tokenHash: await hashToken(who.token), adminId }, op);
      return json(res, adminStatus(res));
    }

    const ws = /^\/api\/rooms\/([A-Za-z]{4})\/ws$/.exec(url.pathname);
    if (ws) {
      if (request.headers.get('upgrade') !== 'websocket') return json({ ok: false, error: 'upgrade' }, 426);
      // `Sec-WebSocket-Protocol: tock1, auth.<playerId>.<token>`: a browser WebSocket cannot send headers, and the token stays out of the URL.
      const offered = (request.headers.get('sec-websocket-protocol') ?? '').split(',').map((s) => s.trim());
      const auth = /^auth\.(#\d{4})\.([0-9a-f]{32})$/.exec(offered.find((s) => s.startsWith('auth.')) ?? '');
      if (!auth) return refusedSocket('badToken');
      const playerId = auth[1]!;
      const checked = await dir.checkJoin({ code: ws[1]!, playerId, tokenHash: await hashToken(auth[2]!), ip });
      if (!checked.ok) return refusedSocket(checked.error);
      // To the Room, without the token: only the verified ID travels on.
      const forward = new Request(request.url, { headers: { upgrade: 'websocket', 'x-verified-player': playerId } });
      return env.ROOM.get(env.ROOM.idFromName(checked.code)).fetch(forward);
    }

    return json({ ok: false, error: 'notFound' }, 404);
  },
} satisfies ExportedHandler<Env>;
