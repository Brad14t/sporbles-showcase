// Leaderboard Step 4, Task 2: local check against `wrangler dev` (leaderboard spec §7.1, §10.4, §10.5). No games played:
// with a fresh state dir: start `wrangler dev --persist-to <dir> --var ADMIN_PLAYER_ID:#9100`, read the board once (makes
// the Directory's database), stop it, run `node scripts/lb-seed-local.mjs <dir>`, start it again, then
// `GAME_URL=http://127.0.0.1:<port> npx vitest run -c vitest.integration.config.ts scripts/integration/leaderboard.itest.ts`.
import { describe, expect, it } from 'vitest';
import { flairFor, viewFor, type LbRow } from '../../src/shared/leaderboard';
import type { LeaderboardBody } from '../../src/shared/protocol';
import { BASE, Phone } from './client';

const admin = new Phone('Admin', process.env.LB_ADMIN ?? '#9100');
const board = async (): Promise<LeaderboardBody> => (await (await fetch(`${BASE}/api/leaderboard`)).json()) as LeaderboardBody;
const importLegacy = () => fetch(`${BASE}/api/leaderboard/admin/import`, { method: 'POST', body: JSON.stringify({ playerId: admin.playerId, token: admin.token }) });
const names = (rows: LbRow[]) => rows.map((r) => r.name).sort().join('+');

describe('leaderboard local check (Step 4 Task 2)', () => {
  it('sample records only: totals match the hand-computed values', async () => {
    const b = await board();
    expect(b.imported).toBe(false);
    const v = viewFor(b.summary, 'All', b.names);
    const by = (n: string) => v.players.find((p) => p.name === n)!;
    expect(['Sam', 'Pat', 'Lee', 'Max'].map((n) => [by(n).games, by(n).wins, by(n).kills, by(n).deaths])).toEqual([
      [3, 2, 3, 1],
      [3, 1, 3, 1],
      [3, 1, 1, 4],
      [1, 0, 0, 1],
    ]);
    expect(v).toMatchObject({ teamGames: 1, ffaGames: 2 });
  });

  it('§10.4, §10.5: import → ranks, games, partnerships and matchups match docs/data/demo-scores.md', async () => {
    await admin.hello();
    // The import's time (51 writes + the rebuild) is in wrangler dev's request log: `POST /api/leaderboard/admin/import 200 OK (…ms)`.
    const res = await importLegacy();
    expect(await res.json()).toEqual({ ok: true });

    const b = await board();
    expect(b.imported).toBe(true);
    const all = viewFor(b.summary, 'All', b.names);
    const legacy = (n: string) => all.players.find((p) => p.key === `legacy:${n}`)!;
    const flair = (n: string) => ({ fire: ' 🔥', poop: ' 💩', none: '' })[flairFor(b.summary, `legacy:${n}`, b.aliases, b.names)];
    expect(all.winRate.filter((r) => r.legacyName).map((r) => `${r.rank} ${r.name}${flair(r.name)}`)).toEqual(['1 Remy 🔥', '2 Ari', '3 Blake', '4 Kim', '5 Kit 💩']);
    expect(['Blake', 'Kim', 'Remy', 'Ari', 'Kit'].map((n) => legacy(n).games)).toEqual([51, 51, 51, 43, 19]);

    const team = viewFor(b.summary, '2v2', b.names);
    const legacyOnly = (rows: LbRow[]) => rows.every((r) => r.legacyName !== null);
    const pairs = Object.fromEntries(team.partnerships.filter((p) => legacyOnly([p.a, p.b])).map((p) => [names([p.a, p.b]), `${p.won}-${p.lost}`]));
    expect(pairs).toEqual({ 'Ari+Remy': '6-2', 'Blake+Kim': '4-7', 'Ari+Kim': '4-7', 'Blake+Remy': '7-4', 'Kit+Remy': '1-2', 'Ari+Blake': '6-7', 'Kim+Remy': '11-7', 'Blake+Kit': '1-4' });
    const m = team.matchups.filter((x) => legacyOnly([...x.a, ...x.b])).map((x) => {
      const [a, b] = [names(x.a), names(x.b)];
      return a < b ? `${a} ${x.aWins} vs ${b} ${x.bWins}` : `${b} ${x.bWins} vs ${a} ${x.aWins}`;
    });
    expect(m.sort()).toEqual(['Ari+Blake 6 vs Kim+Remy 7', 'Ari+Kim 4 vs Blake+Remy 7', 'Ari+Remy 6 vs Blake+Kim 2', 'Blake+Kim 2 vs Kit+Remy 1', 'Blake+Kit 1 vs Kim+Remy 4']);
    const ffa5 = viewFor(b.summary, 'FFA', b.names).ffaBySize[5]!.map((r) => `${r.name} ${r.wins}`);
    expect(ffa5).toEqual(['Ari 5', 'Kit 3', 'Blake 2', 'Kim 1', 'Remy 0']);

    // The sample rows are still there, unchanged.
    expect(all.players.find((p) => p.name === 'Sam')!.games).toBe(3);
  });

  it('§10.4: a second import is refused and changes nothing', async () => {
    const before = await board();
    const res = await importLegacy();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'alreadyImported', reason: null });
    expect((await board()).summary).toEqual(before.summary);
  });
});
