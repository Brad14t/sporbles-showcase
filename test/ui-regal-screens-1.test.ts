// Regal plan Task 11, batch 1, screens 01–03: the Regal frames' sizes, fonts and colours for Main Menu, Join and Settings
// (docs/design/screens/0[1-3]-*/*--regal.html). Values below are read from those frames.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const menu = read('src/ui/screens/regal-menu.css');
const join_ = read('src/ui/screens/regal-menu.css');
const settings = read('src/ui/screens/03-settings/settings.css');
const R = '[data-theme="regal"]';

describe('Regal 01 Main Menu sizes (frames: 54 px title, 24 px gems, 60 px buttons, 19 px Cinzel labels)', () => {
  it('title is 54 px with 1 px tracking', () => {
    expect(rule(menu, `${R} .mm-title`)).toMatch(/font:\s*900 54px\/1/);
    expect(rule(menu, `${R} .mm-title`)).toMatch(/letter-spacing:\s*1px/);
  });
  it('the marble row is 24 px gems overlapping by 6 px', () => {
    expect(rule(menu, `${R} .sp-marble-row .sp-marble`)).toMatch(/width:\s*24px/);
    expect(rule(menu, `${R} .sp-marble-row .sp-marble + .sp-marble`)).toMatch(/margin-left:\s*-6px/);
  });
  it('the name box is 56 px high, 14 px radius, Cinzel 20 px', () => {
    const r = rule(menu, `${R} .mm-input`);
    expect(r).toMatch(/height:\s*56px/);
    expect(r).toMatch(/border-radius:\s*14px/);
    expect(r).toMatch(/font:\s*700 20px/);
  });
  it('Create, Join, Play vs AI and Hall of Fame are 60 px high, 14 px radius, 19 px labels', () => {
    for (const sel of [`${R} .mm-create`, `${R} .mm-join`, `${R} .mm-tile`]) {
      const r = rule(menu, sel);
      expect(r, sel).toMatch(/height:\s*60px/);
      expect(r, sel).toMatch(/border-radius:\s*14px/);
      expect(r, sel).toMatch(/font:\s*700 19px/);
    }
  });
  it('with no name, Create and Join are the same gold and emerald at 45% (not a separate grey), and the hint is gold', () => {
    expect(rule(menu, `${R} .mm-create:disabled`)).toMatch(/opacity:\s*0\.45/);
    expect(rule(menu, `${R} .mm-join:disabled`)).toMatch(/opacity:\s*0\.45/);
    expect(rule(menu, `${R} .mm-hint`)).toMatch(/color:\s*#F8C42E/);
  });
  it('the Rejoin title is 18 px and the Settings link 16 px', () => {
    expect(rule(menu, `${R} .mm-rejoin-title`)).toMatch(/font:\s*700 18px/);
    expect(rule(menu, `${R} .mm-settings`)).toMatch(/font:\s*700 16px/);
  });
});

describe('Regal 02 Join modal (frames: Cinzel title, crimson error on ivory, gold Join label)', () => {
  it('the title is Cinzel', () => {
    expect(rule(join_, `${R} .jg-head h2`)).toMatch(/font:\s*800 24px var\(--sp-font-display\)/);
  });
  it('an error reads crimson on ivory with a crimson ring (the dark-surface pink is unreadable on ivory)', () => {
    const r = rule(join_, `${R} .jg-dialog`);
    expect(r).toMatch(/--sp-ui-error:\s*#B00020/);
    expect(r).toMatch(/--sp-ui-error-bg:\s*#F2ECDD/);
  });
  it('the code field takes an emerald focus ring (gold is 1.4:1 on the ivory dialog; final review M1)', () => {
    expect(rule(join_, `${R} .jg-code:focus-visible`)).toMatch(/outline:\s*3px solid #0B3A2C/);
  });
  it('Join is emerald with a gold label and a gold edge', () => {
    const r = rule(join_, `${R} .jg-join`);
    expect(r).toMatch(/color:\s*#F8C42E/);
    expect(r).toMatch(/border:\s*1\.5px solid #E3B43C/);
    expect(r).toMatch(/#145A45/);
  });
});

describe('Regal 03 Settings (frames: Cinzel gold headers, 60 px rows, gold switch with a dark thumb, list colour picker)', () => {
  it('section headers are gold Cinzel 16 px', () => {
    const r = rule(settings, `${R} .st-section`);
    expect(r).toMatch(/font:\s*700 16px var\(--sp-font-display\)/);
    expect(r).toMatch(/color:\s*#E3B43C/);
  });
  it('cards are translucent emerald, rows 16 px / 700 with 13 px descriptions', () => {
    expect(rule(settings, `${R} .st-card`)).toMatch(/rgba\(6,\s*36,\s*25,\s*0\.62\)/);
    expect(rule(settings, `${R} .st-row-title`)).toMatch(/font-size:\s*16px/);
    expect(rule(settings, `${R} .st-desc`)).toMatch(/font-size:\s*13px/);
    expect(rule(settings, `${R} .st-desc`)).toMatch(/color:\s*#B9C7B4/);
  });
  it('the title is Cinzel 700', () => {
    expect(rule(settings, `${R} .st-title`)).toMatch(/font:\s*700 30px var\(--sp-font-display\)/);
  });
  it('the switch is 56 × 30 with a gold track and a dark emerald thumb when on; a dark track and a grey thumb when off', () => {
    const on = rule(settings, `${R} .st-switch[aria-checked="true"]`);
    expect(on).toMatch(/#F8C42E/);
    expect(rule(settings, `${R} .st-switch`)).toMatch(/width:\s*56px/);
    expect(rule(settings, `${R} .st-switch`)).toMatch(/background:\s*#0A2A1F/);
    expect(rule(settings, `${R} .st-switch[aria-checked="true"] span`)).toMatch(/background:\s*#0B3A2C/);
    expect(rule(settings, `${R} .st-switch span`)).toMatch(/background:\s*#6E8A7E/);
  });
  it('the colour picker is a one-column list with a check, as in the frames', () => {
    expect(rule(settings, `${R} .st-colors`)).toMatch(/grid-template-columns:\s*1fr/);
    expect(rule(settings, `${R} .st-check`)).toMatch(/display:\s*block/);
  });
  it('the two bottom filigree corners are the last thing in the scrolling content, so cards never show them through (batch 1 decision)', () => {
    expect(rule(settings, `${R} .st-corners`)).toMatch(/display:\s*flex/);
    expect(rule(settings, `${R} .st-corners span`)).toMatch(/filigree-corner\.svg/);
    expect(rule(settings, '.st-corners')).toMatch(/display:\s*none/);
    expect(settings).not.toMatch(/\.st \.sp-corner/);
    expect(readFileSync(join(root, 'src/ui/screens/03-settings/Settings.tsx'), 'utf8')).toMatch(/className="st-corners"/);
  });
  it('colour names read cream on the dark list (they are not in the ivory-surface ink list)', () => {
    expect(rule(settings, `${R} .st-color`)).toMatch(/color:\s*#F6EFD9/);
    expect(read('src/ui/screens/screen-tokens.css')).not.toMatch(/\.st-color[^{]*\{\s*--sp-color-text:\s*#13241D/);
  });
  it('Player ID and the version sit in one row under the list', () => {
    const r = rule(settings, `${R} .st-footer`);
    expect(r).toMatch(/flex-direction:\s*row/);
    expect(r).toMatch(/justify-content:\s*space-between/);
  });
});
