// Regal plan Tasks 7b and 8 (handoff §8): the countdown, kill / home / all-home pops and the new-round card,
// each with its Reduce Motion version. Blake's iPhone check 2026-12-15 C: the countdown was a blank circle and
// the on-screen words did not show.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { wordDuration } from '../src/ui/logic/killMarkers';
import { GiftRain } from '../src/ui/screens/12-kills-and-home/Effects';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\r\n/g, '\n');
/** Declarations of every rule whose selector list has a selector that is exactly `sel`. */
const rule = (css: string, sel: string): string =>
  css.split('}').map((r) => r.split('{')).filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel)).map(([, d]) => d ?? '').join(';');
/** The text of every @media (prefers-reduced-motion: reduce) block, flattened. */
const reduced = (css: string): string => [...css.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map((m) => m[1]).join('\n');
const keyframes = (css: string, name: string): string => new RegExp(`@keyframes ${name}\\s*\\{((?:[^{}]*\\{[^{}]*\\})*)\\s*\\}`).exec(css)?.[1] ?? '';

const gs = read('src/ui/screens/08-game-starting/game-starting.css');
const fx = read('src/ui/screens/12-kills-and-home/kills-and-home.css');
const nr = read('src/ui/screens/09-game-board/new-round.css');
const tokens = read('src/ui/screens/screen-tokens.css');

describe('08 countdown, Regal (handoff §8: Hear ye! → 3 → 2 → 1 → CHARGE!, a gold-ringed emerald medallion)', () => {
  it('title: Cinzel 900 34 px gold on a dark shadow; the numbers Cinzel 900 76 px gold', () => {
    expect(rule(gs, '[data-theme="regal"] .gs-title')).toMatch(/font:\s*900 34px var\(--sp-font-display\)[\s\S]*color:\s*#F8C42E/);
    expect(rule(gs, '[data-theme="regal"] .gs-number')).toMatch(/font:\s*900 76px\/1 var\(--sp-font-display\)/);
    expect(rule(gs, '[data-theme="regal"] .gs-number')).toMatch(/color:\s*#F8C42E/);
    expect(rule(gs, '[data-theme="regal"] .gs-final')).toMatch(/font:\s*900 25px\/1 var\(--sp-font-display\)/);
  });
  it('the dial is painted as an emerald face inside gold rings (not an empty circle): #E3B43C, #9A7420 and a 25% gold halo', () => {
    const d = rule(gs, '[data-theme="regal"] .gs-dial');
    expect(d).toMatch(/width:\s*152px/);
    for (const c of ['#145A45', '#062419', '#E3B43C', '#9A7420', 'rgba(227,180,60,0.25)']) expect(d).toContain(c);
  });
  it('the CHARGE! step keeps the dial (Retro and Christmas drop it, so a blank face showed there)', () => {
    expect(gs).not.toMatch(/\[data-theme="regal"\] \[data-final\] \.gs-dial/);
  });
  it('the number pops in, holds and grows away in its second (cd4: 0.6 → 1.12 → 1 → 1.3)', () => {
    expect(rule(gs, '[data-theme="regal"] .gs-number')).toMatch(/animation-name:\s*gs-regal-pop/);
    const k = keyframes(gs, 'gs-regal-pop');
    expect(k).toMatch(/0%\s*\{[^}]*scale\(0\.6\)[^}]*opacity:\s*0/);
    expect(k).toMatch(/20%\s*\{[^}]*scale\(1\.12\)[^}]*opacity:\s*1/);
    expect(k).toMatch(/100%\s*\{[^}]*scale\(1\.3\)[^}]*opacity:\s*0/);
  });
  it('Reduce Motion: the numbers swap with no scaling (a fade only)', () => {
    expect(reduced(gs)).toMatch(/\.gs \.gs-number, \.gs \.gs-final\s*\{\s*animation:\s*gs-fade 1s ease-out both !important/);
    expect(keyframes(gs, 'gs-fade')).not.toMatch(/scale/);
  });
});

describe('12 kill, home and all-home words, Regal (handoff §3, §8)', () => {
  it('words are gold Cinzel with a dark #062419 stroke: kill 40 px, 7 double kill 26 px, home 22 px, all home 56 px', () => {
    const r = rule(tokens, '[data-theme="regal"]');
    expect(r).toMatch(/--sp-ui-fx-word-font:\s*900 40px\/1 var\(--sp-font-display\)/);
    expect(r).toMatch(/--sp-ui-fx-word:\s*#F8C42E/);
    expect(r).toMatch(/--sp-ui-fx-word-stroke:\s*3px #062419/);
    expect(r).toMatch(/--sp-ui-fx-double-size:\s*26px/);
    expect(r).toMatch(/--sp-ui-fx-home-size:\s*22px/);
    expect(r).toMatch(/--sp-ui-fx-home:\s*#F8C42E/);
    expect(r).toMatch(/--sp-ui-fx-allhome-size:\s*56px/);
    expect(r).toMatch(/--sp-ui-fx-allhome:\s*#F8C42E/);
    expect(r).toMatch(/--sp-ui-fx-word-shadow:\s*0 0 14px rgba\(248,\s*196,\s*46,\s*0\.55\)/);
  });
  it('how long each word stays: kill and 7 double kill 3 s, home stays 2.4 s (its 2.2 s float plays inside), all home 4 s; the other themes keep 2.4 s', () => {
    expect([wordDuration('regal', 'kill'), wordDuration('regal', 'double'), wordDuration('regal', 'home'), wordDuration('regal', 'allhome')]).toEqual([3000, 3000, 2400, 4000]);
    expect(wordDuration('clean', 'kill')).toBe(2400);
    expect(wordDuration('retro', 'allhome')).toBe(2400);
  });
  it('kill pop 3 s, all-home card 4 s (the frames: ko 3s, cardin 4s)', () => {
    expect(rule(fx, '[data-theme="regal"] .gb-board > .fx-word')).toMatch(/animation:\s*fx-ko 3s ease-out both/);
    expect(rule(fx, '[data-theme="regal"] .gb-board > .fx-word[data-kind="allhome"]')).toMatch(/animation:\s*fx-cardin 4s ease-out both/);
    expect(keyframes(fx, 'fx-cardin')).toMatch(/0%\s*\{[^}]*scale\(0\.6\)[^}]*opacity:\s*0/);
  });
  it('Reduce Motion: a kill or home word shows 1.5 s then is gone, with no movement; the all-home card likewise', () => {
    const r = reduced(fx);
    expect(r).toMatch(/\[data-theme="regal"\] \.gb-board > \.fx-word,[^{]*\{\s*animation:\s*fx-fade 1\.5s ease-out both/);
    expect(r).toMatch(/\[data-theme="regal"\] \.gb-board > \.fx-word\[data-kind="allhome"\][^{]*\{[^}]*fx-fade 1\.5s/);
  });
  it('all home: 22 gold coins rain, each falling for 2.2–3.4 s (Christmas keeps its presents)', () => {
    const out = renderToStaticMarkup(createElement(GiftRain, { theme: 'regal' }));
    const coins = [...out.matchAll(/class="hm-coin"[^>]*animation-duration:([\d.]+)s/g)].map((m) => Number(m[1]));
    expect(coins).toHaveLength(22);
    expect(Math.min(...coins)).toBeGreaterThanOrEqual(2.2);
    expect(Math.max(...coins)).toBeLessThanOrEqual(3.4);
    expect(out).not.toContain('🎁');
    expect(renderToStaticMarkup(createElement(GiftRain, { theme: 'christmas' }))).toContain('🎁');
  });
  it('the coins are gold gems (#FFF1B8 → #F8C42E → #9A7420) and Reduce Motion shows none', () => {
    expect(rule(fx, '.hm-gifts > .hm-coin')).toMatch(/radial-gradient\(circle at 35% 30%, #FFF1B8 0 18%, #F8C42E 45%, #9A7420 100%\)/);
    expect(reduced(fx)).toMatch(/\.hm-gifts\s*\{[^}]*display:\s*none/);
  });
});

describe('14 pass heading flash, Regal (handoff §8)', () => {
  const hb = read('src/ui/components/HandBox/hand-box.css');
  it('cream ↔ bright gold with a soft glow, 1.6 s ease-in-out, a loop until a card is picked (data-flash ends)', () => {
    expect(rule(hb, '[data-theme="regal"] .gb-hand-title[data-flash] > .gb-hand-title-text')).toMatch(/animation:\s*gb-regal-passflash 1\.6s ease-in-out infinite/);
    const k = keyframes(hb, 'gb-regal-passflash');
    expect(k).toMatch(/color:\s*#F6EFD9/);
    expect(k).toMatch(/50%\s*\{[^}]*color:\s*#F8C42E[^}]*rgba\(248,\s*196,\s*46,\s*0\.75\)/);
  });
  it('Reduce Motion: steady bright-gold text', () => {
    expect(reduced(hb)).toMatch(/\[data-theme="regal"\] \.gb-hand-title\[data-flash\] > \.gb-hand-title-text\s*\{\s*animation:\s*none;\s*color:\s*#F8C42E/);
  });
  it('check:layout runs the pass heading case in Regal too (no longer left out until Task 8)', () => {
    expect(readFileSync(join(root, 'scripts/layout-geometry.mjs'), 'utf8')).not.toMatch(/THEMES\.filter\(\(t\) => t !== 'regal'\)\) \{ \/\/ Regal's cream/);
  });
});

describe('09 new-round card, Regal (handoff §8: ivory "Round 2 · By royal decree")', () => {
  it('an ivory card with a 3 px gold edge, a Cinzel title in emerald and the sub in dark gold', () => {
    const c = rule(nr, '.nr-regal-card');
    for (const x of ['#F2ECDD', '3px solid #E3B43C', '#9A7420']) expect(c).toContain(x);
    expect(rule(nr, '.nr-regal-title')).toMatch(/900 34px var\(--sp-font-display\)[\s\S]*#0B3A2C/);
    expect(rule(nr, '.nr-regal-sub')).toMatch(/700 15px var\(--sp-font-display\)[\s\S]*#9A7420/);
  });
  it('Reduce Motion: the card fades in and out with no scaling', () => {
    expect(reduced(nr)).toMatch(/\.nr-regal\s*\{\s*animation:\s*nr-fade/);
    expect(rule(nr, '.nr-regal')).toMatch(/animation:\s*nr-regal-in/);
  });
});

describe('Regal pop words are one crisp word (Blake iPhone 2026-12-15 retest)', () => {
  /** A text-shadow layer with a zero blur and an offset draws a hard second copy of the word. */
  const hardCopy = (v: string) => /(^|,)\s*-?[\d.]+px\s+-?[\d.]+px\s+0(px)?\s+(?!\s*$)[#rgb]/i.test(v.replace(/\s+/g, ' ')) && !/^\s*0 0 /.test(v);
  const shadows = (css: string) => [...css.matchAll(/(--sp-ui-fx-[a-z-]*shadow|text-shadow):\s*([^;]+);/g)].map((m) => m[2]!);
  it('the Regal pop tokens have only a soft gold glow: no zero-blur offset layer', () => {
    const r = rule(tokens, '[data-theme="regal"]');
    const found = shadows(r).filter((s) => /rgba\(248,196,46/.test(s));
    expect(found.length).toBeGreaterThanOrEqual(3);
    for (const s of found) {
      expect(s).toMatch(/^0 0 \d+px rgba\(248,\s*196,\s*46,\s*0\.\d+\)$/);
      expect(hardCopy(s)).toBe(false);
    }
  });
  it('the countdown title, numbers and CHARGE! have no hard offset shadow either', () => {
    for (const sel of ['.gs-title', '.gs-number', '.gs-final']) {
      const r = rule(gs, `[data-theme="regal"] ${sel}`);
      for (const s of shadows(r)) expect(s, sel).toMatch(/^0 0 \d+px rgba\(248,\s*196,\s*46,/);
    }
  });
  it('the new-round card text has no text-shadow', () => {
    expect(rule(nr, '.nr-regal-title') + rule(nr, '.nr-regal-sub')).not.toMatch(/text-shadow/);
  });
  it('the other themes keep their own word shadows (Retro 3px pixel shadow, Christmas offset)', () => {
    expect(rule(tokens, '[data-theme="retro"]')).toMatch(/--sp-ui-fx-word-shadow:\s*3px 3px 0/);
    expect(rule(tokens, '[data-theme="christmas"]')).toMatch(/--sp-ui-fx-word-shadow:\s*0 4px 0/);
  });
});
