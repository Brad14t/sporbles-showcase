import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { newGame } from '../src/engine/setup';
import { ZERO_STATS } from '../src/engine/stats';
import { createSeededRng, type Rng } from '../src/engine/rng';
import { viewFor } from '../src/engine/view';
import type { Mode, Move, State } from '../src/engine/types';
import { scriptedRng } from './helpers/rng';
import { scenario } from './helpers/scenario';

const ZERO = { kills: 0, eliminations: 0, deaths: 0 };

function play(s: State, seat: number, move: Move, rng: Rng) {
  const r = applyMove(s, seat, move, rng);
  if (!r.ok) throw new Error(r.reason);
  return r;
}

/** n=4: m0-0 at 3 plays a 5 and lands on m1-0 at 8. */
function landingKill() {
  const s = scenario({ n: 4, marbles: { 0: [3], 1: [8] }, hands: { 0: ['5'], 1: ['JOKER'] } });
  return { s, move: { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 5 } as Move };
}

describe('kills, eliminations and deaths (R-15.3)', () => {
  it('R-15.3: every seat starts at 0 kills, 0 eliminations, 0 deaths', () => {
    const modes: Record<number, Mode> = { 3: 'FFA', 4: '2v2', 5: 'FFA', 6: '3v3', 7: 'FFA', 8: 'FFA' };
    for (let n = 3; n <= 8; n++) {
      const s = newGame({ playerCount: n, mode: modes[n]!, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null }, createSeededRng(n));
      expect(s.stats).toEqual(Array.from({ length: n }, () => ZERO));
    }
  });

  it('R-15.3: a kill adds a kill to the seat that played and a death to the victim’s owner', () => {
    const { s, move } = landingKill();
    const r = play(s, 0, move, scriptedRng([0.99]));
    expect(r.state.stats).toEqual([{ kills: 1, eliminations: 0, deaths: 0 }, { kills: 0, eliminations: 0, deaths: 1 }, ZERO, ZERO]);
  });

  it('C-186: an elimination counts as a kill, an elimination and a death', () => {
    const { s, move } = landingKill();
    const r = play(s, 0, move, scriptedRng([0.1, 0.5]));
    expect(r.state.stats[0]).toEqual({ kills: 1, eliminations: 1, deaths: 0 });
    expect(r.state.stats[1]).toEqual({ kills: 0, eliminations: 0, deaths: 1 });
  });

  it('C-186: a 7 that kills twice adds two kills', () => {
    // 7 from 3 to 10 passes m1-0 (5) and lands on m3-0 (10).
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5], 3: [10] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const move: Move = { type: 'split7', cardId: s.hands[0]![0]!.id, parts: [{ marbleId: 'm0-0', steps: 7 }] };
    const r = play(s, 0, move, scriptedRng([0.1, 0.0, 0.99]));
    expect(r.state.stats).toEqual([
      { kills: 2, eliminations: 1, deaths: 0 },
      { kills: 0, eliminations: 0, deaths: 1 },
      ZERO,
      { kills: 0, eliminations: 0, deaths: 1 },
    ]);
  });

  it('R-15.3: own-team kills count (Q3): a 7 moving a teammate’s marble over your own marble', () => {
    // Control ON: seat 0 moves teammate m2-0 from 10 to 17, passing its own m0-0 at 12 (C-090).
    const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [12], 2: [10] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const move: Move = { type: 'split7', cardId: s.hands[0]![0]!.id, parts: [{ marbleId: 'm2-0', steps: 7 }] };
    const r = play(s, 0, move, scriptedRng([0.99]));
    expect(r.state.stats[0]).toEqual({ kills: 1, eliminations: 0, deaths: 1 });
    expect(r.state.stats[2]).toEqual(ZERO);
  });

  it('R-15.3: killing a teammate’s marble in 2v2 is a kill for you and a death for them (Q3)', () => {
    // Seat 2's marble sits on seat 0's Starter Spot; seat 0 starts a marble and kills it (C-022).
    const s = scenario({ n: 4, marbles: { 2: [0] }, hands: { 0: ['A'], 1: ['JOKER'] } });
    const start = listLegalMoves(s, 0).find((m) => m.type === 'start')!;
    const r = play(s, 0, start, scriptedRng([0.99]));
    expect(r.state.stats).toEqual([{ kills: 1, eliminations: 0, deaths: 0 }, ZERO, { kills: 0, eliminations: 0, deaths: 1 }, ZERO]);
  });

  it('R-15.3: the shared zero stats are read-only', () => {
    // Type-level check, run by `npm run typecheck`: writing to ZERO_STATS must not compile.
    const write = () => {
      // @ts-expect-error ZERO_STATS is Readonly<SeatStats>
      ZERO_STATS.kills = 1;
    };
    expect(typeof write).toBe('function');
    expect(ZERO_STATS).toEqual(ZERO);
  });

  it('R-15.3: a winning 7 that kills still rolls and counts', () => {
    // n=3: m0-0 at 46 takes all 7 into H1 (entry 52), passing m1-0 at 48; H2–H4 are already home.
    const s = scenario({ n: 3, marbles: { 0: [46, 'H2', 'H3', 'H4'], 1: [48] }, hands: { 0: ['7'] } });
    const move: Move = { type: 'split7', cardId: s.hands[0]![0]!.id, parts: [{ marbleId: 'm0-0', steps: 7, goHome: true }] };
    const r = play(s, 0, move, scriptedRng([0.1, 0.0]));
    expect(r.state.phase).toBe('over');
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'kill', marbleId: 'm1-0', eliminated: true, eliminationType: 1 }));
    expect(r.state.stats[0]).toEqual({ kills: 1, eliminations: 1, deaths: 0 });
    expect(r.state.stats[1]).toEqual({ kills: 0, eliminations: 0, deaths: 1 });
  });

  it('R-15.3: stats are public in every view and survive JSON', () => {
    const { s, move } = landingKill();
    const r = play(s, 0, move, scriptedRng([0.1, 0.5]));
    expect(r.state.stats[0]).toEqual({ kills: 1, eliminations: 1, deaths: 0 });
    for (const seat of [0, 1, 2, 3, null]) expect(viewFor(r.state, seat).stats).toEqual(r.state.stats);
    expect(JSON.parse(JSON.stringify(r.state)).stats).toEqual(r.state.stats);
  });
});
