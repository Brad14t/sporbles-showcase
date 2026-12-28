import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transform } from 'lightningcss';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, parseTheme, themeAssets } from '../src/app/theme/themes';
import { HAS_DESIGN, itDesign } from './helpers/designExport';

const css = readFileSync(join(__dirname, '..', 'src', 'app', 'theme', 'tokens.css'), 'utf8');
const MARBLES = ['red', 'orange', 'lemon', 'lime', 'cyan', 'royal', 'magenta', 'brown'];

/** Declarations outside comments, as [property, value]. */
function declarations(src: string): [string, string][] {
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...noComments.matchAll(/(--sp-[\w-]+)\s*:\s*([^;]*);/g)].map((m) => [m[1]!, m[2]!.trim()]);
}

describe('theme system (phase-3-ui §2.4)', () => {
  it('theme: default is clean', () => {
    expect(DEFAULT_THEME).toBe('clean');
    expect(THEMES).toEqual(['none', 'clean', 'retro', 'christmas', 'regal']); // picker order (Q12, regal.md §5)
  });

  it('theme: parseTheme rejects unknown values', () => {
    for (const t of THEMES) expect(parseTheme(t)).toBe(t);
    for (const bad of ['', 'Clean', 'dark', null, undefined, 3, {}]) expect(parseTheme(bad)).toBe('clean');
  });

  it('theme: none and clean share the deck', () => {
    expect(themeAssets('none').deck).toBe('none-clean');
    expect(themeAssets('clean').deck).toBe('none-clean');
    expect(themeAssets('retro').deck).toBe('retro');
    expect(themeAssets('christmas').deck).toBe('christmas');
  });

  it('regal: parseTheme keeps regal; theme-color is the emerald background', () => {
    expect(parseTheme('regal')).toBe('regal');
    expect(themeAssets('regal').themeColor).toBe('#0B3A2C');
  });

  it('theme: kill words and start words per theme', () => {
    expect([themeAssets('none').killWord, themeAssets('none').startWord]).toEqual([null, null]);
    expect([themeAssets('clean').killWord, themeAssets('clean').startWord]).toEqual([null, null]);
    expect([themeAssets('retro').killWord, themeAssets('retro').startWord]).toEqual(['K.O.!', 'GO!']);
    expect([themeAssets('christmas').killWord, themeAssets('christmas').startWord]).toEqual(['NAUGHTY!', 'SLEIGH!']);
    expect(THEMES.map((t) => themeAssets(t).killMarker)).toEqual(['gravestone', 'gravestone', 'tombstone', 'present', 'crown']); // Regal: a cracked gold crown (plan Task 9)
    for (const t of THEMES) expect(themeAssets(t).themeColor).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('theme: tokens.css defines every --sp-marble-* once and identically under every data-theme', () => {
    const decls = declarations(css);
    for (const m of MARBLES) {
      const defs = decls.filter(([p]) => p === `--sp-marble-${m}`);
      expect(defs, m).toHaveLength(1); // only in :root, so no data-theme can override it
    }
    expect(css.indexOf('--sp-marble-red')).toBeLessThan(css.indexOf('[data-theme='));
  });

  it('theme: tokens.css has no --sp-card-face value that is a sentence', () => {
    const faces = declarations(css).filter(([p]) => p === '--sp-card-face').map(([, v]) => v);
    for (const v of faces) expect(v).not.toMatch(/same deck as No theme/);
  });

  it('theme: tokens.css minifies without errors, as vite build does', () => {
    // lightningcss is the minifier vite 8 runs on build (a vite dependency, not a new package).
    expect(() => transform({ filename: 'tokens.css', code: Buffer.from(css), minify: true })).not.toThrow();
  });
});

/** Plain colour values (hex / rgb[a]) of one [data-theme] block, as a map. */
function colourBlock(src: string, theme: string): Map<string, string> {
  const start = src.indexOf(`[data-theme="${theme}"] {`);
  if (start < 0) return new Map();
  const body = src.slice(start, src.indexOf('}', start));
  const plain = /^(#[0-9A-Fa-f]{3,8}|rgba?\([^)]*\))$/;
  return new Map(declarations(body).filter(([p, v]) => p.startsWith('--sp-color-') && plain.test(v)));
}

describe('Regal tokens and font (docs/themes/regal.md §2)', () => {
  const docs = !HAS_DESIGN ? '' : readFileSync(join(__dirname, '..', 'docs', 'design', 'tokens', 'tokens.css'), 'utf8');

  itDesign('regal tokens match docs/design/tokens/tokens.css', () => {
    for (const theme of ['none', 'clean', 'retro', 'christmas', 'regal']) {
      const want = colourBlock(docs, theme);
      expect(want.size, theme).toBeGreaterThan(0);
      expect(colourBlock(css, theme), theme).toEqual(want);
    }
    const app = declarations(css.slice(css.indexOf('[data-theme="regal"] {')));
    expect(app).toContainEqual(['--sp-font-display', "'Cinzel', Georgia, serif"]);
    expect(app).toContainEqual(['--sp-font-card-index', "'Cinzel', Georgia, serif"]);
  });

  it('fonts: Cinzel declared and files exist', () => {
    const dir = join(__dirname, '..', 'src', 'app', 'fonts');
    const fonts = readFileSync(join(dir, 'fonts.css'), 'utf8');
    const faces = fonts.match(/@font-face\s*{[^}]*'Cinzel'[^}]*}/g) ?? [];
    expect(faces).toHaveLength(2);
    for (const f of faces) expect(f).toMatch(/font-weight:\s*400 900;/);
    for (const sub of ['latin', 'latin-ext']) {
      expect(fonts).toContain(`./cinzel-400-900-${sub}.woff2`);
      expect(existsSync(join(dir, `cinzel-400-900-${sub}.woff2`)), sub).toBe(true);
    }
    expect(readFileSync(join(dir, 'LICENSES', 'Cinzel.txt'), 'utf8')).toMatch(/SIL Open Font License, Version 1\.1/);
  });
});
