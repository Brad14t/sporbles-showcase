import { describe, expect, it } from 'vitest';
import { createBoard } from '../src/engine/board';
import { basePoint, BOARD_SIZE, homePoint, spacePoint, trackLength } from '../src/ui/logic/boardGeometry';

const NS = [3, 4, 5, 6, 7, 8];
const C = BOARD_SIZE / 2;
const angle = (p: { x: number; y: number }) => Math.atan2(p.y - C, p.x - C);

describe('board geometry (board-geometry-3-to-8.json)', () => {
  it('R-2.1 / R-2.2: geometry has every space for n = 3–8 and matches engine board lengths', () => {
    expect(BOARD_SIZE).toBe(385);
    for (const n of NS) {
      expect(trackLength(n)).toBe(createBoard(n).trackLength);
      const seen = new Set<string>();
      for (let i = 0; i < trackLength(n); i++) {
        const p = spacePoint(n, i, 0);
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(BOARD_SIZE);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(BOARD_SIZE);
        seen.add(`${p.x},${p.y}`);
      }
      expect(seen.size).toBe(trackLength(n)); // every space its own spot
      for (let seat = 0; seat < n; seat++) {
        for (const slot of [1, 2, 3, 4] as const) expect(homePoint(n, seat, slot, 0)).toEqual(expect.objectContaining({ x: expect.any(Number) }));
        for (const slot of [0, 1, 2, 3] as const) expect(basePoint(n, seat, slot, 0)).toEqual(expect.objectContaining({ y: expect.any(Number) }));
      }
      // Wrapping indexes land on the same space (R-2.2 indexing is mod L).
      expect(spacePoint(n, trackLength(n) + 3, 0)).toEqual(spacePoint(n, 3, 0));
      expect(spacePoint(n, -1, 0)).toEqual(spacePoint(n, trackLength(n) - 1, 0));
    }
  });

  it('R-5.3 / DESIGN-SPEC §6.D: the viewer seat is at the bottom for every n', () => {
    for (const n of NS) {
      const bottom = spacePoint(n, 0, 0); // seat 0's Starter Spot in the source file
      for (let viewer = 0; viewer < n; viewer++) {
        // The viewer's own Starter Spot (18 × seat), home and base sit where seat 0's do in the file.
        expect(spacePoint(n, 18 * viewer, viewer)).toEqual(bottom);
        expect(homePoint(n, viewer, 1, viewer)).toEqual(homePoint(n, 0, 1, 0));
        expect(basePoint(n, viewer, 0, viewer)).toEqual(basePoint(n, 0, 0, 0));
        // Its home column points up from the bottom edge.
        const h1 = homePoint(n, viewer, 1, viewer);
        const h4 = homePoint(n, viewer, 4, viewer);
        expect(h1.y).toBeGreaterThan(h4.y);
        expect(h1.y).toBeGreaterThan(C);
        // Seats stay clockwise: the next seat's start is a turn of 360/n further clockwise.
        const next = spacePoint(n, 18 * ((viewer + 1) % n), viewer);
        const turn = (angle(next) - angle(bottom) + 2 * Math.PI) % (2 * Math.PI);
        expect(turn).toBeCloseTo((2 * Math.PI) / n, 1);
      }
    }
  });

  it('base slots TL → TR → BL → BR', () => {
    for (const n of NS) {
      for (let viewer = 0; viewer < n; viewer++) {
        const [tl, tr, bl, br] = ([0, 1, 2, 3] as const).map((s) => basePoint(n, viewer, s, viewer));
        expect(tl!.x).toBeLessThan(tr!.x);
        expect(bl!.x).toBeLessThan(br!.x);
        expect(tl!.y).toBeLessThan(bl!.y);
        expect(tr!.y).toBeLessThan(br!.y);
      }
    }
  });
});
