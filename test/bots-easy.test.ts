import { describe, expect, it } from 'vitest';
import { botRng, easyDecide, easyVote, type BotAction } from '../src/bots/easy';
import * as engine from '../src/engine/index';
import type { Card, Mode, Move, Rng, SeatView, Settings, State } from '../src/engine/index';
import { castVote, newCollusion, settle, startVote } from '../src/session/collusion';
import { botStep } from './helpers/bot';
import { scenario } from './helpers/scenario';
import { NEAR_END_STEPS, nearEnd, OPENING_STEPS } from './helpers/shortRuns';

const settings = (n: number, mode: Mode, extra: Partial<Settings> = {}): Settings => ({
  playerCount: n, mode, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, ...extra,
});
const PAIRS: [number, Mode][] = [[3, 'FFA'], [4, '2v2'], [5, 'FFA'], [6, '2v2v2'], [6, '3v3'], [6, 'FFA'], [7, 'FFA'], [8, 'FFA']];

/** The decision key of bots-easy §5 for `seat` in `s`. */
const keyRng = (botSeed: number, s: State | SeatView, seat: number): Rng =>
  botRng(botSeed, seat, s.round.number, s.turn.number, s.phase === 'pass' ? 0 : 1);

/** What §3.1 says is due, worked out independently of the bot. */
function due(s: State, seat: number): 'pass' | 'move' | 'discard' | null {
  if (s.result) return null;
  if (s.phase === 'pass') return s.round.passes[seat] === null && s.hands[seat]!.length > 0 ? 'pass' : null;
  if (s.phase === 'play' && s.turn.seat === seat) return engine.listLegalMoves(s, seat).length > 0 ? 'move' : 'discard';
  return null;
}

function checkAction(s: State, seat: number, a: BotAction | null): void {
  const want = due(s, seat);
  if (want === null) return void expect(a).toBeNull();
  expect(a?.kind).toBe(want);
  const hand = s.hands[seat]!.map((c) => c.id);
  if (a!.kind === 'move') expect(engine.listLegalMoves(s, seat)).toContainEqual(a!.move);
  else expect(hand).toContain(a!.cardId);
}

/** A seeded rng that counts its draws. */
const counted = (seed: number): Rng & { draws: number } => {
  const inner = engine.createSeededRng(seed);
  const r = { draws: 0, next: () => (r.draws++, inner.next()) };
  return r;
};

/** Applies one bot action through the public engine API. */
function act(s: State, seat: number, a: BotAction, rng: Rng): State {
  const r = a.kind === 'pass' ? engine.pass(s, seat, a.cardId, rng) : a.kind === 'discard' ? engine.discard(s, seat, a.cardId, rng) : engine.applyMove(s, seat, a.move, rng);
  if (!r.ok) throw new Error(`${a.kind} refused: ${r.reason}`);
  return r.state;
}

const actor = (s: State) => (s.phase === 'pass' ? s.round.passes.findIndex((p) => p === null) : s.turn.seat);

/** Every seat an Easy bot, through the public engine API only: `steps` actions from the deal, or fewer if the
 *  game ends first. Never a full game (CLAUDE.md Testing, Blake 2026-12-05). */
function playEasyGame(set: Settings, seed: number, botSeed: number, steps = OPENING_STEPS): { s: State; steps: number; actions: [number, BotAction][]; draws: number } {
  const rng = counted(seed);
  return playEasyFrom(engine.newGame(set, rng), rng, botSeed, steps);
}

/** Plays Easy bots on from `start` for at most `steps` actions or until the game is over. */
function playEasyFrom(start: State, rng: Rng & { draws: number }, botSeed: number, steps: number): { s: State; steps: number; actions: [number, BotAction][]; draws: number } {
  let s = start;
  const actions: [number, BotAction][] = [];
  while (!s.result && actions.length < steps) {
    const seat = actor(s);
    const a = easyDecide(engine.viewFor(s, seat), seat, engine.listLegalMoves(s, seat), keyRng(botSeed, s, seat));
    if (!a) throw new Error(`seat ${seat} had nothing to do`);
    actions.push([seat, a]);
    s = act(s, seat, a, rng);
  }
  return { s, steps: actions.length, actions, draws: rng.draws };
}

