// boardAfter: the public board after a move, for bot look-ahead (docs/specs/engine-board-after.md §3, T1–T7).
// No full games (CLAUDE.md): short capped seeded runs and the scenario builder only.
import { describe, expect, it } from 'vitest';
import { applyMove, boardAfter, checkWin, createSeededRng, listLegalMoves, newGame, previewMove, viewFor } from '../src/engine/index';
import type { BoardView, Move, Rng, Settings, State } from '../src/engine/index';
import { scenario } from './helpers/scenario';
import { nearEnd, run } from './helpers/shortRuns';

const BOARD_KEYS = ['board', 'marbles', 'settings', 'team'];

/** Play-phase positions from short capped runs: openings and near-end runs, 3–8 seats, FFA and team modes. */
function positions(): State[] {
  const configs: Settings[] = [
    { playerCount: 3, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null },
    { playerCount: 4, mode: '2v2', teammateControl: true, homeLock: false, openHands: false, turnTimerSeconds: null },
    { playerCount: 6, mode: '3v3', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null },
    { playerCount: 6, mode: '2v2v2', teammateControl: false, homeLock: false, openHands: true, turnTimerSeconds: null },
    { playerCount: 8, mode: 'FFA', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null },
  ];
  const out: State[] = [];
  for (const [i, settings] of configs.entries()) {
    const rng = createSeededRng(7300 + i);
    for (const s of run(newGame(settings, rng), rng, 20)) if (s.phase === 'play') out.push(s);
    for (const s of run(nearEnd(settings, 7300 + i), createSeededRng(7800 + i), 20)) if (s.phase === 'play') out.push(s);
  }
  return out;
}

/** Every non-7 legal move, plus a sample of 7 splits (a 7 can have thousands). */
function sampleMoves(s: State, seat: number): Move[] {
  const legal = listLegalMoves(s, seat);
  const sevens = legal.filter((m) => m.type === 'split7');
  return [...legal.filter((m) => m.type !== 'split7'), ...sevens.filter((_, i) => i % Math.max(1, Math.floor(sevens.length / 6)) === 0)];
}

function ok(b: BoardView | null): BoardView {
  if (!b) throw new Error('expected a board');
  return b;
}

/** boardAfter's marbles are applyMove's; settings, board and team are the input's. */
function matchApply(s: State, seat: number, move: Move, rng: Rng = createSeededRng(1)): BoardView {
  const b = ok(boardAfter(s, seat, move));
  const r = applyMove(s, seat, move, rng);
  if (!r.ok) throw new Error(r.reason);
  expect(b.marbles).toEqual(r.state.marbles);
  expect(b.settings).toEqual(s.settings);
  expect(b.board).toEqual(s.board);
  expect(b.team).toEqual(s.team);
  return b;
}

const cardOf = (s: State, seat: number, i = 0): string => s.hands[seat]![i]!.id;

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

const POSITIONS = positions();

