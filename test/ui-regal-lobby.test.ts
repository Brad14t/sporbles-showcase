// Regal plan Task 7b (04 Play vs AI, 05 Lobby waiting, 06 Lobby mode, 07 Colour fight): the pre-lobby screens are dark emerald
// panels with a gold edge and cream text, gold-leaf for the chosen tile and the primary button, Cinzel gold headings
// (docs/design/screens/04–06/*--regal.html). Only the 07 sheet is ivory.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const css = read('src/ui/screens/regal-lobby.css');
/** The one rule that paints the dark panels: its selector list, and its declarations. */
const panel = /\[data-theme="regal"\] :is\(([^)]*)\)\s*\{([^}]*)\}/.exec(css);

describe('Regal pre-lobby screens (plan Task 7b)', () => {
  it('rows, tiles and chips are dark emerald (#11483A) with a gold edge and cream text, as the frames draw them', () => {
    expect(panel).not.toBeNull();
    const list = panel![1]!.split(',').map((s) => s.trim());
    for (const s of ['.ai-mode', '.ai-stepper', '.ai-diffs', '.lw-chip', '.lw-mode', '.lw-leave', '.lw-addbot', '.lw-level-pill', '.lm-row', '.lm-length-value']) expect(list, s).toContain(s);
    expect(panel![2]).toMatch(/background:\s*#11483A/);
    expect(panel![2]).toMatch(/border:\s*1\.5px solid rgba\(227,\s*180,\s*60,\s*0\.45\)/);
    expect(panel![2]).toMatch(/color:\s*#F6EFD9/);
    expect(panel![2]).toMatch(/--sp-color-text:\s*#F6EFD9/);
  });
  it('the chosen tile is gold leaf with ink text (mode, bot level, colour fight and seat colour keep their own ring)', () => {
    for (const sel of ['[data-theme="regal"] .ai-mode[aria-pressed="true"]', '[data-theme="regal"] .lw-mode[aria-checked="true"]', '[data-theme="regal"] .ai-diff[aria-checked="true"]']) {
      expect(rule(css, sel), sel).toMatch(/linear-gradient\(180deg, #FBE08A, #E3B43C 45%, #C8952A\)/);
      expect(rule(css, sel), sel).toMatch(/color:\s*#13241D/);
    }
  });
  it('the primary buttons (Send invite, Start game, Next, Fight) are gold leaf in Cinzel; headings are Cinzel gold #E3B43C', () => {
    for (const sel of ['.lw-invite', '.ai-start', '.lw-next', '.lm-fight']) {
      expect(rule(css, `[data-theme="regal"] ${sel}`), sel).toMatch(/linear-gradient\(180deg, #FBE08A, #E3B43C 45%, #C8952A\)/);
      expect(rule(css, `[data-theme="regal"] ${sel}`), sel).toMatch(/font:\s*700 \d+px var\(--sp-font-display\)/);
    }
    for (const sel of ['.lb-section', '.ai-section']) expect(rule(css, `[data-theme="regal"] ${sel}`), sel).toMatch(/font:\s*800 15px var\(--sp-font-display\)[\s\S]*color:\s*#E3B43C/);
    expect(rule(css, '[data-theme="regal"] .ai-title')).toMatch(/color:\s*#E3B43C/);
  });
  it('the unavailable modes stay darker and dashed, with muted text', () => {
    expect(rule(css, '[data-theme="regal"] .lw-mode[data-dim]')).toMatch(/border:\s*2px dashed #E3B43C/);
  });
  it('the 07 colour-fight sheet is ivory with a gold edge and Cinzel heading, and its text is ink', () => {
    const s = rule(css, '[data-theme="regal"] .cp-sheet');
    expect(s).toMatch(/background:\s*#F2ECDD/);
    expect(s).toMatch(/border:\s*2px solid #E3B43C/);
    expect(s).toMatch(/color:\s*#13241D/);
    expect(rule(css, '[data-theme="regal"] .cp-title')).toMatch(/var\(--sp-font-display\)/);
  });
  it('the filigree corners are on the Main Menu only', () => {
    const menu = read('src/ui/screens/regal-menu.css');
    expect(rule(menu, '[data-theme="regal"] .mm .sp-corner')).toMatch(/display:\s*block/);
    expect(menu).not.toMatch(/\[data-theme="regal"\] \.sp-corner\s*\{[^}]*display:\s*block/);
  });
});
