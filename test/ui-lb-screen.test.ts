// Leaderboard Task 3.2: screen 21 on live data (leaderboard spec §3, §3.1, §3.2, §6; Q4, Q5, Q7, Q11, Q12, Q13, L2).
// No games are played: hand-made ResultRecords and the legacy file.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { LB_API_VERSION, NO_LINKS, rebuildSummary, type LbView } from '../src/shared/leaderboard';
import { LEGACY_SCORES, parseLegacy } from '../src/shared/legacyScores';
import type { LeaderboardBody } from '../src/shared/protocol';
import type { ResultRecord } from '../src/shared/results';
import * as lbLogic from '../src/ui/logic/leaderboard';
import { boardFor, leaderboardSample, leaderboardTitle, sectionsFor } from '../src/ui/logic/leaderboard';
import { Leaderboard } from '../src/ui/screens/21-leaderboard/Leaderboard';
import { duo, ffa, times } from './helpers/lbRecords';

function body(results: ResultRecord[], over: Partial<LeaderboardBody> = {}, legacy = false): LeaderboardBody {
  const aliases = over.aliases ?? {};
  return {
    v: LB_API_VERSION,
    summary: rebuildSummary({ overrides: {}, results, legacy: legacy ? parseLegacy(LEGACY_SCORES) : [], links: {}, aliases }),
    aliases,
    names: { '#0001': 'Ann', '#0002': 'Bo', '#0003': 'Cy', '#0004': 'Di' },
    colors: {},
    imported: legacy,
    ...over,
  };
}
const html = (b: LeaderboardBody, viewerId: string | null = null, initialView: LbView = 'All') =>
  renderToStaticMarkup(createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: createElement(Leaderboard, { body: b, viewerId, initialView, onBack: () => {} }) }));
const has = (h: string, id: string) => h.includes(`id="${id}"`);

describe('§3.1 Q5: sections that can’t apply are hidden', () => {
  it('Q5: FFA section hidden on team chips; Partnerships and Matchups hidden on Free-for-all', () => {
    expect(sectionsFor('2v2')).toEqual({ ffa: false, partners: true, matchups: true });
    expect(sectionsFor('FFA')).toEqual({ ffa: true, partners: false, matchups: false });
    expect(sectionsFor('All')).toEqual({ ffa: true, partners: true, matchups: true });
    const b = body([duo(['#0001', '#0002'], ['#0003', '#0004'], true), ffa(['#0001', '#0002', '#0003'], '#0001')]);
    const team = html(b, null, '2v2');
    expect(has(team, 'lbd-ffa')).toBe(false);
    expect(has(team, 'lbd-partners')).toBe(true);
    const free = html(b, null, 'FFA');
    expect(has(free, 'lbd-partners')).toBe(false);
    expect(has(free, 'lbd-matchups')).toBe(false);
    expect(has(free, 'lbd-ffa')).toBe(true);
  });
});

describe('§3 Q4: Unranked', () => {
  it('Q4: Unranked list shows under Win rate and hides when empty', () => {
    const few = body([ffa(['#0001', '#0002', '#0003'], '#0001')]);
    expect(html(few)).toContain('Unranked · fewer than 5 games');
    const many = body(times(5, () => ffa(['#0001', '#0002', '#0003'], '#0001')));
    expect(html(many)).not.toContain('Unranked');
  });

  it('Q4: an Unranked player has no rank number and no flair', () => {
    const b = body([...times(5, () => ffa(['#0001', '#0002', '#0003'], '#0001')), ffa(['#0001', '#0002', '#0004'], '#0004')]);
    const v = boardFor(b, 'All');
    expect(v.unranked.map((r) => r.name)).toEqual(['Di']);
    const h = html(b);
    const unrankedPart = h.slice(h.indexOf('Unranked'));
    expect(unrankedPart.slice(0, unrankedPart.indexOf('</ol>'))).not.toMatch(/🔥|💩/);
  });
});

