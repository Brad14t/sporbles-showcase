import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { marbleById } from '../src/engine/query';
import { createSeededRng } from '../src/engine/rng';
import type { Move, State } from '../src/engine/types';
import { boardEvents } from './helpers/events';
import { scenario } from './helpers/scenario';

// n=4, seat 1: starter 18, home entry 16. Entry+1 = H1 … +4 = H4 (R-11.5).
const rng = createSeededRng(1);
type Fwd = Extract<Move, { type: 'forward' }>;
const fwd = (s: State) => listLegalMoves(s, 1).filter((m): m is Fwd => m.type === 'forward');
const opts = (s: State) => fwd(s).map((m) => `${m.marbleId}:${m.steps}:${m.goHome ?? '-'}`).sort();
const play = (s: State, m: Move) => {
  const r = applyMove(s, 1, m, rng);
  if (!r.ok) throw new Error(r.reason);
  return r;
};
const seat1 = (marbles: (number | 'H1' | 'H2' | 'H3' | 'H4')[], hand: string[], homeLock = false) =>
  scenario({ n: 4, settings: { homeLock }, marbles: { 1: marbles }, hands: { 1: hand }, turn: 1 });

describe('home lane (§11, R-7.8)', () => {
  it('C-044: exact fit, HOME_LOCK OFF, offers go-in and keep-going', () => {
    const s = seat1([13], ['5']); // 13 → entry is 3 away; 2 left → H2
    expect(opts(s)).toEqual(['m1-0:5:false', 'm1-0:5:true']);
    const inside = play(s, fwd(s).find((m) => m.goHome === true)!);
    expect(marbleById(inside.state, 'm1-0').loc).toEqual({ kind: 'home', slot: 2 });
    expect(inside.events).toContainEqual({ type: 'enterHome', marbleId: 'm1-0' });
    const around = play(s, fwd(s).find((m) => m.goHome === false)!);
    expect(marbleById(around.state, 'm1-0').loc).toEqual({ kind: 'track', index: 18 });
  });

  it('C-052: fit means any empty home space, not only the deepest', () => {
    const s = seat1([15], ['2']); // entry 1 away; 1 left → H1, with H2–H4 empty
    expect(opts(s)).toContain('m1-0:2:true');
    const r = play(s, fwd(s).find((m) => m.goHome === true)!);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'home', slot: 1 });
  });

  it('C-045: overshoot with HOME_LOCK OFF keeps going around', () => {
    const s = seat1([13], ['8']); // 5 left past the entry: no H5
    expect(opts(s)).toEqual(['m1-0:8:-']);
    expect(marbleById(play(s, fwd(s)[0]!).state, 'm1-0').loc).toEqual({ kind: 'track', index: 21 });
  });

  it('C-046: overshoot with HOME_LOCK ON is illegal', () => {
    expect(opts(seat1([13], ['8'], true))).toEqual([]);
  });

  it('R-7.8: HOME_LOCK ON offers only the home option for a fit', () => {
    expect(opts(seat1([13], ['5'], true))).toEqual(['m1-0:5:true']);
  });

  it('C-049 / R-7.8: HOME_LOCK ON may still land exactly on the home entry', () => {
    expect(opts(seat1([13], ['3'], true))).toEqual(['m1-0:3:-']);
  });

  it('C-047: cannot pass a marble in own home', () => {
    const s = seat1([13, 'H1'], ['5']); // would pass H1 to reach H2
    expect(opts(s)).toEqual(['m1-0:5:-']); // no home option, so no choice: keep going only
    expect(opts(seat1([13, 'H1'], ['5'], true))).toEqual([]);
  });

  it('R-11.1 / R-11.5: H1..H4 are entry+1..+4; moving deeper needs an exact count', () => {
    const s = seat1(['H2'], ['2', '3']);
    expect(opts(s)).toEqual(['m1-0:2:-']);
    const r = play(s, fwd(s)[0]!);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'home', slot: 4 });
    expect(boardEvents(r.events)).toEqual([]); // moving deeper is not entering
  });

  it('R-11.3: a home marble cannot pass another home marble', () => {
    expect(opts(seat1(['H1', 'H3'], ['3']))).toEqual([]); // H1+3 = H4 passes H3
    expect(opts(seat1(['H1', 'H3'], ['A']))).toEqual(['m1-0:1:-', 'm1-1:1:-']);
  });

  it('R-11.2 / R-11.4: home marbles are never moved back, switched or killed', () => {
    const s = scenario({ n: 4, marbles: { 1: ['H1', 30], 2: [13] }, hands: { 1: ['4', 'J'] }, turn: 1 });
    for (const m of listLegalMoves(s, 1)) {
      if (m.type === 'back4' || m.type === 'switch') expect(m.marbleId).not.toBe('m1-0');
      if (m.type === 'switch') expect(m.targetId).not.toBe('m1-0');
    }
    // Seat 2's marble passing seat 1's home entry can't touch seat 1's home lane.
    const t = scenario({ n: 4, marbles: { 1: ['H1'], 2: [13] }, hands: { 2: ['5'] }, turn: 2 });
    const r = applyMove(t, 2, listLegalMoves(t, 2)[0]!, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'home', slot: 1 });
  });

  it('R-7.9: a marble behind its home entry after a 4 can enter home next turn', () => {
    const s = seat1([18], ['4', '3']);
    const back = listLegalMoves(s, 1).find((m) => m.type === 'back4')!;
    const r = play(s, back);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 14 });
    const next = { ...r.state, turn: { ...r.state.turn, seat: 1 } };
    expect(opts(next)).toEqual(['m1-0:3:false', 'm1-0:3:true']); // 14 → entry 2 away → H1
  });

  it('R-7.5: a normal card heading home passes other marbles on the track without effect', () => {
    const s = scenario({ n: 4, marbles: { 1: [13], 0: [15] }, hands: { 1: ['5'] }, turn: 1 });
    const r = play(s, fwd(s).find((m) => m.goHome === true)!);
    expect(marbleById(r.state, 'm0-0').loc).toEqual({ kind: 'track', index: 15 });
    expect(r.state.turn.last?.kills).toEqual([]);
  });
});

