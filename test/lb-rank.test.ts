// Leaderboard plan Task 1.2: win-rate ranking, ties, Unranked and flair (leaderboard spec §3, §3.3, Q2, Q3, Q4; DESIGN-SPEC §6.B.0).
import { describe, expect, it } from 'vitest';
import { addRecord, emptySummary, flairFor, NO_LINKS, viewFor } from '../src/shared/leaderboard';
import type { ResultRecord } from '../src/shared/results';
import { duo, rec, times } from './helpers/lbRecords';

const build = (rs: ResultRecord[]) => rs.reduce((s, r) => addRecord(s, r, NO_LINKS, {}), emptySummary());
// Each game gets two one-off filler players (#9xxx): with 1 game each they are always Unranked (Q4) and are filtered out below.
let filler = 9000;
const game = (id: string, won: boolean, extra: { kills?: number } = {}) =>
  rec('FFA', [{ id, won, ...extra }, { id: `#${filler++}`, won: !won }, { id: `#${filler++}` }]);
/** `wins` wins out of `games` FFA games for `id`. */
const record = (id: string, wins: number, games: number) => times(games, (i) => game(id, i < wins));
const keys = (rows: { key: string }[]) => rows.map((r) => r.key).filter((k) => !k.startsWith('#9'));

describe('win-rate ranking (Task 1.2)', () => {
  it('Q3: win-rate ties break by wins, then games, then name A–Z', () => {
    const names = { '#0001': 'Zed', '#0002': 'Amy', '#0003': 'Bob', '#0004': 'Cat', '#0005': 'Dan' };
    const s = build([
      ...record('#0001', 3, 6), // 50%, 3 wins, 6 games, "Zed"
      ...record('#0002', 5, 10), // 50%, 5 wins → first of the 50%s
      ...record('#0003', 3, 6), // 50%, 3 wins, 6 games, "Bob" → before Zed by name
      ...record('#0004', 6, 6), // 100%
      ...record('#0005', 0, 5), // 0%
    ]);
    const v = viewFor(s, 'All', names);
    expect(keys(v.winRate)).toEqual(['#0004', '#0002', '#0003', '#0001', '#0005']);
    expect(v.winRate.filter((r) => !r.key.startsWith('#9')).map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('Q3: with equal rate and wins, more games comes first', () => {
    const s = build([...record('#0001', 0, 5), ...record('#0002', 0, 7), ...record('#0003', 1, 5)]);
    expect(keys(viewFor(s, 'All', {}).winRate)).toEqual(['#0003', '#0002', '#0001']);
  });

  it('Q4: under 5 games is Unranked, ordered like Win rate, and gets no flair', () => {
    const s = build([...record('#0001', 4, 4), ...record('#0002', 1, 5), ...record('#0003', 2, 5), ...record('#0004', 1, 2)]);
    const v = viewFor(s, 'All', {});
    expect(keys(v.winRate)).toEqual(['#0003', '#0002']);
    expect(keys(v.unranked)).toEqual(['#0001', '#0004']);
    expect(flairFor(s, '#0001', {}, {})).toBe('none');
    expect(flairFor(s, '#0003', {}, {})).toBe('fire');
    expect(flairFor(s, '#0002', {}, {})).toBe('poop');
  });

  it('Q2 Q3 §6.B.0: 🔥 = 1st and 💩 = last ranked in All, exactly one each even when tied', () => {
    const names = { '#0001': 'Amy', '#0002': 'Bob', '#0003': 'Cat', '#0004': 'Dan', '#0005': 'Eve' };
    const s = build([...record('#0001', 3, 5), ...record('#0002', 3, 5), ...record('#0003', 2, 5), ...record('#0004', 1, 5), ...record('#0005', 1, 5)]);
    const flair = Object.keys(names).map((id) => flairFor(s, id, {}, names));
    expect(flair).toEqual(['fire', 'none', 'none', 'none', 'poop']);
  });

  it('Q4: no ranked players means no flair, and a brand-new player gets none', () => {
    expect(flairFor(build(record('#0001', 1, 4)), '#0001', {}, {})).toBe('none');
    expect(flairFor(emptySummary(), '#0001', {}, {})).toBe('none');
    expect(flairFor(build(record('#0001', 2, 5)), '#0042', {}, {})).toBe('none');
  });

  it('Q4: a single ranked player is 1st and gets 🔥, not 💩', () => {
    expect(flairFor(build(record('#0001', 2, 5)), '#0001', {}, {})).toBe('fire');
  });

  it('Q2 Q4: a mode chip ranks with its own 5-game minimum; flair always uses All', () => {
    const team = (aWon: boolean) => duo(['#0001', '#0002'], ['#0003', '#0004'], aWon);
    // 2v2: #0003/#0004 5/5; #0001/#0002 0/5. FFA: #0001 4/4 (Unranked there). All: #0001 4/9.
    const s = build([...times(5, () => team(false)), ...record('#0001', 4, 4)]);
    expect(keys(viewFor(s, '2v2', {}).winRate)).toEqual(['#0003', '#0004', '#0001', '#0002']);
    expect(keys(viewFor(s, 'FFA', {}).winRate)).toEqual([]);
    expect(keys(viewFor(s, 'FFA', {}).unranked)).toEqual(['#0001']);
    expect(flairFor(s, '#0003', {}, {})).toBe('fire');
    expect(flairFor(s, '#0002', {}, {})).toBe('poop');
  });

  it('§3: Most wins orders by wins, then games, then name; ties share a rank', () => {
    const s = build([...record('#0001', 2, 4), ...record('#0002', 2, 3), ...record('#0003', 3, 9)]);
    const v = viewFor(s, 'All', {});
    expect(keys(v.wins)).toEqual(['#0003', '#0001', '#0002']);
    expect(v.wins.filter((r) => !r.key.startsWith('#9')).map((r) => r.rank)).toEqual([1, 2, 2]);
  });

  it('§3: Most kills orders by kills, then fewer games, then name; legacy-free rows only', () => {
    const s = build([game('#0001', false, { kills: 4 }), game('#0001', false), game('#0002', false, { kills: 4 }), game('#0003', false, { kills: 6 })]);
    const v = viewFor(s, 'All', {});
    expect(keys(v.kills)).toEqual(['#0003', '#0002', '#0001']);
    expect(keys(v.deaths).sort()).toEqual(['#0001', '#0002', '#0003']);
  });
});
