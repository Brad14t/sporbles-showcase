// The top message row (DESIGN-SPEC §6.F; Blake 2026-12-05): bubbles keep their natural width; when the row is
// full the oldest is pushed off early, so nothing squeezes and wraps up over the turn bar.
import { describe, expect, it } from 'vitest';
import { bubblesThatFit } from '../src/ui/logic/killMarkers';

describe('message row (DESIGN-SPEC §6.F)', () => {
  it('DESIGN-SPEC §6.F: the newest bubbles that fit at their natural width show, up to 3; older ones are pushed off', () => {
    // widths oldest → newest, a 373 pt row, 6 pt gaps
    expect(bubblesThatFit([100, 110, 120], 373, 6)).toBe(3); // 342 fits
    expect(bubblesThatFit([180, 200, 160], 373, 6)).toBe(2); // 366 fits, 552 doesn't
    expect(bubblesThatFit([200, 200, 200], 373, 6)).toBe(1);
    expect(bubblesThatFit([90, 90, 90, 90], 373, 6)).toBe(3); // never more than 3
    expect(bubblesThatFit([400], 373, 6)).toBe(1); // the newest always shows
    expect(bubblesThatFit([], 373, 6)).toBe(0);
  });

  it('DESIGN-SPEC §6.F: other things in the row (the pass note) take their room first, so no bubble is cut off (final review M4)', () => {
    // 373 row, a 150 pt pass note already in it: 373 − 150 − 6 = 217 left.
    expect(bubblesThatFit([100, 115], 373, 6, 150)).toBe(1); // 221 > 217
    expect(bubblesThatFit([100, 100], 373, 6, 150)).toBe(2); // 206 fits
    expect(bubblesThatFit([300], 373, 6, 150)).toBe(1); // the newest always shows
  });
});
