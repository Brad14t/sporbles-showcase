import { describe, expect, it } from 'vitest';
import { baseBoxes, baseSlots, HOLE_SIZE, marblePoints, trailSpots } from '../src/ui/logic/boardLayout';
import { basePoint, homePoint, spacePoint } from '../src/ui/logic/boardGeometry';
import { rig, settingsOf } from './helpers/sessionDriver';

describe('09 board layout', () => {
  it('R-2.1: spaces shrink as the table grows (09 frames: 15, 14, 13.2, 12.2, 11.4, 10.6 px)', () => {
    expect([3, 4, 5, 6, 7, 8].map((n) => HOLE_SIZE[n])).toEqual([15, 14, 13.2, 12.2, 11.4, 10.6]);
  });

  it('base slots TL → TR → BL → BR: a marble keeps its slot; one coming back takes the first free one (§6)', () => {
    const base = (ids: string[]) => ids.map((id) => ({ id, owner: 0, loc: { kind: 'base' as const } }));
    const out = (id: string) => ({ id, owner: 0, loc: { kind: 'track' as const, index: 0 } });
    let slots = baseSlots({}, base(['m0-0', 'm0-1', 'm0-2', 'm0-3']));
    expect(slots).toEqual({ 'm0-0': 0, 'm0-1': 1, 'm0-2': 2, 'm0-3': 3 });
    slots = baseSlots(slots, [out('m0-0'), out('m0-1'), ...base(['m0-2', 'm0-3'])]);
    expect(slots).toEqual({ 'm0-2': 2, 'm0-3': 3 }); // the others don't slide over
    slots = baseSlots(slots, [out('m0-0'), ...base(['m0-1', 'm0-2', 'm0-3'])]);
    expect(slots).toEqual({ 'm0-1': 0, 'm0-2': 2, 'm0-3': 3 }); // killed back: first free is TL
  });

  it('R-5.3: marbles sit on their space, home slot or base slot, seen from the viewer', () => {
    const r = rig(settingsOf(5, 'FFA'), { seed: 8 });
    r.session.idle();
    for (let i = 0; i < 40; i++) r.clock.runNext();
    for (const viewer of [0, 2]) {
      const v = r.session.view(viewer);
      const slots = baseSlots({}, v.marbles);
      const pts = marblePoints(v, viewer, slots);
      for (const m of v.marbles) {
        const p = pts.get(m.id)!;
        if (m.loc.kind === 'track') expect(p).toEqual(spacePoint(5, m.loc.index, viewer));
        if (m.loc.kind === 'home') expect(p).toEqual(homePoint(5, m.owner, m.loc.slot, viewer));
        if (m.loc.kind === 'base') expect(p).toEqual(basePoint(5, m.owner, slots[m.id]!, viewer));
      }
    }
  });

  it('base boxes sit round their 4 slots, turned with their seat (09 frames: 3 × space, rotate k·360/n)', () => {
    const boxes = baseBoxes(4, 1);
    expect(boxes.map((b) => b.angle)).toEqual([270, 0, 90, 180]); // seat 1 at the bottom
    const b0 = boxes[1]!;
    const corners = ([0, 1, 2, 3] as const).map((s) => basePoint(4, 1, s, 1));
    expect(b0.x).toBeCloseTo(corners.reduce((a, c) => a + c.x, 0) / 4, 5);
    expect(b0.size).toBeCloseTo(3 * 14, 5);
  });

  it('Highlight last move: the trail is the start space and every space the move passed, in order (09 after-move)', () => {
    const preview = { marbles: [{ marbleId: 'm0-0', from: { kind: 'track' as const, index: 3 }, to: { kind: 'track' as const, index: 6 }, path: [4, 5, 6].map((index) => ({ kind: 'track' as const, index })), part: null }], kills: [], enterHome: [] };
    expect(trailSpots(preview)).toEqual([3, 4, 5, 6].map((index) => ({ kind: 'track', index, owner: 0 })));
    const home = { marbles: [{ marbleId: 'm2-1', from: { kind: 'track' as const, index: 33 }, to: { kind: 'home' as const, slot: 2 as const }, path: [{ kind: 'track' as const, index: 34 }, { kind: 'home' as const, slot: 1 as const }, { kind: 'home' as const, slot: 2 as const }], part: null }], kills: [], enterHome: ['m2-1'] };
    expect(trailSpots(home)).toEqual([
      { kind: 'track', index: 33, owner: 2 },
      { kind: 'track', index: 34, owner: 2 },
      { kind: 'home', slot: 1, owner: 2 },
      { kind: 'home', slot: 2, owner: 2 },
    ]);
    // A start or a Jack switch walks no spaces.
    expect(trailSpots({ marbles: [{ marbleId: 'm1-0', from: { kind: 'base' }, to: { kind: 'track', index: 18 }, path: [{ kind: 'track', index: 18 }], part: null }], kills: [], enterHome: [] })).toEqual([]);
    const sw = { marbles: [
      { marbleId: 'm0-0', from: { kind: 'track' as const, index: 5 }, to: { kind: 'track' as const, index: 6 }, path: [{ kind: 'track' as const, index: 6 }], part: null },
      { marbleId: 'm1-0', from: { kind: 'track' as const, index: 6 }, to: { kind: 'track' as const, index: 5 }, path: [{ kind: 'track' as const, index: 5 }], part: null },
    ], kills: [], enterHome: [] };
    expect(trailSpots(sw, { type: 'switch' })).toEqual([]);
    expect(trailSpots(sw, { type: 'forward' })).toHaveLength(4);
    expect(trailSpots(null)).toEqual([]);
  });
});
