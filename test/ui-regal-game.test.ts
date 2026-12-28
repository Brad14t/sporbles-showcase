// Regal plan Task 7c (11–19: the in-game overlays): ivory sheets with a gold edge and Cinzel titles, emerald Close and chosen tab,
// ivory chat bubbles with a gold edge, garnet collusion bubble (docs/design/screens/11–19/*--regal.html).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
const tokens = rule(read('src/ui/screens/screen-tokens.css'), '[data-theme="regal"]');
const css = read('src/ui/screens/regal-game.css');

describe('Regal in-game overlays (plan Task 7c)', () => {
  it('15 / 16 / 17 sheets are ivory with a 3 px gold edge and ink text; Close is emerald with a gold label; the chosen tab is emerald/gold', () => {
    expect(tokens).toMatch(/--sp-ui-sh-bg:\s*#F2ECDD/);
    expect(tokens).toMatch(/--sp-ui-sh-edge:\s*3px solid #E3B43C/);
    expect(tokens).toMatch(/--sp-ui-sh-text:\s*#13241D/);
    expect(tokens).toMatch(/--sp-ui-sh-close-bg:[^;]*#145A45/);
    expect(tokens).toMatch(/--sp-ui-sh-close-text:\s*#F8C42E/);
    expect(tokens).toMatch(/--sp-ui-sh-tab-on-bg:\s*#0B3A2C/);
    expect(tokens).toMatch(/--sp-ui-sh-tab-on-text:\s*#F8C42E/);
    expect(rule(css, '[data-theme="regal"] .sh-title')).toMatch(/color:\s*#13241D/); // Task 11: the frames set sheet titles in Inter (docs/design/screens/15-chat)
  });
  it('12 / 15 bubbles are ivory with a gold edge and ink text', () => {
    expect(tokens).toMatch(/--sp-ui-bb-bg:\s*#F2ECDD/);
    expect(tokens).toMatch(/--sp-ui-bb-edge:\s*1\.5px solid #E3B43C/);
    expect(tokens).toMatch(/--sp-ui-bb-text:\s*#13241D/);
  });
  it('19 connection and 09 leave-confirm sit under a dark emerald wash, not the pale Clean one', () => {
    expect(tokens).toMatch(/--sp-ui-cn-wash:\s*rgba\(3,\s*20,\s*14,\s*0\.66\)/);
    expect(tokens).toMatch(/--sp-ui-gb-scrim:\s*rgba\(3,\s*20,\s*14,\s*0\.62\)/);
  });
  it('review B: the admin primary button keeps its gold label (the ink rule must not win), and the no-server card keeps its 3 px gold edge', () => {
    expect(rule(css, '[data-theme="regal"] .lba-btn[data-primary]')).toMatch(/color:\s*var\(--sp-ui-sh-close-text\)/);
    expect(rule(css, '[data-theme="regal"] .cn-card[data-error]')).toMatch(/border:\s*3px solid #E3B43C/);
  });
  it('17 collusion passed: a garnet bubble (#C8102E), TREASON! in Cinzel', () => {
    expect(rule(css, '[data-theme="regal"] .cv-passed')).toMatch(/background:\s*#C8102E/);
    expect(rule(css, '[data-theme="regal"] .cv-passed-title')).toMatch(/var\(--sp-font-display\)/);
  });
});
