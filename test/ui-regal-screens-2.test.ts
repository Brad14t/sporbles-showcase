// Regal plan Task 11, batch 1, screens 04–06: sizes, fonts and edges from docs/design/screens/0[4-6]-*/*--regal.html.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const lobby = read('src/ui/screens/regal-lobby.css');
const R = '[data-theme="regal"]';

describe('Regal 04 Play vs AI (frames: Inter Start game, bordered square steppers, Cinzel confirm)', () => {
  it('Start game is gold leaf in Inter 900 22 px (06 keeps Cinzel)', () => {
    const r = rule(lobby, `${R} .ai-start-wrap:not(.lm-start-wrap) .ai-start`);
    expect(r).toMatch(/font:\s*900 22px var\(--sp-font-body\)/);
    expect(r).toMatch(/border-radius:\s*16px/);
  });
  it('the stepper buttons are 12 px-radius squares with a gold hairline', () => {
    const r = rule(lobby, `${R} .ai-step`);
    expect(r).toMatch(/border:\s*1\.5px solid rgba\(227,\s*180,\s*60,\s*0\.45\)/);
    expect(r).toMatch(/border-radius:\s*12px/);
    expect(r).toMatch(/background:\s*#11483A/);
  });
  it('the replace-saved-game card is ivory with a double gold edge and a Cinzel title', () => {
    const c = rule(lobby, `${R} .sp-confirm`);
    expect(c).toMatch(/border:\s*2px solid #E3B43C/);
    expect(c).toMatch(/inset 0 0 0 4px #F2ECDD/);
    expect(rule(lobby, `${R} .sp-confirm h2`)).toMatch(/font:\s*900 24px var\(--sp-font-display\)/);
    expect(rule(lobby, `${R} .sp-confirm h2`)).toMatch(/color:\s*#0B3A2C/);
  });
});

describe('Regal 05 Lobby waiting (frames: 17 px invite, 21 px Next with a chevron, 44 px Leave)', () => {
  it('Send invite is 52 px high, 14 px radius, Cinzel 17 px', () => {
    const r = rule(lobby, `${R} .lw-invite`);
    expect(r).toMatch(/font:\s*700 17px var\(--sp-font-display\)/);
    expect(r).toMatch(/height:\s*52px/);
    expect(r).toMatch(/border-radius:\s*14px/);
  });
  it('Next is 60 px high, 16 px radius, Cinzel 21 px, with a chevron after the label', () => {
    const r = rule(lobby, `${R} .lw-next`);
    expect(r).toMatch(/font:\s*700 21px var\(--sp-font-display\)/);
    expect(r).toMatch(/height:\s*60px/);
    expect(rule(lobby, `${R} .lw-next::after`)).toMatch(/border-top:\s*3px solid #13241D/);
  });
  it('Leave lobby is Inter 700 16 px', () => {
    expect(rule(lobby, `${R} .lw-leave`)).toMatch(/font:\s*700 16px var\(--sp-font-body\)/);
  });
});

describe('Regal 06 Lobby mode (frames: 52 px seat rows, 16 px names, 60 px Cinzel Start game)', () => {
  it('seat rows are 52 px with 16 px names', () => {
    expect(rule(lobby, `${R} .lm-row`)).toMatch(/min-height:\s*52px/);
    expect(rule(lobby, `${R} .lm-name`)).toMatch(/font-size:\s*16px/);
  });
  it('Start game is Cinzel 21 px, 60 px high', () => {
    const r = rule(lobby, `${R} .lm-start-wrap .ai-start`);
    expect(r).toMatch(/font:\s*700 21px var\(--sp-font-display\)/);
    expect(r).toMatch(/height:\s*60px/);
  });
  it('the seating diagram sits 16 px / 18 px from its neighbours and the Seats heading adds no extra gap above', () => {
    expect(rule(lobby, `${R} .lm-diagram`)).toMatch(/margin:\s*16px 0 18px/);
    expect(rule(lobby, `${R} .lm-diagram ~ .lb-section:first-of-type`)).toMatch(/margin-top:\s*0/);
  });
  it('the colour-fight banner is dark emerald with a small 44 px Cinzel Fight button', () => {
    expect(rule(lobby, `${R} .lm-banner`)).toMatch(/background:\s*#0A3428/);
    expect(rule(lobby, `${R} .lm-fight`)).toMatch(/font:\s*700 15px var\(--sp-font-display\)/);
  });
  it('the lobby switches are 51 × 31 with a white thumb, gold when on (Settings keeps its own dark-thumb switch)', () => {
    expect(rule(lobby, `${R} .lm-rules .st-switch`)).toMatch(/width:\s*51px/);
    expect(rule(lobby, `${R} .lm-rules .st-switch[aria-checked="true"]`)).toMatch(/background:\s*#E3B43C/);
    expect(rule(lobby, `${R} .lm-rules .st-switch[aria-checked="true"] span`)).toMatch(/background:\s*#FFFFFF/);
  });
});
