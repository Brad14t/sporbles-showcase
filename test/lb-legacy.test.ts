// Leaderboard plan Task 1.4: the legacy family scores (leaderboard spec §2.2, §10.1, §10.2, §10.5; docs/data/demo-scores.md).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addLegacy, addRecord, emptySummary, flairFor, NO_LINKS, viewFor } from '../src/shared/leaderboard';
import { LEGACY_NAMES, LEGACY_SCORES, parseLegacy } from '../src/shared/legacyScores';
import { ffa } from './helpers/lbRecords';

const legacy = parseLegacy(LEGACY_SCORES);
const summary = legacy.reduce((s, r) => addLegacy(s, r, NO_LINKS), emptySummary());
const L = (name: string) => `legacy:${name}`;

describe('legacy family scores (Task 1.4)', () => {
  it('§10.1: the constant equals docs/data/demo-scores.md (line endings aside)', () => {
    const file = readFileSync(join(__dirname, '..', 'docs', 'data', 'demo-scores.md'), 'utf8').replace(/\r\n/g, '\n');
    expect(LEGACY_SCORES).toBe(file);
  });

  it('§10.1: parses to 43 records (34 team, 9 FFA)', () => {
    expect(legacy).toHaveLength(43);
    expect(legacy.filter((r) => r.mode === '2v2')).toHaveLength(34);
    expect(legacy.filter((r) => r.mode === 'FFA')).toHaveLength(9);
    expect(legacy.every((r) => r.legacy && r.endedAt === null && r.players.filter((p) => p.won).length === (r.mode === 'FFA' ? 1 : 2))).toBe(true);
    expect(LEGACY_NAMES).toEqual(['Ari', 'Blake', 'Kim', 'Kit', 'Remy']);
  });

  it('§10.2: game ids are fixed and unique', () => {
    expect(new Set(legacy.map((r) => r.gameId)).size).toBe(43);
    expect(parseLegacy(LEGACY_SCORES).map((r) => r.gameId)).toEqual(legacy.map((r) => r.gameId));
    expect(legacy[0]!.gameId).toBe('legacy-2v2-1-01');
    expect(legacy[42]!.gameId).toBe('legacy-ffa5-09');
  });

  it('§10.5: game counts, totals, ranks and flair match the table', () => {
    const v = viewFor(summary, 'All', {});
    const by = (name: string) => v.players.find((p) => p.key === L(name))!;
    expect(['Blake', 'Kim', 'Remy', 'Ari', 'Kit'].map((n) => by(n).games)).toEqual([43, 43, 43, 32, 20]);
    expect(['Kim', 'Blake', 'Remy', 'Ari', 'Kit'].map((n) => by(n).wins)).toEqual([23, 17, 16, 14, 7]);
    expect(v.winRate.map((r) => [r.name, r.rank])).toEqual([['Kim', 1], ['Ari', 2], ['Blake', 3], ['Remy', 4], ['Kit', 5]]);
    expect(LEGACY_NAMES.map((n) => [n, flairFor(summary, L(n), {}, {})])).toEqual([['Ari', 'none'], ['Blake', 'none'], ['Kim', 'fire'], ['Kit', 'poop'], ['Remy', 'none']]);
    expect(v).toMatchObject({ teamGames: 34, ffaGames: 9 });
    const team = viewFor(summary, '2v2', {});
    expect(['Remy', 'Ari', 'Blake', 'Kim', 'Kit'].map((n) => team.players.find((p) => p.key === L(n))!.wins)).toEqual([14, 11, 16, 21, 6]);
    expect(v.ffaBySize[5]!.map((r) => [r.name, r.wins])).toEqual([['Ari', 3], ['Kim', 2], ['Remy', 2], ['Blake', 1], ['Kit', 1]]);
  });

  it('§10.5: partnerships and matchups from the file', () => {
    const v = viewFor(summary, '2v2', {});
    const p = (a: string, b: string) => v.partnerships.find((x) => x.a.name === a && x.b.name === b)!;
    expect([p('Ari', 'Remy').won, p('Ari', 'Remy').lost]).toEqual([3, 5]);
    expect([p('Blake', 'Kim').won, p('Blake', 'Kim').lost]).toEqual([9, 6]);
    const m = v.matchups.find((x) => x.a.map((q) => q.name).join('+') === 'Ari+Blake')!;
    expect([m.b.map((q) => q.name).join('+'), m.aWins, m.bWins]).toEqual(['Kim+Remy', 2, 5]);
    expect(v.matchups).toHaveLength(5);
  });

  it('R-15.3 §2.2: legacy games never count for kills, eliminations or deaths, and add no 0 rows there', () => {
    const v = viewFor(summary, 'All', {});
    expect(v.kills).toEqual([]);
    expect(v.deaths).toEqual([]);
    const withOnline = addRecord(summary, ffa(['#0001', '#0002', '#0003'], '#0001'), NO_LINKS, {});
    expect(viewFor(withOnline, 'All', {}).kills.map((r) => r.key).sort()).toEqual(['#0001', '#0002', '#0003']);
  });

  it('L2 Q12: unlinked legacy rows have no Player ID and a grey (null) colour', () => {
    const v = viewFor(summary, 'All', {});
    expect(v.players.every((p) => p.playerId === null && p.color === null && p.legacyName !== null)).toBe(true);
  });

  it('§10.1: a malformed line throws, naming the line', () => {
    expect(() => parseLegacy(LEGACY_SCORES.replace('Ari & Remy 3 vs', 'Ari and Remy 3 vs'))).toThrow(/line 6/);
    expect(() => parseLegacy(LEGACY_SCORES.replace('Remy 2.', 'Remy 3.'))).toThrow(/line 11/);
  });
});
