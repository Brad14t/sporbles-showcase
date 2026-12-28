// Reads each 09 frame (Clean; every theme shows the same game) into a gallery fixture (Task 4.5):
// `node scripts/gen-board-fixtures.ts`. Marbles, trail spots and colours are matched to the board geometry,
// so the gallery draws the same position with the real Board component.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const geo = JSON.parse(readFileSync(join(root, 'src', 'ui', 'assets', 'board-geometry-3-to-8.json'), 'utf8')).boards as Record<
  string,
  { track: [number, number][]; home: Record<string, [number, number][]>; base: Record<string, [number, number][]> }
>;

const HEX: Record<string, string> = {
  FF1F3D: 'Red', FF8A00: 'Orange', FFF04D: 'Lemon', '7CE800': 'Lime', '00D5FF': 'Cyan', '2B3CFF': 'Royal', E400C8: 'Magenta', '7A4A1F': 'Brown',
};
const COLOR_OF = (hex: string) => {
  const c = HEX[hex.replace('#', '').toUpperCase()];
  if (!c) throw new Error(`not a marble colour: ${hex}`);
  return c;
};
const RANKS: Record<string, string> = { Ace: 'A', Jack: 'J', Queen: 'Q', King: 'K', Joker: 'JOKER' };
const rankOf = (label: string) => {
  const w = /^(\w+)/.exec(label)![1]!;
  return RANKS[w] ?? w;
};
const NAMES = ['Ana', 'Kai', 'Lu', 'Mo', 'Tess', 'Ray', 'Ivy', 'Ned'];

type Loc = { kind: 'track'; index: number } | { kind: 'home'; slot: number } | { kind: 'base'; slot: number };

function nearest(n: number, x: number, y: number): { seat: number | null; loc: Loc } {
  const g = geo[String(n)]!;
  let best = { d: Infinity, seat: null as number | null, loc: { kind: 'track', index: 0 } as Loc };
  const consider = (p: [number, number], seat: number | null, loc: Loc) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < best.d) best = { d, seat, loc };
  };
  g.track.forEach((p, index) => consider(p, null, { kind: 'track', index }));
  for (const [s, ps] of Object.entries(g.home)) ps.forEach((p, i) => consider(p, Number(s), { kind: 'home', slot: i + 1 }));
  for (const [s, ps] of Object.entries(g.base)) ps.forEach((p, i) => consider(p, Number(s), { kind: 'base', slot: i }));
  if (best.d > 1) throw new Error(`no spot near ${x},${y} (n=${n}, off by ${best.d.toFixed(1)})`);
  return best;
}

