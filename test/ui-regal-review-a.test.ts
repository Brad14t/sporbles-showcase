// Regal plan Checkpoint A (Opus review of Tasks 1–5, 2026-12-15): fixes for its findings, each test-first.
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BoardMarble } from '../src/ui/components/Marble/Marble';
import { HAS_DESIGN } from './helpers/designExport';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Declarations of every rule whose selector list has a selector that is exactly `sel`. */
const rule = (css: string, sel: string): string =>
  css
    .split('}')
    .map((r) => r.split('{'))
    .filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel))
    .map(([, d]) => d ?? '')
    .join(';');

describe('Regal review A fixes', () => {
  it('C1: the gem shrink is part of the marble transform, after its translate, so the gem stays centred on its spot', () => {
    const html = renderToStaticMarkup(createElement(BoardMarble, { color: 'Lime', size: 14, at: { x: 100, y: 50 } }));
    expect(html).toContain('transform:translate(93px, 43px) scale(var(--gem-scale, 1))');
    const css = read('src/ui/components/Marble/marble.css');
    // The separate `scale` property applies before `transform` and would shrink the translate too (gems 45 px off).
    expect(css).not.toMatch(/(^|[;{\s])scale:/);
    expect(rule(css, '[data-theme="regal"] .gb-marble')).toMatch(/--gem-scale:\s*0\.86/);
  });

  it('I1: until Task 7 styles them, every ivory surface reads in ink in Regal (no cream text on ivory)', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.css') ? [join(d, e.name)] : []));
    // Base rules (not theme-scoped) that paint the surface colour.
    const surfaces = walk(join(root, 'src', 'ui')).flatMap((f) =>
      [...read(f.slice(root.length + 1).split(sep).join('/')).matchAll(/([^{}]+)\{([^}]*)\}/g)]
        .filter((m) => /background:\s*var\((--sp-ui-gb-modal-bg, )?var\(--sp-color-surface\)/.test(m[2]!) || /background:\s*var\(--sp-color-surface\)/.test(m[2]!))
        .flatMap((m) => m[1]!.split(',').map((s) => s.trim().replace(/\s+/g, ' ')))
        .filter((s) => !s.startsWith('[data-theme') && !s.startsWith('@')),
    );
    // Regal already restyles these (Tasks 3–4).
    const styled = new Set(['.gb-hand', '.gb-alarm', '.gb-pill', '.st-card', '.st-theme', '.gb-round', '.st-switch span', '.st-color', '.sp-confirm-safe', '.mm-input', '.mm-tile', '.mm-settings', '.ai-mode', '.ai-stepper', '.ai-diffs', '.lw-chip', '.lw-mode', '.lw-leave', '.lw-addbot', '.lw-level-pill', '.lm-row', '.lm-length-value', '.lbd-chip', '.lbd-card']); // + Task 7b: dark panels; Task 7d: Hall of Fame cards // + Task 7a: Main Menu
    const tokens = read('src/ui/screens/screen-tokens.css');
    const block = /\[data-theme="regal"\] :is\(([^)]*)\)\s*\{([^}]*)\}/.exec(tokens);
    expect(block).not.toBeNull();
    const listed = block![1]!.split(',').map((s) => s.trim());
    for (const s of surfaces) if (!styled.has(s)) expect(listed, s).toContain(s);
    expect(block![2]).toMatch(/--sp-color-text:\s*#13241D/);
    expect(block![2]).toMatch(/--sp-color-text-muted:\s*#4C5E53/);
  });

  it('I2: Retro picker tile names are 7 px, as in the replaced Retro picker frame (they overflowed the 3-column tiles at 10 px)', () => {
    expect(rule(read('src/ui/screens/03-settings/settings.css'), '[data-theme="retro"] .st-theme-name')).toMatch(/font:\s*7px 'Press Start 2P'/);
    if (HAS_DESIGN) expect(readFileSync(join(root, 'docs/design/screens/03-settings/settings--theme-picker--retro.html'), 'utf8')).toContain('font-size: 7px');
  });

  it('M1: Regal defines --sp-color-surface-2 (the reconnect spinner ring and offline pill use it)', () => {
    expect(rule(read('src/ui/screens/screen-tokens.css'), '[data-theme="regal"]')).toMatch(/--sp-color-surface-2:\s*#11483A/);
  });
});
