// Crowded-marble picker (DESIGN-SPEC §14.2): when movable marbles, or lit spots, sit within 3 spaces of each
// other, a tap opens enlarged copies to choose from. UI only: it offers only what it is given, which comes
// from the move index (R-6.4.4). Pure.
import type { MovePreview } from '../../session/local/types';
import { BOARD_SIZE, trackLength, type Point } from './boardGeometry';

type Location = MovePreview['marbles'][number]['to'];

export interface Spot {
  id: string;
  loc: Location;
  /** Whose home lane a home spot is in. */
  homeOwner: number | null;
}

/** §14.2: "within 3 spaces". */
export const CROWD_SPACES = 3;
const SPACES_PER_SEAT = 18; // R-2.1
const FAR = 1000;

const wrap = (i: number, m: number) => ((i % m) + m) % m;

/** Spaces between two spots, counted along the track and on into a home lane (R-2.2: H1 is one step past
 *  Home Entry). Base spots are never close. */
export function spacesApart(a: Spot, b: Spot, n: number): number {
  const L = trackLength(n);
  const ring = (x: number, y: number) => Math.min(wrap(x - y, L), wrap(y - x, L));
  const entry = (owner: number) => wrap(SPACES_PER_SEAT * owner - 2, L);
  const { loc: la } = a;
  const { loc: lb } = b;
  if (la.kind === 'base' || lb.kind === 'base') return FAR;
  if (la.kind === 'track' && lb.kind === 'track') return ring(la.index, lb.index);
  if (la.kind === 'home' && lb.kind === 'home') return a.homeOwner === b.homeOwner ? Math.abs(la.slot - lb.slot) : FAR;
  const [t, h, owner] = la.kind === 'track' ? [la, lb as Extract<Location, { kind: 'home' }>, b.homeOwner] : [lb as Extract<Location, { kind: 'track' }>, la as Extract<Location, { kind: 'home' }>, a.homeOwner];
  if (owner === null) return FAR;
  return ring(t.index, entry(owner)) + h.slot;
}

/** The tapped spot first, then every other spot within 3 spaces of it (§14.2: each gets its own callout). */
export function crowdOf(tapped: Spot, all: readonly Spot[], n: number): Spot[] {
  return [tapped, ...all.filter((s) => s.id !== tapped.id && spacesApart(tapped, s, n) <= CROWD_SPACES)];
}

const COPY_GAP = 44; // ≥ 44 pt between copies (touch targets)
const COPY_OFF = 72; // distance from the group to the row of copies
const EDGE = 36; // copies (and the labels under them) stay this far inside the board's rim

/**
 * Where the enlarged copies go: a row of copies set off from the group into open board space, each joined to
 * its spot by a straight line (§14.2). Tries directions outward from the centre first (the 10 crowded frames).
 */
export function calloutPoints(origins: readonly Point[]): Point[] {
  const c = BOARD_SIZE / 2;
  const g = { x: origins.reduce((a, p) => a + p.x, 0) / origins.length, y: origins.reduce((a, p) => a + p.y, 0) / origins.length };
  const out = Math.atan2(g.y - c, g.x - c);
  const tries = Array.from({ length: 24 }, (_, k) => out + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12));
  let best: Point[] = [];
  let bestScore = -Infinity;
  for (const th of tries) {
    const u = { x: Math.cos(th), y: Math.sin(th) };
    const v = { x: -u.y, y: u.x };
    // Copies keep their spots' order across the row, so lines don't cross.
    const order = origins.map((p, i) => ({ i, s: (p.x - g.x) * v.x + (p.y - g.y) * v.y })).sort((a, b) => a.s - b.s);
    const pts: Point[] = new Array(origins.length);
    order.forEach(({ i }, k) => {
      const off = (k - (origins.length - 1) / 2) * COPY_GAP;
      pts[i] = { x: g.x + u.x * COPY_OFF + v.x * off, y: g.y + u.y * COPY_OFF + v.y * off };
    });
    const inside = pts.every((p) => Math.hypot(p.x - c, p.y - c) <= c - EDGE);
    const clear = Math.min(...pts.flatMap((p) => origins.map((o) => Math.hypot(p.x - o.x, p.y - o.y))));
    const score = (inside ? 1000 : 0) + Math.min(clear, 60);
    if (inside && clear >= 40) return pts;
    if (score > bestScore) {
      bestScore = score;
      best = pts;
    }
  }
  return best;
}

/** A lit spot or movable marble where it is drawn. */
export interface Hit {
  id: string;
  kind: 'marble' | 'target';
  spot: Spot;
  point: Point;
}

/** Half of a 44 pt touch target (DESIGN-SPEC Interaction rules): the board's spots are smaller than that. */
export const HIT_RADIUS = 22;

/**
 * A board tap: the nearest lit spot or movable marble within HIT_RADIUS (lit spots win a tie). If others of
 * the same kind sit within 3 spaces of it, the crowd opens instead (§14.2) — except on the kill spot marked
 * "confirm kill?" (`marked`): that tap is the confirming second tap (C-181).
 */
export function resolveTap(p: Point, hits: readonly Hit[], n: number, marked: string | null = null): { kind: 'none' } | { kind: 'one'; hit: Hit } | { kind: 'crowd'; hits: Hit[] } {
  let best: Hit | null = null;
  let bestD = Infinity;
  for (const h of hits) {
    const d = Math.hypot(h.point.x - p.x, h.point.y - p.y);
    if (d > HIT_RADIUS) continue;
    if (d < bestD || (d === bestD && h.kind === 'target' && best?.kind === 'marble')) {
      best = h;
      bestD = d;
    }
  }
  if (!best) return { kind: 'none' };
  if (best.kind === 'target' && best.id === marked) return { kind: 'one', hit: best };
  const same = hits.filter((h) => h.kind === best!.kind);
  const crowd = crowdOf(best.spot, same.map((h) => h.spot), n);
  if (crowd.length === 1) return { kind: 'one', hit: best };
  return { kind: 'crowd', hits: crowd.map((s) => same.find((h) => h.spot.id === s.id)!) };
}
