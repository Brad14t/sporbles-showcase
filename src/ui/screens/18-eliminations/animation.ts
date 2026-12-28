// 18 Eliminations engine (DESIGN-SPEC §6.F Eliminations), ported from the shared engine in the six animation
// pages embedded in docs/design/screens/18-eliminations. One elimination = keyframes + HTML in board units
// (385 × 385), drawn over the board. Differences from the source pages: one run instead of a 6 s review loop;
// it starts where the attacker strikes from (the board walks the marble before and after, Blake 2026-12-05);
// no trail, gravestone or message of its own (the board's trail, kill marker and bubble are used). Pure.
import type { ThemeId } from '../../../app/theme/themes';
import { effects } from './effects.generated';
import { lightning } from './lightning';

type P = [number, number];
type Stop = [number, string];

/** Picks a value by theme: Clean, No theme, Retro, Christmas (the four source pages). Regal takes the Clean value mapped to its own (REGAL_VALUES). */
export type Th = (clean: string, none: string, retro: string, christmas: string) => string;

/** What an effect gets (the source engine's `ctx`). */
export interface EffectCtx {
  T: number;
  S: number;
  O: number;
  A: P;
  A0: P;
  V: P;
  VS: P;
  AS: P;
  sep: number;
  H: P;
  ux: number;
  uy: number;
  L: number;
  C: string;
  AO: P;
  victimColor: string;
  add(name: string, stops: Stop[]): void;
  st(o: StOpts): string;
  at(p: P, w: number, h?: number): string;
  anim(name: string, timing?: string): string;
  rng(seed: number): () => number;
  mix(a: string, b: string, t: number): string;
  lum(c: string): number;
  marble(c: string): string;
  ease(q: number): number;
  arcHome(P0: P, t0: number, s0: number, opts?: ArcOpts): Stop[];
  charInner(name: string, tOn: number, tOff1: number, tOff2: number, bg?: string): string;
  smokeInner(prefix: string, starts: [number, number][]): string;
  starsInner(prefix: string, t0: number, t1: number): string;
}

/** What an effect returns (the source `ELIM_CFG.effect`). */
export interface EffectOut {
  DONE: number;
  wordAt: number;
  sepOff?: number;
  under?: string;
  html?: string;
  vic: Stop[];
  inner?: string;
  vicEase?: string;
  atk?: [number, { x?: number; y?: number; s?: number; r?: number }][];
}

export interface EffectConfig {
  word: string;
  msg: string;
  emoji: string;
  melee: boolean;
  effect(c: EffectCtx): EffectOut;
}

interface StOpts {
  x?: number;
  y?: number;
  r?: number;
  s?: number;
  sx?: number;
  sy?: number;
  o?: number;
}
interface ArcOpts {
  dur?: number;
  spin?: number;
  r0?: number;
  bow?: number;
  ox?: number;
  oy?: number;
  o?: number;
}

export interface ElimInput {
  /** Prefix for this elimination's keyframe names (two can play at once in a 7). */
  id: string;
  type: 1 | 2 | 3 | 4 | 5 | 6;
  theme: ThemeId;
  /** Where the attacker strikes from, the victim's space and its base slot, in board units. */
  A: { x: number; y: number };
  V: { x: number; y: number };
  H: { x: number; y: number };
  /** Marble colours (hex). */
  attacker: string;
  victim: string;
  reduced: boolean;
  /** ms into the effect to start at (C-179: a 7's 2nd elimination skips its wind-up). */
  startAt: number;
  /** DESIGN-SPEC §14.5: 1 − 0.2 × progress; scales the effect's length. */
  speed: number;
}

export interface ElimBuild {
  css: string;
  html: string;
  /** The effect's own length (ms, before speed-up and start offset). */
  done: number;
  /** When the comic word (and the bubble) appear, in the effect's own ms. */
  wordAt: number;
  /** How long it is on screen: (done − startAt) × speed. */
  shownMs: number;
}

const S = 2.5; // in-place enlarge for attacker + victim
const LOOP = 6000; // the source review loop: effects write "[T, …]" end stops against it

