// Legacy scores (demo data in this showcase) (leaderboard spec §2.2, §10). The text is docs/data/demo-scores.md verbatim; a test keeps them equal.
// Each game becomes one LegacyRecord: no date, no Player IDs, no colours, no kills/eliminations/deaths (§10.2).
import type { Mode } from '../engine/index';

export const LEGACY_SCORES = `# Demo legacy scores

Made-up demo scores standing in for the owner's pre-app scores (not real results). No dates, no kills/deaths. Imported once per \`docs/specs/leaderboard.md\` §10.

2v2 (wins per side):
Ari & Remy 3 vs Blake & Kim 5
Ari & Kim 6 vs Blake & Remy 2
Blake & Kim 4 vs Kit & Remy 3
Blake & Ari 2 vs Kim & Remy 5
Blake & Kit 3 vs Kim & Remy 1
5-player FFA (all 5 played every game, 9 games): Kim 2, Blake 1, Ari 3, Kit 1, Remy 2.
`;

export interface LegacyRecord {
  gameId: string;
  legacy: true;
  endedAt: null;
  mode: Mode;
  playerCount: number;
  players: { legacyName: string; team: number | null; won: boolean }[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const DUO = /^(\w+) & (\w+) (\d+) vs (\w+) & (\w+) (\d+)$/;
const FFA = /^(\d+)-player FFA \(all (\d+) played every game, (\d+) games\): (.+)\.$/;

/**
 * §10.1, §10.2: one record per game. Data starts after the "2v2 (wins per side):" line; every non-blank line after it must
 * be a 2v2 line or the FFA line, or this throws naming the line. Game ids are fixed: `legacy-2v2-<match>-<nn>`,
 * `legacy-ffa<size>-<nn>`. In a 2v2 line the first side wins the first games; in the FFA line wins go in the listed order.
 */
export function parseLegacy(text: string): LegacyRecord[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => l.trim() === '2v2 (wins per side):');
  if (start < 0) throw new Error('legacy scores: no "2v2 (wins per side):" line');
  const out: LegacyRecord[] = [];
  let match = 0;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (i <= start || line === '') return;
    const bad = (why: string) => new Error(`legacy scores: line ${i + 1}: ${why}`);
    const d = DUO.exec(line);
    if (d) {
      match++;
      const [a1, a2, aw, b1, b2, bw] = d.slice(1) as [string, string, string, string, string, string];
      if (new Set([a1, a2, b1, b2]).size !== 4) throw bad('a name appears twice');
      const total = Number(aw) + Number(bw);
      for (let g = 0; g < total; g++) {
        const aWon = g < Number(aw);
        out.push({
          gameId: `legacy-2v2-${match}-${pad(g + 1)}`,
          legacy: true,
          endedAt: null,
          mode: '2v2',
          playerCount: 4,
          players: [
            { legacyName: a1, team: 0, won: aWon },
            { legacyName: a2, team: 0, won: aWon },
            { legacyName: b1, team: 1, won: !aWon },
            { legacyName: b2, team: 1, won: !aWon },
          ],
        });
      }
      return;
    }
    const f = FFA.exec(line);
    if (f) {
      const size = Number(f[1]);
      const games = Number(f[3]);
      const wins = f[4]!.split(',').map((part) => {
        const m = /^(\w+) (\d+)$/.exec(part.trim());
        if (!m) throw bad(`can't read "${part.trim()}"`);
        return { name: m[1]!, wins: Number(m[2]) };
      });
      if (Number(f[2]) !== size || wins.length !== size) throw bad(`expected ${size} players`);
      if (new Set(wins.map((w) => w.name)).size !== size) throw bad('a name appears twice');
      if (wins.reduce((n, w) => n + w.wins, 0) !== games) throw bad(`wins add up to ${wins.reduce((n, w) => n + w.wins, 0)}, not ${games} games`);
      const winners = wins.flatMap((w) => Array<string>(w.wins).fill(w.name));
      winners.forEach((winner, g) =>
        out.push({
          gameId: `legacy-ffa${size}-${pad(g + 1)}`,
          legacy: true,
          endedAt: null,
          mode: 'FFA',
          playerCount: size,
          players: wins.map((w) => ({ legacyName: w.name, team: null, won: w.name === winner })),
        }),
      );
      return;
    }
    throw bad(`not a 2v2 or FFA line: "${line}"`);
  });
  return out;
}

/** Every name in the file, A–Z (§10.3: the names Blake can link). */
export const LEGACY_NAMES: readonly string[] = [...new Set(parseLegacy(LEGACY_SCORES).flatMap((r) => r.players.map((p) => p.legacyName)))].sort();
