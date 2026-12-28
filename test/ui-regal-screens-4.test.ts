// Regal plan Task 11, batch 2, screens 09–14: differences found against docs/design/screens/{09..14}-*/*--regal.html.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const game = read('src/ui/screens/regal-game.css');
const tokens = read('src/ui/screens/screen-tokens.css');
const R = '[data-theme="regal"]';

describe('Regal 09 Game board (frames: malachite behind the board, a gold-edged Leave card with an Inter title)', () => {
  it('the game screen sits on the malachite art, not a flat emerald', () => {
    expect(rule(game, `${R} .gb`)).toMatch(/url\(['"]?\.\.\/assets\/regal\/malachite-bg\.svg/);
  });
  it('Leave game? is ivory with a 3 px gold edge, an Inter title, and a white Stay with an ink edge (the Play vs AI card keeps its own look)', () => {
    const c = rule(game, `${R} .gb .sp-confirm`);
    expect(c).toMatch(/border:\s*3px solid #E3B43C/);
    expect(c).toMatch(/box-shadow:\s*none/);
    expect(rule(game, `${R} .gb .sp-confirm h2`)).toMatch(/font:\s*900 24px var\(--sp-font-body\)/);
    const s = rule(game, `${R} .gb .sp-confirm-safe`);
    expect(s).toMatch(/background:\s*#FFFFFF/);
    expect(s).toMatch(/border:\s*2px solid #111111/);
  });
});

describe('Regal 10 Card choices (frame: Do nothing is an emerald pill with a gold edge and gold Cinzel)', () => {
  it('Do nothing', () => {
    const r = rule(read('src/ui/components/HandBox/hand-box.css'), `${R} .gb-nothing`);
    expect(r).toMatch(/background:\s*#062419/);
    expect(r).toMatch(/border:\s*1\.5px solid #E3B43C/);
    expect(r).toMatch(/color:\s*#F8C42E/);
    expect(r).toMatch(/font:\s*700 14px var\(--sp-font-display\)/);
  });
});

describe('Regal 11 Seven split (frame: ivory panel, ink edge, ink text)', () => {
  it('the how-far panel is cream, not white', () => {
    const m = /\[data-theme="regal"\]\s*\{[^}]*--sp-ui-sv-bg:\s*#F2ECDD[^}]*\}/.exec(tokens);
    expect(m).not.toBeNull();
    expect(m![0]).toMatch(/--sp-ui-sv-edge:\s*2px solid #111111/);
    expect(m![0]).toMatch(/--sp-ui-sv-text:\s*#13241D/);
    expect(m![0]).toMatch(/--sp-ui-sv-muted:\s*#595959/);
  });
});

describe('Regal 14 Pass phase (frame: the Pass strip is emerald with gold text, not the Clean navy)', () => {
  it('the Pass button', () => {
    const m = /\[data-theme="regal"\]\s*\{[^}]*--sp-ui-ps-btn:\s*#0B3A2C[^}]*\}/.exec(tokens);
    expect(m).not.toBeNull();
    expect(m![0]).toMatch(/--sp-ui-ps-btn-text:\s*#F8C42E/);
  });
});
