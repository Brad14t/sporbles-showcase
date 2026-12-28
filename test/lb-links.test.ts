// Leaderboard plan Task 1.5: legacy links, re-linked Player IDs and rebuild (leaderboard spec §6, §7.2, §10.3, §10.6; Q11, Q13, L2–L4).
import { describe, expect, it } from 'vitest';
import { addAlias, addLegacy, addLink, addRecord, emptySummary, flairFor, rebuildSummary, removeAlias, removeLink, resolveId, viewFor, type Links } from '../src/shared/leaderboard';
import { LEGACY_SCORES, parseLegacy } from '../src/shared/legacyScores';
import type { ResultRecord } from '../src/shared/results';
import { duo, ffa, rec } from './helpers/lbRecords';

const legacy = parseLegacy(LEGACY_SCORES);
const ok = <T>(r: { ok: true; value: T } | { ok: false; reason: string }): T => {
  if (!r.ok) throw new Error(r.reason);
  return r.value;
};
const none: Links = { links: {}, aliases: {} };
const online: ResultRecord[] = [
  rec('FFA', [{ id: '#0001', name: 'Ari', won: true, kills: 2 }, { id: '#0002', name: 'Remy' }, { id: '#0003', name: 'Blake' }]),
  duo(['#0001', '#0002'], ['#0003', '#0004'], false),
];
const rows = (l: Links, names: Record<string, string> = {}) => viewFor(rebuildSummary({ overrides: {}, results: online, legacy, ...l }), 'All', names).players;

