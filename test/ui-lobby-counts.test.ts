// v1.1 §3.2 (Leaderboard v1.1): the "Counts on leaderboard" row in Game rules (R-12.5).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import type { ThemeId } from '../src/app/theme/themes';
import type { LobbyRules } from '../src/shared/protocol';
import { MODE_STATES } from '../src/ui/fixtures/lobby';
import { toggled } from '../src/ui/logic/lobbyLive';
import { LobbyMode } from '../src/ui/screens/06-lobby-mode/LobbyMode';

const rules = (over: Partial<LobbyRules> = {}): LobbyRules => ({ teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true, ...over });

const html = (theme: ThemeId, host: boolean, r: LobbyRules, mode = 'default') => {
  const live = { host, rules: r, swapFrom: null, onSeat() {}, onBack() {}, onColor() {}, onToggle() {}, onTimerValue() {}, onTimerUnit() {}, onStart() {} };
  return renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: createElement(LobbyMode, { ...MODE_STATES[mode]!, code: 'KQWZ', live }) }));
};

const THEMES: ThemeId[] = ['none', 'clean', 'retro', 'christmas'];
const TITLE = { none: 'Counts on leaderboard', clean: 'Counts on leaderboard', regal: 'Counts on leaderboard', retro: 'Counts on leaderboard', christmas: 'Counts on the Nice list' } as const;

describe('v1.1 §3.2: lobby row Counts on leaderboard', () => {
  it('v1.1 §3.2: the row is first in Game rules in every mode', () => {
    for (const theme of THEMES) {
      for (const mode of ['default', 'mode-2v2v2', 'free-for-all-8']) {
        const out = html(theme, true, rules(), mode);
        const rulesPart = out.slice(out.indexOf('lm-rules'));
        const first = rulesPart.indexOf('st-row-title');
        expect(rulesPart.slice(first, first + 120), `${theme} ${mode}`).toContain(TITLE[theme]);
        expect(out.indexOf(TITLE[theme]), `${theme} ${mode}`).toBeLessThan(out.indexOf('Home lock'));
      }
    }
  });

  it('v1.1 §3.2: the description follows the switch', () => {
    expect(html('clean', true, rules())).toContain("This game&#x27;s result goes on the leaderboard.");
    const off = html('clean', true, rules({ countsOnLeaderboard: false }));
    expect(off).toContain('Just for fun. This game won&#x27;t change the leaderboard.');
    expect(off).not.toContain('result goes on the leaderboard');
    expect(html('retro', true, rules({ countsOnLeaderboard: false }))).toContain('Just for fun. This game won&#x27;t change the leaderboard.');
  });

  it('v1.1 §3.2: a non-host sees the state and can\'t tap it', () => {
    const sw = (out: string) => out.match(/<button[^>]*aria-labelledby="lm-counts"[^>]*>/)![0];
    const guest = sw(html('clean', false, rules({ countsOnLeaderboard: false })));
    expect(guest).toContain('aria-checked="false"');
    expect(guest).toContain('disabled');
    const host = sw(html('clean', true, rules()));
    expect(host).toContain('aria-checked="true"');
    expect(host).not.toContain('disabled');
  });

  it('v1.1 §3.2: Christmas says Nice list', () => {
    const on = html('christmas', true, rules());
    expect(on).toContain('Counts on the Nice list');
    expect(on).toContain('This game&#x27;s result goes on the Nice list.');
    expect(html('christmas', true, rules({ countsOnLeaderboard: false }))).toContain('Just for fun. This game won&#x27;t change the Nice list.');
  });

  it('v1.1 §3.2: tapping the switch flips only countsOnLeaderboard', () => {
    expect(toggled(rules(), 'counts')).toEqual(rules({ countsOnLeaderboard: false }));
    expect(toggled(rules({ countsOnLeaderboard: false }), 'counts')).toEqual(rules());
  });
});
