// Engine addendum Q20 (docs/specs/engine-seatview-moves.md): legal moves from a SeatView, and validateMove.
// No full games: scenario states, nearEnd states, capped opening runs and the Step 0 worst-case-7 fixture.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSeededRng, listLegalMoves, turnStatus, validateMove, viewFor, type Move, type State } from '../src/engine/index';
import type { WorstSevenFixture } from '../scripts/bench-worker/bench';
import { scenario } from './helpers/scenario';
import { actorOf, nearEnd, run } from './helpers/shortRuns';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/worst-seven.json', import.meta.url), 'utf8')) as WorstSevenFixture;

const fromView = (s: State, seat: number) => listLegalMoves(viewFor(s, seat), seat);
const agree = (s: State, seat: number) => expect(fromView(s, seat)).toEqual(listLegalMoves(s, seat));

/** Targeted states, each with seat 0 to act unless said otherwise (starter = 18·seat, Home Entry = 18·seat − 2). */
const CASES: Record<string, State> = {
  'R-8.7 C-022: starts, one killing on the Starter Spot': scenario({ n: 4, marbles: { 1: [0] }, hands: { 0: ['A', 'K', 'JOKER'] } }),
  'C-021: own Starter Spot blocked': scenario({ n: 4, marbles: { 0: [0] }, hands: { 0: ['A', 'K'] } }),
  'R-7.3 C-044: forward with two home-fit options': scenario({ n: 4, marbles: { 0: [68, 60] }, hands: { 0: ['3', '5', '8'] } }),
  'R-10.6: back 4': scenario({ n: 4, marbles: { 0: [5, 20] }, hands: { 0: ['4'] } }),
  'R-10.5 R-8.5: Jack switch with Blockers': scenario({ n: 4, marbles: { 0: [5], 1: [18, 25], 2: [40], 3: [54] }, hands: { 0: ['J'] } }),
  'R-10.1: Joker do nothing': scenario({ n: 4, hands: { 0: ['JOKER'] } }),
  'R-10.7 C-080: 7 splits with kills': scenario({ n: 4, marbles: { 0: [3, 9], 1: [5], 2: [7], 3: [10] }, hands: { 0: ['7', '7'] } }),
  'R-3.2: Teammate control in 2v2': scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 2: [40, 44] }, hands: { 0: ['7', '5', 'J'] } }),
  'HOME_LOCK ON': scenario({ n: 4, settings: { homeLock: true }, marbles: { 0: [66, 'H2'] }, hands: { 0: ['2', '3', '7'] } }),
  'OPEN_HANDS ON': scenario({ n: 6, settings: { openHands: true }, marbles: { 0: [10] }, hands: { 0: ['7', '9'], 1: ['A'] } }),
  'R-6.3.7: folded seat': (() => {
    const s = scenario({ n: 4, marbles: { 0: [10] }, hands: { 0: ['5'] } });
    return { ...s, round: { ...s.round, folded: [true, false, false, false] } };
  })(),
  'pass phase': scenario({ n: 4, phase: 'pass', marbles: { 0: [10] }, hands: { 0: ['5', '6', '7', '8'] } }),
  'game over': (() => {
    const s = scenario({ n: 4, marbles: { 0: [10] }, hands: { 0: ['5'] } });
    return { ...s, phase: 'over' as const, result: { kind: 'team', team: 0, seats: [0, 2] } as unknown as State['result'] };
  })(),
};

/** States from short seeded runs: openings (capped at 40 actions) and near-end starts, in several modes. */
function runStates(): State[] {
  const out: State[] = [];
  const modes = [
    { playerCount: 4, mode: '2v2' as const, teammateControl: true },
    { playerCount: 6, mode: '3v3' as const, teammateControl: false },
    { playerCount: 5, mode: 'FFA' as const, teammateControl: false },
  ];
  for (const [i, m] of modes.entries()) {
    const settings = { ...m, homeLock: i === 1, openHands: false, turnTimerSeconds: null };
    for (const st of run(nearEnd(settings, 3 + i), createSeededRng(11 + i), 40)) out.push(st);
  }
  return out;
}

