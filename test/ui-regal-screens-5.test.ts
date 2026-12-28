// Regal plan Task 11, batch 3: the 15 Chat, 16 Game info and 17 Collusion sheets (docs/design/screens/1[5-7]-*/*--regal.png).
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
const lastRegal = (name: string): string | undefined => [...tokens.matchAll(/\[data-theme="regal"\]\s*\{([^}]*)\}/g)].map((m) => m[1]!).filter((b) => b.includes(name)).pop();

describe('Regal sheets 15–17 (frames: Inter titles, ink-edged controls on white, solid emerald Close in Inter)', () => {
  it('sheet titles are Inter 900 in ink (no Cinzel)', () => {
    const t = rule(game, `${R} .sh-title`);
    expect(t).not.toMatch(/font-family/);
    expect(t).toMatch(/color:\s*#13241D/);
  });
  it('Close is solid emerald with an Inter 900 18 px label and no gold border', () => {
    const c = rule(game, `${R} .sh-close`);
    expect(c).toMatch(/font:\s*900 18px Inter/);
    expect(c).toMatch(/background:\s*#0B3A2C/);
    expect(c).toMatch(/border:\s*0/);
  });
  it('chat phrases, emoji, field and ranking rows take a 2 px ink edge on white; the log is pale grey', () => {
    const b = lastRegal('--sp-ui-sh-pill-edge')!;
    expect(b).toMatch(/--sp-ui-sh-pill-edge:\s*2px solid #111111/);
    expect(b).toMatch(/--sp-ui-sh-pill-bg:\s*#FFFFFF/);
    expect(b).toMatch(/--sp-ui-sh-rank-edge:\s*2px solid #111111/);
    expect(b).toMatch(/--sp-ui-sh-log:\s*#F4F4F4/);
  });
  it('Cancel on the collusion sheet stays a pill, and the vote strip title is a light red on the dark tray', () => {
    expect(rule(game, `${R} .cv-call .sh-close`)).toMatch(/background:\s*var\(--sp-ui-sh-pill-bg\)/);
    expect(rule(game, `${R} .cv-banner-title`)).toMatch(/color:\s*#FF5A6E/);
  });
  it('19 Connection card: 44 px icon, 20 px Cinzel title, 14 px text, 50 px primary and 44 px ink-edged secondary', () => {
    expect(rule(game, `${R} .cn-icon`)).toMatch(/font-size:\s*44px/);
    expect(rule(game, `${R} .cn-title`)).toMatch(/font:\s*900 20px var\(--sp-font-display\)/);
    expect(rule(game, `${R} .cn-text`)).toMatch(/font-size:\s*14px/);
    expect(rule(game, `${R} .cn-primary`)).toMatch(/min-height:\s*50px/);
    expect(rule(game, `${R} .cn-secondary`)).toMatch(/border:\s*2px solid #0B3A2C/);
  });
  it('20 Game over uses the frame sizes: 31 px title, 54 px rows with 17 px names and 12 px pips, 60 px Rematch', () => {
    const end = read('src/ui/screens/regal-end.css');
    expect(rule(end, `${R} .go-title`)).toMatch(/font:\s*900 31px/);
    expect(rule(end, `${R} .go-row`)).toMatch(/height:\s*54px/);
    expect(rule(end, `${R} .go-name, ${R} .go-mname`.split(', ')[0]!)).toMatch(/font-size:\s*17px/);
    expect(rule(end, `${R} .go-tlabel`)).toMatch(/color:\s*#B9C7B4/);
    expect(rule(end, `${R} .go-pip`)).toMatch(/width:\s*12px/);
    expect(rule(end, `${R} .go-primary`)).toMatch(/min-height:\s*60px/);
  });
  it('21 Hall of Fame: the admin sheet title is Cinzel; a colourless player is a pale dot, not dark olive on dark green', () => {
    const end = read('src/ui/screens/regal-end.css');
    expect(rule(end, `${R} .sh[aria-label="Link family names"] .sh-title`)).toMatch(/font-family:\s*var\(--sp-font-display\)/);
    expect(rule(end, `${R} .lbd-nodot`)).toMatch(/background:\s*#6E8A7E/);
  });
  it('23 Notice: malachite behind the card, a 22 px Cinzel title, Inter 800 buttons (frames)', () => {
    const m = read('src/ui/screens/regal-menu.css');
    expect(rule(m, `${R} .sp-notice`)).toMatch(/malachite-bg\.svg/);
    expect(rule(m, `${R} .sp-notice-title`)).toMatch(/font:\s*900 22px var\(--sp-font-display\)/);
    expect(rule(m, `${R} .sp-notice-button`)).toMatch(/font:\s*800 18px var\(--sp-font-body\)/);
    expect(rule(m, `${R} .sp-notice-button.sp-notice-quiet`)).toMatch(/text-transform:\s*none/);
  });
  it('22 Crash: a 24 px Cinzel title on one line and an Inter 800 20 px gold button', () => {
    const m = read('src/ui/screens/regal-menu.css');
    expect(rule(m, `${R} .crash-title`)).toMatch(/font:\s*900 24px/);
    expect(rule(m, `${R} .crash-title`)).toMatch(/white-space:\s*nowrap/);
    expect(rule(m, `${R} .crash-button`)).toMatch(/font:\s*800 20px var\(--sp-font-body\)/);
  });
});
