// Regal plan Task 11, batch 1, screens 07–08: the Colour fight sheet (docs/design/screens/07-color-card-pick/*--regal.html).
// 08 Game starting has no Regal-specific difference to fix: the frames' dimmed board behind the countdown is a cross-theme
// matter (Blake, 2026-12-03: the countdown sits on the theme backdrop only), so it is reported, not built here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { galleryScreen } from '../src/ui/gallery/screens';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const lobby = read('src/ui/screens/regal-lobby.css');
const R = '[data-theme="regal"]';

describe('Regal 07 Colour fight (frames: "Fight · ● Lime", double gold edge, Inter button)', () => {
  it('the title names the colour after the marble, as the Regal frame does (R-2.3 colour fight, DESIGN-SPEC §19)', () => {
    const html = renderToStaticMarkup(createElement(ThemeProvider, { theme: 'regal', applyToDocument: false, children: galleryScreen('07-color-card-pick', 'default', 'regal') }));
    expect(html).toMatch(/Fight ·[\s\S]*cp-title-marble[\s\S]*<span>Lime<\/span>/);
  });
  it('the sheet has a 2 px gold edge with the thin inner line, and a 22 px Cinzel title', () => {
    const s = rule(lobby, `${R} .cp-sheet`);
    expect(s).toMatch(/border:\s*2px solid #E3B43C/);
    expect(s).toMatch(/inset 0 0 0 4px #F2ECDD/);
    expect(rule(lobby, `${R} .cp-title`)).toMatch(/font-size:\s*22px/);
  });
  it('Tap the deck is an emerald button with a gold Inter 800 18 px label', () => {
    const b = rule(lobby, `${R} .cp-draw-button`);
    expect(b).toMatch(/font:\s*800 18px var\(--sp-font-body\)/);
    expect(b).toMatch(/border:\s*1\.5px solid #E3B43C/);
    expect(b).toMatch(/color:\s*#F8C42E/);
  });
});