describe('Q20: listLegalMoves from a SeatView', () => {
  for (const [name, s] of Object.entries(CASES)) {
    it(`${name.split(':')[0]}: the view list equals the state list (${name})`, () => {
      for (let seat = 0; seat < s.hands.length; seat++) agree(s, seat);
    });
  }

  it('R-6.4.4: agreement on every state of three short seeded runs (40 actions each), for every seat', () => {
    let nonEmpty = 0;
    for (const s of runStates()) {
      for (let seat = 0; seat < s.hands.length; seat++) {
        agree(s, seat);
        if (listLegalMoves(s, seat).length > 0) nonEmpty++;
      }
    }
    expect(nonEmpty).toBeGreaterThan(30);
  });

  it('R-10.7: the worst-case 7 fixture gives the same 6,946 splits from the view', () => {
    const v = fromView(fixture.state, fixture.seat);
    expect(v.filter((m) => m.type === 'split7')).toHaveLength(6946);
    expect(v).toEqual(listLegalMoves(fixture.state, fixture.seat));
  });

  it('R-6.3.2 R-6.4.1: turnStatus from the view equals turnStatus from the state', () => {
    const states = [...Object.values(CASES), ...runStates(), fixture.state].filter((s) => s.phase === 'play' && !s.result);
    const seen = new Set<string>();
    for (const s of states) {
      const seat = s.turn.seat;
      const want = turnStatus(s, seat);
      seen.add(want);
      expect(turnStatus(viewFor(s, seat), seat)).toBe(want);
    }
    expect(seen.has('play')).toBe(true);
  });

  it('R-5.4: scrambling every hidden part of the State never changes either list', () => {
    for (const s of [...Object.values(CASES), fixture.state]) {
      const seat = s.phase === 'play' ? s.turn.seat : 0;
      const others = s.hands.flatMap((h, i) => (i === seat ? [] : h));
      const pool = [...others, ...s.drawPile, ...s.foldedPile].reverse();
      const sizes = s.hands.map((h) => h.length);
      let k = 0;
      const take = (n: number) => pool.slice(k, (k += n));
      const scrambled: State = {
        ...s,
        hands: s.hands.map((h, i) => (i === seat ? h : take(sizes[i]!))),
        foldedPile: take(s.foldedPile.length),
        drawPile: pool.slice(k),
        round: { ...s.round, passes: s.round.passes.map((p, i) => (i === seat ? p : (others[0]?.id ?? p))), passTimedOut: s.round.passTimedOut.map((t, i) => (i === seat ? t : !t)) },
      };
      expect(listLegalMoves(scrambled, seat)).toEqual(listLegalMoves(s, seat));
      expect(fromView(scrambled, seat)).toEqual(fromView(s, seat));
    }
  });

  it("R-5.4: another seat's view and a spectator's view give no moves", () => {
    const s = CASES['R-10.7 C-080: 7 splits with kills']!;
    expect(listLegalMoves(s, 0).length).toBeGreaterThan(0);
    expect(listLegalMoves(viewFor(s, 1), 0)).toEqual([]);
    expect(listLegalMoves(viewFor(s, null), 0)).toEqual([]);
    expect(() => turnStatus(viewFor(s, 1), 0)).toThrow();
  });
});

