// Blake's iPhone check 2026-12-15, item A: in Regal, selecting a card barely highlighted the movable marbles.
// Handoff §2: playable marbles = gold dashed outline; move targets = pulsing gold ring + soft gold fill;
// selected marble = white outline 2 px offset; kill targets = garnet ring. Reduce Motion stops the pulses.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (css: string, sel: string): string =>
  css
    .split('}')
    .map((r) => r.split('{'))
    .filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel))
    .map(([, d]) => d ?? '')
    .join(';');
const marble = read('src/ui/components/Marble/marble.css');
const choices = read('src/ui/screens/10-card-choices/card-choices.css');
const tokens = read('src/ui/screens/screen-tokens.css');

describe('Regal highlights (Blake iPhone 2026-12-15 A)', () => {
  it('playable marble: a gold dashed ring drawn clear of the gold bezel (a 2 px outline merged into it)', () => {
    const r = rule(marble, '[data-theme="regal"] .gb-marble[data-ring]::after');
    expect(r).toMatch(/inset:\s*-([5-9]|\d\d)px/);
    expect(r).toMatch(/repeating-conic-gradient\(#F8C42E/);
    expect(r).toMatch(/animation:\s*rg-playable/);
    expect(rule(marble, '[data-theme="regal"] .gb-marble[data-ring]')).not.toMatch(/outline:\s*2px dashed/);
  });

  it('selected marble: a solid white ring offset 2 px from the gem, with a dark edge so it reads on ivory', () => {
    const r = rule(marble, '[data-theme="regal"] .gb-marble[data-ring="picked"]::after');
    expect(r).toMatch(/background:\s*#FFFFFF/);
    expect(r).toMatch(/animation:\s*none/);
    expect(r).toMatch(/drop-shadow\([^)]*#13241D/);
  });

  it('move targets: a gold ring with a soft gold fill, pulsing', () => {
    const r = rule(tokens, '[data-theme="regal"]');
    expect(r).toMatch(/--sp-ui-pl-target:\s*3px solid #F8C42E/);
    expect(r).toMatch(/--sp-ui-pl-target-fill:\s*rgba\(248,\s*196,\s*46,\s*0\.28\)/);
    expect(rule(tokens, '[data-theme="regal"]')).toMatch(/--sp-ui-pl-target-glow:[^;]*#13241D|--sp-ui-pl-target-glow:[^;]*19,\s*36,\s*29/);
    expect(rule(choices, '.pl-target')).toMatch(/animation:\s*pl-tgt/);
  });

  it('kill targets: a garnet ring', () => {
    expect(rule(read('src/app/theme/tokens.css'), '[data-theme="regal"]')).toMatch(/--sp-color-kill:\s*#C8102E/);
    expect(rule(choices, '.pl-spot[data-kind="kill"] .pl-target')).toMatch(/border:\s*3px solid var\(--sp-color-kill\)/);
  });

  it('Reduce Motion: the playable pulse and the target pulse stop (still, full-strength rings)', () => {
    const rm = (css: string) => /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*)$/.exec(css)?.[1] ?? '';
    expect(rm(marble)).toMatch(/\[data-theme="regal"\] \.gb-marble\[data-ring\]::after\s*\{\s*animation:\s*none/);
    expect(rm(choices)).toMatch(/\.pl-target/);
  });
});

describe('Regal crowded picker (Blake iPhone 2026-12-15 B)', () => {
  const r = rule(tokens, '[data-theme="regal"]');
  const choicesRegal = (sel: string) => rule(choices, `[data-theme="regal"] ${sel}`);

  it('the dim is the frame\'s dark emerald wash, not Clean\'s white one that faded the enlarged marbles', () => {
    expect(r).toMatch(/--sp-ui-pl-dim:\s*rgba\(3,\s*20,\s*14,\s*0\.38\)/);
  });

  it('enlarged marbles wear the frame\'s gold bezel (4 px #E3B43C + 1.8 px #9A7420), not Clean\'s grey edge and white ring', () => {
    expect(r).toMatch(/--sp-ui-pl-copy-edge:\s*0\b/);
    expect(r).toMatch(/--sp-ui-pl-copy-shadow:\s*0 0 0 4px #E3B43C,\s*0 0 0 5\.8px #9A7420/);
  });

  it('enlarged marbles are drawn at full size and colour: the 0.86 gem shrink does not apply to them', () => {
    expect(choicesRegal('.pl-copy > .gb-marble')).toMatch(/--gem-scale:\s*1\b/);
  });

  it('enlarged move targets and their lines are gold, as in the Regal frames', () => {
    expect(r).toMatch(/--sp-ui-pl-line:\s*#F8C42E/);
    expect(r).toMatch(/--sp-ui-pl-copy-target-edge:\s*3px solid #F8C42E/);
    expect(r).toMatch(/--sp-ui-pl-copy-target-bg:\s*rgba\(248,\s*196,\s*46,\s*0\.3\)/);
    expect(r).toMatch(/--sp-ui-pl-copy-target-shadow:\s*0 0 0 1\.5px #9A7420/);
  });

  it('check:layout runs the crowded-picker case in all 5 themes', () => {
    const src = readFileSync(join(root, 'scripts/layout-geometry.mjs'), 'utf8');
    expect(src).toMatch(/const THEMES = \['clean', 'none', 'retro', 'christmas', 'regal'\]/);
    expect(src).toMatch(/new DOMMatrix\(getComputedStyle\(m\)\.transform\)\.a/);
  });
});
