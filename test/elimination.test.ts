import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { eliminationChance, progress } from '../src/engine/elimination';
import * as api from '../src/engine/index';
import { viewFor } from '../src/engine/view';
import { marbleById } from '../src/engine/query';
import { createSeededRng, type Rng } from '../src/engine/rng';
import type { GameEvent, Move, State } from '../src/engine/types';
import { scriptedRng } from './helpers/rng';
import { scenario } from './helpers/scenario';

type Place = 'base' | number | 'H1' | 'H2' | 'H3' | 'H4';
const SLOTS: Place[] = ['H1', 'H2', 'H3', 'H4'];

/** n players with `home` marbles home: seat 0's H1–H4 first, then seat 1's, … */
function withHome(n: number, home: number): State {
  const marbles: Record<number, Place[]> = {};
  for (let i = 0; i < home; i++) (marbles[Math.floor(i / 4)] ??= []).push(SLOTS[i % 4]!);
  return scenario({ n, marbles });
}

const kills = (events: GameEvent[]) => events.filter((e): e is Extract<GameEvent, { type: 'kill' }> => e.type === 'kill');

function play(s: State, seat: number, move: Move, rng: Rng) {
  const r = applyMove(s, seat, move, rng);
  if (!r.ok) throw new Error(r.reason);
  return r;
}

/** n=4: m0-0 at 3 plays a 5 and lands on m1-0 at 8. Seat 1 holds a Joker, so the next turn draws nothing. */
function landingKill() {
  const s = scenario({ n: 4, marbles: { 0: [3], 1: [8] }, hands: { 0: ['5'], 1: ['JOKER'] } });
  const move: Move = { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 5 };
  return { s, move };
}

/** The C-080 board: a 7 from 3 to 10 passes m1-0 (5), m2-0 (7) and lands on m3-0 (10). */
function sevenTripleKill() {
  const s = scenario({ n: 4, marbles: { 0: [3], 1: [5], 2: [7], 3: [10] }, hands: { 0: ['7'], 1: ['JOKER'] } });
  const move: Move = { type: 'split7', cardId: s.hands[0]![0]!.id, parts: [{ marbleId: 'm0-0', steps: 7 }] };
  return { s, move };
}

describe('eliminations (R-15.1)', () => {
  it('R-15.1: chance = 25% + 41% × min(1, totalHome ÷ 2n), capped at 66%', () => {
    const table: [number, number, number][] = [
      [3, 0, 0.25], [3, 3, 0.455], [3, 6, 0.66],
      [4, 1, 0.30125], [4, 8, 0.66], [4, 10, 0.66],
      [6, 6, 0.455], [6, 12, 0.66],
      [8, 4, 0.3525], [8, 16, 0.66],
    ];
    for (const [n, home, want] of table) {
      const s = withHome(n, home);
      expect(eliminationChance(s), `n=${n} home=${home}`).toBeCloseTo(want, 10);
      expect(progress(s), `n=${n} home=${home}`).toBeCloseTo(Math.min(1, home / (2 * n)), 10);
    }
  });

  it('R-15.1: progress and eliminationChance read the same from viewFor, through the public API', () => {
    const s = withHome(4, 3);
    for (const seat of [0, 2, null]) {
      expect(api.progress(viewFor(s, seat))).toBe(progress(s));
      expect(api.eliminationChance(viewFor(s, seat))).toBe(eliminationChance(s));
    }
  });

  it('C-178: a hit eliminates and picks type randomInt(6)+1; the marbles end exactly as for a kill', () => {
    const { s, move } = landingKill();
    const hitRng = scriptedRng([0.1, 0.5]);
    const hit = play(s, 0, move, hitRng);
    expect(kills(hit.events)).toEqual([expect.objectContaining({ marbleId: 'm1-0', eliminated: true, eliminationType: 4 })]);
    expect(hitRng.calls).toBe(2);

    const missRng = scriptedRng([0.99]);
    const miss = play(s, 0, move, missRng);
    expect(kills(miss.events)).toEqual([expect.objectContaining({ marbleId: 'm1-0', eliminated: false, eliminationType: null })]);
    expect(missRng.calls).toBe(1);

    expect(hit.state.marbles).toEqual(miss.state.marbles);
    expect(marbleById(hit.state, 'm1-0').loc).toEqual({ kind: 'base' });
    expect(marbleById(hit.state, 'm0-0').loc).toEqual({ kind: 'track', index: 8 });
  });

  it('C-178: a roll equal to the chance misses', () => {
    const { s, move } = landingKill(); // nothing home: chance 0.25
    const r = play(s, 0, move, scriptedRng([0.25]));
    expect(kills(r.events)).toEqual([expect.objectContaining({ eliminated: false, eliminationType: null })]);
  });

  it('C-178: a refused move draws no rng', () => {
    const { s } = landingKill();
    const rng = scriptedRng([]);
    const r = applyMove(s, 0, { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 4 }, rng); // a 5 can't move 4
    expect(r.ok).toBe(false);
    expect(rng.calls).toBe(0);
  });

  it('C-178: a move with no kill draws no rng', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['5'], 1: ['JOKER'] } });
    const rng = scriptedRng([]);
    play(s, 0, { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 5 }, rng);
    expect(rng.calls).toBe(0);
  });

  it('C-179: a 7 with three kills rolls once per kill at one chance', () => {
    const { s, move } = sevenTripleKill();
    const rng = scriptedRng([0.1, 0.5, 0.9, 0.2, 0.99]);
    const r = play(s, 0, move, rng);
    expect(kills(r.events)).toEqual([
      expect.objectContaining({ marbleId: 'm1-0', eliminated: true, eliminationType: 4 }),
      expect.objectContaining({ marbleId: 'm2-0', eliminated: false, eliminationType: null }),
      expect.objectContaining({ marbleId: 'm3-0', eliminated: true, eliminationType: 6 }),
    ]);
    expect(rng.calls).toBe(5);
  });

  it('C-179: the chance is worked out before any part, so a part that brings a marble home does not raise it', () => {
    // Before the 7: 1 marble home → 0.30125. After part 1 (m0-0 68 → H1) it would be 0.3525.
    const s = scenario({ n: 4, marbles: { 0: [68, 10, 'H4'], 1: [12] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const move: Move = {
      type: 'split7',
      cardId: s.hands[0]![0]!.id,
      parts: [{ marbleId: 'm0-0', steps: 3, goHome: true }, { marbleId: 'm0-1', steps: 4 }],
    };
    const r = play(s, 0, move, scriptedRng([0.33]));
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'home', slot: 1 });
    expect(kills(r.events)).toEqual([expect.objectContaining({ marbleId: 'm1-0', eliminated: false, eliminationType: null })]);
  });

  it('C-178: the same seed gives the same events and state', () => {
    const { s, move } = sevenTripleKill();
    const a = play(s, 0, move, createSeededRng(9));
    const b = play(s, 0, move, createSeededRng(9));
    expect(a.events).toEqual(b.events);
    expect(a.state).toEqual(b.state);
  });
});