describe('§3.2 Q13: the You tag', () => {
  it('Q13: the viewer’s aliased ID gets the You tag on the existing row', () => {
    const b = body(times(5, () => ffa(['#0001', '#0002', '#0003'], '#0002')), { aliases: { '#0009': '#0002' } });
    const h = html(b, '#0009');
    expect((h.match(/>You</g) ?? []).length).toBeGreaterThan(0);
    const row = h.slice(h.lastIndexOf('<li', h.indexOf('>You<')), h.indexOf('</li>', h.indexOf('>You<')));
    expect(row).toContain('Bo');
  });

  it('§3.2: no You tag when the viewer has no row', () => {
    const b = body(times(5, () => ffa(['#0001', '#0002', '#0003'], '#0002')));
    expect(html(b, '#0042')).not.toContain('>You<');
  });
});

describe('§6 L2: legacy rows', () => {
  it('L2: an unlinked legacy name has a grey dot and the "old scores" tag', () => {
    const h = html(body([], {}, true));
    expect(h).toContain('old scores');
    expect(h).toContain('lbd-nodot');
  });

  it('Q12 (changed 2026-12-09): a player’s default colour colours their dot and bar', () => {
    const h = html(body([ffa(['#0001', '#0002', '#0003'], '#0001')], { colors: { '#0002': 'Royal' } }));
    expect(h).toContain('--m:var(--sp-marble-royal)');
  });

  it('§6 Q12: a grey-dot row fills its bar, win stack and FFA blocks with the leaderboard fill, never the empty grey or a marble colour', () => {
    const h = html(body([], {}, true));
    expect(h).not.toContain('--m:var(--sp-ui-meter-off)');
    expect(h).not.toContain('--m:var(--sp-color-accent)'); // Retro pink and Christmas red read as Magenta and Red
    expect(h).toContain('--m:var(--sp-ui-lb-fill)');
  });

  it('§6 Q12: every theme defines the leaderboard fill, and it is none of the marble colours or the empty grey', () => {
    const css = readFileSync('src/ui/screens/screen-tokens.css', 'utf8');
    const tokens = readFileSync('src/app/theme/tokens.css', 'utf8');
    const marbles = new Set([...tokens.matchAll(/--sp-marble-(?:red|orange|lemon|lime|cyan|royal|magenta|brown):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]!.toUpperCase()));
    for (const theme of ['none', 'clean', 'retro', 'christmas']) {
      const val = (name: string) => [...css.matchAll(new RegExp(String.raw`\[data-theme="${theme}"\]\s*\{[^}]*--sp-ui-${name}:\s*(#[0-9A-Fa-f]{6})`, 'g'))].map((m) => m[1]!.toUpperCase());
      const [fill] = val('lb-fill');
      expect(fill, theme).toBeDefined();
      expect(marbles.has(fill!), theme).toBe(false);
      expect(val('meter-off'), theme).not.toContain(fill);
    }
  });
});

describe('phase-3 Q8: live data', () => {
  it('phase-3 Q8: no Sample data tag on live data', () => {
    const h = html(body([ffa(['#0001', '#0002', '#0003'], '#0001')]));
    expect(h).not.toMatch(/Sample data/i);
  });

  it('§3: the title names the win-rate leader; no ranked players says so', () => {
    expect(leaderboardTitle(boardFor(body(times(5, () => ffa(['#0001', '#0002', '#0003'], '#0002'))), 'All'))).toBe('Bo has the best win rate at 100%.');
    expect(leaderboardTitle(boardFor(body([ffa(['#0001', '#0002', '#0003'], '#0002')]), 'All'))).toBe('Nobody has 5 games yet.');
  });

  it('§10.5: the gallery sample is the real legacy board', () => {
    expect(boardFor(leaderboardSample(), 'All').winRate.map((r) => r.name)).toEqual(['Kim', 'Ari', 'Blake', 'Remy', 'Kit']);
    void NO_LINKS;
  });

  it('§10.5 (later.md): the module exports no ready-made sample (it is not built at every app start), and the function gives one memoized sample', () => {
    expect('LEADERBOARD_SAMPLE' in lbLogic).toBe(false);
    expect(leaderboardSample()).toBe(leaderboardSample());
  });
});
