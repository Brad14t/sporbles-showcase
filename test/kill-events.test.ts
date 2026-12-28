import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import type { Rng } from '../src/engine/rng';
import type { GameEvent, Move, State } from '../src/engine/types';
import { boardEvents } from './helpers/events';
import { scriptedRng } from './helpers/rng';
import { scenario } from './helpers/scenario';

const MISS = 0.99;

function play(s: State, seat: number, move: Move, rng: Rng) {
  const r = applyMove(s, seat, move, rng);
  if (!r.ok) throw new Error(r.reason);
  return r;
}
const kills = (events: GameEvent[]) => events.filter((e) => e.type === 'kill');
const card = (s: State) => s.hands[0]![0]!.id;
const missed = { eliminated: false, eliminationType: null };

describe('kill events (R-15.2 data, spec v1.0 §2)', () => {
  it('R-15.2: a forward landing kill carries every field', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [8] }, hands: { 0: ['5'], 1: ['JOKER'] } });
    const r = play(s, 0, { type: 'forward', cardId: card(s), marbleId: 'm0-0', steps: 5 }, scriptedRng([MISS]));
    expect(kills(r.events)).toEqual([
      { type: 'kill', marbleId: 'm1-0', victimSeat: 1, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 8, attackerOnSpace: true, part: null, ...missed },
    ]);
  });

  it('R-15.2: a start kill is on the Starter Spot with the attacker on it', () => {
    const s = scenario({ n: 4, marbles: { 1: [0] }, hands: { 0: ['A'], 1: ['JOKER'] } });
    const start = listLegalMoves(s, 0).find((m) => m.type === 'start')!;
    const r = play(s, 0, start, scriptedRng([0.1, 0.5]));
    expect(kills(r.events)).toEqual([
      { type: 'kill', marbleId: 'm1-0', victimSeat: 1, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 0, attackerOnSpace: true, part: null, eliminated: true, eliminationType: 4 },
    ]);
  });

  it('R-15.2: a back-4 kill', () => {
    const s = scenario({ n: 4, marbles: { 0: [12], 1: [8] }, hands: { 0: ['4'], 1: ['JOKER'] } });
    const r = play(s, 0, { type: 'back4', cardId: card(s), marbleId: 'm0-0' }, scriptedRng([MISS]));
    expect(kills(r.events)).toEqual([
      { type: 'kill', marbleId: 'm1-0', victimSeat: 1, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 8, attackerOnSpace: true, part: null, ...missed },
    ]);
  });

  it('R-15.2: a 7 marks passed victims attackerOnSpace false and the landed one true, all part 0', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5], 2: [7], 3: [10] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const r = play(s, 0, { type: 'split7', cardId: card(s), parts: [{ marbleId: 'm0-0', steps: 7 }] }, scriptedRng([MISS, MISS, MISS]));
    const common = { type: 'kill', attackerSeat: 0, attackerMarbleId: 'm0-0', part: 0, ...missed };
    expect(kills(r.events)).toEqual([
      { ...common, marbleId: 'm1-0', victimSeat: 1, index: 5, attackerOnSpace: false },
      { ...common, marbleId: 'm2-0', victimSeat: 2, index: 7, attackerOnSpace: false },
      { ...common, marbleId: 'm3-0', victimSeat: 3, index: 10, attackerOnSpace: true },
    ]);
  });

  it('R-15.2: a two-part 7 numbers its parts and keeps part order', () => {
    // Part 0: m0-0 3 → 6 passes m1-0 at 5. Part 1: m0-1 20 → 24 lands on m3-0.
    const s = scenario({ n: 4, marbles: { 0: [3, 20], 1: [5], 3: [24] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const move: Move = { type: 'split7', cardId: card(s), parts: [{ marbleId: 'm0-0', steps: 3 }, { marbleId: 'm0-1', steps: 4 }] };
    const r = play(s, 0, move, scriptedRng([MISS, MISS]));
    expect(kills(r.events)).toEqual([
      { type: 'kill', marbleId: 'm1-0', victimSeat: 1, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 5, attackerOnSpace: false, part: 0, ...missed },
      { type: 'kill', marbleId: 'm3-0', victimSeat: 3, attackerSeat: 0, attackerMarbleId: 'm0-1', index: 24, attackerOnSpace: true, part: 1, ...missed },
    ]);
  });

  it('R-15.2: attackerSeat is the seat that played, even when the marble is a teammate’s', () => {
    // Control ON: seat 0 moves teammate m2-0 from 10 to 17, passing its own m0-0 at 12 (C-090).
    const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [12], 2: [10] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const r = play(s, 0, { type: 'split7', cardId: card(s), parts: [{ marbleId: 'm2-0', steps: 7 }] }, scriptedRng([MISS]));
    expect(kills(r.events)).toEqual([
      { type: 'kill', marbleId: 'm0-0', victimSeat: 0, attackerSeat: 0, attackerMarbleId: 'm2-0', index: 12, attackerOnSpace: false, part: 0, ...missed },
    ]);
  });

  it('R-15.2: within a part, kills come before enterHome', () => {
    // n=3: m0-0 at 46 takes all 7 into H1 (entry 52), passing m1-0 at 48.
    const s = scenario({ n: 3, marbles: { 0: [46], 1: [48] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const move: Move = { type: 'split7', cardId: card(s), parts: [{ marbleId: 'm0-0', steps: 7, goHome: true }] };
    const r = play(s, 0, move, scriptedRng([MISS]));
    expect(boardEvents(r.events)).toEqual([{ type: 'kill', marbleId: 'm1-0' }, { type: 'enterHome', marbleId: 'm0-0' }]);
    expect(kills(r.events)[0]).toMatchObject({ index: 48, attackerOnSpace: false, part: 0 });
  });

  it('R-15.2: kill events survive JSON unchanged', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5], 3: [10] }, hands: { 0: ['7'], 1: ['JOKER'] } });
    const r = play(s, 0, { type: 'split7', cardId: card(s), parts: [{ marbleId: 'm0-0', steps: 7 }] }, scriptedRng([0.1, 0.0, MISS]));
    expect(kills(r.events)).toHaveLength(2);
    expect(JSON.parse(JSON.stringify(r.events))).toEqual(r.events);
    for (const e of kills(r.events)) expect(Object.values(e)).not.toContain(undefined);
  });
});
