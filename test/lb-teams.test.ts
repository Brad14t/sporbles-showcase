// Leaderboard plan Task 1.3: partnerships, matchups and FFA by table size (leaderboard spec §3, Q6, Q7).
import { describe, expect, it } from 'vitest';
import { addRecord, emptySummary, NO_LINKS, viewFor } from '../src/shared/leaderboard';
import type { ResultRecord } from '../src/shared/results';
import { duo, ffa, rec } from './helpers/lbRecords';

const build = (rs: ResultRecord[]) => rs.reduce((s, r) => addRecord(s, r, NO_LINKS, {}), emptySummary());
const pair = (p: { a: { key: string }; b: { key: string } }) => `${p.a.key}+${p.b.key}`;

describe('partnerships, matchups, FFA by size (Task 1.3)', () => {
  it('Q6: a 2v2 pair is a partnership with won–lost', () => {
    const s = build([duo(['#0001', '#0002'], ['#0003', '#0004'], true), duo(['#0001', '#0002'], ['#0003', '#0004'], false), duo(['#0002', '#0001'], ['#0004', '#0003'], true)]);
    const ps = viewFor(s, 'All', {}).partnerships;
    expect(ps.map((p) => [pair(p), p.won, p.lost])).toEqual([
      ['#0001+#0002', 2, 1],
      ['#0003+#0004', 1, 2],
    ]);
  });

  it('Q6: every pair of teammates is a partnership (3 pairs per 3v3 team)', () => {
    const t = (id: string, team: number) => ({ id, team, won: team === 0 });
    const s = build([rec('3v3', [t('#0001', 0), t('#0004', 1), t('#0002', 0), t('#0005', 1), t('#0003', 0), t('#0006', 1)])]);
    const ps = viewFor(s, '3v3', {}).partnerships;
    expect(ps.map(pair).sort()).toEqual(['#0001+#0002', '#0001+#0003', '#0002+#0003', '#0004+#0005', '#0004+#0006', '#0005+#0006']);
    expect(ps.filter((p) => p.a.key === '#0001').every((p) => p.won === 1 && p.lost === 0)).toBe(true);
  });

  it('Q6: matchup = the same members on each side; the winner gets +1', () => {
    const s = build([duo(['#0001', '#0002'], ['#0003', '#0004'], true), duo(['#0004', '#0003'], ['#0002', '#0001'], true), duo(['#0004', '#0003'], ['#0002', '#0001'], true), duo(['#0001', '#0003'], ['#0002', '#0004'], true)]);
    const ms = viewFor(s, 'All', {}).matchups.map((m) => [m.a.map((p) => p.key).join('+'), m.aWins, m.b.map((p) => p.key).join('+'), m.bWins]);
    expect(ms).toEqual([
      ['#0001+#0002', 1, '#0003+#0004', 2],
      ['#0001+#0003', 1, '#0002+#0004', 0],
    ]);
  });

  it('Q6: in 2v2v2 the winner beats both other teams; the losers get nothing against each other', () => {
    const t = (id: string, team: number) => ({ id, team, won: team === 2 });
    const s = build([rec('2v2v2', [t('#0001', 0), t('#0003', 1), t('#0005', 2), t('#0002', 0), t('#0004', 1), t('#0006', 2)])]);
    const ms = viewFor(s, '2v2v2', {}).matchups.map((m) => [m.a.map((p) => p.key).join('+'), m.aWins, m.b.map((p) => p.key).join('+'), m.bWins]);
    expect(ms).toEqual([
      ['#0001+#0002', 0, '#0005+#0006', 1],
      ['#0003+#0004', 0, '#0005+#0006', 1],
    ]);
  });

  it('Q5 Q6: FFA games make no partnerships or matchups', () => {
    const v = viewFor(build([ffa(['#0001', '#0002', '#0003'], '#0001')]), 'All', {});
    expect([v.partnerships, v.matchups]).toEqual([[], []]);
  });

  it('Q7: FFA by size lists everyone who played that size, 0 wins included, by wins', () => {
    const s = build([ffa(['#0001', '#0002', '#0003'], '#0002'), ffa(['#0001', '#0002', '#0003'], '#0002'), ffa(['#0001', '#0002', '#0003', '#0004', '#0005'], '#0005')]);
    const v = viewFor(s, 'All', {});
    expect(v.ffaBySize[3]!.map((r) => [r.key, r.wins])).toEqual([['#0002', 2], ['#0001', 0], ['#0003', 0]]);
    expect(v.ffaBySize[5]!.map((r) => r.key)).toEqual(['#0005', '#0001', '#0002', '#0003', '#0004']);
    expect(v.ffaBySize[4]).toBeUndefined();
  });

  it('§3.1: a mode chip keeps only that mode’s partnerships and matchups', () => {
    const s = build([duo(['#0001', '#0002'], ['#0003', '#0004'], true)]);
    expect(viewFor(s, '3v3', {}).partnerships).toEqual([]);
    expect(viewFor(s, '2v2', {}).matchups).toHaveLength(1);
  });
});
