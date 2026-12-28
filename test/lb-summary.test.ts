// Leaderboard plan Task 1.1: totals from online result records (leaderboard spec §2.1, §3, §3.1; R-12.1, R-12.2, R-12.4, R-15.3, C-146, C-186).
import { describe, expect, it } from 'vitest';
import { addRecord, emptySummary, NO_LINKS, viewFor } from '../src/shared/leaderboard';
import { duo, ffa, rec } from './helpers/lbRecords';

const build = (rs: ReturnType<typeof rec>[]) => rs.reduce((s, r) => addRecord(s, r, NO_LINKS, {}), emptySummary());
const row = (v: ReturnType<typeof viewFor>, key: string) => v.players.find((p) => p.key === key)!;

describe('leaderboard summary (Task 1.1)', () => {
  it('R-12.1 C-146: every winning teammate gets a win and every losing teammate a loss', () => {
    const v = viewFor(build([duo(['#0001', '#0002'], ['#0003', '#0004'], true)]), 'All', {});
    expect(['#0001', '#0002'].map((k) => row(v, k).wins)).toEqual([1, 1]);
    expect(['#0003', '#0004'].map((k) => row(v, k).wins)).toEqual([0, 0]);
    expect(v.players.every((p) => p.games === 1)).toBe(true);
  });

  it('R-12.2: home is never read (FFA standings are display only)', () => {
    const a = ffa(['#0001', '#0002', '#0003'], '#0001');
    const b = structuredClone(a);
    b.players[1]!.home = 3;
    b.players[2]!.home = 1;
    expect(build([b])).toEqual(build([a]));
  });

  it('R-15.3 C-186: kills include eliminations; eliminations and deaths are counted', () => {
    const r = ffa(['#0001', '#0002', '#0003'], '#0002');
    r.players[0]!.kills = 5;
    r.players[0]!.eliminations = 2;
    r.players[1]!.deaths = 4;
    const v = viewFor(build([r, r]), 'All', {});
    expect(row(v, '#0001')).toMatchObject({ kills: 10, eliminations: 4, deaths: 0 });
    expect(row(v, '#0002')).toMatchObject({ kills: 0, deaths: 8 });
  });

  it('R-12.4: tiles count team games and FFA games', () => {
    const s = build([duo(['#0001', '#0002'], ['#0003', '#0004'], true), ffa(['#0001', '#0002', '#0003'], '#0001'), ffa(['#0001', '#0002', '#0003'], '#0002')]);
    expect(viewFor(s, 'All', {})).toMatchObject({ teamGames: 1, ffaGames: 2 });
    expect(viewFor(s, '2v2', {})).toMatchObject({ teamGames: 1, ffaGames: 0 });
    expect(viewFor(s, 'FFA', {})).toMatchObject({ teamGames: 0, ffaGames: 2 });
  });

  it('Q12: colour = most used, ties broken by the latest game', () => {
    const game = (color: 'Red' | 'Lime', at: number) => rec('FFA', [{ id: '#0001', color, won: true }, { id: '#0002' }, { id: '#0003' }], at);
    expect(row(viewFor(build([game('Red', 1), game('Lime', 2)]), 'All', {}), '#0001').color).toBe('Lime');
    expect(row(viewFor(build([game('Red', 2), game('Lime', 1)]), 'All', {}), '#0001').color).toBe('Red');
    expect(row(viewFor(build([game('Red', 1), game('Red', 2), game('Lime', 3)]), 'All', {}), '#0001').color).toBe('Red');
  });

  it('Q12 (changed 2026-12-09): the default marble colour wins over the most-used online colour', () => {
    const game = (color: 'Red' | 'Lime', at: number) => rec('FFA', [{ id: '#0001', color, won: true }, { id: '#0002' }, { id: '#0003' }], at);
    const s = build([game('Red', 1), game('Red', 2)]);
    expect(row(viewFor(s, 'All', {}, { '#0001': 'Royal' }), '#0001').color).toBe('Royal');
    // No default chosen: most-used online, as before.
    expect(row(viewFor(s, 'All', {}, {}), '#0001').color).toBe('Red');
    expect(row(viewFor(s, 'All', {}), '#0001').color).toBe('Red');
  });

  it('Q12: a re-linked player shows the default colour of the ID that played last (same as the name, Q13)', () => {
    const s = rec('FFA', [{ id: '#0009', color: 'Red', won: true }, { id: '#0002' }, { id: '#0003' }]);
    const sum = addRecord(emptySummary(), s, { links: {}, aliases: { '#0009': '#0001' } }, {});
    expect(row(viewFor(sum, 'All', {}, { '#0001': 'Lime', '#0009': 'Cyan' }), '#0001').color).toBe('Cyan');
    expect(row(viewFor(sum, 'All', {}, { '#0001': 'Lime' }), '#0001').color).toBe('Lime');
  });

  it('§3.1: each mode keeps its own totals; All is their sum', () => {
    const s = build([duo(['#0001', '#0002'], ['#0003', '#0004'], true), ffa(['#0001', '#0003', '#0005'], '#0003')]);
    expect(row(viewFor(s, '2v2', {}), '#0001')).toMatchObject({ games: 1, wins: 1 });
    expect(row(viewFor(s, 'FFA', {}), '#0001')).toMatchObject({ games: 1, wins: 0 });
    expect(row(viewFor(s, 'All', {}), '#0001')).toMatchObject({ games: 2, wins: 1 });
    expect(viewFor(s, '3v3', {}).players).toEqual([]);
  });

  it('§6: the displayed name is the directory name, else the name in the latest record', () => {
    const a = rec('FFA', [{ id: '#0001', name: 'Old', won: true }, { id: '#0002' }, { id: '#0003' }]);
    const b = rec('FFA', [{ id: '#0001', name: 'New' }, { id: '#0002', won: true }, { id: '#0003' }]);
    expect(row(viewFor(build([b, a]), 'All', {}), '#0001').name).toBe('New');
    expect(row(viewFor(build([a, b]), 'All', { '#0001': 'Dir' }), '#0001').name).toBe('Dir');
  });
});