describe('boardAfter (engine-board-after addendum)', () => {
  it('R-6.4.3: T1 marbles match applyMove for every sampled legal move over 50+ short-run positions', () => {
    let count = 0;
    for (const s of POSITIONS) {
      const seat = s.turn.seat;
      const moves = sampleMoves(s, seat);
      if (moves.length === 0) continue;
      for (const m of moves) matchApply(s, seat, m);
      count++;
    }
    expect(count).toBeGreaterThanOrEqual(50);
  }, 120_000);

  it('R-7.6: T2 a kill sends the victim to base', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [8] }, hands: { 0: ['3', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    const b = matchApply(s, 0, { type: 'forward', cardId: cardOf(s, 0), marbleId: 'm0-0', steps: 3 });
    expect(b.marbles.find((m) => m.id === 'm1-0')!.loc).toEqual({ kind: 'base' });
  });

  it('C-022: T2 a start onto an occupied Starter Spot kills', () => {
    const spot = scenario({ n: 4 }).board.starter[0]!;
    const s = scenario({ n: 4, marbles: { 1: [spot] }, hands: { 0: ['A', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    const b = matchApply(s, 0, { type: 'start', cardId: cardOf(s, 0), marbleId: 'm0-0' });
    expect(b.marbles.find((m) => m.id === 'm0-0')!.loc).toEqual({ kind: 'track', index: spot });
    expect(b.marbles.find((m) => m.id === 'm1-0')!.loc).toEqual({ kind: 'base' });
  });

  it('R-7.8: T2 home entry, both goHome options', () => {
    const entry = scenario({ n: 4 }).board.homeEntry[0]!;
    const s = scenario({ n: 4, marbles: { 0: [entry - 1] }, hands: { 0: ['3', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    const into = matchApply(s, 0, { type: 'forward', cardId: cardOf(s, 0), marbleId: 'm0-0', steps: 3, goHome: true });
    expect(into.marbles.find((m) => m.id === 'm0-0')!.loc).toEqual({ kind: 'home', slot: 2 });
    const past = matchApply(s, 0, { type: 'forward', cardId: cardOf(s, 0), marbleId: 'm0-0', steps: 3, goHome: false });
    expect(past.marbles.find((m) => m.id === 'm0-0')!.loc.kind).toBe('track');
  });

  it('R-10.7.7: T2 a 7 split with a kill in an earlier part', () => {
    // Part 0 lands m0-0 on seat 1's marble at 9; part 1 walks m0-1 on.
    const s = scenario({ n: 4, marbles: { 0: [5, 20], 1: [9] }, hands: { 0: ['7', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    const b = matchApply(s, 0, { type: 'split7', cardId: cardOf(s, 0), parts: [{ marbleId: 'm0-0', steps: 4 }, { marbleId: 'm0-1', steps: 3 }] });
    expect(b.marbles.find((m) => m.id === 'm1-0')!.loc).toEqual({ kind: 'base' });
    expect(b.marbles.find((m) => m.id === 'm0-1')!.loc).toEqual({ kind: 'track', index: 23 });
  });

  it('R-10.5: T2 a Jack switch swaps two marbles', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [30] }, hands: { 0: ['J', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    const b = matchApply(s, 0, { type: 'switch', cardId: cardOf(s, 0), marbleId: 'm0-0', targetId: 'm1-0' });
    expect(b.marbles.find((m) => m.id === 'm0-0')!.loc).toEqual({ kind: 'track', index: 30 });
    expect(b.marbles.find((m) => m.id === 'm1-0')!.loc).toEqual({ kind: 'track', index: 5 });
  });

  it('R-10.1: T2 a Joker start, and Joker do-nothing returns the same marbles', () => {
    const s = scenario({ n: 4, hands: { 0: ['JOKER', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    const start = listLegalMoves(s, 0).find((m) => m.type === 'start' && m.cardId === cardOf(s, 0));
    expect(start).toBeDefined();
    matchApply(s, 0, start!);
    const nothing = matchApply(s, 0, { type: 'jokerNothing', cardId: cardOf(s, 0) });
    expect(nothing.marbles).toEqual(s.marbles);
  });

  it('R-8.1: T3 null exactly where previewMove is null, over short-run positions and illegal moves', () => {
    const b = scenario({ n: 4 }).board.starter[1]!;
    const blocked = scenario({ n: 4, marbles: { 0: [b - 1, 40], 1: [b] }, hands: { 0: ['2', 'J'] } });
    const illegal: [State, Move][] = [
      [blocked, { type: 'forward', cardId: cardOf(blocked, 0), marbleId: 'm0-0', steps: 2 }],
      [blocked, { type: 'switch', cardId: cardOf(blocked, 0, 1), marbleId: 'm0-1', targetId: 'm1-0' }],
      [blocked, { type: 'forward', cardId: cardOf(blocked, 0), marbleId: 'm9-9', steps: 2 }],
    ];
    for (const [s, m] of illegal) {
      expect(previewMove(s, 0, m)).toBeNull();
      expect(boardAfter(s, 0, m)).toBeNull();
    }
    let nulls = 0;
    for (const s of POSITIONS.slice(0, 40)) {
      const seat = s.turn.seat;
      // Legal moves, plus every forward 1–13 for each of the seat's marbles (many hit a Blocker, home or base).
      const probes: Move[] = [...sampleMoves(s, seat)];
      for (const m of s.marbles.filter((x) => x.owner === seat)) for (let k = 1; k <= 13; k++) probes.push({ type: 'forward', cardId: 'x', marbleId: m.id, steps: k });
      for (const m of probes) {
        const p = previewMove(s, seat, m);
        const a = boardAfter(s, seat, m);
        expect(a === null, JSON.stringify(m)).toBe(p === null);
        if (a === null) nulls++;
      }
    }
    expect(nulls).toBeGreaterThan(0);
  });

  it('R-15.1 / C-178: T4 a kill gives the same board whether the roll eliminates or not', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [8] }, hands: { 0: ['3', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    const move: Move = { type: 'forward', cardId: cardOf(s, 0), marbleId: 'm0-0', steps: 3 };
    const always: Rng = { next: () => 0 };
    const never: Rng = { next: () => 0.999999 };
    const a = applyMove(s, 0, move, always);
    const n = applyMove(s, 0, move, never);
    if (!a.ok || !n.ok) throw new Error('refused');
    const kill = (r: typeof a) => (r.ok ? r.events.find((e) => e.type === 'kill') : undefined);
    expect(kill(a)).toMatchObject({ eliminated: true });
    expect(kill(n)).toMatchObject({ eliminated: false });
    expect(a.state.marbles).toEqual(n.state.marbles);
    expect(ok(boardAfter(s, 0, move)).marbles).toEqual(a.state.marbles);
  });

  it('R-5.4: T5 reads only the four BoardView keys; SeatView, spectator view and State agree; result has four keys', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [8] }, hands: { 0: ['3'], 1: ['K'], 2: ['Q'], 3: ['2'] } });
    const move: Move = { type: 'forward', cardId: cardOf(s, 0), marbleId: 'm0-0', steps: 3 };
    const guarded = new Proxy(s, {
      get(t, k, r) {
        if (typeof k === 'string' && !BOARD_KEYS.includes(k)) throw new Error(`read ${k}`);
        return Reflect.get(t, k, r);
      },
      ownKeys: () => BOARD_KEYS,
      getOwnPropertyDescriptor: (t, k) => (BOARD_KEYS.includes(k as string) ? Reflect.getOwnPropertyDescriptor(t, k) : undefined),
    });
    const fromState = ok(boardAfter(s, 0, move));
    expect(Object.keys(fromState).sort()).toEqual(BOARD_KEYS);
    expect(ok(boardAfter(guarded, 0, move))).toEqual(fromState);
    expect(ok(boardAfter(viewFor(s, 0), 0, move))).toEqual(fromState);
    expect(ok(boardAfter(viewFor(s, null), 0, move))).toEqual(fromState);
    expect(Object.keys(ok(boardAfter(viewFor(s, 0), 0, move))).sort()).toEqual(BOARD_KEYS);
  });

  it('R-6.4.3: T6 no rng parameter, input not mutated, same call gives the same result', () => {
    expect(boardAfter.length).toBe(3);
    const s = deepFreeze(structuredClone(scenario({ n: 4, marbles: { 0: [5, 20], 1: [9] }, hands: { 0: ['7'] } })));
    const before = structuredClone(s);
    const move: Move = { type: 'split7', cardId: cardOf(s, 0), parts: [{ marbleId: 'm0-0', steps: 4 }, { marbleId: 'm0-1', steps: 3 }] };
    const one = boardAfter(s, 0, move);
    const two = boardAfter(s, 0, move);
    expect(one).not.toBeNull();
    expect(one).toEqual(two);
    expect(s).toEqual(before);
  });

  it('R-12.3: T7 finishing the last marble returns all four home and reports no win; checkWin takes the board', () => {
    const entry = scenario({ n: 3 }).board.homeEntry[0]!;
    const s = scenario({ n: 3, marbles: { 0: [entry - 1, 'H2', 'H3', 'H4'] }, hands: { 0: ['2', '3'], 1: ['2'], 2: ['2'] } });
    const b = ok(boardAfter(s, 0, { type: 'forward', cardId: cardOf(s, 0), marbleId: 'm0-0', steps: 2, goHome: true }));
    expect(b.marbles.filter((m) => m.owner === 0).every((m) => m.loc.kind === 'home')).toBe(true);
    expect(Object.keys(b).sort()).toEqual(BOARD_KEYS);
    expect(checkWin(s)).toBeNull();
    // Q1: checkWin takes a BoardView (type change only).
    expect(checkWin(b)).toEqual({ kind: 'seat', seat: 0 });
  });
});