describe('links and re-links (Task 1.5)', () => {
  it('L2: an unlinked legacy name is its own row', () => {
    const r = rows(none).find((p) => p.key === 'legacy:Ari')!;
    expect(r).toMatchObject({ name: 'Ari', playerId: null, legacyName: 'Ari', color: null, games: 32 });
  });

  it('§10.3 L4: linking moves the name’s games to that Player ID, and the row shows the app name', () => {
    const l = ok(addLink(none, 'Ari', '#0001', ['Ari']));
    const all = rows(l, { '#0001': 'Lani' });
    expect(all.find((p) => p.key === 'legacy:Ari')).toBeUndefined();
    expect(all.find((p) => p.key === '#0001')).toMatchObject({ name: 'Lani', legacyName: 'Ari', games: 34, wins: 15, kills: 2, color: 'Red' });
  });

  it('L3: unlinking moves them back', () => {
    const l = ok(removeLink(ok(addLink(none, 'Ari', '#0001', ['Ari'])), 'Ari'));
    expect(rows(l)).toEqual(rows(none));
  });

  it('L3: one name ↔ one Player ID; only known legacy names', () => {
    const l = ok(addLink(none, 'Ari', '#0001', ['Ari', 'Remy']));
    expect(addLink(l, 'Remy', '#0001', ['Ari', 'Remy']).ok).toBe(false);
    expect(ok(addLink(l, 'Ari', '#0002', ['Ari', 'Remy'])).links).toEqual({ Ari: '#0002' });
    expect(addLink(none, 'Zoe', '#0001', ['Ari']).ok).toBe(false);
  });

  it('Q13: an aliased ID counts under the existing row; name and colour come from the latest game', () => {
    const newPhone = rec('FFA', [{ id: '#0009', name: 'Ari2', color: 'Lime', won: true }, { id: '#0002' }, { id: '#0003' }]);
    const l = ok(addAlias(none, '#0009', '#0001'));
    const s = rebuildSummary({ overrides: {}, results: [...online, newPhone], legacy: [], ...l });
    const v = viewFor(s, 'All', { '#0001': 'Ari', '#0009': 'Ari2' });
    expect(v.players.find((p) => p.key === '#0009')).toBeUndefined();
    expect(v.players.find((p) => p.key === '#0001')).toMatchObject({ games: 3, wins: 2, name: 'Ari2' });
  });

  it('Q13: undo moves them back', () => {
    const l = ok(removeAlias(ok(addAlias(none, '#0009', '#0001')), '#0009'));
    expect(l).toEqual(none);
  });

  it('Q13: an alias of an alias points at the root; self, double and root aliases are refused', () => {
    const l = ok(addAlias(none, '#0009', '#0001'));
    expect(ok(addAlias(l, '#0010', '#0009')).aliases).toEqual({ '#0009': '#0001', '#0010': '#0001' });
    expect(resolveId('#0010', ok(addAlias(l, '#0010', '#0009')).aliases)).toBe('#0001');
    expect(addAlias(none, '#0001', '#0001').ok).toBe(false);
    expect(addAlias(l, '#0009', '#0002').ok).toBe(false); // already aliased: undo first
    expect(addAlias(l, '#0001', '#0002').ok).toBe(false); // #0001 is a row other IDs point at
    expect(addAlias(l, '#0002', '#0009').ok && ok(addAlias(l, '#0002', '#0009')).aliases['#0002']).toBe('#0001');
  });

  it('Q13 §10.6: a linked legacy name follows the root; an ID with a legacy link cannot become an alias', () => {
    const l = ok(addLink(ok(addAlias(none, '#0009', '#0001')), 'Ari', '#0009', ['Ari']));
    expect(l.links).toEqual({ Ari: '#0001' });
    expect(addAlias(ok(addLink(none, 'Ari', '#0005', ['Ari'])), '#0005', '#0001').ok).toBe(false);
  });

  it('Q13: the phone with the new ID gets the row’s flair', () => {
    const s = rebuildSummary({ overrides: {}, results: [], legacy, links: { Kim: '#0002' }, aliases: { '#0009': '#0002' } });
    expect(flairFor(s, '#0009', { '#0009': '#0002' }, {})).toBe('fire');
    expect(flairFor(s, '#0002', { '#0009': '#0002' }, {})).toBe('fire');
  });

  it('Q11: same names get #NNNN only while they clash', () => {
    const r = [ffa(['#0001', '#0002', '#0003'], '#0001')];
    const v = (names: Record<string, string>) => viewFor(rebuildSummary({ overrides: {}, results: r, legacy: [], ...none }), 'All', names).players.map((p) => p.name).sort();
    expect(v({ '#0001': 'Mom', '#0002': 'Mom', '#0003': 'Dad' })).toEqual(['Dad', 'Mom #0001', 'Mom #0002']);
    expect(v({ '#0001': 'Mom', '#0002': 'Mum', '#0003': 'Dad' })).toEqual(['Dad', 'Mom', 'Mum']);
  });

  it('§7.2: adding records one at a time equals rebuildSummary(), in any order', () => {
    const l = ok(addAlias(ok(addLink(none, 'Remy', '#0002', ['Remy'])), '#0009', '#0001'));
    const extra = rec('2v2', [{ id: '#0009', team: 0, won: true }, { id: '#0003', team: 1 }, { id: '#0002', team: 0, won: true }, { id: '#0004', team: 1 }]);
    const results = [...online, extra];
    const stepwise = results.reduce((s, r) => addRecord(s, r, l, {}), legacy.reduce((s, r) => addLegacy(s, r, l), emptySummary()));
    expect(stepwise).toEqual(rebuildSummary({ overrides: {}, results, legacy, ...l }));
    expect(rebuildSummary({ overrides: {}, results: [...results].reverse(), legacy: [...legacy].reverse(), ...l })).toEqual(stepwise);
  });
});

describe('Q12 (changed 2026-12-09), L2: default colour on legacy rows', () => {
  it('Q12: a linked legacy-only player shows their default colour; unlinked legacy names stay grey', () => {
    const sum = rebuildSummary({ overrides: {}, results: [], legacy, ...ok(addLink(none, 'Blake', '#6861', ['Blake'])) });
    const all = viewFor(sum, 'All', { '#6861': 'Blake' }, { '#6861': 'Magenta' }).players;
    expect(all.find((p) => p.key === '#6861')!.color).toBe('Magenta');
    expect(all.find((p) => p.key === 'legacy:Ari')!.color).toBeNull();
    // No default sent: grey, as before.
    expect(viewFor(sum, 'All', { '#6861': 'Blake' }, {}).players.find((p) => p.key === '#6861')!.color).toBeNull();
  });
});
