// Leaderboard Task 3.5: loading, offline and empty states (spec §11.2, approved as written; Q10). One test per state row.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import type { ThemeId } from '../src/app/theme/themes';
import { LB_API_VERSION, NO_LINKS, rebuildSummary, type LbView } from '../src/shared/leaderboard';
import { LEGACY_SCORES, parseLegacy } from '../src/shared/legacyScores';
import type { LeaderboardBody } from '../src/shared/protocol';
import { savedTime, type LbStatus } from '../src/ui/logic/leaderboard';
import { Leaderboard } from '../src/ui/screens/21-leaderboard/Leaderboard';
import { duo } from './helpers/lbRecords';

const THEMES: ThemeId[] = ['none', 'clean', 'retro', 'christmas'];
const body = (legacy: boolean, results = [duo(['#0001', '#0002'], ['#0003', '#0004'], true)]): LeaderboardBody => ({
  v: LB_API_VERSION,
  summary: rebuildSummary({ overrides: {}, results, legacy: legacy ? parseLegacy(LEGACY_SCORES) : [], ...NO_LINKS }),
  aliases: {},
  names: {},
  colors: {},
  imported: legacy,
});
const EMPTY = body(false, []);
const at = new Date(2026, 11, 8, 15, 42).getTime();
const html = (theme: ThemeId, b: LeaderboardBody | null, status: LbStatus, initialView: LbView = 'All') =>
  renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: createElement(Leaderboard, { body: b, status, viewerId: null, initialView, onBack: () => {}, onRetry: () => {} }) })).replace(/&#x27;/g, "'");
const per = (want: Record<ThemeId, string>, f: (t: ThemeId) => string) => {
  for (const t of THEMES) expect(f(t), t).toContain(want[t]);
};

describe('§11.2: the time of a saved board', () => {
  it('§11.2: today shows the time; another day adds the date', () => {
    expect(savedTime(at, at + 60_000)).toBe('3:42 PM');
    expect(savedTime(new Date(2026, 11, 7, 15, 42).getTime(), at)).toBe('Dec 7, 3:42 PM');
  });
});

describe('§11.2: states, four themes', () => {
  it('Q10: Loading (first open, nothing saved)', () => {
    per({ none: 'Loading the leaderboard…', clean: 'Loading the leaderboard…', regal: 'Loading the leaderboard…', retro: 'LOADING…', christmas: 'Checking the list twice…' }, (t) => html(t, null, { k: 'loading' }));
    expect(html('retro', null, { k: 'loading' })).toContain('data-blink');
  });

  it('Q10: Offline, showing the saved board', () => {
    const now = at + 60_000;
    per(
      { none: 'Offline · showing scores from 3:42 PM', clean: 'Offline · showing scores from 3:42 PM', regal: 'Offline · showing scores from 3:42 PM', retro: 'NO SIGNAL · SCORES FROM 3:42 PM', christmas: 'No signal at the North Pole · list from 3:42 PM' },
      (t) => html(t, body(true), { k: 'offline', at, now }),
    );
  });

  it('Q10: Offline, nothing saved, with Try again', () => {
    per(
      { none: "Can't load the leaderboard. Check your connection.", clean: "Can't load the leaderboard. Check your connection.", regal: "Can't load the leaderboard. Check your connection.", retro: 'NO SIGNAL', christmas: "Santa's list is out of reach. Check your connection." },
      (t) => html(t, null, { k: 'error' }),
    );
    per({ none: '>Try again<', clean: '>Try again<', regal: '>Try again<', retro: '>TRY AGAIN<', christmas: '>Try again<' }, (t) => html(t, null, { k: 'error' }));
  });

  it('Q10: Empty board (no counted games)', () => {
    per(
      {
        none: "No games yet. Finish an online game to get on the board. Bot games don't count.",
        clean: "No games yet. Finish an online game to get on the board. Bot games don't count.", regal: "No games yet. Finish an online game to get on the board. Bot games don't count.",
        retro: 'NO SCORES YET · PLAY ONLINE TO ENTER',
        christmas: 'The list is empty. Finish an online game to get on it 🎅',
      },
      (t) => html(t, EMPTY, { k: 'live' }),
    );
    expect(html('clean', EMPTY, { k: 'live' })).not.toContain('id="lbd-rate"');
  });

  it('Q10: Mode chip with no games', () => {
    per({ none: 'No 3v3 games yet.', clean: 'No 3v3 games yet.', regal: 'No 3v3 games yet.', retro: 'NO 3V3 GAMES YET', christmas: 'No 3v3 games yet.' }, (t) => html(t, body(false), { k: 'live' }, '3v3'));
    per({ none: 'No free-for-all games yet.', clean: 'No free-for-all games yet.', regal: 'No free-for-all games yet.', retro: 'NO FREE-FOR-ALL GAMES YET', christmas: 'No free-for-all games yet.' }, (t) => html(t, body(false), { k: 'live' }, 'FFA'));
    expect(html('clean', body(false), { k: 'live' }, '3v3')).not.toContain('id="lbd-rate"');
  });

  it('Q4: Unranked heading', () => {
    per({ none: 'Unranked · fewer than 5 games', clean: 'Unranked · fewer than 5 games', regal: 'Unranked · fewer than 5 games', retro: 'UNRANKED · UNDER 5 GAMES', christmas: 'Unranked · fewer than 5 games' }, (t) => html(t, body(false), { k: 'live' }));
  });

  it('L2: Unlinked legacy row tag', () => {
    per({ none: 'old scores', clean: 'old scores', regal: 'old scores', retro: '>OLD<', christmas: 'old scores' }, (t) => html(t, body(true), { k: 'live' }));
  });

  it('§5: a live board shows no offline line', () => {
    expect(html('clean', body(true), { k: 'live' })).not.toContain('Offline');
  });
});
