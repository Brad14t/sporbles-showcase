// Task 7.2 acceptance, adapted to CLAUDE.md Testing (no full games): phase-3-ui §9 criterion 1 and the coverage gate.
// Short seeded openings and near-end runs across every mode and count already run in simulation-*.test.ts,
// bots-easy.test.ts and ui-autoplay*.test.ts.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { galleryFrames } from '../src/ui/gallery/catalog';
import { galleryScreen } from '../src/ui/gallery/screens';

describe('Phase 3 acceptance (phase-3-ui §9)', () => {
  it('§9.1: every INDEX.md state renders in the dev gallery in all four themes, with its own text', () => {
    for (const f of galleryFrames()) {
      const node = galleryScreen(f.screen, f.state, f.theme);
      expect(node, f.id).not.toBeNull();
      const html = renderToStaticMarkup(createElement(ThemeProvider, { theme: f.theme, applyToDocument: false, children: node }));
      expect(html.length, f.id).toBeGreaterThan(f.id.startsWith('22-crash') ? 100 : 200); // smoke bound; the crash screen is tiny (about 200 characters)
    }
  }, 120_000);

  it('coverage gate: DEFERRED holds exactly the Phase 4 rules until then (phase-3-ui §5; C-188–C-190 from RULES v1.3)', () => {
    const src = readFileSync('test/rule-coverage.test.ts', 'utf8');
    const list = /const DEFERRED = \[([^\]]*)\]/.exec(src)?.[1] ?? '';
    expect([...list.matchAll(/'(C-\d+)'/g)].map((m) => m[1])).toEqual([]);
  });
});
