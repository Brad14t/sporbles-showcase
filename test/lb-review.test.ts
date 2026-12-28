// Leaderboard plan 🔍 R1 findings (leaderboard spec §3, §3.3, §10.1, §10.6; Q2, Q3, Q13).
import { describe, expect, it } from 'vitest';
import { addAlias, addRecord, emptySummary, flairFor, NO_LINKS, rebuildSummary, viewFor, type Links } from '../src/shared/leaderboard';
import { LEGACY_SCORES, parseLegacy } from '../src/shared/legacyScores';
import type { ResultRecord } from '../src/shared/results';
import { duo, rec, times } from './helpers/lbRecords';

const build = (rs: ResultRecord[]) => rs.reduce((s, r) => addRecord(s, r, NO_LINKS, {}), emptySummary());
let filler = 8000;
const game = (id: string, o: { won?: boolean; kills?: number; deaths?: number } = {}) =>
  rec('FFA', [{ id, won: o.won ?? false, kills: o.kills ?? 0, deaths: o.deaths ?? 0 }, { id: `#${filler++}`, won: !(o.won ?? false) }, { id: `#${filler++}` }]);
const keys = (rows: { key: string }[]) => rows.map((r) => r.key).filter((k) => !k.startsWith('#8'));

describe('R1 review fixes', () => {
  it('Q13 §10.6: re-linking to (or from) a legacy row is refused', () => {
    expect(addAlias(NO_LINKS, '#0009', 'legacy:Ari').ok).toBe(false);
    expect(addAlias(NO_LINKS, 'legacy:Ari', '#0001').ok).toBe(false);
  });

  it('Q13: one game counts once per row when two re-linked IDs of the same person sat in it', () => {
    const l: Links = { links: {}, aliases: { '#0009': '#0001' } };
    const same = duo(['#0001', '#0009'], ['#0003', '#0004'], true);
    const apart = duo(['#0001', '#0003'], ['#0009', '#0004'], true);
    const v = viewFor(rebuildSummary({ overrides: {}, results: [same, apart], legacy: [], ...l }), 'All', {});
    expect(v.players.find((p) => p.key === '#0001')).toMatchObject({ games: 2, wins: 2 });
    expect(v.matchups.every((m) => !m.a.some((p) => m.b.some((q) => q.key === p.key)))).toBe(true);
  });

  it('Q2 Q3: flair follows the board order, which uses directory names', () => {
    const s = build([...times(5, (i) => game('#0001', { won: i < 2 })), ...times(5, (i) => game('#0002', { won: i < 2 }))]);
    const names = { '#0001': 'Zed', '#0002': 'Amy' };
    expect(viewFor(s, 'All', names).winRate[0]!.key).toBe('#0002');
    expect(flairFor(s, '#0002', {}, names)).toBe('fire');
    expect(flairFor(s, '#0001', {}, names)).toBe('poop'); // two ranked: Zed is last by name
  });

  it('§3: Most kills and Most deaths: count, then fewer online games, then name A–Z', () => {
    const names = { '#0001': 'Cat', '#0002': 'Bob', '#0003': 'Amy' };
    const s = build([game('#0001', { kills: 3, deaths: 2 }), game('#0002', { kills: 3, deaths: 2 }), game('#0003', { kills: 3, deaths: 5 }), game('#0003')]);
    const v = viewFor(s, 'All', names);
    expect(keys(v.kills)).toEqual(['#0002', '#0001', '#0003']);
    expect(keys(v.deaths)).toEqual(['#0003', '#0002', '#0001']);
  });

  it('Q13: undoing a re-link gives the new ID its own row back', () => {
    const r = [game('#0001', { won: true }), game('#0009', { won: true })];
    const rows = (aliases: Record<string, string>) => keys(viewFor(rebuildSummary({ overrides: {}, results: r, legacy: [], links: {}, aliases }), 'All', {}).players);
    expect(rows({ '#0009': '#0001' })).toEqual(['#0001']);
    expect(rows({})).toEqual(['#0001', '#0009']);
  });

  it('§10.1: a name twice in one line throws', () => {
    expect(() => parseLegacy(LEGACY_SCORES.replace('Ari & Remy 3 vs', 'Remy & Remy 3 vs'))).toThrow(/line 6: a name appears twice/);
    expect(() => parseLegacy(LEGACY_SCORES.replace('Kim 2, Blake 1', 'Kim 2, Kim 1'))).toThrow(/line 11: a name appears twice/);
  });
});
