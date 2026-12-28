// v1.1 §4.2 (Leaderboard v1.1): the admin's "Recent games" group in the Link family names sheet (R-12.5, DESIGN-SPEC §6.D).
// Hand-made AdminGame rows only; no game is played.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import type { ThemeId } from '../src/app/theme/themes';
import { LB_API_VERSION } from '../src/shared/leaderboard';
import type { AdminGame, LeaderboardBody } from '../src/shared/protocol';
import { countOp, loadPage, nextBefore, saveCount, recentNames, recentRows, recentStep, RECENT_START, type RecentState } from '../src/ui/logic/lbAdmin';
import { AdminSheet } from '../src/ui/screens/21-leaderboard/AdminSheet';

const PLAYERS = [
  { playerId: '#0001', name: 'Ann' },
  { playerId: '#0002', name: 'Bo' },
  { playerId: '#0003', name: 'Cy' },
  { playerId: '#0004', name: 'Di' },
  { playerId: '#0005', name: 'Ann' }, // clashes with #0001
];
const at = (m: number, d: number, h: number, min: number) => new Date(2026, m - 1, d, h, min).getTime();
const NOW = at(12, 9, 18, 0);
const body = (): LeaderboardBody => ({ v: LB_API_VERSION, summary: { v: 1, players: {}, games: {}, pairs: {}, matchups: {} } as LeaderboardBody['summary'], aliases: {}, names: {}, colors: {}, imported: true });

const team = (gameId: string, endedAt: number, over: Partial<AdminGame> = {}): AdminGame => ({
  gameId, endedAt, mode: '2v2', playerCount: 4,
  players: [
    { playerId: '#0001', team: 0, won: false },
    { playerId: '#0002', team: 0, won: false },
    { playerId: '#0003', team: 1, won: true },
    { playerId: '#0004', team: 1, won: true },
  ],
  counts: true, why: null, ...over,
});
const ffa = (gameId: string, endedAt: number, over: Partial<AdminGame> = {}): AdminGame => ({
  gameId, endedAt, mode: 'FFA', playerCount: 5,
  players: [
    { playerId: '#0001', team: null, won: false },
    { playerId: '#0002', team: null, won: true },
    { playerId: '#0003', team: null, won: false },
  ],
  counts: true, why: null, ...over,
});

