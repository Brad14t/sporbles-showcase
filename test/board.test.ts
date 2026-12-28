import { describe, expect, it } from 'vitest';
import { createBoard, trackIndex } from '../src/engine/board';

const COUNTS = [3, 4, 5, 6, 7, 8] as const;

describe('board', () => {
  it('R-2.1: track length is 18n for n=3..8', () => {
    expect(COUNTS.map((n) => createBoard(n).trackLength)).toEqual([54, 72, 90, 108, 126, 144]);
  });

  it('R-2.2: seat s starter is 18s and home entry is 18s−2 mod 18n', () => {
    for (const n of COUNTS) {
      const b = createBoard(n);
      for (let s = 0; s < n; s++) {
        expect(b.starter[s]).toBe(18 * s);
        expect(b.homeEntry[s]).toBe((18 * s - 2 + 18 * n) % (18 * n));
      }
      expect(b.homeEntry[0]).toBe(18 * n - 2);
    }
  });

  it('R-2.2: home entry is 18n−2 spaces forward from own starter', () => {
    for (const n of COUNTS) {
      const b = createBoard(n);
      for (let s = 0; s < n; s++) {
        expect(trackIndex(b, b.starter[s]! + 18 * n - 2)).toBe(b.homeEntry[s]);
      }
    }
  });

  it('R-2.1: each seat has 6 column-in, 5 end-row, 6 column-out, 1 junction', () => {
    for (const n of COUNTS) {
      const b = createBoard(n);
      expect(b.roles).toHaveLength(18 * n);
      expect(new Set(b.roles.map((r) => r.index)).size).toBe(18 * n);
      for (let s = 0; s < n; s++) {
        const mine = b.roles.filter((r) => r.seat === s);
        const count = (role: string) => mine.filter((r) => r.role === role).length;
        expect([count('column-in'), count('end-row'), count('column-out'), count('junction')]).toEqual([6, 5, 6, 1]);
        // End row runs 18s−4 … 18s: home entry in the middle, starter at the corner.
        const endRow = [-4, -3, -2, -1, 0].map((d) => trackIndex(b, 18 * s + d));
        for (const i of endRow) {
          expect(b.roles.find((r) => r.index === i)).toEqual({ index: i, seat: s, role: 'end-row' });
        }
        expect(endRow[2]).toBe(b.homeEntry[s]);
        expect(endRow[4]).toBe(b.starter[s]);
        expect(b.roles.find((r) => r.index === trackIndex(b, 18 * s + 7))?.role).toBe('junction');
      }
    }
  });

  it('R-2.1: createBoard rejects n<3 and n>8', () => {
    expect(() => createBoard(2)).toThrow(RangeError);
    expect(() => createBoard(9)).toThrow(RangeError);
    expect(() => createBoard(4.5)).toThrow(RangeError);
  });
});