/** Positions from seeded games (the test bot moves things along), every mode and setting mix. */
function* positions(): Generator<State> {
  for (const [i, [n, mode]] of PAIRS.entries()) {
    for (const bits of [0, 3, 6, 9]) {
      const set = settings(n, mode, { teammateControl: Boolean(bits & 1), homeLock: Boolean(bits & 2), openHands: Boolean(bits & 4), turnTimerSeconds: bits & 8 ? 30 : null });
      const rng = engine.createSeededRng(7000 + i * 16 + bits);
      let s = engine.newGame(set, rng);
      for (let step = 0; step < 120 && !s.result; step++) {
        yield s;
        const seat = s.phase === 'pass' ? s.round.passes.findIndex((p) => p === null) : s.turn.seat;
        const a = botStep(s, seat, rng);
        const r =
          a.kind === 'pass' ? engine.pass(s, seat, a.cardId, rng)
          : a.kind === 'timeout' ? engine.timeout(s, seat, rng)
          : a.kind === 'discard' ? engine.discard(s, seat, a.cardId, rng)
          : engine.applyMove(s, seat, a.move, rng);
        if (!r.ok) throw new Error(r.reason);
        s = r.state;
      }
    }
  }
}

/** Hand-built edge positions (bots-easy §7: scenario helper + simulation states). */
function scenarioPositions(): State[] {
  const probe = scenario({ n: 4 });
  const b1 = probe.board.starter[1]!;
  const entry0 = probe.board.homeEntry[0]!;
  return [
    // Blocker-only discard: seat 0's marble is right behind seat 1's Blocker (R-6.4.1, R-8.1).
    scenario({ n: 4, marbles: { 0: [b1 - 1], 1: [b1] }, hands: { 0: ['2', '3'], 1: ['5'], 2: ['6'], 3: ['8'] } }),
    // A 7 with teammate control: seat 0 may split over its own and seat 2's marbles (R-9.1, R-10.7).
    scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [5, 30], 2: [40, 50] }, hands: { 0: ['7', 'J'], 1: ['2'], 2: ['7'], 3: ['K'] } }),
    // HOME_LOCK: one marble at its Home Entry with home nearly full, one free marble (C-046).
    scenario({ n: 4, settings: { homeLock: true }, marbles: { 0: [entry0, 'H2', 'H3', 10], 1: [20] }, hands: { 0: ['3', '4', 'A'], 1: ['Q'] } }),
    // A Joker with starts and do-nothing; teammate in base (R-10.1, R-6.3.8).
    scenario({ n: 6, mode: '3v3', marbles: { 0: [3] }, hands: { 0: ['JOKER', '9'], 2: ['A'], 4: ['2'] } }),
    // Pass phase in every team mode, one seat already picked (R-6.2.1).
    { ...scenario({ n: 4, phase: 'pass', hands: { 0: ['A', '2'], 1: ['3', '5'], 2: ['6', '8'], 3: ['9', '10'] } }) },
    scenario({ n: 6, mode: '2v2v2', phase: 'pass', hands: { 0: ['A'], 1: ['2'], 2: ['3'], 3: ['4'], 4: ['5'], 5: ['6'] } }),
    // A seat whose turn it is with an empty-handed neighbour; FFA (R-6.3.7).
    scenario({ n: 5, marbles: { 0: [12], 3: [40] }, hands: { 0: ['10'], 3: ['K'] } }),
  ].flatMap((s) => {
    if (s.phase !== 'pass') return [s];
    const picked = s.hands[1]![0]!.id;
    return [s, { ...s, round: { ...s.round, passes: s.round.passes.map((p, i) => (i === 1 ? picked : p)) } }];
  });
}

/** A seat-0 play-phase view holding these ranks, for stub-move tests. */
const viewWith = (ranks: string[]): { view: SeatView; hand: Card[] } => {
  const s = scenario({ n: 4, marbles: { 0: [5] }, hands: { 0: ranks } });
  return { view: engine.viewFor(s, 0), hand: s.hands[0]! };
};

