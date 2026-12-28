import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type ThemeId } from '../src/app/theme/themes';
import { CATALOG, galleryFrames, PRE_REGAL, themesOf } from '../src/ui/gallery/catalog';
import { itDesign } from './helpers/designExport';

const design = join(__dirname, '..', 'docs', 'design');

interface IndexRow {
  states: string[];
  /** state → its themes; a state not named in a "clean only:" clause has every theme in the row's base list. */
  themes: Map<string, ThemeId[]>;
}

/**
 * The INDEX.md Screens table: ID → states and each state's themes, for rows with a numeric ID. The Themes cell is
 * "none, clean, retro, christmas" or, with states drawn in Clean only (patch-2), "none, clean, retro, christmas; clean only: a, b".
 */
function indexRows(): Map<string, IndexRow> {
  const lines = readFileSync(join(design, 'INDEX.md'), 'utf8')
    .split('\n')
    .filter((l) => /^\| \d\d \|/.test(l));
  return new Map(
    lines.map((l) => {
      const cells = l.split('|').map((c) => c.trim());
      const states = cells[4]!.split(',').map((s) => s.trim());
      const [base, ...clauses] = cells[5]!.split(';').map((s) => s.trim());
      const baseThemes = base!.split(',').map((s) => s.trim()) as ThemeId[];
      const themes = new Map<string, ThemeId[]>(states.map((s) => [s, baseThemes]));
      for (const c of clauses) {
        const also = /^regal also: (.+)$/.exec(c);
        if (also) {
          for (const s of also[1]!.split(',').map((x) => x.trim())) themes.set(s, [...themes.get(s)!, 'regal']);
          continue;
        }
        const m = /^(none|clean|retro|christmas) only: (.+)$/.exec(c);
        if (!m) throw new Error(`INDEX Themes cell not understood: ${cells[5]}`);
        for (const s of m[2]!.split(',').map((x) => x.trim())) themes.set(s, [m[1] as ThemeId]);
      }
      return [cells[1]!, { states, themes }];
    }),
  );
}

describe('dev gallery (phase-3-ui §2.4)', () => {
  itDesign('gallery: catalog has every INDEX.md screen and state, each in the themes its INDEX row names (patch-2)', () => {
    const index = indexRows();
    expect(index.size).toBe(23);
    expect(CATALOG.map((e) => e.screen.slice(0, 2))).toEqual([...index.keys()]);
    for (const e of CATALOG) {
      const row = index.get(e.screen.slice(0, 2))!;
      expect(e.states, e.screen).toEqual(row.states);
      for (const s of e.states) expect(themesOf(e, s), `${e.screen}/${s}`).toEqual(row.themes.get(s));
    }

    const frames = galleryFrames();
    const total = CATALOG.reduce((n, e) => n + e.states.reduce((m, s) => m + themesOf(e, s).length, 0), 0);
    expect(frames).toHaveLength(total);
    expect(new Set(frames.map((f) => f.id)).size).toBe(frames.length);
    // Each frame has its design source: screens/<NN>-<slug>/<slug>--<state>--<theme>.html
    for (const f of frames) expect(existsSync(join(design, 'screens', f.screen, `${f.design}.html`)), f.design).toBe(true);
  });

  it('gallery (patch-2): the 13 Clean-only states show in Clean only; screen 23 shows its 5 states in all themes; Regal has all 117', () => {
    const frames = galleryFrames();
    const cleanOnly = frames.filter((f) => f.screen !== '23-notice' && PRE_REGAL.includes(f.theme) && !PRE_REGAL.every((t) => frames.some((g) => g.screen === f.screen && g.state === f.state && g.theme === t)));
    expect(cleanOnly).toHaveLength(13);
    expect(cleanOnly.every((f) => f.theme === 'clean')).toBe(true);
    const notice = frames.filter((f) => f.screen === '23-notice');
    expect(notice).toHaveLength(5 * (PRE_REGAL.length + 1)); // the 4 older themes and Regal (plan Task 7a)
    // Regal draws every state, the Clean-only ones too (117 frames, handoff §7).
    expect(frames.filter((f) => f.theme === 'regal')).toHaveLength(117);
    expect([...new Set(notice.map((f) => f.state))]).toEqual(['rematch-cancelled', 'updating', 'cant-join', 'connecting', 'rematch-waiting']);
  });
});
