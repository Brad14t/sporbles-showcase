import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings, TOGGLE_ROWS, toggleDesc } from '../src/app/settings';
import { KEYS } from '../src/app/storage';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { THEMES, type ThemeId } from '../src/app/theme/themes';
import { SAMPLE_PROFILE } from '../src/ui/fixtures/menu';
import { galleryFrames } from '../src/ui/gallery/catalog';
import { canCreateOrJoin, joinCodeInput, joinLocal, rejoinBox } from '../src/ui/logic/menu';
import { Settings } from '../src/ui/screens/03-settings/Settings';
import { JOIN_COPY, MENU_COPY } from '../src/ui/screens/copy';

/** In-memory Storage fake. */
function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe('settings (DESIGN-SPEC §6.C, phase-3-ui §2.4, Q9, Q12)', () => {
  it('settings: defaults (theme clean, toggles per DESIGN-SPEC 03)', () => {
    expect(DEFAULT_SETTINGS).toEqual({ theme: 'clean', color: null, lastMove: true, sound: true, music: true });
    expect(loadSettings(memoryStore())).toEqual(DEFAULT_SETTINGS);
    expect(TOGGLE_ROWS.map((r) => [r.id, r.title, r.default])).toEqual([
      ['lastMove', 'Highlight last move', true],
      ['sound', 'Sound effects', true],
      ['music', 'Music', true],
    ]);
  });

  it('settings: each toggle description follows its value (descOn / descOff)', () => {
    const music = TOGGLE_ROWS.find((r) => r.id === 'music')!;
    expect(toggleDesc(music, true)).toBe('Music plays in the menu, pre-lobby and in game (coming soon)');
    expect(toggleDesc(music, false)).toBe('All music is off (coming soon)');
  });

  it('Q9: Sound effects and Music say "(coming soon)" on and off; Highlight last move does not (Blake, 2026-12-03)', () => {
    for (const r of TOGGLE_ROWS) {
      const soon = r.id !== 'lastMove';
      expect(r.descOn.endsWith(' (coming soon)'), r.id).toBe(soon);
      expect(r.descOff.endsWith(' (coming soon)'), r.id).toBe(soon);
    }
  });

  it('settings: parse rejects bad values', () => {
    const good = { theme: 'retro', color: 'Lime', lastMove: false, sound: true, music: false };
    expect(parseSettings(good)).toEqual(good);
    for (const bad of [
      null,
      42,
      'clean',
      { ...good, color: 'Pink' },
      { ...good, color: undefined },
      { ...good, lastMove: 'yes' },
      { ...good, sound: 1 },
      { theme: 'clean' },
    ]) {
      expect(parseSettings(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('D1 (Blake, 2026-12-15): an unknown saved theme resets only the theme; colour and toggles are kept', () => {
    const good = { theme: 'retro', color: 'Lime', lastMove: false, sound: true, music: false };
    for (const theme of ['midnight', 'Regal', 7, null, undefined]) {
      expect(parseSettings({ ...good, theme }), String(theme)).toEqual({ ...good, theme: 'clean' });
    }
    const store = memoryStore();
    store.setItem(KEYS.settings, '{"version":1,"value":{"theme":"emperor","color":"Royal","lastMove":false,"sound":false,"music":true}}');
    expect(loadSettings(store)).toEqual({ theme: 'clean', color: 'Royal', lastMove: false, sound: false, music: true });
  });

  it('regal: every saved theme loads unchanged, Regal included', () => {
    const base = { color: 'Brown', lastMove: true, sound: false, music: true };
    for (const theme of ['none', 'clean', 'retro', 'christmas', 'regal']) {
      expect(parseSettings({ ...base, theme }), theme).toEqual({ ...base, theme });
    }
  });

  it('settings: saved choices load back; a bad save loads the defaults', () => {
    const store = memoryStore();
    const s = { ...DEFAULT_SETTINGS, theme: 'christmas' as const, color: 'Royal' as const, music: false };
    saveSettings(store, s);
    expect(loadSettings(store)).toEqual(s);
    store.setItem(KEYS.settings, '{"version":1,"value":{"theme":"casino"}}');
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('main menu logic (DESIGN-SPEC §6.B, phase-3-ui §3.2)', () => {
  it('Q15: rejoin box visible iff an unfinished saved game exists', () => {
    expect(rejoinBox(null)).toBeNull();
    expect(rejoinBox({ phase: 'over', mode: '2v2' })).toBeNull();
    expect(rejoinBox({ phase: 'play', mode: '2v2' })).toEqual({ line: '2v2 · vs AI' });
    expect(rejoinBox({ phase: 'pass', mode: '3v3' })).toEqual({ line: '3v3 · vs AI' });
    expect(rejoinBox({ phase: 'play', mode: 'FFA' })).toEqual({ line: 'Free-for-all · vs AI' });
  });

  it('R-3.4: Create and Join stay disabled while the name is blank', () => {
    expect(canCreateOrJoin('')).toBe(false);
    expect(canCreateOrJoin('   ')).toBe(false);
    expect(canCreateOrJoin('Jo')).toBe(true);
  });

  it('DESIGN 02: the join code keeps letters only, uppercased, at most 4', () => {
    expect(joinCodeInput('kq')).toEqual({ code: 'KQ', canJoin: false });
    expect(joinCodeInput('k1q-w z')).toEqual({ code: 'KQWZ', canJoin: true });
    expect(joinCodeInput('abcdef')).toEqual({ code: 'ABCD', canJoin: true });
  });

  it('DESIGN §6.B.2: a pasted "#KQWZ" or invite link …/join/<CODE> gives the 4-letter code', () => {
    expect(joinCodeInput('#KQWZ')).toEqual({ code: 'KQWZ', canJoin: true });
    expect(joinCodeInput('https://your-worker-name.example.dev/join/kqwz')).toEqual({ code: 'KQWZ', canJoin: true });
    expect(joinCodeInput('Join my game: https://x.dev/join/ABCD ')).toEqual({ code: 'ABCD', canJoin: true });
  });

  it('phase-3-ui §1: every join code says online games are coming, in Phase 3 (no server; Blake, 2026-12-03)', () => {
    expect(joinLocal('KQWZ')).toBe('coming-soon');
    expect(joinLocal('ABCD')).toBe('coming-soon');
    for (const t of THEMES) expect(JOIN_COPY[t].errors['coming-soon'], t).toMatch(/Play vs AI/);
  });

  it('R-3.1: the Retro and Christmas taglines name 3–8 players, as the rulebook does (Blake, 2026-12-03)', () => {
    for (const t of THEMES) {
      const tagline = MENU_COPY[t].tagline;
      if (tagline) expect(tagline, t).toMatch(/^3–8 players/i);
    }
    expect(MENU_COPY.retro.tagline).not.toBeNull();
    expect(MENU_COPY.christmas.tagline).not.toBeNull();
  });

});

describe('Settings theme picker tiles per host theme (design 00aa802, DESIGN-SPEC §6.C)', () => {
  const css = readFileSync(new URL('../src/ui/screens/03-settings/settings.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  /** Declarations of every rule whose selector list has a selector that is exactly `sel`. */
  const rule = (sel: string): string =>
    css
      .split('}')
      .map((r) => r.split('{'))
      .filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel))
      .map(([, d]) => d ?? '')
      .join(';');

  it('Retro: tile names are pixel-font capitals', () => {
    const d = rule('[data-theme="retro"] .st-theme-name');
    expect(d).toContain('text-transform: uppercase');
    expect(d).toContain("'Press Start 2P'");
  });

  it('Retro (picker frames replaced 2026-12-15): the selected tile has a neon cyan border and glow', () => {
    const d = rule('[data-theme="retro"] .st-theme[aria-selected="true"]');
    expect(d).toMatch(/border:\s*3px solid #29E6FF/);
    expect(d).toMatch(/box-shadow:\s*0 0 10px #29E6FF/);
  });

  it('Christmas (picker frames replaced 2026-12-15): faint tile edge; the selected tile has a gold border and glow', () => {
    expect(rule('[data-theme="christmas"] .st-theme')).toMatch(/border:\s*2px solid rgba\(255,255,255,0\.25\)/);
    expect(rule('[data-theme="christmas"] .st-theme[aria-selected="true"]')).toMatch(/border:\s*3px solid #F7C948/);
    expect(rule('[data-theme="christmas"] .st-theme[aria-selected="true"]')).toMatch(/box-shadow:[^;]*rgba\(247,201,72,0\.6\)/);
  });

  it('Regal: gold-edged emerald tiles; the selected tile has a bright-gold border, dark-gold line and glow', () => {
    expect(rule('[data-theme="regal"] .st-theme')).toMatch(/border:\s*1\.5px solid rgba\(227,180,60,0\.5\)/);
    expect(rule('[data-theme="regal"] .st-theme')).toMatch(/background:\s*rgba\(6,36,25,0\.8\)/);
    const sel = rule('[data-theme="regal"] .st-theme[aria-selected="true"]');
    expect(sel).toMatch(/border:\s*3px solid #F8C42E/);
    expect(sel).toMatch(/box-shadow:\s*0 0 0 1px #9A7420, 0 0 12px rgba\(248,196,46,0\.5\)/);
  });

  it('No theme and Clean hosts keep the base tile (no host override)', () => {
    for (const t of ['none', 'clean']) expect(css).not.toContain(`[data-theme="${t}"] .st-theme`);
  });

  it('regal.md §5: 3 + 2 grid — 6 columns, each tile spans 2, the 4th tile starts at column 2 (row 2 centred)', () => {
    expect(rule('.st-themes')).toMatch(/grid-template-columns:\s*repeat\(6, minmax\(0, 1fr\)\)/);
    expect(rule('.st-theme')).toMatch(/grid-column:\s*span 2/);
    expect(rule('.st-theme:nth-child(4)')).toMatch(/grid-column:\s*2 \/ span 2/);
  });
});

describe('Settings theme picker markup (regal.md §5)', () => {
  const open = (theme: ThemeId, picked: ThemeId = theme) =>
    renderToStaticMarkup(
      createElement(ThemeProvider, {
        theme,
        applyToDocument: false,
        children: createElement(Settings, { settings: { ...DEFAULT_SETTINGS, theme: picked }, profile: SAMPLE_PROFILE, open: 'theme', onOpen: () => {}, onChange: () => {}, onBack: () => {} }),
      }),
    );
  const tiles = (html: string) => [...html.matchAll(/<button[^>]*role="option"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => ({ tag: m[0].slice(0, m[0].indexOf('>') + 1), body: m[1]! }));

  it('the listbox has 5 options in picker order, each with 3 dots and its name', () => {
    for (const viewer of THEMES) {
      const ts = tiles(open(viewer));
      expect(ts.map((t) => t.body.replace(/<[^>]+>/g, '').replace('✓ ', '').trim()), viewer).toEqual(['No theme', 'Clean', 'Retro', 'Christmas', 'Regal']);
      for (const t of ts) expect(t.body.match(/class="st-dot"/g), viewer).toHaveLength(3);
    }
  });

  it('only the picked tile is aria-selected and has the ✓', () => {
    const ts = tiles(open('christmas', 'regal'));
    expect(ts.map((t) => t.tag.includes('aria-selected="true"'))).toEqual([false, false, false, false, true]);
    expect(ts.map((t) => t.body.includes('✓'))).toEqual([false, false, false, false, true]);
  });

  it("each preview carries the tile's theme; the tile itself has none, so the ring is the viewer's", () => {
    const ts = tiles(open('regal'));
    ts.forEach((t, i) => {
      expect(t.tag).not.toContain('data-theme');
      expect(t.body).toContain(`class="st-theme-preview" data-theme="${THEMES[i]}"`);
    });
  });

  it('gallery: Settings theme-picker has a Regal frame (D2: Regal is selectable from Task 3)', () => {
    const f = galleryFrames().find((x) => x.id === '03-settings/theme-picker/regal');
    expect(f?.design).toBe('settings--theme-picker--regal');
  });
});

