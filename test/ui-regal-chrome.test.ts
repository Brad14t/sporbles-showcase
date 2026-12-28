// Regal plan Task 7a (Main Menu, Join, Settings, Crash, Notice and the shared chrome): the malachite backdrop, filigree
// corners, crown + gold-leaf title, gem marble row, and the emerald / gold buttons (docs/design/screens/01-main-menu/*--regal.html).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeBackdrop } from '../src/ui/screens/shared';
import { itDesign } from './helpers/designExport';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const css = read('src/ui/screens/regal-menu.css');

describe('Regal chrome and Main Menu (plan Task 7a)', () => {
  itDesign('the artwork is in src/ui/assets/regal (copied from docs/design/assets/icons; the app does not read docs/)', () => {
    for (const f of ['malachite-bg', 'crown', 'filigree-corner', 'jester-cap', 'wax-seal', 'cracked-crown']) {
      expect(readFileSync(join(root, `src/ui/assets/regal/${f}.svg`), 'utf8'), f).toBe(readFileSync(join(root, `docs/design/assets/icons/${f}--regal.svg`), 'utf8'));
    }
    expect(existsSync(join(root, 'src/ui/assets/regal/crown.svg'))).toBe(true);
  });
  it('the backdrop is the malachite art on emerald, with four filigree corners (top-left and bottom-right mirrored)', () => {
    expect(rule(css, '[data-theme="regal"] .sp-backdrop')).toMatch(/display:\s*block/);
    expect(rule(css, '[data-theme="regal"] .sp-backdrop')).toMatch(/url\(['"]?\.\.\/assets\/regal\/malachite-bg\.svg/);
    expect(renderToStaticMarkup(createElement(ThemeBackdrop)).match(/class="sp-corner"/g)).toHaveLength(4);
    expect(rule(css, '[data-theme="regal"] .mm .sp-corner')).toMatch(/filigree-corner\.svg/);
    expect(rule(css, '.sp-corner')).toMatch(/display:\s*none/);
  });
  it('the title is gold-leaf Cinzel with a crown above it; the marble row follows it as gems in gold settings', () => {
    const t = rule(css, '[data-theme="regal"] .mm-title');
    expect(t).toMatch(/font:\s*900 54px\/1 var\(--sp-font-display\)/);
    expect(t).toMatch(/linear-gradient\([^)]*#F8C42E/);
    expect(t).toMatch(/background-clip:\s*text/);
    expect(rule(css, '[data-theme="regal"] .mm-title::before')).toMatch(/crown\.svg/);
    expect(rule(css, '[data-theme="regal"] .mm-title')).toMatch(/order:\s*-2/);
    expect(rule(css, '[data-theme="regal"] .sp-marble')).toMatch(/0 0 0 1\.5px #E3B43C, 0 0 0 2\.2px #9A7420/);
  });
  it('Create is gold leaf; Join, Play vs AI and Hall of Fame are emerald buttons in a double gold edge; Settings is gold Cinzel', () => {
    expect(rule(css, '[data-theme="regal"] .mm-create')).toMatch(/linear-gradient\(180deg, #FBE08A, #E3B43C 45%, #C8952A\)/);
    for (const sel of ['[data-theme="regal"] .mm-join', '[data-theme="regal"] .mm-tile']) {
      const r = rule(css, sel);
      expect(r, sel).toMatch(/#145A45/);
      expect(r, sel).toMatch(/#E3B43C/);
      expect(r, sel).toMatch(/font:\s*700 \d+px var\(--sp-font-display\)/);
    }
    expect(rule(css, '[data-theme="regal"] .mm-settings')).toMatch(/color:\s*#F8C42E/);
  });
  it('first place wears a crown and last place a jester cap on the Main Menu only (decided 2026-12-15, G4); the 🔥 / 💩 are hidden', () => {
    expect(rule(css, '[data-theme="regal"] .mm-name[data-flair="fire"]::before')).toMatch(/crown\.svg/);
    expect(rule(css, '[data-theme="regal"] .mm-name[data-flair="poop"]::before')).toMatch(/jester-cap\.svg/);
    expect(css).toMatch(/\[data-theme="regal"\] :is\(\.mm-fire,[^)]*\.mm-drips[^)]*\)\s*\{\s*display:\s*none/);
  });
  it('22 Crash and 23 Notice: Cinzel titles, emerald buttons with a gold label on ivory; the spinners turn in 0.9 s and stand still with Reduce Motion', () => {
    expect(rule(css, '[data-theme="regal"] .sp-notice-title')).toMatch(/var\(--sp-font-display\)/);
    expect(rule(css, '[data-theme="regal"] .sp-notice-button')).toMatch(/#145A45[\s\S]*color:\s*#F8C42E/);
    expect(rule(css, '[data-theme="regal"] .sp-notice-spin-ring')).toMatch(/animation-duration:\s*0\.9s/);
    expect(rule(css, '[data-theme="regal"] .cn-spin')).toMatch(/animation-duration:\s*0\.9s/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[\s\S]*\.sp-notice-spin-ring, \[data-theme="regal"\] \.cn-spin\s*\{\s*animation:\s*none/);
  });
  it('the title shimmer is 6 s and Reduce Motion makes it a static gold gradient', () => {
    expect(rule(css, '[data-theme="regal"] .mm-title')).toMatch(/animation:\s*rg-shimmer 6s/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\[data-theme="regal"\] \.mm-title\s*\{\s*animation:\s*none/);
  });
});