describe('home entry edges (Checkpoint C)', () => {
  it('R-11.5: a marble on its Home Entry can go to H1–H4', () => {
    // Seat 1 sitting on its entry (16).
    expect(opts(seat1([16], ['A']))).toEqual(['m1-0:1:false', 'm1-0:1:true']);
    expect(opts(seat1([16], ['A'], true))).toEqual(['m1-0:1:true']);
    expect(opts(seat1([16], ['5']))).toEqual(['m1-0:5:-']); // no H5: keep going (OFF)
    expect(opts(seat1([16], ['5'], true))).toEqual([]); // ON: illegal
    const r = play(seat1([16], ['3']), { type: 'forward', cardId: seat1([16], ['3']).hands[1]![0]!.id, marbleId: 'm1-0', steps: 3, goHome: true });
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'home', slot: 3 });
  });

  it('C-049: landing exactly on own home entry stays on the track (HOME_LOCK OFF)', () => {
    expect(opts(seat1([13], ['3']))).toEqual(['m1-0:3:-']);
  });

  it('R-11.4: another seat\'s 7 passing your Home Entry leaves your full home lane untouched', () => {
    const full = ['H1', 'H2', 'H3', 'H4'] as const;
    const s = scenario({ n: 4, marbles: { 1: [...full], 2: [12] }, hands: { 2: ['7'] }, turn: 2 });
    const move = listLegalMoves(s, 2).find((m) => m.type === 'split7')!;
    const r = applyMove(s, 2, move, rng);
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.marbles.filter((m) => m.owner === 1).map((m) => m.loc)).toEqual(full.map((h) => ({ kind: 'home', slot: Number(h[1]) })));
  });
});

describe('blocked home entry (C-055, C-056)', () => {
  // Seat 1 at 13 holding a 5 would reach H2, but its own marble sits in H1.
  it('C-055: entering home is blocked by your own home marble, HOME_LOCK OFF: the move keeps going around', () => {
    const s = seat1([13, 'H1'], ['5']);
    expect(opts(s)).toEqual(['m1-0:5:-']);
    const r = play(s, fwd(s)[0]!);
    expect(marbleById(r.state, 'm1-0').loc).toEqual({ kind: 'track', index: 18 });
    // A 7 part behaves the same way.
    const seven = scenario({ n: 4, marbles: { 1: [11, 'H1'] }, hands: { 1: ['7'] }, turn: 1 });
    const parts = listLegalMoves(seven, 1).flatMap((m) => (m.type === 'split7' && m.parts.length === 1 ? m.parts : []));
    expect(parts).toEqual([{ marbleId: 'm1-0', steps: 7 }]); // 11 + 7 = 18 on the track
  });

  it('C-056: entering home is blocked by your own home marble, HOME_LOCK ON: illegal for that marble', () => {
    expect(opts(seat1([13, 'H1'], ['5'], true))).toEqual([]);
    const seven = scenario({ n: 4, settings: { homeLock: true }, marbles: { 1: [11, 'H1'] }, hands: { 1: ['7'] }, turn: 1 });
    const single = listLegalMoves(seven, 1).flatMap((m) => (m.type === 'split7' && m.parts.length === 1 ? m.parts : []));
    expect(single.some((p) => p.marbleId === 'm1-0')).toBe(false); // can't enter past H1, can't keep going
    // Moving the H1 marble deeper first is a different, legal split (R-10.7.7).
    expect(listLegalMoves(seven, 1).some((m) => m.type === 'split7' && m.parts[0]?.marbleId === 'm1-1')).toBe(true);
  });
});
