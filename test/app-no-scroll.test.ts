import { describe, expect, it } from 'vitest';
import { SCREEN_IDS } from '../src/app/screens';
import { isFixedScreen, setFixedScreen } from '../src/app/noScroll';

describe('game screens never scroll or bounce (Blake, 2026-12-05)', () => {
  it('DESIGN-SPEC §6.F: screens 09–18 and the dev #/new game are fixed; menus, lobbies and endings are not', () => {
    const fixed = SCREEN_IDS.filter(isFixedScreen);
    expect(fixed).toEqual(['09-game-board', '10-card-choices', '11-seven-split', '12-kills-and-home', '13-discard-and-fold', '14-pass-phase', '15-chat', '16-game-info', '17-collusion', '18-eliminations', 'new']);
  });

  it('DESIGN-SPEC §6.F: a fixed screen puts sp-fixed on the root element, and leaving it takes it off', () => {
    const classes = new Set<string>();
    const root = { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c), on) } };
    setFixedScreen(root, '09-game-board');
    expect([...classes]).toEqual(['sp-fixed']);
    setFixedScreen(root, '01-main-menu');
    expect([...classes]).toEqual([]);
  });
});