const hex = (c: string) => [0, 2, 4].map((i) => parseInt(c.replace('#', '').substr(i, 2), 16)) as [number, number, number];
const mix = (a: string, b: string, t: number) => {
  const x = hex(a);
  const y = hex(b);
  return `rgb(${x.map((v, i) => Math.round(v * (1 - t) + y[i]! * t)).join(',')})`;
};
const lum = (c: string) => {
  const v = hex(c).map((u) => {
    const w = u / 255;
    return w <= 0.03928 ? w / 12.92 : Math.pow((w + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
};
const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const ease = (q: number) => (q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2);
const at = (p: P, w: number, h = w) => `position:absolute;left:${(p[0] - w / 2).toFixed(1)}px;top:${(p[1] - h / 2).toFixed(1)}px;width:${w}px;height:${h}px`;
/** One transform shape for every stop: translate · rotate · scale(sx, sy). */
const st = (o: StOpts) => {
  const sx = o.sx ?? o.s ?? 1;
  const sy = o.sy ?? o.s ?? 1;
  return `opacity:${o.o ?? 1};transform:translate(${(o.x ?? 0).toFixed(2)}px,${(o.y ?? 0).toFixed(2)}px) rotate(${(o.r ?? 0).toFixed(1)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
};

/**
 * Regal (plan Task 9, G2): the generated effects call pickTheme(clean, none, retro, christmas) with 4 values and are not
 * hand-edited, so Regal's 5th value is Clean's mapped here, from the Regal frames (eliminations--*--regal.html): ink #111
 * for Clean's #1B2333, a 1 px #C9B98F spot edge for Clean's 1.5 px #D9D6CE.
 */
const REGAL_VALUES: Readonly<Record<string, string>> = { '#1B2333': '#111', '1.5px': '1px', '#D9D6CE': '#C9B98F' };

function themeTh(theme: ThemeId): Th {
  if (theme === 'regal') return (clean) => REGAL_VALUES[clean] ?? clean;
  const k = theme === 'clean' ? 0 : theme === 'none' ? 1 : theme === 'retro' ? 2 : 3;
  return (...v) => v[k]!;
}

/** The marble look per theme (the four source pages, and the Regal frames). */
function marbleFor(theme: ThemeId) {
  if (theme === 'retro') {
    return (c: string) => {
      const t = lum(c) > 0.35 ? 0.62 : 0.38;
      return `box-sizing:border-box;border-radius:50%;border:2px solid ${c};background:radial-gradient(circle at 35% 30%, #FFFFFF 0 10%, ${mix(c, '#FFFFFF', t)} 30%, ${mix(c, '#FFFFFF', t - 0.25)} 100%);box-shadow:0 0 6px ${c}`;
    };
  }
  if (theme === 'christmas') {
    return (c: string) =>
      `box-sizing:border-box;border-radius:50%;background:radial-gradient(circle at 34% 30%, #FFFFFF 0 9%, ${mix(c, '#FFFFFF', 0.45)} 20%, ${c} 55%, ${mix(c, '#000000', 0.35)} 100%);box-shadow:inset -1px -1.5px 2px rgba(0,0,0,0.25), 0 1px 2px rgba(0,0,0,0.35)`;
  }
  if (theme === 'regal') {
    // Gems in a gold bezel (the Regal frames): 1.5 px #E3B43C and a 0.7 px #9A7420 line.
    return (c: string) =>
      `box-sizing:border-box;border-radius:50%;background:radial-gradient(circle at 34% 28%, #FFFFFF 0 10%, ${mix(c, '#FFFFFF', 0.35)} 22%, ${c} 52%, ${mix(c, '#000000', 0.45)} 100%);box-shadow:0 0 0 1.5px #E3B43C, 0 0 0 2.2px #9A7420, 0 1.2px 2.2px rgba(0,0,0,0.45)`;
  }
  return (c: string) =>
    `box-sizing:border-box;border-radius:50%;border:1.5px solid rgba(17,17,17,0.5);background:radial-gradient(circle at 32% 28%, rgba(255,255,255,0.85) 0 12%, rgba(255,255,255,0) 32%), ${c};box-shadow:0 1px 3px rgba(0,0,0,0.35), inset 0 -2px 3px rgba(0,0,0,0.2)`;
}

export function buildElimination(i: ElimInput): ElimBuild {
  const th = themeTh(i.theme);
  const ink = th('#1B2333', '#111', '#111', '#111');
  const marble = marbleFor(i.theme);
  const cfg: EffectConfig = i.type === 1 ? lightning : effects(th)[i.type];
  const R = i.reduced;
  const C = i.attacker;
  const A: P = [i.A.x, i.A.y];
  const V: P = [i.V.x, i.V.y];
  const H: P = [i.H.x, i.H.y];
  const dx = V[0] - A[0];
  const dy = V[1] - A[1];
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  const O = 0;
  // when the two enlarged marbles would overlap (short range), nudge them apart along the attack line
  const sep = Math.max(0, (S * 14 + 6 - L) / 2);
  const VS: P = [V[0] + ux * sep, V[1] + uy * sep];
  const AS: P = [A[0] - ux * sep, A[1] - uy * sep];

  // Keyframes are kept as stops and written at the end, once the effect's length is known.
  const K: [string, Stop[]][] = [];
  const add = (n: string, stops: Stop[]) => void K.push([i.id + n, stops]);
  const anim = (n: string, timing = 'linear') => `animation:${i.id + n} __DUR__ ${timing} __DELAY__ 1 both`;

  function arcHome(P0: P, t0: number, s0: number, opts: ArcOpts = {}): Stop[] {
    // The normal-kill arc home (0.9 s), bowing away from the board centre; stops relative to V.
    const dur = opts.dur ?? 900;
    const spin = opts.spin ?? 0;
    const r0 = opts.r0 ?? 0;
    const mx = (P0[0] + H[0]) / 2;
    const my = (P0[1] + H[1]) / 2;
    let px = -(H[1] - P0[1]);
    let py = H[0] - P0[0];
    const pl = Math.hypot(px, py) || 1;
    px /= pl;
    py /= pl;
    if (Math.hypot(mx + px * 10 - 192.5, my + py * 10 - 192.5) < Math.hypot(mx - 192.5, my - 192.5)) {
      px = -px;
      py = -py;
    }
    const dd = Math.hypot(H[0] - P0[0], H[1] - P0[1]);
    const bow = opts.bow ?? 0.45;
    const P1: P = [mx + px * dd * bow, my + py * dd * bow];
    const out: Stop[] = [];
    for (let k = 1; k <= 14; k++) {
      const q = k / 14;
      const t = ease(q);
      const x = (1 - t) * (1 - t) * P0[0] + 2 * (1 - t) * t * P1[0] + t * t * H[0] - V[0] + (opts.ox ?? 0) * (1 - t);
      const y = (1 - t) * (1 - t) * P0[1] + 2 * (1 - t) * t * P1[1] + t * t * H[1] - V[1] + (opts.oy ?? 0) * (1 - t);
      const s = q < 0.4 ? s0 - (s0 - 1.5) * (q / 0.4) : 1.5 - 0.5 * ((q - 0.4) / 0.6);
      out.push([t0 + dur * q, st({ x, y, s, r: r0 + spin * t, o: opts.o ?? 1 })]);
    }
    return out;
  }
  // shared victim extras (inner children: pre-scale px, ×2.5 on screen)
  const charInner = (name: string, tOn: number, tOff1: number, tOff2: number, bg?: string) => {
    add(name, [[0, 'opacity:0'], [tOn, 'opacity:0'], [tOn + 40, 'opacity:0.92'], [tOff1, 'opacity:0.92'], [tOff2, 'opacity:0'], [LOOP, 'opacity:0']]);
    return `<span style="position:absolute;inset:-1.5px;border-radius:50%;background:${bg ?? `radial-gradient(circle at 35% 30%, #8a8a8a 0 9%, #2b2b2b 45%, ${ink} 78%)`};${anim(name)}"></span>`;
  };
  const smokeInner = (prefix: string, starts: [number, number][]) =>
    starts
      .map((w, k) => {
        const n = prefix + k;
        add(n, [[0, 'opacity:0;transform:translate(0,0) scale(1)'], [w[0] - 1, 'opacity:0;transform:translate(0,0) scale(1)'], [w[0], 'opacity:0.8;transform:translate(0,0) scale(1)'], [w[0] + 700, `opacity:0;transform:translate(${w[1]}px,-10px) scale(2)`], [LOOP, 'opacity:0']]);
        return `<span style="position:absolute;left:${4 + w[1]}px;top:2px;width:3px;height:3px;border-radius:50%;background:rgba(80,80,80,0.85);filter:blur(0.3px);${anim(n, 'ease-out')}"></span>`;
      })
      .join('');
  const starsInner = (prefix: string, t0: number, t1: number) => {
    let h = '';
    for (let s = 0; s < 3; s++) {
      const n = prefix + s;
      const ss: Stop[] = [[0, 'opacity:0'], [t0 - 1, 'opacity:0']];
      for (let m = t0; m <= t1; m += 50) {
        const a = ((m - t0) / 600) * Math.PI * 2 + (s * Math.PI * 2) / 3;
        ss.push([m, `opacity:${m >= t1 - 50 ? 0 : 1};transform:translate(${(Math.cos(a) * 7).toFixed(2)}px,${(Math.sin(a) * 2.2 - 6).toFixed(2)}px)`]);
      }
      ss.push([LOOP, 'opacity:0']);
      add(n, ss);
      h += `<span style="position:absolute;left:3px;top:3px;font-size:4.6px;line-height:5px;color:#FFD84A;-webkit-text-stroke:0.35px ${ink};${anim(n)}">★</span>`;
    }
    return h;
  };

  const ctx: EffectCtx = {
    T: LOOP, S, O, A, A0: A, V, VS, AS, sep, H, ux, uy, L, C, AO: [0, 0], victimColor: i.victim,
    add, st, at, anim, rng, mix, lum, marble, ease, arcHome, charInner, smokeInner, starsInner,
  };
  const fx = R ? null : cfg.effect(ctx);
  const DONE = fx ? fx.DONE : O + 900;

  let h = '';
  if (fx) {
    // 25 % dim
    add('el_dim', [[0, 'opacity:0'], [O, 'opacity:0'], [O + 250, 'opacity:0.25'], [DONE - 300, 'opacity:0.25'], [DONE, 'opacity:0'], [LOOP, 'opacity:0']]);
    h += `<div style="position:absolute;inset:0;border-radius:50%;background:${ink};z-index:4;${anim('el_dim', 'ease-in-out')}"></div>`;
    h += fx.under ?? '';
  }

  // attacker: grows in place (nudged back by `sep`), its effect moves, then shrinks back onto its space
  const as: Stop[] = [[0, st({})]];
  const bx = -ux * sep;
  const by = -uy * sep;
  if (fx) {
    as.push([O + 1, st({})], [O + 250, st({ x: bx, y: by, s: S })]);
    for (const [t, o] of fx.atk ?? []) as.push([t, st({ x: bx + (o.x ?? 0), y: by + (o.y ?? 0), s: o.s ?? S, r: o.r ?? 0 })]);
    as.push([DONE - 300, st({ x: bx, y: by, s: S })], [DONE, st({})]);
  } else {
    as.push([DONE, st({})]);
  }
  as.sort((a, b) => a[0] - b[0]);
  add('el_atk', as);
  h += `<span style="${at(A, 14)};z-index:6;${marble(C)};${anim('el_atk', 'ease-in-out')}"></span>`;

  // victim
  let vs: Stop[];
  let inner = '';
  if (fx) {
    vs = [[0, st({})], [O, st({})], [O + 250, st({ s: S })], ...fx.vic];
    inner = fx.inner ?? '';
  } else {
    // Reduce Motion: no effect; fade out on its space, fade in at base (300 ms each)
    const t1 = O + 300;
    const hx = H[0] - V[0];
    const hy = H[1] - V[1];
    vs = [[0, st({})], [t1, st({})], [t1 + 300, st({ o: 0 })], [t1 + 301, st({ x: hx, y: hy, o: 0 })], [t1 + 600, st({ x: hx, y: hy })]];
  }
  vs.sort((a, b) => a[0] - b[0]);
  vs.push([LOOP, vs[vs.length - 1]![1]]);
  add('el_vic', vs);
  let vEl = `<span style="${at(V, 14)};z-index:6;${marble(i.victim)};${anim('el_vic', fx?.vicEase ?? 'linear')}">${inner}</span>`;
  if (fx && sep > 0) {
    // separation wrapper: eases out during the trip home (fx.sepOff = when the victim leaves its space)
    const so = fx.sepOff ?? DONE - 900;
    const off = `transform:translate(${(ux * sep).toFixed(2)}px,${(uy * sep).toFixed(2)}px)`;
    add('el_vsep', [[0, 'transform:translate(0px,0px)'], [O, 'transform:translate(0px,0px)'], [O + 250, off], [so, off], [so + 900, 'transform:translate(0px,0px)'], [LOOP, 'transform:translate(0px,0px)']]);
    vEl = `<div style="position:absolute;left:0;top:0;width:385px;height:385px;z-index:6;${anim('el_vsep', 'ease-in-out')}">${vEl}</div>`;
  }
  h += vEl;
  if (fx) {
    h += fx.html ?? '';
    h += wordBurst(add, anim, C, V, fx.wordAt, cfg.word, ink);
  }

  // One run: stops are ms; anything the source put past the end (its review loop) lands on the last frame.
  const pct = (ms: number) => `${((Math.max(0, Math.min(DONE, ms)) / DONE) * 100).toFixed(3)}%`;
  const css = ['@keyframes sp_spin{to{transform:rotate(-360deg)}}']
    .concat(K.map(([n, s]) => `@keyframes ${n}{${[...s].sort((a, b) => a[0] - b[0]).map((x) => `${pct(x[0])}{${x[1]}}`).join('')}}`))
    .join('\n');
  const dur = `${Math.round(DONE * i.speed)}ms`;
  const delay = `-${Math.round(i.startAt * i.speed)}ms`;
  const html = h.replaceAll('__DUR__', dur).replaceAll('__DELAY__', delay);
  return { css, html, done: DONE, wordAt: fx ? fx.wordAt : O + 300, shownMs: (DONE - i.startAt) * i.speed };
}

/** Comic word burst in the attacker's colour, above the victim, nudged toward the centre (§6.F). */
function wordBurst(add: (n: string, s: Stop[]) => void, anim: (n: string, t?: string) => string, C: string, V: P, t0: number, word: string, ink: string): string {
  const BW = 168;
  const BH = 108;
  const ax = V[0];
  const ay = V[1] - 78;
  let bx = ax + (192.5 - ax) * 0.3;
  let by = ay + (192.5 - ay) * 0.3;
  bx = Math.max(BW / 2 + 6, Math.min(385 - BW / 2 - 6, bx));
  by = Math.max(BH / 2 + 6, Math.min(385 - BH / 2 - 6, by));
  const rb = rng(23);
  const pts: string[] = [];
  const N = 18;
  for (let j = 0; j < N * 2; j++) {
    const a = (j / (N * 2)) * Math.PI * 2;
    const f = j % 2 === 0 ? 1 + (rb() * 0.12 - 0.04) : 0.74 + rb() * 0.05;
    pts.push(`${(84 + Math.cos(a) * 78 * f).toFixed(1)},${(54 + Math.sin(a) * 49 * f).toFixed(1)}`);
  }
  const poly = pts.join(' ');
  let lines = '';
  for (let k = 0; k < 8; k++) {
    const a2 = (k / 8) * Math.PI * 2 + 0.2;
    lines += `<path d="M${(84 + Math.cos(a2) * 86).toFixed(1)} ${(54 + Math.sin(a2) * 57).toFixed(1)} L${(84 + Math.cos(a2) * 96).toFixed(1)} ${(54 + Math.sin(a2) * 64).toFixed(1)}"/>`;
  }
  const light = lum(C) > 0.5;
  const txt = light ? ink : '#FFFFFF';
  const txs = light ? '#FFFFFF' : ink;
  const fs = word.length > 7 ? 35 : 40;
  add('el_word', [
    [0, 'opacity:0;transform:scale(0.2) rotate(-20deg)'], [t0, 'opacity:0;transform:scale(0.2) rotate(-20deg)'],
    [t0 + 120, 'opacity:1;transform:scale(1.15) rotate(-5deg)'], [t0 + 220, 'opacity:1;transform:scale(0.95) rotate(-7deg)'], [t0 + 300, 'opacity:1;transform:scale(1) rotate(-6deg)'],
    [t0 + 350, 'opacity:1;transform:translate(2px,-1px) scale(1) rotate(-6deg)'], [t0 + 400, 'opacity:1;transform:translate(-2px,1px) scale(1) rotate(-6deg)'],
    [t0 + 450, 'opacity:1;transform:translate(1px,0) scale(1) rotate(-6deg)'], [t0 + 500, 'opacity:1;transform:scale(1) rotate(-6deg)'],
    [t0 + 1400, 'opacity:1;transform:scale(1) rotate(-6deg)'], [t0 + 1700, 'opacity:0;transform:scale(1.12) rotate(-6deg)'], [LOOP, 'opacity:0'],
  ]);
  return (
    `<svg style="${at([bx, by], BW, BH)};z-index:9;overflow:visible;${anim('el_word', 'ease-out')}" viewBox="0 0 168 108">` +
    '<defs><pattern id="el_ht" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.1" fill="rgba(0,0,0,0.2)"/></pattern></defs>' +
    `<g stroke="${ink}" stroke-width="2.6" stroke-linecap="round" fill="none">${lines}</g>` +
    `<polygon points="${poly}" fill="${ink}" transform="translate(4 5)"/>` +
    `<polygon points="${poly}" fill="${C}"/>` +
    `<polygon points="${poly}" fill="url(#el_ht)"/>` +
    `<polygon points="${poly}" fill="none" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>` +
    `<text x="84" y="${fs > 35 ? 68 : 66}" text-anchor="middle" font-family="Bangers, Impact, sans-serif" font-size="${fs}" letter-spacing="1.5" fill="${txt}" stroke="${txs}" stroke-width="${light ? 3 : 5}" stroke-linejoin="round" paint-order="stroke">${word}</text></svg>`
  );
}
