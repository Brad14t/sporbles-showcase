// Regal plan Task 7d (20 Game over, 21 Hall of Fame): Clean layout in Regal styling: Cinzel gold titles, dark emerald rows and cards
// with a gold edge, gold-leaf primary buttons and the gold selected tab (docs/design/screens/20–21/*--regal.html).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const css = read('src/ui/screens/regal-end.css');

describe('Regal Game over and Hall of Fame (plan Task 7d)', () => {
  it('20: the title is Cinzel gold; Final standings is Cinzel gold; Rematch is gold leaf; Back to main menu is a dark outlined button', () => {
    expect(rule(css, '[data-theme="regal"] .go-title')).toMatch(/font:\s*900 \d+px\/1\.1 var\(--sp-font-display\)[\s\S]*color:\s*#E3B43C/);
    expect(rule(css, '[data-theme="regal"] .go-standings')).toMatch(/var\(--sp-font-display\)[\s\S]*color:\s*#E3B43C/);
    expect(rule(css, '[data-theme="regal"] .go-primary')).toMatch(/linear-gradient\(180deg, #FBE08A, #E3B43C 45%, #C8952A\)/);
    expect(rule(css, '[data-theme="regal"] .go-secondary')).toMatch(/background:\s*#11483A/);
  });
  it('20: standings rows are dark emerald with cream names; the winner row has a 3 px gold edge', () => {
    const r = rule(css, '[data-theme="regal"] .go-row');
    expect(r).toMatch(/background:\s*#11483A/);
    expect(r).toMatch(/color:\s*#F6EFD9/);
    expect(rule(css, '[data-theme="regal"] .go-row[data-win]')).toMatch(/border:\s*3px solid #E3B43C/);
  });
  it('21: cards, tiles and chips are dark emerald with a gold edge and cream text; the chosen chip is gold leaf with ink text', () => {
    for (const sel of ['.lbd-card', '.lbd-tile', '.lbd-chip']) {
      expect(rule(css, `[data-theme="regal"] ${sel}`), sel).toMatch(/background:\s*#11483A/);
      expect(rule(css, `[data-theme="regal"] ${sel}`), sel).toMatch(/rgba\(227,\s*180,\s*60,\s*0\.45\)/);
    }
    expect(rule(css, '[data-theme="regal"] .lbd-card')).toMatch(/--sp-ui-sh-text:\s*#F6EFD9/);
    expect(rule(css, '[data-theme="regal"] .lbd-chip[data-on]')).toMatch(/linear-gradient\(180deg, #FBE08A[\s\S]*color:\s*#13241D/);
    expect(rule(css, '[data-theme="regal"] .lbd-title')).toMatch(/var\(--sp-font-display\)/);
  });
  it('check:layout (Task 10) has the Settings picker case: 5 tiles, the page scrolls, the Regal tile is fully on screen at 852 and 800 pt', () => {
    const src = read('scripts/layout-geometry.mjs');
    expect(src).toContain('settings picker ${theme} @${height}');
    expect(src).toMatch(/03-settings\/theme-picker\/\$\{theme\}/);
    expect(src).toMatch(/after scrolling/);
  });
  it('check:layout runs the Hall of Fame Most wins baseline case in all 5 themes', () => {
    const src = read('scripts/layout-geometry.mjs');
    expect(src).not.toMatch(/THEMES\.filter\(\(t\) => t !== 'regal'\)\) \{ \/\/ Regal's Hall of Fame/);
  });
});