const names = (ids = PLAYERS) => recentNames(body(), ids);
const wrap = (theme: ThemeId, el: React.ReactElement) => renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: el })).replace(/&#x27;/g, "'");
const sheet = (recent: { games: AdminGame[]; more: boolean } | null, theme: ThemeId = 'clean', error = false) =>
  wrap(theme, createElement(AdminSheet, { body: body(), players: PLAYERS, recent: recent ?? undefined, initial: error ? { step: { k: 'main' }, error: 'games', busy: false, pending: null } : undefined, onCall: async () => null, onGames: async () => null, onClose: () => {}, now: NOW }));

describe('v1.1 §4.2: rows', () => {
  it('v1.1 §4.2: rows newest first with date, mode, winners first and 🏆', () => {
    const old = ffa('g2', at(12, 7, 20, 5));
    const recent = team('g1', at(12, 8, 15, 42));
    const rows = recentRows([recent, old], names(), NOW);
    expect(rows.map((r) => r.gameId)).toEqual(['g1', 'g2']); // the server's order is kept
    expect(rows[0]).toMatchObject({ when: 'Dec 8, 3:42 PM', mode: '2v2', who: '🏆 Cy & Di vs Ann #0001 & Bo' });
    expect(rows[1]).toMatchObject({ when: 'Dec 7, 8:05 PM', mode: 'Free-for-all · 5', who: '🏆 Bo, Ann #0001, Cy' });
    const html = sheet({ games: [recent, old], more: false });
    expect(html).toContain('Recent games');
    expect(html.indexOf('Dec 8, 3:42 PM')).toBeLessThan(html.indexOf('Dec 7, 8:05 PM'));
    expect(html).toContain('🏆 Cy &amp; Di vs');
  });

  it('v1.1 §4.2: today shows the time only', () => {
    const [r] = recentRows([team('g1', at(12, 9, 15, 42))], names(), NOW);
    expect(r!.when).toBe('3:42 PM');
  });

  it('v1.1 §4.2: #NNNN only while names clash', () => {
    const n = names();
    expect(n.get('#0001')).toBe('Ann #0001');
    expect(n.get('#0005')).toBe('Ann #0005');
    expect(n.get('#0002')).toBe('Bo');
    expect(names([{ playerId: '#0001', name: 'Ann' }]).get('#0001')).toBe('Ann');
    expect(recentRows([team('g1', 1)], new Map(), NOW)[0]!.who).toContain('#0003'); // no name known: the ID
  });
});

describe('v1.1 Q4: tags', () => {
  it('v1.1 Q4: tag Off in lobby vs Removed; counting rows have none and a Remove button', () => {
    const rows = recentRows([team('g1', 3, { counts: false, why: 'lobby' }), team('g2', 2, { counts: false, why: 'admin' }), team('g3', 1)], names(), NOW);
    expect(rows.map((r) => [r.tag, r.action, r.dim])).toEqual([['Off in lobby', 'Restore', true], ['Removed', 'Restore', true], [null, 'Remove', false]]);
    const html = sheet({ games: [team('g1', 3, { counts: false, why: 'lobby' }), team('g3', 1)], more: false });
    expect(html).toContain('Off in lobby');
    expect(html).toContain('>Restore<');
    expect(html).toContain('>Remove<');
  });
});

describe('v1.1 §4.2: changes happen in place', () => {
  const s0: RecentState = { ...RECENT_START, games: [team('g1', 3), team('g2', 2)], more: false, loaded: true };

  it('v1.1 §4.2: Remove swaps to Restore in place and refreshes the board (the same row, same place)', () => {
    expect(countOp(s0.games[0]!)).toEqual({ op: 'count', gameId: 'g1', counts: false });
    const s1 = recentStep(s0, { t: 'counted', gameId: 'g1', counts: false });
    expect(s1.games.map((g) => g.gameId)).toEqual(['g1', 'g2']);
    expect(s1.games[0]).toMatchObject({ counts: false, why: 'admin' });
    expect(countOp(s1.games[0]!)).toEqual({ op: 'count', gameId: 'g1', counts: true });
    const s2 = recentStep(s1, { t: 'counted', gameId: 'g1', counts: true });
    expect(s2.games[0]).toMatchObject({ counts: true, why: null });
    expect(s2.games[1]).toEqual(s0.games[1]);
  });

  it('v1.1 §4.2: a failed save shows the error and keeps the row', () => {
    // The sheet's own error state (the same red line as the other groups); the list is untouched.
    expect(sheet({ games: s0.games, more: false }, 'clean', true)).toContain("Couldn't save. Try again.");
    expect(sheet({ games: s0.games, more: false })).not.toContain("Couldn't save");
    expect(recentStep(s0, { t: 'failed' }).games).toEqual(s0.games);
  });

  it('v1.1 Q3: Show more appends the next page and hides when more is false', () => {
    const page1 = [team('g1', 3), team('g2', 2)];
    const s1 = recentStep(RECENT_START, { t: 'page', games: page1, more: true, append: false });
    expect(s1).toMatchObject({ more: true, loaded: true });
    expect(nextBefore(s1.games)).toEqual({ endedAt: 2, gameId: 'g2' });
    const s2 = recentStep(s1, { t: 'page', games: [team('g3', 1)], more: false, append: true });
    expect(s2.games.map((g) => g.gameId)).toEqual(['g1', 'g2', 'g3']);
    expect(s2.more).toBe(false);
    expect(nextBefore([])).toBeNull();
    expect(sheet({ games: page1, more: true })).toContain('Show more');
    expect(sheet({ games: page1, more: false })).not.toContain('Show more');
  });

  it('v1.1 Q3: a repeated game id in a later page is not shown twice', () => {
    const s1 = recentStep(RECENT_START, { t: 'page', games: [team('g1', 3), team('g2', 2)], more: true, append: false });
    const s2 = recentStep(s1, { t: 'page', games: [team('g2', 2), team('g3', 1)], more: false, append: true });
    expect(s2.games.map((g) => g.gameId)).toEqual(['g1', 'g2', 'g3']);
  });
});

describe('v1.1 §4.2: empty and themes', () => {
  it('v1.1 §4.2: empty list text', () => {
    expect(sheet({ games: [], more: false })).toContain('No online games yet.');
    expect(sheet({ games: [team('g1', 1)], more: false })).not.toContain('No online games yet.');
  });

  it('v1.1 §4.2: Retro capitals', () => {
    const off = team('g1', 3, { counts: false, why: 'lobby' });
    const html = sheet({ games: [off, team('g2', 2, { counts: false, why: 'admin' }), team('g3', 1)], more: true }, 'retro');
    for (const t of ['RECENT GAMES', 'REMOVE<', 'RESTORE<', 'OFF IN LOBBY', 'REMOVED', 'SHOW MORE']) expect(html, t).toContain(t);
    expect(sheet({ games: [], more: false }, 'retro')).toContain('NO ONLINE GAMES YET<');
    expect(sheet({ games: [], more: false }, 'retro')).not.toContain('NO ONLINE GAMES YET.');
    // Christmas keeps the plain admin words.
    const xmas = sheet({ games: [off], more: true }, 'christmas');
    for (const t of ['Recent games', 'Restore', 'Off in lobby', 'Show more']) expect(xmas, t).toContain(t);
  });

  it('v1.1 §4.2: the button slot has a fixed width and ≥ 44 pt height', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/ui/screens/21-leaderboard/admin-sheet.css', 'utf8');
    expect(css).toMatch(/\.lba-slot\s*\{[^}]*\bwidth:\s*\d+px/);
    expect(css).toMatch(/\.lba-slot \.lba-btn\s*\{[^}]*min-height:\s*44px/);
    expect(sheet({ games: [team('g1', 1)], more: false })).toContain('class="lba-slot"');
  });
});

