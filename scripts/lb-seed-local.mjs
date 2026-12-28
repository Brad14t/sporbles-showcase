// Leaderboard Step 4, Task 2 (v1.1 Task 3.1 adds a 4th, switched-off record): puts 4 hand-made result records straight into the LOCAL Directory's store (no games
// played, no dev route in the Worker). Run with `wrangler dev` STOPPED, then start it and run
// `npx vitest run -c vitest.integration.config.ts scripts/integration/leaderboard.itest.ts`.
// Usage: `node scripts/lb-seed-local.mjs [persist-dir]` (the dir given to `wrangler dev --persist-to`; default .wrangler/state).
// Local only: it opens wrangler dev's own files and refuses if the Directory's database is not there. The summary row is
// dropped so the next board read rebuilds it from the records (§7.2).
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dir = join(process.argv[2] ?? join(import.meta.dirname, '..', '.wrangler', 'state'), 'v3', 'do', 'your-worker-name-DirectoryDO');
const files = readdirSync(dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite');
if (files.length !== 1) throw new Error(`expected one local Directory database in ${dir}, found ${files.length}`);
const db = new DatabaseSync(join(dir, files[0]));

const p = (playerId, name, seat, team, color, won, kills = 0, eliminations = 0, deaths = 0) => ({ playerId, name, seat, team, color, won, home: 0, kills, eliminations, deaths });
export const SAMPLES = [
  { gameId: 'sample-1', endedAt: 1_800_000_001_000, mode: 'FFA', playerCount: 3, players: [p('#9101', 'Sam', 0, null, 'Red', true, 2, 1, 0), p('#9102', 'Pat', 1, null, 'Lime', false, 0, 0, 1), p('#9103', 'Lee', 2, null, 'Cyan', false, 1, 0, 2)] },
  { gameId: 'sample-2', endedAt: 1_800_000_002_000, mode: 'FFA', playerCount: 3, players: [p('#9101', 'Sam', 0, null, 'Red', false, 0, 0, 1), p('#9102', 'Pat', 1, null, 'Lime', true, 3, 1, 0), p('#9103', 'Lee', 2, null, 'Cyan', false, 0, 0, 2)] },
  { gameId: 'sample-3', endedAt: 1_800_000_003_000, mode: '2v2', playerCount: 4, players: [p('#9101', 'Sam', 0, 0, 'Red', true, 1, 0, 0), p('#9102', 'Pat', 1, 1, 'Lime', false), p('#9103', 'Lee', 2, 0, 'Cyan', true), p('#9104', 'Max', 3, 1, 'Orange', false, 0, 0, 1)] },
  // v1.1 R-12.5: the host switched "Counts on leaderboard" off in the lobby, so this one is left out of every number until restored.
  { gameId: 'sample-4', endedAt: 1_800_000_004_000, mode: 'FFA', playerCount: 3, counts: false, players: [p('#9101', 'Sam', 0, null, 'Red', false, 0, 0, 1), p('#9102', 'Pat', 1, null, 'Lime', true, 4, 2, 0), p('#9103', 'Lee', 2, null, 'Cyan', false, 0, 0, 2)] },
];

const put = db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
db.exec('BEGIN');
for (const r of SAMPLES) {
  put.run('result:' + r.gameId, JSON.stringify(r));
  for (const q of r.players) put.run('name:' + q.playerId, JSON.stringify(q.name));
}
db.prepare('DELETE FROM kv WHERE key = ?').run('lb:summary');
db.exec('COMMIT');
console.log(`seeded ${SAMPLES.length} records into ${files[0]}`);
