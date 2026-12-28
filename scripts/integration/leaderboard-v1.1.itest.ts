// Leaderboard v1.1 Task 3.1: local check against `wrangler dev` (v1.1 spec §2, §4.1, §4.2; R-12.5). No games played: the 4 hand-made
// records from scripts/lb-seed-local.mjs, one of them (sample-4) with counts:false. Fresh state dir; ADMIN_PLAYER_ID=#9100.
// LB_PHASE=1 (default): checks over the admin API, saves the board to LB_SNAPSHOT. LB_PHASE=2: after stopping wrangler,
// re-running the seed script (re-sends every record) and starting again, the board must equal the snapshot.
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { viewFor } from '../../src/shared/leaderboard';
import type { AdminRes, LeaderboardBody } from '../../src/shared/protocol';
import { BASE, Phone } from './client';

const admin = new Phone('Admin', process.env.LB_ADMIN ?? '#9100');
const SNAP = process.env.LB_SNAPSHOT ?? 'lb-v1.1-snapshot.json';
const board = async (): Promise<LeaderboardBody> => (await (await fetch(`${BASE}/api/leaderboard`)).json()) as LeaderboardBody;
let token = admin.token; // phase 2 reuses phase 1's token (the Directory keeps it)
const games = async () => ((await (await fetch(`${BASE}/api/leaderboard/admin/games`, { headers: { 'x-player-id': admin.playerId, 'x-token': token } })).json()) as Extract<AdminRes, { games: unknown }>).games;
const count = async (gameId: string, counts: boolean) => (await (await fetch(`${BASE}/api/leaderboard/admin/count`, { method: 'POST', body: JSON.stringify({ playerId: admin.playerId, token: admin.token, gameId, counts }) })).json()) as AdminRes;
/** [games, wins, kills, deaths] per name, 0s when a player has no counted game. */
const totals = async (names: string[]) => {
  const b = await board();
  const v = viewFor(b.summary, 'All', b.names);
  return { rows: names.map((n) => { const p = v.players.find((x) => x.name === n); return p ? [p.games, p.wins, p.kills, p.deaths] : [0, 0, 0, 0]; }), teamGames: v.teamGames, ffaGames: v.ffaGames };
};
const N = ['Sam', 'Pat', 'Lee', 'Max'];

describe.skipIf(process.env.LB_PHASE === '2')('v1.1 Task 3.1 phase 1: admin API', () => {
  it('v1.1 R-12.5: the switched-off game is left out of the totals', async () => {
    await admin.hello();
    expect(await totals(N)).toEqual({ rows: [[3, 2, 3, 1], [3, 1, 3, 1], [3, 1, 1, 4], [1, 0, 0, 1]], teamGames: 1, ffaGames: 2 });
  });

  it('v1.1 §4.2: Recent games lists 4, newest first, with the right why', async () => {
    const g = await games();
    expect(g.map((x) => [x.gameId, x.counts, x.why])).toEqual([['sample-4', false, 'lobby'], ['sample-3', true, null], ['sample-2', true, null], ['sample-1', true, null]]);
  });

  it('v1.1 §4.1: Remove a counted game; the totals drop it', async () => {
    expect(await count('sample-3', false)).toEqual({ ok: true });
    expect((await games()).find((x) => x.gameId === 'sample-3')).toMatchObject({ counts: false, why: 'admin' });
    expect(await totals(N)).toEqual({ rows: [[2, 1, 2, 1], [2, 1, 3, 1], [2, 0, 1, 4], [0, 0, 0, 0]], teamGames: 0, ffaGames: 2 });
  });

  it('v1.1 §4.1: Restore the switched-off game; it now counts', async () => {
    expect(await count('sample-4', true)).toEqual({ ok: true });
    expect((await games()).find((x) => x.gameId === 'sample-4')).toMatchObject({ counts: true, why: null });
    expect(await totals(N)).toEqual({ rows: [[3, 1, 2, 2], [3, 2, 7, 1], [3, 0, 1, 6], [0, 0, 0, 0]], teamGames: 0, ffaGames: 3 });
  });

  it('v1.1 §4.1: Restore the removed game; every number matches the hand-computed total', async () => {
    expect(await count('sample-3', true)).toEqual({ ok: true });
    expect(await totals(N)).toEqual({ rows: [[4, 2, 3, 2], [4, 2, 7, 1], [4, 1, 1, 6], [1, 0, 0, 1]], teamGames: 1, ffaGames: 3 });
  });

  it('v1.1 §4.1: Restore an unknown id is refused and nothing changes', async () => {
    const before = await board();
    expect(await count('nope-1', true)).toMatchObject({ ok: false, error: 'refused' });
    expect((await board()).summary).toEqual(before.summary);
  });

  it('v1.1 §4.1: leave sample-2 removed and save the board for phase 2', async () => {
    expect(await count('sample-2', false)).toEqual({ ok: true });
    expect(await totals(N)).toEqual({ rows: [[3, 2, 3, 1], [3, 1, 4, 1], [3, 1, 1, 4], [1, 0, 0, 1]], teamGames: 1, ffaGames: 2 });
    writeFileSync(SNAP, JSON.stringify({ token, board: await board(), games: await games() }));
  });
});

describe.skipIf(process.env.LB_PHASE !== '2')('v1.1 Task 3.1 phase 2: re-sent records', () => {
  it('v1.1 §2: re-sending every record leaves the board and the list unchanged', async () => {
    const before = JSON.parse(readFileSync(SNAP, 'utf8')) as { token: string; board: LeaderboardBody; games: unknown };
    token = before.token;
    expect((await board()).summary).toEqual(before.board.summary);
    expect(await games()).toEqual(before.games);
  });
});
