import { describe, expect, it } from 'vitest';
import { submitPass } from '../src/engine/pass';
import type { State } from '../src/engine/types';
import { viewFor } from '../src/engine/view';
import { scenario } from './helpers/scenario';

const hands4 = { 0: ['A', '2'], 1: ['3', '5'], 2: ['6', '8'], 3: ['9', '10'] };
const ids = (s: State, seat: number) => s.hands[seat]!.map((c) => c.id);

describe('what each seat can see (R-5.4)', () => {
  it('R-5.4: other hands hidden with OPEN_HANDS OFF; all hands shown with ON', () => {
    const off = scenario({ n: 4, hands: hands4 });
    const v = viewFor(off, 1);
    expect(v.hands[1]).toEqual(off.hands[1]);
    for (const seat of [0, 2, 3]) expect(v.hands[seat]).toEqual({ count: 2 });
    const spectator = viewFor(off, null);
    expect(spectator.hands.every((h) => !Array.isArray(h))).toBe(true);

    const on = scenario({ n: 4, settings: { openHands: true }, hands: hands4 });
    expect(viewFor(on, 1).hands).toEqual(on.hands);
    expect(viewFor(on, null).hands).toEqual(on.hands);
  });

  it('R-5.4: played cards visible to all; folded cards show only a count', () => {
    const s0 = scenario({ n: 4, hands: hands4 });
    const s: State = { ...s0, played: [s0.drawPile[0]!], foldedPile: [s0.drawPile[1]!, s0.drawPile[2]!], drawPile: s0.drawPile.slice(3) };
    const v = viewFor(s, 0);
    expect(v.played).toEqual([s0.drawPile[0]]);
    expect(v.foldedCount).toBe(2);
    expect('foldedPile' in v).toBe(false);
  });

  it('R-6.2.1: pass picks show only locked or not, except your own', () => {
    let s = scenario({ n: 4, phase: 'pass', hands: hands4 });
    for (const seat of [0, 2]) {
      const r = submitPass(s, seat, s.hands[seat]![1]!.id);
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
    }
    const v = viewFor(s, 0);
    expect(v.round.passLocked).toEqual([true, false, true, false]);
    expect(v.round.myPass).toBe(s.hands[0]![1]!.id);
    expect(viewFor(s, 1).round.myPass).toBeNull();
    expect('passes' in v.round).toBe(false);
  });

  it('R-5.4: viewFor never shows passTimedOut', () => {
    const s = scenario({ n: 4, phase: 'pass', hands: hands4 });
    const marked: State = { ...s, round: { ...s.round, passTimedOut: [true, false, true, false] } };
    for (const seat of [0, 1, null]) {
      const v = viewFor(marked, seat);
      expect('passTimedOut' in v.round).toBe(false);
      expect(JSON.stringify(v)).not.toContain('passTimedOut');
    }
  });

  it('R-5.4: draw pile order is never in any view; only drawCount is', () => {
    const s = scenario({ n: 4, hands: hands4 });
    const v = viewFor(s, 0);
    expect('drawPile' in v).toBe(false);
    expect(v.drawCount).toBe(s.drawPile.length);
  });

  it('R-5.4: no hidden card id appears anywhere in viewFor output', () => {
    let s = scenario({ n: 4, phase: 'pass', hands: hands4 });
    const r = submitPass(s, 2, s.hands[2]![0]!.id);
    if (!r.ok) throw new Error(r.reason);
    s = { ...r.state, foldedPile: [r.state.drawPile[0]!], drawPile: r.state.drawPile.slice(1) };
    for (const seat of [0, 1, 2, 3, null]) {
      const text = JSON.stringify(viewFor(s, seat));
      const hidden = [
        ...s.drawPile.map((c) => c.id),
        ...s.foldedPile.map((c) => c.id),
        ...[0, 1, 2, 3].filter((x) => x !== seat).flatMap((x) => ids(s, x)),
      ];
      for (const id of hidden) expect(text.includes(`"${id}"`), `seat ${seat} sees ${id}`).toBe(false);
    }
  });

  it('R-5.4: a view is a fresh copy that shares nothing with the state', () => {
    const s = scenario({ n: 4, marbles: { 0: [5] }, hands: hands4 });
    const before = JSON.stringify(s);
    const v = viewFor(s, 0);
    (v.marbles[0]!.loc as { kind: string }).kind = 'base';
    (v.hands[0] as unknown[]).length = 0;
    v.played.push(s.hands[1]![0]!);
    expect(JSON.stringify(s)).toBe(before);
  });
});
