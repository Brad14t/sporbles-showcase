// Recent plays / Everyone's hands mini cards (16): every marble colour gets a visible card on the sheet's rows
// (Blake's iPhone check, 2026-12-05: a Lemon player's mini card didn't show — pale yellow on a near-white row).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLORS } from '../src/lobby/colorFight';
import { THEMES } from '../src/app/theme/themes';
import { contrast, miniCardEdge, SHEET_ROWS } from '../src/ui/logic/miniCard';

describe('16 mini cards (DESIGN-SPEC §6.F Moves)', () => {
  it('DESIGN-SPEC §6.F: every marble colour gets a mini card edge with at least 3:1 contrast on both row shades, in every theme', () => {
    for (const theme of THEMES) {
      for (const color of COLORS) {
        const edge = miniCardEdge(theme, color);
        for (const row of SHEET_ROWS[theme]) expect(contrast(edge, row), `${theme} ${color} ${edge} on ${row}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('DESIGN-SPEC §6.F: the row colours used here are the sheet tokens (screen-tokens.css)', () => {
    const css = readFileSync('src/ui/screens/screen-tokens.css', 'utf8').split('\r\n').join('\n');
    const block = (sel: string) => css.split(sel).slice(1).join(sel);
    const tok = (name: string, sel: string) => new RegExp(`--sp-ui-sh-${name}: (#[0-9A-Fa-f]{6})`).exec(block(sel))?.[1] ?? new RegExp(`--sp-ui-sh-${name}: (#[0-9A-Fa-f]{6})`).exec(block(':root {'))![1]!;
    const rows = (sel: string) => [tok('row', sel).toUpperCase(), tok('row-alt', sel).toUpperCase()];
    expect(SHEET_ROWS.retro.map((x) => x.toUpperCase())).toEqual(rows('[data-theme="retro"] {\n  --sp-ui-sh-bg'));
    expect(SHEET_ROWS.regal.map((x) => x.toUpperCase())).toEqual(['#FFFFFF', '#FFFFFF']); // Regal's sheet rows are white (screen-tokens.css, Task 11)
    expect(SHEET_ROWS.clean.map((x) => x.toUpperCase())).toEqual(['#FFFFFF', '#F1EFEA']);
  });
});
