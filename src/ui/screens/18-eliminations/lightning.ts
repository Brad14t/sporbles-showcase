// Elimination 1 · LIGHTNING · "KRAKOOM!" (ranged), from the Lightning page embedded in the 18 frames. That page
// predates the shared engine (it builds everything itself); this is its effect in the shared engine's shape,
// with the same timings and shapes: charge aura + crackles (250–1000), bolt (1000–1300), splash, board flash,
// charred victim with smoke and dazed stars, a hop away, then the 0.9 s arc home (2300–3200). Effect colours
// are fixed (DESIGN-SPEC §6.F); the theme parts (marbles, ink) come from the engine.
import type { EffectConfig, EffectCtx } from './animation';

type P = [number, number];

/** Jagged bolt between two points, with 2 short forks. */
function bolt(c: EffectCtx, x1: number, y1: number, x2: number, y2: number, seed: number, amp: number, n = 8): { d: string; f: string } {
  const r = c.rng(seed);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts: P[] = [];
  let d = `M${x1.toFixed(1)} ${y1.toFixed(1)}`;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const o = (r() * 2 - 1) * amp * Math.sin(Math.PI * t);
    const x = x1 + dx * t + nx * o;
    const y = y1 + dy * t + ny * o;
    pts.push([x, y]);
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L${x2.toFixed(1)} ${y2.toFixed(1)}`;
  let f = '';
  const base = Math.atan2(dy, dx);
  for (const k of [Math.floor(n * 0.3), Math.floor(n * 0.65)]) {
    const p = pts[k];
    if (!p) continue;
    const a = base + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6);
    const l = 7 + r() * 9;
    f += ` M${p[0].toFixed(1)} ${p[1].toFixed(1)} L${(p[0] + Math.cos(a) * l * 0.5 + nx * 2.5).toFixed(1)} ${(p[1] + Math.sin(a) * l * 0.5 + ny * 2.5).toFixed(1)} L${(p[0] + Math.cos(a) * l).toFixed(1)} ${(p[1] + Math.sin(a) * l).toFixed(1)}`;
  }
  return { d, f };
}

/** Glow · mid · white core, so it reads on every board colour and every marble colour. */
const boltGroup = (b: { d: string; f: string }) =>
  '<g style="opacity:1" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
  `<path d="${b.d}${b.f}" stroke="#2F7BFF" stroke-opacity="0.6" stroke-width="10"/>` +
  `<path d="${b.d}${b.f}" stroke="#8FD0FF" stroke-width="4.6"/>` +
  `<path d="${b.d}" stroke="#FFFFFF" stroke-width="2.2"/>` +
  `<path d="${b.f}" stroke="#FFFFFF" stroke-width="1"/></g>`;

export const lightning: EffectConfig = {
  word: 'KRAKOOM!',
  msg: 'Zapped',
  emoji: '⚡',
  melee: false,
  effect(c) {
    const { A, V, ux, uy, L, S, T, add, at, anim, st } = c;
    let html = '';

    // charge aura behind the attacker (250–1000)
    add('el_chg', [[0, 'opacity:0;transform:scale(0.5)'], [250, 'opacity:0;transform:scale(0.5)'], [420, 'opacity:0.9;transform:scale(0.85)'],
      [560, 'opacity:0.55;transform:scale(1.05)'], [700, 'opacity:1;transform:scale(0.9)'], [850, 'opacity:0.7;transform:scale(1.15)'],
      [1000, 'opacity:1;transform:scale(1.35)'], [1180, 'opacity:0;transform:scale(1.6)'], [T, 'opacity:0']]);
    let under = `<div style="${at(A, 64)};z-index:5;border-radius:50%;pointer-events:none;background:radial-gradient(circle, rgba(180,225,255,0.95) 0 22%, rgba(60,140,255,0.55) 45%, rgba(60,140,255,0) 70%);${anim('el_chg')}"></div>`;

    // crackles flickering around the attacker
    let cr = '';
    const rr = c.rng(7);
    for (let k = 0; k < 4; k++) {
      const a = rr() * Math.PI * 2;
      const b = bolt(c, 40 + Math.cos(a) * 19, 40 + Math.sin(a) * 19, 40 + Math.cos(a + 0.5) * 30, 40 + Math.sin(a + 0.5) * 30, 11 + k * 5, 3, 4);
      const n2 = `el_crk${k}`;
      const s0 = 300 + k * 110;
      add(n2, [[0, 'opacity:0'], [s0, 'opacity:1'], [s0 + 70, 'opacity:0'], [s0 + 260, 'opacity:1'], [s0 + 320, 'opacity:0'], [T, 'opacity:0']]);
      cr += `<g style="${anim(n2, 'step-end')}">${boltGroup(b)}</g>`;
    }
    under += `<svg style="${at(A, 80)};z-index:7;overflow:visible;pointer-events:none" viewBox="0 0 80 80">${cr}</svg>`;

    // victim: jolted, hops away charred and dazed, then the normal 0.9 s arc home
    const P0: P = [V[0] + ux * 12, V[1] + uy * 12];
    const vic: [number, string][] = [
      [1000, st({ s: S })], [1050, st({ x: ux * 5, y: uy * 5, s: S * 1.06 })], [1100, st({ x: -ux * 2, y: -uy * 2, s: S })], [1150, st({ x: ux * 3, y: uy * 3, s: S })],
      [1300, st({ s: S })], [1480, st({ x: ux * 6, y: uy * 6 - 12, s: S })], [1650, st({ x: ux * 8, y: uy * 8, s: S })], [1800, st({ x: ux * 11, y: uy * 11 - 7, s: S })],
      [1950, st({ x: ux * 12, y: uy * 12, s: S })], [2300, st({ x: ux * 12, y: uy * 12, s: S })],
      ...c.arcHome(P0, 2300, S),
    ];
    const inner = c.charInner('el_char', 1000, 2300, 2850) + c.smokeInner('el_smk', [[1150, -2], [1400, 1.5], [1650, -0.5]]) + c.starsInner('el_star', 1300, 2300);

    // the bolt (1000–1300): three shapes flickering
    const b0: P = [A[0] + ux * 19, A[1] + uy * 19];
    const b1: P = [V[0] - ux * 12, V[1] - uy * 12];
    const amp = Math.min(9, L * 0.16);
    let bolts = '';
    [3, 19, 41].forEach((seed, k) => {
      const b = bolt(c, b0[0], b0[1], b1[0], b1[1], seed, amp, 8);
      const n5 = `el_bolt${k}`;
      const on = ([[1000, 1060], [1060, 1120], [1120, 1180]] as const)[k]!;
      const s5: [number, string][] = [[0, 'opacity:0'], [on[0], 'opacity:1'], [on[1], 'opacity:0']];
      if (k === 0) s5.push([1180, 'opacity:1'], [1240, 'opacity:0.5'], [1300, 'opacity:0']);
      s5.push([T, 'opacity:0']);
      add(n5, s5);
      bolts += `<g style="${anim(n5, 'step-end')}">${boltGroup(b)}</g>`;
    });
    html += `<svg width="385" height="385" viewBox="0 0 385 385" style="position:absolute;left:0;top:0;z-index:7;overflow:visible;pointer-events:none">${bolts}</svg>`;

    // impact splash at the victim (1000–1500): spikes spray out of the far side
    let sp = '';
    const rs = c.rng(5);
    const base6 = Math.atan2(uy, ux);
    for (let k = 0; k < 9; k++) {
      const a6 = base6 + (k / 8 - 0.5) * 3.4 + (rs() - 0.5) * 0.25;
      const bias = Math.max(0, Math.cos(a6 - base6));
      const l6 = 6 + rs() * 6 + bias * 14;
      const r0 = 19;
      sp += `<path d="M${(50 + Math.cos(a6) * r0).toFixed(1)} ${(50 + Math.sin(a6) * r0).toFixed(1)} L${(50 + Math.cos(a6 + 0.07) * (r0 + l6 * 0.55)).toFixed(1)} ${(50 + Math.sin(a6 + 0.07) * (r0 + l6 * 0.55)).toFixed(1)} L${(50 + Math.cos(a6 - 0.03) * (r0 + l6)).toFixed(1)} ${(50 + Math.sin(a6 - 0.03) * (r0 + l6)).toFixed(1)}"/>`;
    }
    add('el_spl', [[0, 'opacity:0;transform:scale(0.4)'], [1000, 'opacity:0;transform:scale(0.4)'], [1040, 'opacity:1;transform:scale(0.95)'],
      [1300, 'opacity:0.85;transform:scale(1.15)'], [1500, 'opacity:0;transform:scale(1.3)'], [T, 'opacity:0']]);
    html += `<svg style="${at(V, 100)};z-index:7;overflow:visible;pointer-events:none;${anim('el_spl', 'ease-out')}" viewBox="0 0 100 100">` +
      '<circle cx="50" cy="50" r="30" fill="rgba(90,170,255,0.35)"/>' +
      `<g fill="none" stroke="#2F7BFF" stroke-opacity="0.5" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${sp}</g>` +
      `<g fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${sp}</g></svg>`;

    // board flash
    add('el_fl', [[0, 'opacity:0'], [1000, 'opacity:0'], [1030, 'opacity:0.4'], [1220, 'opacity:0'], [T, 'opacity:0']]);
    html += `<div style="position:absolute;inset:0;border-radius:50%;background:#EAF6FF;z-index:5;pointer-events:none;${anim('el_fl', 'ease-out')}"></div>`;

    // attacker recoils as the bolt leaves
    return { DONE: 3200, wordAt: 1300, under, html, vic, inner, atk: [[1000, {}], [1060, { x: -ux * 4, y: -uy * 4 }], [1250, {}]] };
  },
};