describe('v1.1 §4.2: the sheet\'s calls (wiring)', () => {
  const g = team('g1', 3);
  it('v1.1 §4.2: a failed Remove changes nothing; a good one becomes Restore', async () => {
    const calls: unknown[] = [];
    const bad = await saveCount(countOp(g), async (op) => (calls.push(op), { ok: false, error: 'refused', reason: null }));
    expect(bad).toEqual({ ok: false, event: null });
    const offline = await saveCount(countOp(g), async () => null);
    expect(offline).toEqual({ ok: false, event: null });
    const good = await saveCount(countOp(g), async (op) => (calls.push(op), { ok: true }));
    expect(good).toEqual({ ok: true, event: { t: 'counted', gameId: 'g1', counts: false } });
    expect(calls).toEqual([{ op: 'count', gameId: 'g1', counts: false }, { op: 'count', gameId: 'g1', counts: false }]);
  });

  it('v1.1 Q3: the first page asks with null, Show more with the last row\'s key', async () => {
    const asked: unknown[] = [];
    const onGames = async (b: unknown) => (asked.push(b), { games: [team('g2', 2)], more: false });
    expect(await loadPage(onGames, [], false)).toEqual({ ok: true, event: { t: 'page', games: [team('g2', 2)], more: false, append: false } });
    await loadPage(onGames, [team('g1', 3), team('g2', 2)], true);
    expect(asked).toEqual([null, { endedAt: 2, gameId: 'g2' }]);
    expect(await loadPage(async () => null, [], false)).toEqual({ ok: false, event: { t: 'failed' } });
  });
});