export function parseFrame(html: string) {
  const n = Number(/aria-label="Board, (\d) players"/.exec(html)![1]);
  const b0 = html.indexOf('aria-label="Board');
  const b1 = html.indexOf('Kills this game');
  const board = html.slice(b0, b1);
  const handAt = html.indexOf('aria-label="Your hand"');

  // Marbles: positioned spans with a marble colour (Clean: gloss + colour).
  const found: { color: string; seat: number | null; loc: Loc; ring: 'pick' | 'picked' | null }[] = [];
  for (const m of board.matchAll(/opacity: 1; position: absolute; left: ([\d.]+)px; top: ([\d.]+)px; width: ([\d.]+)px;[^"]*?rgba\(255,255,255,0\) 32%\), (#\w{6})([^"]*)/g)) {
    const w = Number(m[3]);
    // The crowded picker's 36 px copies, and its pale lit spots (#F3E2BE), aren't marbles.
    if (w > 20 || !HEX[m[4]!.replace('#', '').toUpperCase()]) continue;
    found.push({ color: COLOR_OF(m[4]!), ...nearest(n, Number(m[1]) + w / 2, Number(m[2]) + w / 2), ring: m[5]!.includes('0 0 0 5.5px') ? 'picked' : m[5]!.includes('0 0 0 4.5px') ? 'pick' : null });
  }
  // Seat colours: from marbles in base or home; any seat left over takes the home ring's colour.
  const seatColor: (string | null)[] = Array.from({ length: n }, () => null);
  for (const f of found) if (f.seat !== null) seatColor[f.seat] = f.color;
  for (let s = 0; s < n; s++) {
    if (seatColor[s]) continue;
    const [hx, hy] = geo[String(n)]!.home[String(s)]![0]!;
    for (const m of board.matchAll(/position: absolute; left: ([\d.]+)px; top: ([\d.]+)px; width: ([\d.]+)px; height: [\d.]+px; box-sizing: border-box; border-radius: 50%; border: [\d.]+px solid (#\w{6}); background: (#\w{6})/g)) {
      const w = Number(m[3]);
      if (Math.hypot(Number(m[1]) + w / 2 - hx, Number(m[2]) + w / 2 - hy) < 1) seatColor[s] = ringColor(m[4]!);
    }
  }
  const seatOf = (color: string) => {
    const s = seatColor.indexOf(color);
    if (s < 0) throw new Error(`no seat for ${color}`);
    return s;
  };
  const counts = new Map<number, number>();
  const marbles = found.map((f) => {
    const owner = f.seat ?? seatOf(f.color);
    const k = counts.get(owner) ?? 0;
    counts.set(owner, k + 1);
    return { id: `m${owner}-${k}`, owner, loc: f.loc.kind === 'base' ? { kind: 'base' as const } : f.loc, baseSlot: f.loc.kind === 'base' ? f.loc.slot : null };
  });
  // Every seat has 4 marbles (R-4.1). The fixture copies what the frame draws, so a slip in a frame is
  // reported, not fixed (the 3-player frame draws 5 Magenta and 3 Cyan).
  for (let s = 0; s < n; s++) if ((counts.get(s) ?? 0) !== 4) console.warn(`  frame draws ${counts.get(s) ?? 0} marbles for seat ${s}`);

  // Names: pills, Starting next and the strip name colours.
  const names: (string | null)[] = Array.from({ length: n }, () => null);
  const pill = (role: string) => {
    const m = new RegExp(`aria-label="${role}: ([^"]+)"[^>]*>.*?background: (#\\w{6})`).exec(html);
    return m ? { name: m[1]!, seat: seatOf(COLOR_OF(m[2]!)) } : null;
  };
  const prev = pill('Previous');
  const now = pill('Now playing');
  const next = pill('Next');
  const sn = /Starting next<\/span><span[^>]*background: (#\w{6})[^>]*><\/span><span[^>]*>([^<]+)</.exec(html);
  const startingNext = sn ? { name: sn[2]!, seat: seatOf(COLOR_OF(sn[1]!)) } : null;
  const st = /Round (\d+) · (Dealing|Card pass).*?background: (#\w{6}).*?<\/span>([^<]+) starts/.exec(html);
  const strip = st ? { round: Number(st[1]), seat: seatOf(COLOR_OF(st[3]!)), name: st[4]!.trim(), label: st[2] as 'Dealing' | 'Card pass' } : null;
  for (const p of [prev, now, next, startingNext, strip]) if (p) names[p.seat] = p.name;
  // 14: "Pass a card to Jo" (before 2026-12-15: "... to your teammate Jo") names the seat the Pass button's dot is coloured for.
  // The pass-pick frame has no button (nothing picked): the teammate sits opposite the viewer in a 2v2 game (R-6.2.1).
  const mate = /Pass a card to (?:your teammate )?(\w+)</.exec(html);
  const mateDot = /Pass \w+ to <span[^>]*(?:background|border: [\d.]+px solid): ?(#\w{6})/.exec(html);
  if (mate) {
    const seat = mateDot ? seatColor.indexOf(COLOR_OF(mateDot[1]!)) : 2;
    if (seat >= 0 && names[seat] === null) names[seat] = mate[1]!;
  }
  const used = new Set(names.filter(Boolean));
  const spare = NAMES.filter((x) => !used.has(x));
  // Seat 0 is the viewer, Blake in every frame that names him.
  if (names[0] === null && !used.has('Blake')) names[0] = 'Blake';
  const seats = seatColor.map((color, seat) => ({ seat, name: names[seat] ?? spare.shift()!, color: color! }));

  const dealerIn = (role: string) => new RegExp(`aria-label="${role}: [^"]+"[^]*?(?=<div aria-label=|</div></div>)`).exec(html)?.[0].includes('aria-label="Dealer"') ?? false;

  // Hand: the cards in "Your hand", dimmed ones can't be played.
  const title = /padding-right: \d+px[^>]*><span[^>]*>([^<]+)</.exec(html.slice(handAt))?.[1] ?? '';
  // On others' turns the whole hand waits (dimmed as one, Step 3 F14), so dim cards there aren't "can't play".
  // The frames animate the trailing dots, so the text is "Sam is playing" / "Dealing".
  const waiting = / is playing$/.test(title) || title === 'Dealing' || title === 'Dealing and trading';
  const handCards = [...html.slice(handAt).matchAll(/<div style="position: relative; ([^"]*)"><div style="position: relative; width: 58[^]*?aria-label="([^"]+)"/g)];
  const hand = handCards.map((m) => ({
    rank: rankOf(m[2]!),
    // 14 pass-received: the received card is in the sender's colour.
    color: (/, (\w+)$/.exec(m[2]!)?.[1] ?? 'Lime') as string,
    // 13: the burn frames' cards carry the ember edge (emberedge / Christmas hearth).
    state: /animation: (emberedge|hearth)/.test(m[1]!) ? ('burn' as const) : !waiting && m[1]!.includes('opacity') ? ('cantPlay' as const) : ('normal' as const),
  }));
  // 13 folded: the hand mid-flip; the cards it folds.
  const foldedRanks = html.includes('animation: dis_fo') ? [...html.slice(handAt).matchAll(/aria-label="([^"]+) of spoon, Lime"|aria-label="(Joker), Lime"/g)].map((m) => rankOf(m[1] ?? m[2]!)) : null;
  const selected = handCards.findIndex((m) => m[1]!.includes('scale(1.16)'));

  const centreLabel = /aria-label="([^"]+), (\w+)" style="width: 180px/.exec(board);
  const centre = centreLabel ? { rank: rankOf(centreLabel[1]!), color: centreLabel[2]! } : null;

  const trail = [...board.matchAll(/<span aria-hidden="true" style="position: absolute; left: ([\d.]+)px; top: ([\d.]+)px; width: ([\d.]+)px; height: [\d.]+px; border-radius: 50%; background: #\w{6}; box-shadow: 0 0 [\d.]+px (#\w{6})/g)].map((m) => {
    const w = Number(m[3]);
    const at = nearest(n, Number(m[1]) + w / 2, Number(m[2]) + w / 2);
    const owner = at.seat ?? -1;
    return at.loc.kind === 'track' ? { kind: 'track' as const, index: at.loc.index, owner } : { kind: 'home' as const, slot: (at.loc as { slot: number }).slot, owner };
  });
  // Trail colour: the mover's — whoever played the card in the centre (else the previous pill).
  const mover = centre ? seatOf(centre.color) : (prev?.seat ?? 0);
  for (const t of trail) if (t.owner < 0 || t.kind === 'track') t.owner = mover;

  // 10 Card choices / 12 confirm-kill: lit spots, their labels, rings, ⓧ, Do nothing and callouts.
  const labels = [...board.matchAll(/left: ([\d.]+)px; top: ([\d.]+)px; transform: translate\(-50%,-100%\);[^>]*>([^<]+)</g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), text: m[3]! }));
  // 11: the 7's step numbers drawn over lit spots (16 px squares centred on the spot).
  const numbers = [...board.matchAll(/aria-hidden="true" style="position: absolute; left: ([\d.]+)px; top: ([\d.]+)px; z-index: 4; width: 16px;[^>]*>(\d)</g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), n: Number(m[3]) }));
  const targets = [...board.matchAll(/aria-label="(Move here|Kill|Switch with this marble)" style="position: absolute; left: ([\d.]+)px; top: ([\d.]+)px; width: ([\d.]+)px;([^"]*)"/g)].map((m) => {
    const w = Number(m[4]);
    const cx = Number(m[2]) + w / 2;
    const cy = Number(m[3]) + w / 2;
    const at = nearest(n, cx, cy);
    const lab = labels.find((l) => Math.abs(l.x - cx) < 1 && Math.abs(l.y - (cy - w / 2 - 5)) < 1.5)?.text ?? null;
    const kill = m[1] === 'Kill';
    // Blake, 2026-12-04: labels never name a player ("Start Jo" is drawn "Start").
    const label = kill || lab === null ? null : lab.startsWith('Start') ? 'Start' : lab;
    const num = numbers.find((x) => Math.abs(x.x + 8 - cx) < 1.5 && Math.abs(x.y + 8 - cy) < 1.5);
    return {
      loc: at.loc.kind === 'track' ? { kind: 'track' as const, index: at.loc.index } : { kind: 'home' as const, slot: (at.loc as { slot: number }).slot },
      homeOwner: at.loc.kind === 'home' ? at.seat : null,
      label,
      step: num ? num.n : null,
      kill,
      marked: kill && m[5]!.includes('border: 4px'),
    };
  });
  const lines = [...board.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].map((m) => m.slice(1, 5).map(Number));
  const copyLabels = [...board.matchAll(/left: ([\d.]+)px; top: ([\d.]+)px; transform: translateX\(-50%\); z-index: 6;[^>]*>([^<]+)</g)].map((m) => ({ x: Number(m[1]), text: m[3]! }));
  const callouts = [...board.matchAll(/aria-label="(Pick this marble|Move here)" style="(?:opacity: 1; )?position: absolute; (?:z-index: 6; )?left: ([\d.]+)px; top: ([\d.]+)px;[^"]*?z-index: 6|aria-label="(Pick this marble|Move here)" style="(?:opacity: 1; )?position: absolute; z-index: 6; left: ([\d.]+)px; top: ([\d.]+)px;[^"]*"/g)].map((m, i) => {
    const x = Number(m[2] ?? m[5]) + 18;
    const y = Number(m[3] ?? m[6]) + 18;
    const line = lines.find((l) => Math.abs(l[2]! - x) < 1.5 && Math.abs(l[3]! - y) < 1.5) ?? lines[i]!;
    const label = copyLabels.find((l) => Math.abs(l.x - x) < 1.5)?.text ?? null;
    const at = nearest(n, line[0]!, line[1]!);
    const marble = label === null ? found.find((f) => JSON.stringify(f.loc) === JSON.stringify(at.loc)) : undefined;
    return { kind: marble ? ('marble' as const) : ('target' as const), from: { x: line[0]!, y: line[1]! }, at: { x, y }, label: label === null ? null : label === 'HOME' ? 'Home' : label, at2: at.loc, color: marble?.color ?? null };
  });
  const handHtml = html.slice(handAt);
  const subtitle = /padding-right: \d+px[^>]*><span[^>]*>[^<]+<\/span><span[^>]*>([^<]+)</.exec(handHtml)?.[1] ?? null;
  const play =
    selected < 0
      ? null
      : {
          selected,
          subtitle,
          rings: [] as string[],
          picked: null as string | null,
          targets,
          cancel: handHtml.includes('Cancel selected card'),
          doNothing: /Do nothing<|DO NOTHING</.test(handHtml),
          callouts: callouts.map(({ at2: _a, ...c }) => c),
          panel: panelOf(html),
        };

  // 12 Kills & home: markers, bubbles, home bursts and the all-home glow.
  const fx = fxOf(html, board, n);

  const tm = /aria-label="(\d:\d\d) left"/.exec(html);
  const timer = tm ? { label: tm[1]!, fraction: Number(/conic-gradient\(#\w{6} (\d+)%/.exec(html)?.[1] ?? 0) / 100 } : null;

  if (play) {
    play.rings = marbles.filter((_, i) => found[i]!.ring !== null).map((m) => m.id);
    play.picked = marbles.find((_, i) => found[i]!.ring === 'picked')?.id ?? null;
  }

  return {
    n,
    seats,
    marbles,
    hand,
    title,
    waiting,
    centre,
    bar: strip
      ? { kind: 'strip' as const, round: strip.round, seat: strip.seat, label: strip.label }
      : { kind: 'pills' as const, previous: prev?.seat ?? null, current: now!.seat, next: next?.seat ?? null, dealer: dealerIn('Previous') ? prev!.seat : dealerIn('Now playing') ? now!.seat : dealerIn('Next') ? next!.seat : null },
    startingNext: startingNext?.seat ?? null,
    trail,
    timer,
    leaving: html.includes('Leave game?'),
    play,
    fx,
    folded: foldedRanks,
    pass: passOf(html, handCards.map((m) => m[1]!), seatOf),
  };
}

/** The marble colour a marker's lighter fill (85% colour + 15% white) was mixed from. */
function markerColor(hex: string): string {
  const rgb = (h: string) => [0, 2, 4].map((i) => parseInt(h.replace('#', '').slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex);
  let best = { d: Infinity, c: '' };
  for (const [h, c] of Object.entries(HEX)) {
    const m = rgb(h).map((v) => 0.85 * v + 0.15 * 255);
    const d = Math.hypot(m[0]! - r!, m[1]! - g!, m[2]! - b!);
    if (d < best.d) best = { d, c };
  }
  return best.c;
}

/** 12 frames: kill markers, the message bubbles, home bursts and the all-home glow. */
function fxOf(html: string, board: string, n: number) {
  const g = geo[String(n)]!;
  const markers = [...board.matchAll(/aria-label="(?:Gravestone|Present left where the marble was killed)" width="([\d.]+)" height="([\d.]+)"[^>]*left: ([\d.]+)px; top: ([\d.]+)px[^>]*>[^]*?fill="(#\w{6})"/g)].map((m) => {
    const cx = Number(m[3]) + Number(m[1]) / 2;
    const cy = Number(m[4]) + Number(m[2]) / 2;
    let best = { d: Infinity, index: 0 };
    g.track.forEach((p, index) => {
      const d = Math.hypot(p[0] - cx, p[1] - cy);
      if (d < best.d) best = { d, index };
    });
    return { color: markerColor(m[5]!), index: best.index, outside: best.d > 4 };
  });
  const live = html.slice(html.indexOf('aria-live="polite"'), html.indexOf('aria-label="Board'));
  const bubbles = [...live.matchAll(/background: (#\w{6})[^"]*"><\/span>([^<]+)<\/span>\s*<span[^>]*>([^<]+)(?:<span aria-hidden="true"[^>]*>([^<]+)<)?/g)].map((m) => ({ color: COLOR_OF(m[1]!), name: m[2]!, text: m[3]!.trim(), icon: m[4] ?? '' }));
  const spot = (x: number, y: number) => nearest(n, x, y);
  const bursts = [...board.matchAll(/left: ([\d.]+)px; top: ([\d.]+)px; width: ([\d.]+)px; height: [\d.]+px; box-sizing: border-box; border-radius: 50%; border: 3px solid (#\w{6}); animation: burst/g)].map((m) => {
    const w = Number(m[3]);
    const at = spot(Number(m[1]) + w / 2, Number(m[2]) + w / 2);
    return { seat: at.seat ?? 0, slot: (at.loc as { slot: number }).slot, color: COLOR_OF(m[4]!) };
  });
  const glows = [...board.matchAll(/left: ([\d.]+)px; top: ([\d.]+)px; width: ([\d.]+)px; height: [\d.]+px; border-radius: 50%; box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 4.5px (#\w{6})[^"]*animation: allhome/g)].map((m) => {
    const w = Number(m[3]);
    const at = spot(Number(m[1]) + w / 2, Number(m[2]) + w / 2);
    return { seat: at.seat ?? 0, slot: (at.loc as { slot: number }).slot, color: COLOR_OF(m[4]!) };
  });
  if (!markers.length && !bubbles.length && !bursts.length && !glows.length) return null;
  return { markers, bubbles, bursts, glows };
}

/** 14: the pick (selected card + "Pass 9 to Jo" button), the private timeout note and the 0:00 ring. */
function passOf(html: string, wrappers: string[], seatOf: (c: string) => number) {
  const btn = /Pass (\w+) to <span[^>]*background: (#\w{6})|Pass (\w+) to <span[^>]*border: [\d.]+px solid (#\w{6})/.exec(html);
  const note = /role="status"[^>]*>⏰ ([^<]+)</.exec(html)?.[1] ?? null;
  const ring = html.includes('aria-label="Time is up"');
  const selected = wrappers.findIndex((w) => w.includes('scale(1.16)'));
  // Blake, 2026-12-15 (pass-pick): the pass heading with nothing picked — no button, no note, no ring.
  if (!btn && !note && !ring) return /Pass a card to [^<]+<\/span>/.test(html) ? { selected: null, to: null, note: null, ring: false } : null;
  return { selected: selected < 0 ? null : selected, to: btn ? seatOf(COLOR_OF((btn[2] ?? btn[4])!)) : null, note, ring };
}

/** 11 seven-split: the "7 · how far?" panel's chips. */
function panelOf(html: string) {
  const i = html.indexOf('aria-label="Seven: how far"');
  if (i < 0) return null;
  const end = html.indexOf('Gold = move', i);
  const d = html.slice(i, end > 0 ? end : i + 8000);
  const left = Number(/(\d) spaces? left/.exec(d)?.[1] ?? 7);
  const chips = [...d.matchAll(/aria-label="Move (\d)( into home|, kills)?"/g)].map((m) => ({ steps: Number(m[1]), kill: m[2] === ', kills', home: m[2] === ' into home' }));
  return { left, keep: chips.filter((c) => !c.home), home: chips.filter((c) => c.home) };
}

/** Clean home rings: border = mix(marble 65%, #141A2E). */
function ringColor(hex: string): string {
  const rgb = (h: string) => [0, 2, 4].map((i) => parseInt(h.replace('#', '').slice(i, i + 2), 16));
  const [r, g, b] = rgb(hex);
  let best = { d: Infinity, c: '' };
  for (const [h, c] of Object.entries(HEX)) {
    const m = rgb(h).map((v, i) => 0.65 * v + 0.35 * [0x14, 0x1a, 0x2e][i]!);
    const d = Math.hypot(m[0]! - r!, m[1]! - g!, m[2]! - b!);
    if (d < best.d) best = { d, c };
  }
  return best.c;
}

export const STATES = ['default', 'first-turn', 'after-move', 'timer', 'new-round', 'three-players', 'five-players', 'six-players', 'seven-players', 'eight-players', 'leave-confirm'] as const;
/** Step 5 frames drawn on the board: key = "<screen>/<state>" (09 states keep their bare name). */
export const PLAY_STATES = [
  '09-game-board/card-selected',
  '09-game-board/marble-selected',
  '10-card-choices/ace-or-king',
  '10-card-choices/jack',
  '10-card-choices/joker',
  '10-card-choices/joker-do-nothing',
  '10-card-choices/home-choice',
  '10-card-choices/crowded-pick',
  '10-card-choices/crowded-home-choice',
  '12-kills-and-home/confirm-kill',
  '11-seven-split/seven-numbers',
  '11-seven-split/seven-split',
  '11-seven-split/seven-split-parts',
  '12-kills-and-home/kill',
  '12-kills-and-home/kill-marker',
  '12-kills-and-home/seven-double-kill',
  '12-kills-and-home/home',
  '12-kills-and-home/all-home',
  '13-discard-and-fold/discard',
  '13-discard-and-fold/blockaded',
  '13-discard-and-fold/folded',
  '14-pass-phase/pass-phase',
  '14-pass-phase/pass-pick',
  '14-pass-phase/pass-waiting',
  '14-pass-phase/pass-received',
  '14-pass-phase/pass-timeout',
] as const;
const fileOf = (key: string) => {
  const [screen, state] = key.includes('/') ? key.split('/') : ['09-game-board', key];
  const prefix = screen!.replace(/^\d+-/, '');
  return join(root, 'docs', 'design', 'screens', screen!, `${prefix}--${state}--clean.html`);
};
export const FRAME_KEYS: readonly string[] = [...STATES, ...PLAY_STATES];
export const frameFile = fileOf;

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const out: Record<string, ReturnType<typeof parseFrame>> = {};
  for (const s of FRAME_KEYS) {
    console.log(s);
    out[s] = parseFrame(readFileSync(fileOf(s), 'utf8'));
  }
  const file = join(root, 'src', 'ui', 'fixtures', 'board.ts');
  writeFileSync(
    file,
    `// Generated by scripts/gen-board-fixtures.ts from the 09 frames (Clean) — do not edit.\n` +
      `// The positions each 09 frame shows, for the dev gallery (phase-3-ui §2.4).\n` +
      `import type { Color } from '../../session/local/types';\n\n` +
      `export interface BoardFixture {\n  n: number;\n  seats: { seat: number; name: string; color: Color }[];\n  marbles: { id: string; owner: number; loc: { kind: 'base' } | { kind: 'track'; index: number } | { kind: 'home'; slot: 1 | 2 | 3 | 4 }; baseSlot: 0 | 1 | 2 | 3 | null }[];\n` +
      `  hand: { rank: string; color: string; state: 'normal' | 'cantPlay' | 'burn' }[];\n  title: string;\n  waiting: boolean;\n  centre: { rank: string; color: Color } | null;\n` +
      `  bar: { kind: 'strip'; round: number; seat: number; label: 'Dealing' | 'Card pass' } | { kind: 'pills'; previous: number | null; current: number; next: number | null; dealer: number | null };\n` +
      `  startingNext: number | null;\n  trail: ({ kind: 'track'; index: number; owner: number } | { kind: 'home'; slot: number; owner: number })[];\n  timer: { label: string; fraction: number } | null;\n  leaving: boolean;\n  play: PlayFixture | null;\n  fx: FxFixture | null;\n  folded: string[] | null;\n  pass: { selected: number | null; to: number | null; note: string | null; ring: boolean } | null;\n}\n\n` +
      `export interface FxFixture {
  markers: { color: Color; index: number; outside: boolean }[];
  bubbles: { color: Color; name: string; text: string; icon: string }[];
  bursts: { seat: number; slot: number; color: Color }[];
  glows: { seat: number; slot: number; color: Color }[];
}

` +
      `export interface PlayFixture {\n  selected: number;\n  subtitle: string | null;\n  rings: string[];\n  picked: string | null;\n  targets: { loc: { kind: 'track'; index: number } | { kind: 'home'; slot: 1 | 2 | 3 | 4 }; homeOwner: number | null; label: string | null; step: number | null; kill: boolean; marked: boolean }[];\n  cancel: boolean;\n  doNothing: boolean;\n  panel: { left: number; keep: { steps: number; kill: boolean; home: boolean }[]; home: { steps: number; kill: boolean; home: boolean }[] } | null;\n  callouts: { kind: 'marble' | 'target'; from: { x: number; y: number }; at: { x: number; y: number }; label: string | null; color: Color | null }[];\n}\n\n` +
      `export const BOARD_FIXTURES: Record<string, BoardFixture> = ${JSON.stringify(out, null, 2)} as Record<string, BoardFixture>;\n`,
  );
  console.log(`wrote ${file}`);
}
