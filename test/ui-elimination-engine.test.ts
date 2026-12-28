// Task 6.1: the elimination animation engine, ported from the six animation pages embedded in the 18 frames
// (DESIGN-SPEC §6.F Eliminations). It builds one elimination as keyframes + HTML in board units. Pure.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildElimination } from '../src/ui/screens/18-eliminations/animation';
import { ELIMINATIONS } from '../src/ui/logic/eliminationTiming';
import { itDesign } from './helpers/designExport';

const TYPES = [1, 2, 3, 4, 5, 6] as const;
const THEMES = ['none', 'clean', 'retro', 'christmas'] as const;
const base = { id: 'e1', type: 1 as const, theme: 'clean' as const, A: { x: 100, y: 300 }, V: { x: 160, y: 300 }, H: { x: 105, y: 340 }, attacker: '#FF8A00', victim: '#7CE800', reduced: false, startAt: 0, speed: 1 };

/** The stops of one keyframes rule, in order: [percent, declarations]. */
function stops(css: string, name: string): [number, string][] {
  const m = new RegExp(`@keyframes ${name}\\{(.*?)\\}\\}`).exec(css);
  if (!m) throw new Error(`no @keyframes ${name}`);
  return [...m[1]!.matchAll(/([\d.]+)%\{([^}]*)/g)].map((x) => [Number(x[1]), x[2]!]);
}
const last = (css: string, name: string) => stops(css, name).at(-1)![1];

describe('elimination engine (DESIGN-SPEC §6.F)', () => {
  it('R-15.1: all 6 eliminations build in all 4 themes, each with its comic word', () => {
    for (const type of TYPES) {
      for (const theme of THEMES) {
        const b = buildElimination({ ...base, type, theme });
        expect(b.html).toContain(`>${ELIMINATIONS[type].word}</text>`);
        expect(b.done).toBe(ELIMINATIONS[type].ms);
      }
    }
  });

  it('Regal (plan Task 9): the same six engines with gem marbles in a gold bezel; Th has a 5th (Regal) value: ink #111, 1 px #C9B98F spot edges', () => {
    for (const type of TYPES) {
      const regal = buildElimination({ ...base, type, theme: 'regal' });
      const clean = buildElimination({ ...base, type, theme: 'clean' });
      // Same timing and keyframes as Clean: only the values the theme picks differ.
      expect(regal.css, String(type)).toEqual(clean.css);
      expect(regal.done).toBe(clean.done);
      // The marbles are gems in the frames' gold bezel (eliminations--*--regal.html), not Clean grey-edged marbles.
      expect(regal.html, String(type)).toContain('0 0 0 1.5px #E3B43C, 0 0 0 2.2px #9A7420');
      expect(regal.html, String(type)).not.toContain('border:1.5px solid rgba(17,17,17,0.5)');
      // Ink: Regal draws the effects' outlines in #111, as its frames do, not Clean #1B2333.
      expect(regal.html, String(type)).not.toContain('#1B2333');
      expect(regal.html, String(type)).toContain('#111');
    }
  });

  it('Regal Th: a 4-argument pick takes the Clean value mapped to Regal (the generated effects file has no hand edits)', () => {
    const regal = buildElimination({ ...base, type: 2, theme: 'regal' });
    // Spot edges in the frames: 1 px #C9B98F (Clean: 1.5 px #D9D6CE).
    expect(regal.html).toContain('#C9B98F');
    expect(regal.html).not.toContain('#D9D6CE');
  });

  itDesign('every Regal frame draws the same values (eliminations--<name>--regal.html has the gem bezel, #111 ink and #C9B98F edges)', () => {
    for (const name of ['lightning', 'tnt', 'fireball', 'anvil', 'blade', 'vortex']) {
      const frame = readFileSync(join(__dirname, '..', 'docs', 'design', 'screens', '18-eliminations', `eliminations--${name}--regal.html`), 'utf8').replaceAll('&quot;', '"').replaceAll('&#x27;', "'");
      expect(frame, name).toContain('#E3B43C');
      expect(frame, name).toContain('#C9B98F');
      expect(frame, name).toContain('#111');
    }
  });

  it('C-178: it ends like a kill: the victim at its base slot at normal size, the attacker back on its space', () => {
    for (const type of TYPES) {
      const b = buildElimination({ ...base, type });
      expect(last(b.css, 'e1el_vic')).toContain('translate(-55.00px,40.00px)'); // H − V
      expect(last(b.css, 'e1el_vic')).toMatch(/scale\(1\.000,1\.000\)/);
      expect(last(b.css, 'e1el_atk')).toContain('translate(0.00px,0.00px)');
      expect(last(b.css, 'e1el_atk')).toMatch(/scale\(1\.000,1\.000\)/);
    }
  });

  it('DESIGN-SPEC §6.F: the board dims to 25 % and attacker and victim grow to 2.5×', () => {
    const b = buildElimination(base);
    expect(stops(b.css, 'e1el_dim').map((s) => s[1])).toContain('opacity:0.25');
    expect(stops(b.css, 'e1el_atk').some((s) => /scale\(2\.500,2\.500\)/.test(s[1]))).toBe(true);
    expect(stops(b.css, 'e1el_vic').some((s) => /scale\(2\.500,2\.500\)/.test(s[1]))).toBe(true);
  });

  it('C-179 / DESIGN-SPEC §14.5: a later start skips the wind-up and the speed-up shortens the whole effect', () => {
    const b = buildElimination({ ...base, startAt: 1000, speed: 0.8 });
    expect(b.html).toContain('animation:e1el_vic 2560ms linear -800ms 1 both'); // 3200 × 0.8, starting 1000 × 0.8 in
    expect(b.shownMs).toBe((3200 - 1000) * 0.8);
  });

  it('Reduce Motion: no dim or effect; the victim fades out on its space and in at base, 300 ms each', () => {
    const b = buildElimination({ ...base, reduced: true });
    expect(b.css).not.toContain('e1el_dim');
    expect(b.html).not.toContain('KRAKOOM!');
    const v = stops(b.css, 'e1el_vic');
    expect(v.some((s) => s[1].startsWith('opacity:0;'))).toBe(true);
    expect(v.at(-1)![1]).toContain('opacity:1;transform:translate(-55.00px,40.00px)');
    expect(b.done).toBe(900);
  });

  it('two eliminations at once (a 7) never share keyframe names', () => {
    const a = buildElimination({ ...base, id: 'a' });
    const b = buildElimination({ ...base, id: 'b', type: 4 });
    const names = (css: string) => [...css.matchAll(/@keyframes (\S+?)\{/g)].map((m) => m[1]!).filter((n) => n !== 'sp_spin');
    const inA = new Set(names(a.css));
    expect(names(b.css).filter((n) => inA.has(n))).toEqual([]);
  });
});
