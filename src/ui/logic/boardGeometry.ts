// Where every space, home slot and base slot sits on the board (board-geometry-3-to-8.json; R-2.1, R-2.2).
// Pure. The file has seat 0 at the bottom and seats clockwise; the viewer's seat is turned to the bottom
// (R-5.3, DESIGN-SPEC §6.D) by shifting seats, since each seat's arm is the same shape turned by 360/n.
import geometry from '../assets/board-geometry-3-to-8.json';

export type Point = { x: number; y: number };
type Pair = [number, number];
interface BoardGeo {
  trackSpaces: number;
  starter: number[];
  homeEntry: number[];
  track: Pair[];
  home: Record<string, Pair[]>;
  base: Record<string, Pair[]>;
}

/** The board is drawn in a 385 × 385 box (the file's units). */
export const BOARD_SIZE = 385;
/** R-2.1: 18 spaces per seat. */
const SPACES_PER_SEAT = 18;

const boards = (geometry as unknown as { boards: Record<string, BoardGeo> }).boards;

function geo(n: number): BoardGeo {
  const g = boards[String(n)];
  if (!g) throw new RangeError(`no board for ${n} players`);
  return g;
}

const wrap = (i: number, m: number) => ((i % m) + m) % m;
const pt = (p: Pair | undefined): Point => {
  if (!p) throw new RangeError('no such spot');
  return { x: p[0], y: p[1] };
};

/** Track length for n seats (R-2.1: 18 per seat). */
export function trackLength(n: number): number {
  return geo(n).trackSpaces;
}

/** Track space `index` (R-2.2 indexing, wraps), drawn with `viewerSeat` at the bottom. */
export function spacePoint(n: number, index: number, viewerSeat: number): Point {
  const g = geo(n);
  return pt(g.track[wrap(index - SPACES_PER_SEAT * viewerSeat, g.trackSpaces)]);
}

/** Base slot 0–3 = TL, TR, BL, BR, as seen from that seat's side of the board. */
export function basePoint(n: number, seat: number, slot: 0 | 1 | 2 | 3, viewerSeat: number): Point {
  return pt(geo(n).base[String(wrap(seat - viewerSeat, n))]?.[slot]);
}

/** Home slot H1–H4 (R-2.1). */
export function homePoint(n: number, seat: number, slot: 1 | 2 | 3 | 4, viewerSeat: number): Point {
  return pt(geo(n).home[String(wrap(seat - viewerSeat, n))]?.[slot - 1]);
}