describe('Q20: validateMove', () => {
  it('R-6.4.4: every listed move is ok and comes back as the engine copy, the worst-case 7 included', () => {
    for (const s of [...Object.values(CASES), fixture.state]) {
      const seat = s.turn.seat;
      for (const m of listLegalMoves(s, seat)) {
        const r = validateMove(s, seat, JSON.parse(JSON.stringify(m)));
        expect(r).toEqual({ ok: true, move: m });
      }
    }
  });

  it('R-6.4.4 R-10.7.1 R-8.5: refusals give the listed reason', () => {
    const s = CASES['R-10.7 C-080: 7 splits with kills']!;
    const seven = listLegalMoves(s, 0).find((m) => m.type === 'split7')!;
    const other = s.hands[1]!.length ? s.hands[1]![0]! : null;
    const refuse = (st: State, seat: number, m: unknown) => validateMove(st, seat, m);
    expect(refuse(s, 1, seven)).toEqual({ ok: false, reason: "not this seat's turn" });
    expect(refuse({ ...s, round: { ...s.round, folded: [true, false, false, false] } }, 0, seven)).toEqual({ ok: false, reason: 'this seat has folded' });
    expect(refuse({ ...s, phase: 'pass' }, 0, seven)).toEqual({ ok: false, reason: 'not the play phase' });
    expect(refuse({ ...s, phase: 'over' }, 0, seven)).toEqual({ ok: false, reason: 'the game is over' });
    expect(refuse(s, 0, { ...seven, cardId: 'nope' })).toEqual({ ok: false, reason: 'card not in hand' });
    if (other) expect(refuse(s, 0, { ...seven, cardId: other.id })).toEqual({ ok: false, reason: 'card not in hand' });
    expect(refuse(s, 0, null)).toEqual({ ok: false, reason: 'not a legal move' });
    expect(refuse(s, 0, { ...seven, extra: 1 })).toEqual({ ok: false, reason: 'not a legal move' });
    const parts = (seven as Extract<Move, { type: 'split7' }>).parts;
    const short = { ...seven, parts: [{ ...parts[0]!, steps: parts[0]!.steps - 1 }, ...parts.slice(1)] };
    expect(refuse(s, 0, short)).toEqual({ ok: false, reason: 'not a legal move' }); // totals 6
    const long = { ...seven, parts: [{ ...parts[0]!, steps: parts[0]!.steps + 1 }, ...parts.slice(1)] };
    expect(refuse(s, 0, long)).toEqual({ ok: false, reason: 'not a legal move' }); // totals 8

    const fwd = CASES['R-10.6: back 4']!;
    const back = listLegalMoves(fwd, 0)[0]!;
    expect(refuse(fwd, 0, { ...back, type: 'forward', steps: 3 })).toEqual({ ok: false, reason: 'not a legal move' });

    // R-8.5: seat 0 can't switch with seat 1's Blocker on its Starter Spot (18).
    const jack = CASES['R-10.5 R-8.5: Jack switch with Blockers']!;
    const sw = listLegalMoves(jack, 0).find((m) => m.type === 'switch')!;
    expect(refuse(jack, 0, { ...sw, targetId: 'm1-0' })).toEqual({ ok: false, reason: 'not a legal move' });
  });

  it('R-6.4.4: 200 seeded one-field mutations per state are ok exactly when still listed', () => {
    const states = [...Object.values(CASES), ...runStates().slice(0, 40)].filter((s) => s.phase === 'play' && listLegalMoves(s, s.turn.seat).length > 0).slice(0, 5);
    expect(states).toHaveLength(5);
    const rng = createSeededRng(20261205);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng.next() * xs.length)]!;
    for (const s of states) {
      const seat = s.turn.seat;
      const listed = listLegalMoves(s, seat);
      const key = (m: unknown) => JSON.stringify(m);
      const keys = new Set(listed.map(key));
      const ids = s.marbles.map((m) => m.id);
      for (let i = 0; i < 200; i++) {
        const m = JSON.parse(JSON.stringify(pick(listed))) as Record<string, unknown>;
        const field = pick(Object.keys(m).filter((k) => k !== 'type'));
        if (field === 'parts') {
          const parts = m.parts as { marbleId: string; steps: number }[];
          const p = pick(parts);
          if (rng.next() < 0.5) p.steps = 1 + Math.floor(rng.next() * 7);
          else p.marbleId = pick(ids);
        } else if (field === 'steps') m.steps = 1 + Math.floor(rng.next() * 13);
        else if (field === 'goHome') m.goHome = !m.goHome;
        else if (field === 'cardId') m.cardId = pick(s.hands[seat]!).id;
        else m[field] = pick(ids);
        const r = validateMove(s, seat, m);
        expect(r.ok, key(m)).toBe(keys.has(key(m)));
      }
    }
  });

  it('C-163: a refused validateMove draws no rng and leaves the state unchanged', () => {
    const s = CASES['R-10.7 C-080: 7 splits with kills']!;
    const before = JSON.stringify(s);
    // validateMove takes no rng (state, seat, move), so it can't draw one.
    expect(validateMove.length).toBe(3);
    const r = validateMove(s, 0, { type: 'split7', cardId: s.hands[0]![0]!.id, parts: [{ marbleId: 'm0-0', steps: 6 }] });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  });
});
