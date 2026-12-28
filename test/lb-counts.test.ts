// Leaderboard v1.1: games that don't count (docs/specs/leaderboard-v1.1-counts.md §2, §7.2, Q7; RULES R-12.5).
// Hand-made records only: no games are played.
import { describe, expect, it } from 'vitest';
import { addRecord, emptySummary, flairFor, gameCounts, NO_LINKS, rebuildSummary, viewFor, type CountOverrides } from '../src/shared/leaderboard';
import type { ResultRecord } from '../src/shared/results';
import { duo, rec, times } from './helpers/lbRecords';

const off = (r: ResultRecord): ResultRecord => ({ ...r, counts: false });
const build = (results: ResultRecord[], overrides: CountOverrides = {}) => rebuildSummary({ results, legacy: [], ...NO_LINKS, overrides });
const names = { '#0001': 'Amy', '#0002': 'Bob', '#0003': 'Cat', '#0004': 'Dan', '#0005': 'Eve', '#0009': 'Zed' };

// A: enough games for ranks, flair, kills/deaths, partnerships, matchups and FFA sizes.
const counted = (): ResultRecord[] => [
  ...times(5, (i) => rec('FFA', [{ id: '#0001', won: i < 3, kills: 2, deaths: 1 }, { id: '#0002', won: i >= 3, kills: 1, deaths: 2 }, { id: '#0003' }])),
  ...times(5, (i) => duo(['#0001', '#0002'], ['#0003', '#0004'], i % 2 === 0, { '#0003': { kills: 3, deaths: 1 } })),
];
// B: games that would change every number, including a player who only plays them.
const notCounted = (): ResultRecord[] => [
  ...times(6, () => off(rec('FFA', [{ id: '#0002', won: true, kills: 9, deaths: 0 }, { id: '#0003', deaths: 9 }, { id: '#0005', color: 'Royal' }, { id: '#0009' }]))),
  ...times(6, () => off(duo(['#0003', '#0004'], ['#0001', '#0009'], true, { '#0004': { kills: 7 } }))),
];

describe('v1.1 counting rule (R-12.5, spec §2)', () => {
  it('v1.1 R-12.5: a game that doesn\'t count is in no number', () => {
    const a = counted();
    const withB = build([...a, ...notCounted()]);
    const alone = build(a);
    expect(withB).toEqual(alone);
    for (const view of ['All', 'FFA', '2v2'] as const) expect(viewFor(withB, view, names)).toEqual(viewFor(alone, view, names));
    for (const id of ['#0001', '#0002', '#0003', '#0004']) expect(flairFor(withB, id, {}, names)).toBe(flairFor(alone, id, {}, names));
    const v = viewFor(withB, 'All', names);
    expect([v.teamGames, v.ffaGames]).toEqual([5, 5]);
  });

  it('v1.1 Q7: a game that doesn\'t count is not used for the colour fallback', () => {
    const red = rec('FFA', [{ id: '#0001', color: 'Red', won: true }, { id: '#0002' }, { id: '#0003' }]);
    const blues = times(3, () => off(rec('FFA', [{ id: '#0001', color: 'Royal', won: true }, { id: '#0002' }, { id: '#0003' }])));
    const row = viewFor(build([red, ...blues]), 'All', names).players.find((p) => p.key === '#0001')!;
    expect(row.color).toBe('Red');
  });

  it('v1.1 §2: a player whose only games don\'t count has no row, no flair and is not Unranked', () => {
    const s = build([...counted(), ...notCounted()]);
    const v = viewFor(s, 'All', names);
    for (const rows of [v.players, v.unranked, v.winRate, v.wins, v.kills, v.deaths]) expect(rows.map((r) => r.key)).not.toContain('#0009');
    expect(s.players['#0009']).toBeUndefined();
    expect(s.players['#0005']).toBeUndefined();
    expect(flairFor(s, '#0009', {}, names)).toBe('none');
  });

  it('v1.1 §2: the admin override beats the record (false over true, true over false)', () => {
    const on = rec('FFA', [{ id: '#0001', won: true }, { id: '#0002' }, { id: '#0003' }]);
    const offRec = off(rec('FFA', [{ id: '#0001', won: true }, { id: '#0002' }, { id: '#0003' }]));
    expect(gameCounts(on, { [on.gameId]: false })).toBe(false);
    expect(gameCounts(offRec, { [offRec.gameId]: true })).toBe(true);
    expect(build([on, offRec], { [on.gameId]: false, [offRec.gameId]: true })).toEqual(build([offRec].map((r) => ({ ...r, counts: true }))));
    expect(addRecord(emptySummary(), on, NO_LINKS, { [on.gameId]: false })).toEqual(emptySummary());
  });

  it('v1.1 §2: a record saved before v1.1 (no counts) counts', () => {
    const old = rec('FFA', [{ id: '#0001', won: true }, { id: '#0002' }, { id: '#0003' }]);
    expect('counts' in old).toBe(false);
    expect(gameCounts(old, {})).toBe(true);
    expect(build([old]).games.FFA).toBe(1);
  });

  it('v1.1 §7.2: one at a time equals rebuildSummary(), with games that don\'t count and overrides', () => {
    const results = [...counted(), ...notCounted()];
    const overrides: CountOverrides = { [results[0]!.gameId]: false, [results[12]!.gameId]: true };
    const stepwise = results.reduce((s, r) => addRecord(s, r, NO_LINKS, overrides), emptySummary());
    expect(stepwise).toEqual(build(results, overrides));
    expect(build([...results].reverse(), overrides)).toEqual(stepwise);
    expect(stepwise).not.toEqual(build(results)); // the overrides made a difference
  });
});
