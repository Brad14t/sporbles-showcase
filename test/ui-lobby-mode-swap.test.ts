// Blake's device test, 2026-12-09: the host can swap seats on screen 06 too, where 2v2 teams show (R-3.3, R-3.2, C-169; DESIGN-SPEC §20).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import type { ThemeId } from '../src/app/theme/themes';
import { MODE_STATES } from '../src/ui/fixtures/lobby';
import { swapTap } from '../src/ui/logic/lobbyLive';
import { LobbyMode } from '../src/ui/screens/06-lobby-mode/LobbyMode';
import { WAITING_COPY } from '../src/ui/screens/copy';

const rules = { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true };

function mode06(theme: ThemeId, host: boolean, swapFrom: number | null) {
  const live = { host, rules, swapFrom, onSeat() {}, onBack() {}, onColor() {}, onToggle() {}, onTimerValue() {}, onTimerUnit() {}, onStart() {} };
  return renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: createElement(LobbyMode, { ...MODE_STATES.default!, code: 'KQWZ', live }) }));
}

describe('R-3.3 C-169: the host swaps seats on the mode screen', () => {
  it('C-169: the host sees every seat row as a tap target', () => {
    const out = mode06('clean', true, null);
    expect(out.match(/data-tappable="true"/g)).toHaveLength(4);
  });

  it('C-169: a guest sees no tap targets', () => {
    expect(mode06('clean', false, null)).not.toContain('data-tappable');
  });

  it('C-169: after the first tap the row says Swap and the heading names the player, in every theme', () => {
    for (const theme of ['none', 'clean', 'retro', 'christmas'] as ThemeId[]) {
      const copy = WAITING_COPY[theme];
      const out = mode06(theme, true, 1).replaceAll('&#x27;', "'");
      const name = MODE_STATES.default!.players[1]!.name;
      expect(out, theme).toContain(copy.swapHeading(name));
      expect(out, theme).toContain(copy.swapTag);
      expect(out.match(/data-swap="true"/g), theme).toHaveLength(1);
    }
  });

  it('C-169: tap, tap sends one swap; the same row twice cancels; a guest sends nothing', () => {
    const first = swapTap(null, 1, true);
    expect(first).toEqual({ swapFrom: 1, send: null });
    expect(swapTap(first.swapFrom, 3, true)).toEqual({ swapFrom: null, send: { a: 1, b: 3 } });
    expect(swapTap(1, 1, true)).toEqual({ swapFrom: null, send: null });
    expect(swapTap(null, 1, false)).toEqual({ swapFrom: null, send: null });
  });
});