describe('Easy bot (bots-easy spec)', () => {
  it('R-15.5: over 2,000 seeded positions the bot returns a legal move, a discard or a pass exactly when §3.1 says, else null', () => {
    let decisions = 0;
    for (const s of [...scenarioPositions(), ...positions()]) {
      for (let seat = 0; seat < s.settings.playerCount; seat++) {
        const a = easyDecide(engine.viewFor(s, seat), seat, engine.listLegalMoves(s, seat), keyRng(42, s, seat));
        checkAction(s, seat, a);
        decisions++;
      }
    }
    expect(decisions).toBeGreaterThanOrEqual(2000);
  }, 300_000);

  it('R-15.5: every seat an Easy bot, 3–8 players and every mode: seeded openings run with no refused action, and near-end positions play on to a result', () => {
    for (const [n, mode] of PAIRS) {
      for (const [k, extra] of ([{}, { homeLock: true, teammateControl: true }] as Partial<Settings>[]).entries()) {
        const set = settings(n, mode, extra);
        const open = playEasyGame(set, 500 + n, 900 + n);
        expect(open.s.result !== null || open.steps === OPENING_STEPS, `${n}p ${mode} opening`).toBe(true);
        const end = playEasyFrom(nearEnd(set, 600 + n * 2 + k), counted(700 + n), 900 + n, NEAR_END_STEPS);
        expect(end.s.result, `${n}p ${mode} near end`).not.toBeNull();
        expect(end.s.phase).toBe('over');
      }
    }
  }, 120_000);

  it('R-15.5: card first: a 7 with many splits and two other cards are each chosen about 1/3 of the time (9,000 calls, within 4σ)', () => {
    const { view, hand } = viewWith(['7', '2', '3']);
    const [seven, two, three] = hand.map((c) => c.id) as [string, string, string];
    const legal: Move[] = [
      ...Array.from({ length: 200 }, (_, i): Move => ({ type: 'split7', cardId: seven, parts: [{ marbleId: 'm0-0', steps: 7 }, { marbleId: `x${i}`, steps: 0 }] })),
      { type: 'forward', cardId: two, marbleId: 'm0-0', steps: 2 },
      { type: 'forward', cardId: three, marbleId: 'm0-0', steps: 3 },
    ];
    const count: Record<string, number> = { [seven]: 0, [two]: 0, [three]: 0 };
    const N = 9000;
    for (let i = 0; i < N; i++) {
      const a = easyDecide(view, 0, legal, botRng(i, 0, 1, 0, 1));
      if (a?.kind !== 'move') throw new Error('expected a move');
      count[a.move.cardId]!++;
    }
    const sigma = Math.sqrt(N * (1 / 3) * (2 / 3));
    for (const id of [seven, two, three]) expect(Math.abs(count[id]! - N / 3), id).toBeLessThanOrEqual(4 * sigma);
  });

  it('R-6.4.2: never discards while legalMoves is non-empty', () => {
    const { view, hand } = viewWith(['2', '9']);
    const legal: Move[] = [{ type: 'forward', cardId: hand[0]!.id, marbleId: 'm0-0', steps: 2 }];
    for (let i = 0; i < 500; i++) expect(easyDecide(view, 0, legal, botRng(i, 0, 1, 0, 1))?.kind).toBe('move');
  });

  it('R-6.4.1 / C-004: no legal move on its turn → discard a card from its own hand', () => {
    const { view, hand } = viewWith(['2', '9', 'Q']);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const a = easyDecide(view, 0, [], botRng(i, 0, 1, 0, 1));
      expect(a?.kind).toBe('discard');
      if (a?.kind === 'discard') seen.add(a.cardId);
    }
    expect([...seen].sort()).toEqual(hand.map((c) => c.id).sort());
  });

  it('R-6.3.8 / R-10.1: a Joker with 2 starts and do-nothing does nothing about 1 time in 3', () => {
    const { view, hand } = viewWith(['JOKER']);
    const j = hand[0]!.id;
    const legal: Move[] = [
      { type: 'start', cardId: j, marbleId: 'm0-1' },
      { type: 'start', cardId: j, marbleId: 'm2-0' },
      { type: 'jokerNothing', cardId: j },
    ];
    const stub: Rng = { next: () => 0.99 }; // last card, last move
    expect(easyDecide(view, 0, legal, stub)).toEqual({ kind: 'move', move: { type: 'jokerNothing', cardId: j } });
    const N = 9000;
    let nothing = 0;
    for (let i = 0; i < N; i++) {
      const a = easyDecide(view, 0, legal, botRng(i, 0, 1, 0, 1));
      if (a?.kind === 'move' && a.move.type === 'jokerNothing') nothing++;
    }
    expect(Math.abs(nothing - N / 3)).toBeLessThanOrEqual(4 * Math.sqrt(N * (1 / 3) * (2 / 3)));
  });

  it('R-6.2.1 / R-6.2.3: the pass phase gives a card from its own hand; null once myPass is set; null in FFA', () => {
    const rng = engine.createSeededRng(3);
    const s = engine.newGame(settings(4, '2v2'), rng);
    expect(s.phase).toBe('pass');
    const a = easyDecide(engine.viewFor(s, 1), 1, [], botRng(1, 1, 1, 0, 0));
    expect(a?.kind).toBe('pass');
    if (a?.kind !== 'pass') return;
    expect(s.hands[1]!.map((c) => c.id)).toContain(a.cardId);
    const picked = engine.pass(s, 1, a.cardId, rng);
    if (!picked.ok) throw new Error(picked.reason);
    expect(easyDecide(engine.viewFor(picked.state, 1), 1, [], botRng(1, 1, 1, 0, 0))).toBeNull();
    // Free-for-All has no pass phase (R-6.2.6): a seat whose turn it isn't has nothing to do.
    const ffa = engine.newGame(settings(3, 'FFA'), engine.createSeededRng(3));
    expect(ffa.phase).toBe('play');
    const other = (ffa.turn.seat + 1) % 3;
    expect(easyDecide(engine.viewFor(ffa, other), other, [], botRng(1, other, 1, 0, 0))).toBeNull();
  });

  it('R-5.4: other hands (OPEN_HANDS ON), drawCount and foldedCount never change the action', () => {
    const s = scenario({ n: 4, settings: { openHands: true }, marbles: { 0: [5, 20], 1: [30] }, hands: { 0: ['2', '7', 'K'], 1: ['A', '3'], 2: ['Q'] } });
    const legal = engine.listLegalMoves(s, 0);
    const base = engine.viewFor(s, 0);
    const changed: SeatView = {
      ...base,
      hands: base.hands.map((h, i) => (i === 0 ? h : [])),
      drawCount: base.drawCount - 7,
      foldedCount: base.foldedCount + 7,
    };
    for (let i = 0; i < 200; i++) expect(easyDecide(changed, 0, legal, botRng(i, 0, 1, 0, 1))).toEqual(easyDecide(base, 0, legal, botRng(i, 0, 1, 0, 1)));
  });

  it('R-15.4 (Q7): easyVote is false, so a vote with one human and bots fails at once (C-183)', () => {
    expect(easyVote()).toBe(false);
    const players = ['human', 'Pip', 'Dot', 'Ziggy'];
    const opened = startVote(newCollusion(), { starter: 'human', accused: ['Pip'], players, now: 0 });
    if (!opened.ok) throw new Error(opened.reason);
    let cs = opened.cs;
    for (const bot of players.slice(1)) {
      const r = castVote(cs, { voter: bot, yes: easyVote(), now: 1 });
      if (!r.ok) throw new Error(r.reason);
      cs = r.cs;
    }
    expect(settle(cs, 1).outcome).toBe('failed');
  });

  it('R-15.5: determinism: same botSeed and position give the same action whatever the call order; seat and turn change the key; the game rng is untouched', () => {
    const states = [...positions()].filter((_, i) => i % 50 === 0).slice(0, 30);
    const decide = (s: State) => {
      const seat = s.phase === 'pass' ? s.round.passes.findIndex((p) => p === null) : s.turn.seat;
      return easyDecide(engine.viewFor(s, seat), seat, engine.listLegalMoves(s, seat), keyRng(77, s, seat));
    };
    const forward = states.map(decide);
    const backward = [...states].reverse().map(decide).reverse();
    expect(backward).toEqual(forward);
    // The key: a different seat or turn gives a different stream.
    const first = (r: Rng) => r.next();
    expect(first(botRng(1, 0, 1, 5, 1))).toBe(first(botRng(1, 0, 1, 5, 1)));
    expect(first(botRng(1, 1, 1, 5, 1))).not.toBe(first(botRng(1, 0, 1, 5, 1)));
    expect(first(botRng(1, 0, 1, 6, 1))).not.toBe(first(botRng(1, 0, 1, 5, 1)));
    expect(first(botRng(1, 0, 1, 5, 0))).not.toBe(first(botRng(1, 0, 1, 5, 1)));
    expect(first(botRng(2, 0, 1, 5, 1))).not.toBe(first(botRng(1, 0, 1, 5, 1)));
    // The game rng is drawn only by engine calls (bots-easy §5): replaying a bot game's actions with no bot
    // at all gives the same game with exactly the same number of game-rng draws.
    for (const [n, mode] of [[4, '2v2'], [6, '3v3'], [5, 'FFA']] as [number, Mode][]) {
      const set = settings(n, mode);
      const played = playEasyGame(set, 31 + n, 5);
      const again = playEasyGame(set, 31 + n, 5);
      expect(again.actions).toEqual(played.actions);
      const rng = counted(31 + n);
      let s = engine.newGame(set, rng);
      for (const [seat, a] of played.actions) s = act(s, seat, a, rng);
      expect(rng.draws, `${n}p ${mode}`).toBe(played.draws);
      expect(JSON.stringify(s)).toBe(JSON.stringify(played.s));
    }
  }, 300_000);
});
