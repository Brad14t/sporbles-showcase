// GENERATED from the animation pages embedded in docs/design/screens/18-eliminations (Clean, No theme, Retro,
// Christmas) by .superpowers/sdd/phase-3-plan/elim/convert.py: each effect is the source ELIM_CFG verbatim,
// with the values that differ by theme picked by pickTheme(clean, none, retro, christmas). Regenerate; do not hand-edit.
// @ts-nocheck: vendored design code (plain JS string builders); animation.ts types what goes in and comes out.
import type { EffectConfig, Th } from './animation';

export function effects(pickTheme: Th): Record<2 | 3 | 4 | 5 | 6, EffectConfig> {
  return {
    2: {
  word: 'BOOM!', msg: 'Blew up Blake', emoji: '🧨', melee: false,
  effect: function (c) {
    var A = c.A, V = c.V, ux = c.ux, uy = c.uy, add = c.add, at = c.at, anim = c.anim, st = c.st, S = c.S, T = c.T;
    // landing spot: beside the victim (perpendicular to the attack line), on the side nearer the board centre
    var nx = -uy, ny = ux;
    if (Math.hypot(V[0] + nx * 10 - 192.5, V[1] + ny * 10 - 192.5) > Math.hypot(V[0] - nx * 10 - 192.5, V[1] - ny * 10 - 192.5)) { nx = -nx; ny = -ny; }
    var Lp = [V[0] + nx * 27, V[1] + ny * 27];
    var start = [A[0] + ux * 14, A[1] + uy * 14 - 10];
    var html = '', under = '';

    // TNT stick (screen size 13 × 22) tossed in a high arc, spinning (250–850), fuse sizzles (850–1450)
    var ts = [[0, st({ o: 0 })], [249, st({ o: 0 })], [250, st({ o: 1, s: 0.5 })]];
    for (var k = 1; k <= 12; k++) {
      var q = k / 12, x = start[0] + (Lp[0] - start[0]) * q, y = start[1] + (Lp[1] - start[1]) * q - Math.sin(Math.PI * q) * 55;
      ts.push([250 + 600 * q, st({ x: x - start[0], y: y - start[1], s: 0.5 + 0.5 * Math.min(1, q * 2), r: 540 * q })]);
    }
    var lx = Lp[0] - start[0], ly = Lp[1] - start[1];
    ts.push([900, st({ x: lx, y: ly - 5, r: 540 })], [960, st({ x: lx, y: ly, r: 540 })]);
    for (var j = 0; j < 12; j++) {
      var tj = 1000 + j * 38;
      ts.push([tj, st({ x: lx, y: ly, r: 540 + (j % 2 ? -1 : 1) * (4 + j * 0.8), s: 1 + j * 0.012 })]);
    }
    ts.push([1450, st({ x: lx, y: ly, r: 540, s: 1.25 })], [1460, st({ x: lx, y: ly, o: 0, s: 1.3 })], [T, st({ o: 0 })]);
    add('el_tnt', ts);
    html += '<div style="' + at(start, 36, 47) + ';z-index:7;' + anim('el_tnt') + '"><svg width="36" height="47" viewBox="0 0 26 34" style="overflow:visible">' +
      '<path d="M13 9 C13 5 16 4 18 2" fill="none" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<rect x="6.5" y="9" width="13" height="22" rx="2" fill="#E0262B" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1.8"/>' +
      '<rect x="6.5" y="13.5" width="13" height="3.2" fill="' + pickTheme('#1B2333', '#111', '#111', '#111') + '" opacity="0.85"/><rect x="6.5" y="23.5" width="13" height="3.2" fill="' + pickTheme('#1B2333', '#111', '#111', '#111') + '" opacity="0.85"/>' +
      '<rect x="8.5" y="10.5" width="2.2" height="19" rx="1" fill="#FFFFFF" opacity="0.35"/>' +
      '<g style="' + anim('el_fuse', 'step-end') + '"><circle cx="18.5" cy="2" r="3.2" fill="#FFD84A"/><circle cx="18.5" cy="2" r="1.6" fill="#FFFFFF"/>' +
      '<path d="M18.5 -3 L18.5 -6 M23 2 L26 2 M22 -2 L24.5 -4.5 M15 -2 L13 -4.5" stroke="#FF8A00" stroke-width="1.4" stroke-linecap="round"/></g></svg></div>';
    var fs = [[0, 'opacity:0'], [850, 'opacity:0']];
    for (var f = 850; f < 1450; f += 60) fs.push([f, 'opacity:1;transform:scale(1)'], [f + 30, 'opacity:0.6;transform:scale(0.7)']);
    fs.push([1450, 'opacity:0'], [T, 'opacity:0']);
    add('el_fuse', fs);

    // explosion (1450): yellow-orange burst, then a big poof cloud
    var mid = [(Lp[0] + V[0]) / 2, (Lp[1] + V[1]) / 2], rb = c.rng(31), pts = [];
    for (var i = 0; i < 24; i++) {
      var a = i / 24 * Math.PI * 2, r = i % 2 ? 22 + rb() * 6 : 44 + rb() * 10;
      pts.push((60 + Math.cos(a) * r).toFixed(1) + ',' + (60 + Math.sin(a) * r).toFixed(1));
    }
    add('el_blast', [[0, 'opacity:0;transform:scale(0.2)'], [1449, 'opacity:0;transform:scale(0.2)'], [1450, 'opacity:1;transform:scale(0.4)'],
      [1600, 'opacity:1;transform:scale(1.15)'], [1800, 'opacity:0;transform:scale(1.35)'], [T, 'opacity:0']]);
    html += '<svg style="' + at(mid, 150) + ';z-index:8;overflow:visible;' + anim('el_blast', 'ease-out') + '" viewBox="0 0 120 120">' +
      '<polygon points="' + pts.join(' ') + '" fill="#FF8A00" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<circle cx="60" cy="60" r="24" fill="#FFE14D"/><circle cx="60" cy="60" r="12" fill="#FFFFFF"/></svg>';
    add('el_bfl', [[0, 'opacity:0'], [1450, 'opacity:0'], [1480, 'opacity:0.45'], [1700, 'opacity:0'], [T, 'opacity:0']]);
    under += '<div style="position:absolute;inset:0;border-radius:50%;background:#FFF3D6;z-index:5;' + anim('el_bfl', 'ease-out') + '"></div>';
    // poof cloud: 8 puffs
    var puffs = '', rp = c.rng(9);
    for (var p = 0; p < 8; p++) {
      var pa = p / 8 * Math.PI * 2 + rp() * 0.4, pr = 20 + rp() * 9, sz = 36 + rp() * 16, pt = 1480 + p * 15;
      var px = mid[0] + Math.cos(pa) * pr, py = mid[1] + Math.sin(pa) * pr * 0.8;
      add('el_puff' + p, [[0, 'opacity:0;transform:scale(0)'], [pt - 1, 'opacity:0;transform:scale(0)'], [pt + 150, 'opacity:1;transform:scale(1.1)'],
        [pt + 260, 'opacity:1;transform:scale(1)'], [2050, 'opacity:1;transform:translate(0,0) scale(1)'],
        [2400, 'opacity:0;transform:translate(' + (Math.cos(pa) * 10).toFixed(1) + 'px,-16px) scale(1.25)'], [T, 'opacity:0']]);
      puffs += '<div style="' + at([px, py], sz) + ';z-index:8;border-radius:50%;background:radial-gradient(circle at 38% 35%, #FFFFFF 0 35%, #E2DED6 75%);border:' + pickTheme('1.5px', '2px', '2px', '2px') + ' solid ' + pickTheme('#D9D6CE', '#111', '#F4EEFF', '#111') + ';box-sizing:border-box;' + anim('el_puff' + p, 'ease-out') + '"></div>';
    }
    puffs += '<div style="' + at(mid, 58) + ';z-index:8;border-radius:50%;background:#FFFFFF;' + anim('el_puff0', 'ease-out') + '"></div>';
    html += puffs;
    // a few sooty specks flying out
    for (var d = 0; d < 6; d++) {
      var da = d / 6 * Math.PI * 2 + 0.4, dl = 52 + d * 4;
      add('el_deb' + d, [[0, 'opacity:0;transform:translate(0,0) rotate(0)'], [1450, 'opacity:0;transform:translate(0,0) rotate(0)'], [1470, 'opacity:1;transform:translate(0,0) rotate(0)'],
        [1850, 'opacity:0;transform:translate(' + (Math.cos(da) * dl).toFixed(1) + 'px,' + (Math.sin(da) * dl).toFixed(1) + 'px) rotate(300deg)'], [T, 'opacity:0']]);
      html += '<div style="' + at(mid, 5, 3) + ';z-index:8;background:#2b2b2b;border-radius:1px;' + anim('el_deb' + d, 'ease-out') + '"></div>';
    }

    // victim: nervous shiver while the fuse burns, hidden in the cloud, then shoots out spinning to base
    var vic = [[1000, st({ s: S })]];
    for (var v = 0; v < 10; v++) vic.push([1060 + v * 38, st({ x: (v % 2 ? -1 : 1) * 1.2, s: S })]);
    vic.push([1450, st({ s: S })], [1480, st({ x: -nx * 5, y: -ny * 5, s: S * 1.05 })], [2000, st({ x: -nx * 5, y: -ny * 5, s: S })]);
    vic = vic.concat(c.arcHome([V[0] - nx * 5, V[1] - ny * 5], 2000, S, { spin: 900 }));
    var inner = c.charInner('el_char', 1450, 2300, 2700, 'radial-gradient(circle at 35% 30%, rgba(140,140,140,0.6) 0 10%, rgba(40,40,40,0.75) 55%, rgba(17,17,17,0.85) 85%)') +
      c.smokeInner('el_smk', [[2050, -1.5], [2200, 1]]);
    return {
      DONE: 2900, wordAt: 1550, under: under, html: html, vic: vic, inner: inner,
      atk: [[250, {}], [330, { x: ux * 4, y: uy * 4, r: 15 }], [480, {}]]
    };
  }
},
    3: {
  word: 'FWOOSH!', msg: 'Torched Blake', emoji: '🔥', melee: false,
  effect: function (c) {
    var A = c.A, V = c.V, H = c.H, ux = c.ux, uy = c.uy, add = c.add, at = c.at, anim = c.anim, st = c.st, S = c.S, T = c.T;
    var html = '', under = '';
    var ang = Math.atan2(uy, ux) * 180 / Math.PI;
    var F0 = [A[0] + ux * 24, A[1] + uy * 24], dist = Math.hypot(V[0] - F0[0], V[1] - F0[1]);

    // heat aura behind the attacker (250–900)
    add('el_heat', [[0, 'opacity:0;transform:scale(0.5)'], [250, 'opacity:0;transform:scale(0.5)'], [450, 'opacity:0.85;transform:scale(0.95)'],
      [600, 'opacity:0.6;transform:scale(1.1)'], [750, 'opacity:0.9;transform:scale(1)'], [900, 'opacity:0.4;transform:scale(1.3)'], [1050, 'opacity:0;transform:scale(1.4)'], [T, 'opacity:0']]);
    under += '<div style="' + at(A, 62) + ';z-index:5;border-radius:50%;background:radial-gradient(circle, rgba(255,230,120,0.95) 0 22%, rgba(255,120,0,0.55) 48%, rgba(255,80,0,0) 70%);' + anim('el_heat') + '"></div>';

    // fireball: forms in front of the attacker (400–850), flies to the victim (850–1150)
    // the wrapper is turned to the attack angle, so the tail always trails behind
    add('el_fb', [[0, 'opacity:0;transform:rotate(' + ang + 'deg) translateX(0px) scale(0)'], [400, 'opacity:0;transform:rotate(' + ang + 'deg) translateX(0px) scale(0)'],
      [430, 'opacity:1;transform:rotate(' + ang + 'deg) translateX(0px) scale(0.3)'], [850, 'opacity:1;transform:rotate(' + ang + 'deg) translateX(0px) scale(1)'],
      [1150, 'opacity:1;transform:rotate(' + ang + 'deg) translateX(' + dist.toFixed(1) + 'px) scale(1.1)'], [1170, 'opacity:0;transform:rotate(' + ang + 'deg) translateX(' + dist.toFixed(1) + 'px) scale(1.3)'], [T, 'opacity:0']]);
    add('el_tail', [[0, 'opacity:0;transform:scaleX(0.2)'], [849, 'opacity:0;transform:scaleX(0.2)'], [900, 'opacity:1;transform:scaleX(1)'], [1150, 'opacity:1;transform:scaleX(1.2)'], [1160, 'opacity:0'], [T, 'opacity:0']]);
    html += '<div style="' + at(F0, 0) + ';z-index:7;transform-origin:0 0;' + anim('el_fb', 'ease-in') + '">' +
      '<div style="position:absolute;left:-48px;top:-11px;width:52px;height:22px;border-radius:50% 40% 40% 50%;transform-origin:100% 50%;' +
      'background:linear-gradient(90deg, rgba(255,60,0,0) 0%, rgba(255,90,0,0.7) 45%, #FFB000 85%);filter:blur(0.6px);' + anim('el_tail', 'ease-out') + '"></div>' +
      '<div style="position:absolute;left:-15px;top:-15px;width:30px;height:30px;border-radius:50%;border:' + pickTheme('1.5px', '2px', '2px', '2px') + ' solid ' + pickTheme('#D9D6CE', '#111', '#F4EEFF', '#111') + ';box-sizing:border-box;' +
      'background:radial-gradient(circle at 60% 45%, #FFFFFF 0 12%, #FFE14D 32%, #FF8A00 62%, #E5260F 92%);box-shadow:0 0 10px 3px rgba(255,120,0,0.65)"></div></div>';

    // flames around the victim (1150–2100): teardrops flickering
    var flames = '', rf = c.rng(13);
    for (var i = 0; i < 7; i++) {
      var h = 40 - Math.abs(i - 3) * 5 + rf() * 6, wdt = 19 - Math.abs(i - 3) * 1.2;
      var fx = V[0] + (i - 3) * 6.5, fy = V[1] + 19 - h / 2, t0 = 1150 + Math.abs(i - 3) * 30;
      var fs = [[0, 'opacity:0;transform:scale(0.2,0.2)'], [t0 - 1, 'opacity:0;transform:scale(0.2,0.2)'], [t0 + 90, 'opacity:1;transform:scale(1.05,1.15)']];
      for (var m = t0 + 150; m < 1650; m += 110) fs.push([m, 'opacity:1;transform:scale(' + (0.9 + rf() * 0.2).toFixed(2) + ',' + (0.8 + rf() * 0.4).toFixed(2) + ')']);
      fs.push([1850, 'opacity:0;transform:scale(0.6,0.3)'], [T, 'opacity:0']);
      add('el_fl' + i, fs);
      flames += '<svg style="' + at([fx, fy], wdt, h) + ';z-index:' + (i % 2 ? 7 : 5) + ';overflow:visible;transform-origin:50% 100%;' + anim('el_fl' + i, 'ease-in-out') + '" viewBox="0 0 20 32" preserveAspectRatio="none">' +
        '<path d="M10 0 C14 8 19 13 19 21 C19 27 15 31 10 31 C5 31 1 27 1 21 C1 13 6 8 10 0 Z" fill="#FF6A00" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1.6"/>' +
        '<path d="M10 11 C12 15 15 18 15 23 C15 27 13 29 10 29 C7 29 5 27 5 23 C5 18 8 15 10 11 Z" fill="#FFD84A"/></svg>';
    }
    html += flames;
    add('el_glow', [[0, 'opacity:0'], [1150, 'opacity:0'], [1200, 'opacity:0.9'], [1650, 'opacity:0.7'], [1900, 'opacity:0'], [T, 'opacity:0']]);
    under += '<div style="' + at(V, 90) + ';z-index:5;border-radius:50%;background:radial-gradient(circle, rgba(255,170,0,0.6) 0 30%, rgba(255,90,0,0) 70%);' + anim('el_glow') + '"></div>';

    // ash pile left on the space (2150–2600), blowing away
    add('el_ash', [[0, 'opacity:0;transform:scale(0.6)'], [2120, 'opacity:0;transform:scale(0.6)'], [2220, 'opacity:1;transform:scale(1)'],
      [2400, 'opacity:1;transform:scale(1)'], [2650, 'opacity:0;transform:translate(6px,-2px) scale(1.1,0.6)'], [T, 'opacity:0']]);
    html += '<svg style="' + at([V[0], V[1] + 9], 56, 25) + ';z-index:6;overflow:visible;transform-origin:50% 100%;' + anim('el_ash', 'ease-out') + '" viewBox="0 0 40 18">' +
      '<path d="M2 17 C4 12 8 11 11 9 C13 4 18 2 22 5 C26 4 30 7 31 10 C35 11 38 14 38 17 Z" fill="#8C877E" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<circle cx="14" cy="11" r="1.3" fill="#5A5650"/><circle cx="24" cy="9" r="1.1" fill="#5A5650"/><circle cx="29" cy="13" r="1.2" fill="#5A5650"/></svg>';
    for (var d = 0; d < 5; d++) {
      add('el_dust' + d, [[0, 'opacity:0;transform:translate(0,0)'], [2350 + d * 40, 'opacity:0;transform:translate(0,0)'], [2400 + d * 40, 'opacity:0.9;transform:translate(0,0)'],
        [2900, 'opacity:0;transform:translate(' + (14 + d * 6) + 'px,' + (-14 - d * 5) + 'px)'], [T, 'opacity:0']]);
      html += '<span style="' + at([V[0] - 10 + d * 5, V[1] + 10], 3) + ';z-index:6;border-radius:50%;background:#8C877E;' + anim('el_dust' + d, 'ease-out') + '"></span>';
    }
    // re-forms at base: little sparkle ring
    add('el_ring', [[0, 'opacity:0;transform:scale(0.3)'], [2550, 'opacity:0;transform:scale(0.3)'], [2620, 'opacity:1;transform:scale(0.8)'], [2900, 'opacity:0;transform:scale(1.8)'], [T, 'opacity:0']]);
    html += '<div style="' + at(H, 22) + ';z-index:7;border-radius:50%;border:2.5px solid #FFD84A;box-shadow:0 0 6px #FF8A00;box-sizing:border-box;' + anim('el_ring', 'ease-out') + '"></div>';

    // victim: knocked back, toasted + wobbling in the heat, slumps into ash, then re-forms at base
    var hx = H[0] - V[0], hy = H[1] - V[1];
    var vic = [[1150, st({ s: S })], [1200, st({ x: ux * 5, y: uy * 5, s: S })], [1300, st({ s: S })]];
    for (var w = 0; w < 6; w++) vic.push([1400 + w * 90, st({ sx: S * (w % 2 ? 0.94 : 1.06), sy: S * (w % 2 ? 1.07 : 0.95) })]);
    vic.push([1950, st({ s: S })], [2150, st({ y: 6, sx: S * 1.35, sy: S * 0.3 })], [2200, st({ y: 6, sx: S * 1.35, sy: S * 0.3, o: 0 })],
      [2201, st({ x: hx, y: hy, s: 0.2, o: 0 })], [2550, st({ x: hx, y: hy, s: 0.2, o: 0 })], [2700, st({ x: hx, y: hy, s: 1.3 })], [2800, st({ x: hx, y: hy, s: 0.92 })], [2900, st({ x: hx, y: hy, s: 1 })]);
    var inner = c.charInner('el_char', 1180, 2200, 2210, 'radial-gradient(circle at 35% 30%, #7a5a3a 0 10%, #3a2414 45%, #160b05 78%)') +
      c.smokeInner('el_smk', [[1400, -2], [1650, 1.5], [1900, -0.5]]);
    // ember glow on the toasted marble
    c.add('el_emb', [[0, 'opacity:0'], [1180, 'opacity:0'], [1250, 'opacity:0.9'], [1500, 'opacity:0.5'], [1750, 'opacity:0.9'], [2150, 'opacity:0'], [T, 'opacity:0']]);
    inner += '<span style="position:absolute;inset:-1.5px;border-radius:50%;box-shadow:inset 0 -2px 3px rgba(255,120,0,0.9), 0 0 3px rgba(255,120,0,0.8);' + c.anim('el_emb') + '"></span>';
    return {
      DONE: 2900, wordAt: 1250, under: under, html: html, vic: vic, inner: inner,
      atk: [[850, {}], [900, { x: -ux * 4, y: -uy * 4 }], [1050, {}]]
    };
  }
},
    4: {
  word: 'CLANG!', msg: 'Dropped an anvil on Blake', emoji: '', melee: true,
  effect: function (c) {
    var O = c.O, V = c.VS, add = c.add, at = c.at, anim = c.anim, st = c.st, S = c.S, T = c.T, ux = c.ux, uy = c.uy;
    var html = '', under = '';
    var HIT = O + 700;
    // shadow grows under the victim while the anvil falls (always straight down the screen)
    add('el_shd', [[0, 'opacity:0;transform:scale(0.2)'], [O + 300, 'opacity:0;transform:scale(0.2)'], [HIT, 'opacity:0.45;transform:scale(1)'],
      [O + 1450, 'opacity:0.45;transform:scale(1)'], [O + 1700, 'opacity:0;transform:scale(0.4)'], [T, 'opacity:0']]);
    under += '<div style="' + at([V[0], V[1] + 13], 54, 14) + ';z-index:5;border-radius:50%;background:' + pickTheme('#1B2333', '#111', '#111', '#111') + ';' + anim('el_shd', 'ease-in') + '"></div>';
    // anvil (52 × 34 on screen): falls O+500 → HIT, bounces, sits, then lifts away
    var restY = 0;
    add('el_anv', [[0, 'opacity:0;transform:translateY(-190px)'], [O + 499, 'opacity:0;transform:translateY(-190px)'], [O + 500, 'opacity:1;transform:translateY(-190px);animation-timing-function:cubic-bezier(.55,0,1,.45)'],
      [HIT, 'opacity:1;transform:translateY(' + restY + 'px);animation-timing-function:ease-out'], [HIT + 80, 'opacity:1;transform:translateY(-9px);animation-timing-function:ease-in'],
      [HIT + 160, 'opacity:1;transform:translateY(0px)'], [HIT + 200, 'opacity:1;transform:translateY(-2px)'], [HIT + 240, 'opacity:1;transform:translateY(0px)'],
      [O + 1450, 'opacity:1;transform:translateY(0px);animation-timing-function:ease-in'], [O + 1700, 'opacity:0;transform:translateY(-60px)'], [T, 'opacity:0']]);
    var AY = V[1] - 14;   // anvil sits on the squashed marble
    html += '<svg style="' + at([V[0], AY], 52, 34) + ';z-index:7;overflow:visible;' + anim('el_anv') + '" viewBox="0 0 52 34">' +
      '<path d="M2 3 H40 C46 3 50 6 51 10 C45 10 41 11 38 14 V20 H44 V31 H8 V20 H14 V14 C9 13 4 9 2 3 Z" fill="#3E4247" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M5 5 H39" stroke="#9AA1A8" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M16 15 V20 M36 15 V20" stroke="#6B7178" stroke-width="1.5"/></svg>';
    // speed lines above the falling anvil
    add('el_spd', [[0, 'opacity:0;transform:translateY(-150px)'], [O + 520, 'opacity:0;transform:translateY(-150px)'], [O + 560, 'opacity:0.9;transform:translateY(-130px)'],
      [HIT, 'opacity:0.9;transform:translateY(-12px)'], [HIT + 120, 'opacity:0;transform:translateY(-12px)'], [T, 'opacity:0']]);
    html += '<svg style="' + at([V[0], AY - 34], 40, 26) + ';z-index:7;overflow:visible;' + anim('el_spd') + '" viewBox="0 0 40 26"><g stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="2" stroke-linecap="round">' +
      '<path d="M8 2 V18"/><path d="M20 0 V22"/><path d="M32 2 V18"/></g></svg>';
    // dust puffs squirting out both sides on impact
    [-1, 1].forEach(function (sd, i) {
      for (var k = 0; k < 2; k++) {
        var n = 'el_dst' + i + k;
        add(n, [[0, 'opacity:0;transform:translate(0,0) scale(0.4)'], [HIT - 1, 'opacity:0;transform:translate(0,0) scale(0.4)'], [HIT + 20, 'opacity:1;transform:translate(0,0) scale(0.8)'],
          [HIT + 380, 'opacity:0;transform:translate(' + (sd * (26 + k * 12)) + 'px,' + (-6 - k * 6) + 'px) scale(1.5)'], [T, 'opacity:0']]);
        html += '<div style="' + at([V[0] + sd * 22, V[1] + 9], 14 - k * 3) + ';z-index:7;border-radius:50%;background:#ECE8E0;border:1.8px solid ' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + ';box-sizing:border-box;' + anim(n, 'ease-out') + '"></div>';
      }
    });
    // little impact stars
    add('el_imp', [[0, 'opacity:0;transform:scale(0.3)'], [HIT - 1, 'opacity:0;transform:scale(0.3)'], [HIT + 40, 'opacity:1;transform:scale(1)'], [HIT + 260, 'opacity:0;transform:scale(1.4)'], [T, 'opacity:0']]);
    html += '<svg style="' + at([V[0], V[1] + 4], 90, 40) + ';z-index:6;overflow:visible;' + anim('el_imp', 'ease-out') + '" viewBox="0 0 90 40"><g stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="2.2" stroke-linecap="round">' +
      '<path d="M4 20 L14 20"/><path d="M8 8 L16 14"/><path d="M8 32 L16 26"/><path d="M86 20 L76 20"/><path d="M82 8 L74 14"/><path d="M82 32 L74 26"/></g></svg>';

    // victim: squashed flat (HIT → O+1650), peels back up with a wobble, then the arc home
    var vic = [[O + 600, st({ s: S })], [HIT, st({ s: S })], [HIT + 40, st({ y: 11, sx: S * 1.75, sy: S * 0.3 })],
      [HIT + 160, st({ y: 10, sx: S * 1.6, sy: S * 0.36 })], [HIT + 240, st({ y: 11, sx: S * 1.7, sy: S * 0.32 })], [O + 1650, st({ y: 11, sx: S * 1.7, sy: S * 0.32 })],
      [O + 1800, st({ y: -3, sx: S * 0.85, sy: S * 1.25 })], [O + 1890, st({ y: 2, sx: S * 1.08, sy: S * 0.9 })], [O + 1960, st({ sx: S * 0.97, sy: S * 1.03 })], [O + 2000, st({ s: S })]]
      .concat(c.arcHome(c.V, O + 2000, S));
    var inner = c.starsInner('el_star', O + 1700, O + 2300);
    return {
      DONE: O + 2900, sepOff: O + 2000, wordAt: HIT + 40, under: under, html: html, vic: vic, inner: inner,
      // attacker gives a little "ta-da" hop as the anvil lands
      atk: [[HIT, {}], [HIT + 120, { y: -6 }], [HIT + 240, {}]]
    };
  }
},
    5: {
  word: 'SHING!', msg: 'Sliced Blake in half', emoji: '⚔️', melee: true,
  effect: function (c) {
    var O = c.O, V = c.VS, A = c.AS, add = c.add, at = c.at, anim = c.anim, st = c.st, S = c.S, T = c.T, ux = c.ux, uy = c.uy;
    var html = '', under = '';
    var HIT = O + 760;
    // cut line runs diagonally across the victim (60° off the attack line), so it reads from any direction
    var th = Math.atan2(uy, ux) + Math.PI / 3, cx = Math.cos(th), cy = Math.sin(th), deg = th * 180 / Math.PI;
    var nx = -cy, ny = cx;                         // normal to the cut (halves slide apart along it)
    // blade: hovers beside the attacker (O+250→O+650), gleams, then zips through the victim along the cut (O+650→HIT)
    var side = Math.hypot(A[0] + nx * 10 - 192.5, A[1] + ny * 10 - 192.5) < Math.hypot(A[0] - nx * 10 - 192.5, A[1] - ny * 10 - 192.5) ? 1 : -1;
    var hov = [A[0] - ux * 6 + nx * side * 46, A[1] - uy * 6 + ny * side * 46], hr = -75;
    var s0 = [V[0] - cx * 58, V[1] - cy * 58], s1 = [V[0] + cx * 70, V[1] + cy * 70];
    function bt(p, o, r) { return 'opacity:' + o + ';transform:translate(' + (p[0] - hov[0]).toFixed(1) + 'px,' + (p[1] - hov[1]).toFixed(1) + 'px) rotate(' + r.toFixed(1) + 'deg)'; }
    add('el_bl', [[0, bt(hov, 0, hr - 15)], [O + 250, bt(hov, 0, hr - 15)], [O + 380, bt(hov, 1, hr)], [O + 600, bt([hov[0], hov[1] - 4], 1, hr)],
      [O + 700, bt(s0, 1, deg)], [HIT, bt(s1, 1, deg)], [HIT + 90, bt([s1[0] + cx * 14, s1[1] + cy * 14], 0, deg)], [T, bt(hov, 0, deg)]]);
    html += '<div style="' + at(hov, 0) + ';z-index:8;' + anim('el_bl', 'ease-in') + '">' +
      '<svg width="70" height="16" viewBox="0 0 70 16" style="position:absolute;left:-35px;top:-8px;overflow:visible">' +
      '<path d="M18 5 L60 5.5 L69 8 L60 10.5 L18 11 Z" fill="#E9EEF3" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M20 8 L62 8" stroke="#9FB0C0" stroke-width="1.2"/>' +
      '<rect x="13" y="2" width="4.5" height="12" rx="1.5" fill="#C9963B" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1.5"/>' +
      '<rect x="1" y="5.5" width="12" height="5" rx="2" fill="#3A2A20" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1.5"/></svg></div>';
    // gleam sparkle on the blade while it hovers
    add('el_glm', [[0, 'opacity:0;transform:scale(0) rotate(0deg)'], [O + 460, 'opacity:0;transform:scale(0) rotate(0deg)'], [O + 530, 'opacity:1;transform:scale(1.1) rotate(45deg)'],
      [O + 620, 'opacity:0;transform:scale(0.2) rotate(90deg)'], [T, 'opacity:0']]);
    html += '<svg style="' + at([hov[0] + Math.cos(hr * Math.PI / 180) * 18, hov[1] + Math.sin(hr * Math.PI / 180) * 18 - 4], 22) + ';z-index:9;overflow:visible;' + anim('el_glm', 'ease-out') + '" viewBox="0 0 22 22">' +
      '<path d="M11 0 L13 9 L22 11 L13 13 L11 22 L9 13 L0 11 L9 9 Z" fill="#FFFFFF" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="1"/></svg>';
    // slash streak left across the victim (HIT → +450)
    add('el_slash', [[0, 'opacity:0;transform:rotate(' + deg + 'deg) scaleX(0)'], [O + 690, 'opacity:0;transform:rotate(' + deg + 'deg) scaleX(0)'], [HIT, 'opacity:1;transform:rotate(' + deg + 'deg) scaleX(1)'],
      [HIT + 250, 'opacity:1;transform:rotate(' + deg + 'deg) scaleX(1)'], [HIT + 500, 'opacity:0;transform:rotate(' + deg + 'deg) scaleX(1.15)'], [T, 'opacity:0']]);
    html += '<div style="' + at(V, 96, 8) + ';z-index:7;border-radius:50%;background:linear-gradient(90deg, rgba(255,255,255,0), #FFFFFF 35%, #FFFFFF 65%, rgba(255,255,255,0));' +
      'box-shadow:0 0 6px 2px rgba(160,200,255,0.8);' + anim('el_slash', 'ease-out') + '"></div>';

    // the victim holds still with the cut showing, then hides as two halves take over (HIT+250)
    var SPLIT = HIT + 250;
    var vic = [[O + 600, st({ s: S })], [HIT, st({ s: S })], [HIT + 40, st({ x: ux * 2, y: uy * 2, s: S })], [HIT + 120, st({ s: S })],
      [SPLIT - 1, st({ s: S })], [SPLIT, st({ s: S, o: 0 })]];
    // after the halves land at base, the whole marble pops back
    var H = c.H, hx = H[0] - c.V[0], hy = H[1] - c.V[1], ARR = O + 2450;
    vic.push([SPLIT + 1, st({ x: hx, y: hy, o: 0 })], [ARR - 1, st({ x: hx, y: hy, o: 0 })], [ARR, st({ x: hx, y: hy, s: 1.25 })], [ARR + 120, st({ x: hx, y: hy, s: 0.92 })], [ARR + 220, st({ x: hx, y: hy, s: 1 })]);

    // two halves: wrapper (moves) > rotated clip box (half) > counter-rotated marble
    var halves = '';
    [-1, 1].forEach(function (sd, i) {
      var off = [nx * sd * 6, ny * sd * 6], slip = [cx * sd * -3, cy * sd * -3];
      var hs = [[0, st({ o: 0, s: S, x: V[0] - c.V[0], y: V[1] - c.V[1] })], [SPLIT - 1, st({ o: 0, s: S, x: V[0] - c.V[0], y: V[1] - c.V[1] })],
        [SPLIT, st({ s: S, x: V[0] - c.V[0], y: V[1] - c.V[1] })],
        [SPLIT + 350, st({ s: S, x: V[0] - c.V[0] + off[0] + slip[0], y: V[1] - c.V[1] + off[1] + slip[1], r: sd * 14 })],
        [O + 1550, st({ s: S, x: V[0] - c.V[0] + off[0] + slip[0], y: V[1] - c.V[1] + off[1] + slip[1], r: sd * 14 })]];
      // each half flies home on its own (slightly different bow), meeting at the base slot
      var P0 = [V[0] + off[0] + slip[0], V[1] + off[1] + slip[1]];
      hs = hs.concat(c.arcHome(P0, O + 1550, S, { spin: sd * 200, r0: sd * 14, bow: 0.45 + sd * 0.12 }));
      hs.push([ARR - 1, st({ x: hx, y: hy, s: 1, r: sd * 214 })], [ARR, st({ x: hx, y: hy, s: 1, r: sd * 214, o: 0 })], [T, st({ x: hx, y: hy, o: 0 })]);
      add('el_half' + i, hs);
      var clipTop = sd < 0 ? 0 : 7;
      halves += '<span style="' + at(c.V, 14) + ';z-index:6;' + anim('el_half' + i) + '">' +
        '<span style="position:absolute;inset:0;transform:rotate(' + deg + 'deg)">' +
        '<span style="position:absolute;left:-1px;top:' + (clipTop - (sd < 0 ? 1 : 0)) + 'px;width:16px;height:8px;overflow:hidden">' +
        '<span style="position:absolute;left:1px;top:' + (-clipTop + (sd < 0 ? 1 : 0)) + 'px;width:14px;height:14px;transform:rotate(' + (-deg) + 'deg);' + c.marble(c.victimColor) + '"></span>' +
        '</span></span></span>';
    });
    html += halves;
    return {
      DONE: O + 2700, sepOff: O + 1550, wordAt: HIT + 30, under: under, html: html, vic: vic,
      // attacker lunges a little toward the victim as the blade goes through
      atk: [[O + 640, {}], [O + 720, { x: ux * 5, y: uy * 5 }], [HIT + 200, {}]]
    };
  }
},
    6: {
  word: 'SHLOOP!', msg: 'Sent Blake into the void', emoji: '🌀', melee: false,
  effect: function (c) {
    var A = c.A, V = c.V, H = c.H, ux = c.ux, uy = c.uy, add = c.add, at = c.at, anim = c.anim, st = c.st, S = c.S, T = c.T;
    var html = '', under = '';
    // a swirl disc (spins forever on its own; its size is driven by the timeline)
    function swirl(size, dark) {
      var arms = '';
      for (var k = 0; k < 4; k++) {
        arms += '<path transform="rotate(' + (k * 90) + ' 50 50)" d="M50 50 C50 36 62 28 74 32 C84 36 90 46 88 58" fill="none" stroke="' + (k % 2 ? '#C79BFF' : '#FFFFFF') + '" stroke-width="5" stroke-linecap="round" opacity="0.9"/>';
      }
      return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 100 100" style="display:block;overflow:visible">' +
        '<circle cx="50" cy="50" r="48" fill="url(#el_vg' + (dark ? 'd' : 'l') + ')" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="3"/>' +
        '<g style="transform-origin:50px 50px;animation:sp_spin 0.7s linear infinite">' + arms + '</g>' +
        '<circle cx="50" cy="50" r="9" fill="#0B0414"/></svg>';
    }
    html += '<svg width="0" height="0" style="position:absolute"><defs>' +
      '<radialGradient id="el_vgd"><stop offset="0" stop-color="#0B0414"/><stop offset="0.45" stop-color="#3A0F6B"/><stop offset="1" stop-color="#7B2CFF"/></radialGradient>' +
      '<radialGradient id="el_vgl"><stop offset="0" stop-color="#0B0414"/><stop offset="0.5" stop-color="#5A1FA8"/><stop offset="1" stop-color="#A066FF"/></radialGradient></defs></svg>';

    // attacker winds up: purple aura + spin (250–700)
    add('el_aura', [[0, 'opacity:0;transform:scale(0.5)'], [250, 'opacity:0;transform:scale(0.5)'], [450, 'opacity:0.9;transform:scale(1)'], [700, 'opacity:0.9;transform:scale(1.15)'],
      [900, 'opacity:0;transform:scale(1.5)'], [T, 'opacity:0']]);
    under += '<div style="' + at(A, 62) + ';z-index:5;border-radius:50%;background:radial-gradient(circle, rgba(200,160,255,0.9) 0 22%, rgba(123,44,255,0.5) 48%, rgba(123,44,255,0) 70%);' + anim('el_aura') + '"></div>';

    // ring shot: flies attacker → victim (700–1000)
    var R0 = [A[0] + ux * 20, A[1] + uy * 20];
    add('el_shot', [[0, 'opacity:0;transform:translate(0px,0px) scale(0.3)'], [699, 'opacity:0;transform:translate(0px,0px) scale(0.3)'], [700, 'opacity:1;transform:translate(0px,0px) scale(0.5)'],
      [1000, 'opacity:1;transform:translate(' + (V[0] - R0[0]).toFixed(1) + 'px,' + (V[1] - R0[1]).toFixed(1) + 'px) scale(1)'], [1020, 'opacity:0;transform:translate(' + (V[0] - R0[0]).toFixed(1) + 'px,' + (V[1] - R0[1]).toFixed(1) + 'px) scale(1.2)'], [T, 'opacity:0']]);
    html += '<div style="' + at(R0, 24) + ';z-index:7;' + anim('el_shot', 'ease-in') + '">' + swirl(24, false) + '</div>';

    // the void opens under the victim (1000–1300), pulls it in, closes (1900–2200)
    add('el_void', [[0, 'opacity:0;transform:scale(0)'], [999, 'opacity:0;transform:scale(0)'], [1000, 'opacity:1;transform:scale(0.2)'], [1200, 'opacity:1;transform:scale(1.12)'],
      [1300, 'opacity:1;transform:scale(1)'], [1500, 'opacity:1;transform:scale(1.04)'], [1900, 'opacity:1;transform:scale(1)'], [2050, 'opacity:1;transform:scale(1.15)'], [2200, 'opacity:0;transform:scale(0)'], [T, 'opacity:0']]);
    under += '<div style="' + at(V, 74) + ';z-index:5;' + anim('el_void', 'ease-in-out') + '">' + swirl(74, true) + '</div>';
    // pull lines spiralling in
    add('el_pull', [[0, 'opacity:0;transform:rotate(0deg) scale(1.3)'], [1250, 'opacity:0;transform:rotate(0deg) scale(1.3)'], [1350, 'opacity:0.9;transform:rotate(-60deg) scale(1.15)'],
      [1900, 'opacity:0.9;transform:rotate(-420deg) scale(0.75)'], [2000, 'opacity:0;transform:rotate(-480deg) scale(0.5)'], [T, 'opacity:0']]);
    html += '<svg style="' + at(V, 100) + ';z-index:7;overflow:visible;' + anim('el_pull') + '" viewBox="0 0 100 100"><g fill="none" stroke="' + pickTheme('#1B2333', '#111', '#F4EEFF', '#111') + '" stroke-width="2.2" stroke-linecap="round">' +
      '<path d="M50 4 C68 6 80 14 86 26"/><path d="M96 50 C94 68 86 80 74 86"/><path d="M50 96 C32 94 20 86 14 74"/><path d="M4 50 C6 32 14 20 26 14"/></g></svg>';

    // at base: a small void opens, spits the marble out, closes
    add('el_void2', [[0, 'opacity:0;transform:scale(0)'], [2200, 'opacity:0;transform:scale(0)'], [2201, 'opacity:1;transform:scale(0.2)'], [2400, 'opacity:1;transform:scale(1)'],
      [2650, 'opacity:1;transform:scale(1)'], [2850, 'opacity:0;transform:scale(0)'], [T, 'opacity:0']]);
    under += '<div style="' + at(H, 34) + ';z-index:5;' + anim('el_void2', 'ease-in-out') + '">' + swirl(34, true) + '</div>';

    // victim: wobbles and spins on the void, gets sucked in spiralling, pops out at base
    var hx = H[0] - V[0], hy = H[1] - V[1];
    var vic = [[1000, st({ s: S })], [1100, st({ s: S, r: 20 })], [1200, st({ s: S, r: -25 })], [1300, st({ s: S, r: 30 })], [1400, st({ s: S * 1.04, r: -20 })], [1500, st({ s: S, r: 0 })]];
    for (var k = 1; k <= 8; k++) {
      var q = k / 8, a = q * Math.PI * 3, rad = 9 * (1 - q);
      vic.push([1500 + 400 * q, st({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.6, s: S * (1 - q * 0.97), r: -900 * q, sx: S * (1 - q * 0.97) * (1 + 0.25 * q), sy: S * (1 - q * 0.97) * (1 - 0.15 * q) })]);
    }
    vic.push([1901, st({ s: 0.05, o: 0, r: -900 })], [1902, st({ x: hx, y: hy, s: 0.05, o: 0, r: -360 })], [2400, st({ x: hx, y: hy, s: 0.05, o: 0, r: -360 })],
      [2401, st({ x: hx, y: hy, s: 0.1, r: -360 })], [2580, st({ x: hx, y: hy - 6, s: 1.35, r: -40 })], [2680, st({ x: hx, y: hy, s: 0.92, r: 0 })], [2800, st({ x: hx, y: hy, s: 1 })]);
    var inner = c.starsInner('el_star', 1000, 1500);
    return {
      DONE: 2800, wordAt: 1550, under: under, html: html, vic: vic, inner: inner,
      atk: [[250, {}], [700, { r: 360 }], [760, { r: 360, x: -ux * 3, y: -uy * 3 }], [900, { r: 360 }], [901, {}]]
    };
  }
},
  };
}
