import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractArt } from '../scripts/gen-board-art';
import { FRAME_KEYS, frameFile, parseFrame } from '../scripts/gen-board-fixtures';
import { BOARD_ART } from '../src/ui/components/Board/art';
import { BOARD_FIXTURES } from '../src/ui/fixtures/board';
import { itDesign } from './helpers/designExport';

describe('09 art and gallery fixtures come from the frames (Task 4.5)', () => {
  itDesign('board art: art.ts equals what scripts/gen-board-art.ts takes from the 09 frames', () => {
    expect(BOARD_ART).toEqual(extractArt());
  });

  itDesign('gallery fixtures: board.ts equals what scripts/gen-board-fixtures.ts reads from each 09 frame and each Step 5 board frame', () => {
    for (const s of FRAME_KEYS) {
      const html = readFileSync(frameFile(s), 'utf8');
      expect(BOARD_FIXTURES[s], s).toEqual(parseFrame(html));
    }
  });

  it('R-2.1: each fixture draws a marble on a real spot of its board', () => {
    for (const f of Object.values(BOARD_FIXTURES)) {
      // Not 4 per seat: the 3-, 5-, 6- and 7-player frames draw a fifth marble for some seats (a frame slip,
      // reported to Blake); the fixture copies the frame.
      for (const m of f.marbles) if (m.loc.kind === 'track') expect(m.loc.index).toBeLessThan(18 * f.n);
    }
  });
});

describe('Regal board, gems and turn bar (docs/themes/regal.md §1, 09 --regal frames)', () => {
  const css = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  /** Declarations of every rule whose selector list has a selector that is exactly `sel`. */
  const rule = (src: string, sel: string): string =>
    src
      .split('}')
      .map((r) => r.split('{'))
      .filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel))
      .map(([, d]) => d ?? '')
      .join(';');
  const tokens = css('ui/screens/screen-tokens.css');
  /** The value of a --sp-ui-* token in the last [data-theme="regal"] block that sets it. */
  const regal = (name: string): string | undefined => {
    let v: string | undefined;
    for (const m of tokens.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!m[1]!.split(',').some((s) => s.trim() === '[data-theme="regal"]')) continue;
      const d = new RegExp(`${name}:\\s*([^;]+);`).exec(m[2]!);
      if (d) v = d[1]!.trim();
    }
    return v;
  };

  it('board art: the Regal backdrop is the ivory board in an emerald rim between gold lines, with gold beads', () => {
    const b = BOARD_ART.backdrop.regal;
    expect(b).toContain('stop-color="#FBF7EC"');
    expect(b).toContain('stroke="#0B3A2C" stroke-width="13"');
    expect(b.match(/stroke="#E3B43C"/g)).toHaveLength(2);
    expect(b.match(/fill="#F8C42E"/g)!.length).toBeGreaterThan(60);
    expect(BOARD_ART.regalMedallion).toContain('r="44" fill="#0B3A2C" stroke="#E3B43C"');
    expect(BOARD_ART.regalCrown).toMatch(/^<svg/);
  });

  it('Regal marbles are gems in a gold bezel (1.5 px #E3B43C + 0.7 px #9A7420), drawn at 0.86 × the hole', () => {
    const d = rule(css('ui/components/Marble/marble.css'), '[data-theme="regal"] .gb-marble');
    expect(d).toMatch(/box-shadow:\s*0 0 0 1\.5px #E3B43C, 0 0 0 2\.2px #9A7420/);
    expect(d).toMatch(/--gem-scale:\s*0\.86/);
    expect(d).toMatch(/radial-gradient\(circle at 34% 28%/);
  });

  it('Regal selection: picked = white outline 2 px out; playable = gold dashed; move target = gold ring and soft gold fill; kill = garnet', () => {
    const m = css('ui/components/Marble/marble.css');
    // Blake iPhone 2026-12-15 A: the 2 px outlines merged into the bezel; both are now rings drawn on ::after (test/ui-regal-highlights.test.ts).
    expect(rule(m, '[data-theme="regal"] .gb-marble[data-ring="picked"]::after')).toMatch(/background:\s*#FFFFFF/);
    expect(rule(m, '[data-theme="regal"] .gb-marble[data-ring]::after')).toMatch(/#F8C42E/);
    expect(regal('--sp-ui-pl-target')).toBe('3px solid #F8C42E');
    expect(regal('--sp-ui-pl-target-fill')).toBe('rgba(248,196,46,0.28)');
    // Kill targets draw in --sp-color-kill, which Regal sets to garnet (tokens.css, Task 1).
    expect(rule(css('ui/screens/10-card-choices/card-choices.css'), '.pl-spot[data-kind="kill"] .pl-target')).toContain('3px solid var(--sp-color-kill)');
    expect(css('app/theme/tokens.css').slice(css('app/theme/tokens.css').indexOf('[data-theme="regal"]'))).toMatch(/--sp-color-kill:\s*#C8102E;/);
  });

  it('Regal board spaces: carved holes, gold-ring spots with a marble-colour band, gold trays', () => {
    const b = css('ui/components/Board/board.css');
    expect(rule(b, '[data-theme="regal"] .gb-hole')).toContain('#E4D9BF');
    expect(rule(b, '[data-theme="regal"] .gb-ring')).toMatch(/radial-gradient\(circle, #E4D9BF 0 42%, var\(--m\) 46% 70%, #E3B43C 74%\)/);
    expect(rule(b, '[data-theme="regal"] .gb-board > .gb-base')).toMatch(/background:\s*#EFE6D0/);
  });

  it('Regal turn bar: gold-leaf current pill with a mini crown; emerald pills with a gold edge', () => {
    const t = css('ui/components/TurnBar/turn-bar.css');
    expect(rule(t, '[data-theme="regal"] .gb-pill-now')).toMatch(/linear-gradient\(180deg, #FFE48A, #F8C42E 45%, #E3B43C\)/);
    expect(rule(t, '[data-theme="regal"] .gb-crown')).toMatch(/display:\s*block/);
    expect(rule(t, '[data-theme="regal"] .gb-pill')).toMatch(/border:\s*1\.5px solid #E3B43C/);
  });

  it('Regal middle row and hand: emerald medallion buttons and an emerald velvet hand tray with a gold edge', () => {
    expect(rule(css('ui/screens/09-game-board/game-board.css'), '[data-theme="regal"] .gb-round')).toMatch(/border:\s*2px solid #E3B43C/);
    expect(rule(css('ui/components/HandBox/hand-box.css'), '[data-theme="regal"] .gb-hand')).toMatch(/radial-gradient\(ellipse at 50% 0%, #17604B, #0B3A2C 60%, #082C21\)/);
  });
});
