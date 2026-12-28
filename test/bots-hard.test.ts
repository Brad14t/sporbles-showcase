// Hard bot (bot-levels spec §2.2, plan Tasks 4.1–4.3). Stored positions and small scenarios only, no games.
import { describe, expect, it } from 'vitest';
import { HARD_FOLLOW, HARD_TOP, hardDecide, hardPlan } from '../src/bots/hard';
import { mediumDecide } from '../src/bots/medium';
import { killChances, unseenCards } from '../src/bots/threat';
import { boardAfter, createSeededRng, listLegalMoves, viewFor, type Move, type State } from '../src/engine/index';
import { botPositions } from './helpers/botPositions';
import { dealHidden, playAll, reshuffleHidden } from './helpers/hidden';
import { scenario, type ScenarioSpec } from './helpers/scenario';

const rngFor = (k = 1) => createSeededRng(4242 + k);
const decide = (s: State, seat: number, k = 1) => {
  const view = viewFor(s, seat);
  return hardDecide(view, seat, listLegalMoves(view, seat), rngFor(k));
};
const moveOf = (s: State, seat: number) => {
  const a = decide(s, seat);
  expect(a?.kind).toBe('move');
  return (a as { kind: 'move'; move: Move }).move;
};
const rankOf = (s: State, seat: number, cardId: string) => s.hands[seat]!.find((c) => c.id === cardId)!.rank;
const choose = (n: number, k: number): number => {
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
};

/**
 * n = 4 FFA, one deck. Hard (seat 0) at 37; seat 1's only track marble at 40. The 8 lands on 45 (only a 5 from 40
 * reaches it, or a 7 passing over), the 9 on 46 (a 6, or a 7). All 5s and 7s are face up (played), so 45 can't be hit;
 * four 6s are unseen.
 * Seats 1–3 hold 4 hidden cards each.
 */
const counted = (): State =>
  dealHidden(playAll(scenario({ n: 4, marbles: { 0: [37], 1: [40] }, hands: { 0: ['8', '9'] } }), ['5', '7']), [1, 2, 3], 4);

describe('Hard threat model (bot-levels §2.2, plan Task 4.1)', () => {
  it('R-5.4: counts unseen cards as the deck minus its own hand minus the face-up played and discarded cards', () => {
    const s = counted();
    const u = unseenCards(viewFor(s, 0), 0);
    expect(u.total).toBe(54 - 2 - 8);
    expect(u.byRank.get('5') ?? 0).toBe(0);
    expect(u.byRank.get('7') ?? 0).toBe(0);
    expect(u.byRank.get('6')).toBe(4);
    expect(u.byRank.get('8')).toBe(3); // one 8 is in its own hand
    expect(u.byRank.get('JOKER')).toBe(2);
  });

  it('R-5.4: card counting reads no other hand, even with OPEN_HANDS ON', () => {
    const s = counted();
    const want = unseenCards(viewFor(s, 0), 0);
    for (const k of [1, 2, 3]) {
      const t = reshuffleHidden(s, 0, 50 + k);
      expect(unseenCards(viewFor({ ...t, settings: { ...t.settings, openHands: true } }, 0), 0)).toEqual(want);
    }
  });

  it('bot-levels §2.2: the chance a later seat holds a killing card is hypergeometric over its hidden hand', () => {
    const s = counted();
    const view = viewFor(s, 0);
    const after9 = listLegalMoves(view, 0).find((m) => rankOf(s, 0, m.cardId) === '9')!;
    const after8 = listLegalMoves(view, 0).find((m) => rankOf(s, 0, m.cardId) === '8')!;
    const on46 = killChances(view, 0, boardAfter(view, 0, after9)!);
    const on45 = killChances(view, 0, boardAfter(view, 0, after8)!);
    // Only seat 1 can reach (seats 2, 3 have nothing on the track); it holds 4 of the 44 unseen cards, four of them 6s.
    expect(on46.get('m0-0')).toBeCloseTo(1 - choose(40, 4) / choose(44, 4));
    expect(on45.get('m0-0') ?? 0).toBe(0); // every 5 and 7 is face up
  });

  it('R-10.7.3: a 7 that would pass over the marble counts as a killing card', () => {
    // Only the 5s face up: 45 is now reached by a 7 from 40 (passing over), so the four unseen 7s count.
    const s = dealHidden(playAll(scenario({ n: 4, marbles: { 0: [37], 1: [40] }, hands: { 0: ['8', '9'] } }), ['5']), [1, 2, 3], 4);
    const view = viewFor(s, 0);
    const eight = listLegalMoves(view, 0).find((m) => rankOf(s, 0, m.cardId) === '8')!;
    expect(killChances(view, 0, boardAfter(view, 0, eight)!).get('m0-0')).toBeCloseTo(1 - choose(44, 4) / choose(48, 4));
  });

  it('bot-levels §2.2: a seat with no cards, or folded, holds no threat', () => {
    const s = counted();
    const view = viewFor({ ...s, hands: s.hands.map((h, i) => (i === 1 ? [] : h)), drawPile: [...s.drawPile, ...s.hands[1]!] }, 0);
    const nine = listLegalMoves(view, 0).find((m) => rankOf(s, 0, m.cardId) === '9')!;
    expect(killChances(view, 0, boardAfter(view, 0, nine)!).get('m0-0') ?? 0).toBe(0);
    const folded = viewFor({ ...s, round: { ...s.round, folded: [false, true, false, false] } }, 0);
    expect(killChances(folded, 0, boardAfter(folded, 0, nine)!).get('m0-0') ?? 0).toBe(0);
  });

  it('bot-levels §2.2: avoids a square the counted deck marks likely-killed (Medium does not)', () => {
    const s = counted();
    expect(rankOf(s, 0, (mediumDecide(viewFor(s, 0), 0, listLegalMoves(s, 0), rngFor()) as { move: Move }).move.cardId)).toBe('9');
    expect(rankOf(s, 0, moveOf(s, 0).cardId)).toBe('8');
  });

  it('R-5.4: the same action whatever the other hands, draw pile and folded cards, with OPEN_HANDS OFF and ON', () => {
    const cases = [counted(), ...botPositions().filter((p, i) => p.state.phase === 'play' && i % 4 === 0).map((p) => p.state)];
    for (const s0 of cases) {
      const seat = s0.turn.seat;
      const want = decide(s0, seat);
      for (const [k, open] of [[1, false], [2, true]] as const) {
        const t = reshuffleHidden(s0, seat, 900 + k);
        expect(decide({ ...t, settings: { ...t.settings, openHands: open } }, seat)).toEqual(want);
      }
    }
  }, 60_000);

  it('R-15.5: on every stored play position with a move, returns a move from legalMoves; same seed → same action', () => {
    let checked = 0;
    for (const p of botPositions().filter((q) => q.state.phase === 'play')) {
      const view = viewFor(p.state, p.seat);
      const moves = listLegalMoves(view, p.seat);
      if (moves.length === 0) continue;
      const a = hardDecide(view, p.seat, moves, rngFor());
      expect(a?.kind, p.id).toBe('move');
      expect(moves, p.id).toContain((a as { move: Move }).move);
      if (checked % 3 === 0) expect(hardDecide(viewFor(structuredClone(p.state), p.seat), p.seat, moves, rngFor()), p.id).toEqual(a);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  }, 60_000);
});

describe('Hard own-hand plan (bot-levels §2.2, plan Task 4.2)', () => {
  /** n = 3: own marbles at 1 and 48, seat 1's at 47 (no cards, so no threat), hand 4 and 5. */
  const pair = (): State => scenario({ n: 3, marbles: { 0: [1, 48], 1: [47] }, hands: { 0: ['4', '5'] } });

  it('bot-levels §2.2: plays the 4-back-then-home pair Medium misses (2 own turns)', () => {
    const s = pair();
    const med = (mediumDecide(viewFor(s, 0), 0, listLegalMoves(s, 0), rngFor()) as { move: Move }).move;
    expect(rankOf(s, 0, med.cardId)).toBe('5');
    const m = moveOf(s, 0);
    expect(m).toEqual({ type: 'back4', cardId: m.cardId, marbleId: 'm0-0' });
    // Next own turn: the 5 takes that same marble home.
    const after = { ...viewFor(s, 0), ...boardAfter(s, 0, m)!, hands: [s.hands[0]!.filter((c) => c.id !== m.cardId), { count: 0 }, { count: 0 }] };
    const home = listLegalMoves(after, 0).filter((f) => boardAfter(after, 0, f)!.marbles.find((x) => x.id === 'm0-0')!.loc.kind === 'home');
    expect(home.length).toBeGreaterThan(0);
  });

  it('bot-levels §2.2: at most 12 candidate moves, each with at most 12 follow-ups from the rest of its own hand', () => {
    expect(HARD_TOP).toBe(12);
    expect(HARD_FOLLOW).toBe(12);
    for (const p of botPositions().filter((q) => q.worst && q.state.phase === 'play')) {
      const view = viewFor(p.state, p.seat);
      const plan = hardPlan(view, p.seat, listLegalMoves(view, p.seat));
      expect(plan.length, p.id).toBeLessThanOrEqual(HARD_TOP);
      for (const c of plan) {
        expect(c.follow.length, p.id).toBeLessThanOrEqual(HARD_FOLLOW);
        for (const f of c.follow) expect(f.m.cardId, p.id).not.toBe(c.m.cardId);
      }
    }
  }, 60_000);

  it('bot-levels §2.2: a last card has no follow-up; its own score stands', () => {
    const s = scenario({ n: 3, marbles: { 0: [10] }, hands: { 0: ['5'] } });
    const view = viewFor(s, 0);
    const plan = hardPlan(view, 0, listLegalMoves(view, 0));
    expect(plan).toHaveLength(1);
    expect(plan[0]!.follow).toEqual([]);
  });
});

describe('Hard pass and team play (bot-levels §2.2, plan Task 4.3)', () => {
  /** 2v2, n = 4 (track 72; Starter Spots 0, 18, 36, 54). Seat 2 is seat 0's partner. */
  const passAt = (hand: string[], marbles: ScenarioSpec['marbles']) =>
    scenario({ n: 4, mode: '2v2', phase: 'pass', marbles, hands: { 0: hand, 1: ['2', '3'], 2: ['6', '8'], 3: ['9', '10'] } });
  const passOf = (s: State, seat: number, lvl: typeof hardDecide = hardDecide) => {
    const a = lvl(viewFor(s, seat), seat, [], rngFor());
    expect(a?.kind).toBe('pass');
    return s.hands[seat]!.find((c) => c.id === (a as { cardId: string }).cardId)!.rank;
  };

  it('R-6.2.1: passes the card the partner can use best on the board (Medium passes its lowest plain card)', () => {
    // Partner's marble 66 spaces along (index 30): a 5 takes it home. Own marbles all in base, so no card is a loss.
    const s = passAt(['2', '5', '9', 'Q'], { 2: [30] });
    expect(passOf(s, 0, mediumDecide)).toBe('2');
    expect(passOf(s, 0)).toBe('5');
  });

  it('R-6.2.1: keeps the card it needs itself (own loss), passing one the partner can use instead', () => {
    // Own marble 66 along (index 66): only the 5 takes it home. Partner all in base: the K starts one. Medium passes the 5.
    const s = passAt(['5', 'K', '9'], { 0: [66] });
    expect(passOf(s, 0, mediumDecide)).toBe('5');
    expect(passOf(s, 0)).toBe('K');
  });

  it('R-5.4: the pass is the same whatever the partner\'s and others\' hands, with OPEN_HANDS OFF and ON', () => {
    const s = passAt(['2', '5', '9', 'Q'], { 2: [30], 1: [20] });
    const want = passOf(s, 0);
    for (const [k, open] of [[1, false], [2, true]] as const) {
      const t = reshuffleHidden(s, 0, 300 + k);
      expect(passOf({ ...t, settings: { ...t.settings, openHands: open } }, 0)).toBe(want);
    }
  });

  it('bot-levels §2.2: kills the opponent threatening the partner\'s lead marble first (worth extra)', () => {
    // Partner's lead at 50. Seat 1's marble at 45 (5 behind it, a threat); seat 3's at 32 (further along, no threat to
    // the partner). Own 40 + 5 kills the threat; own 24 + 8 kills seat 3's marble. Medium takes the bigger kill.
    const s = scenario({ n: 4, mode: '2v2', marbles: { 0: [40, 24], 2: [50], 1: [45], 3: [32] }, hands: { 0: ['5', '8'] } });
    expect(rankOf(s, 0, (mediumDecide(viewFor(s, 0), 0, listLegalMoves(s, 0), rngFor()) as { move: Move }).move.cardId)).toBe('8');
    expect(rankOf(s, 0, moveOf(s, 0).cardId)).toBe('5');
  });

  it('bot-levels §2.2: avoids leaving its marble on the partner\'s Starter Spot while the partner has marbles in base', () => {
    // Own marble at 30; the 6 lands on 36, the partner's Starter Spot. The 5 stops at 35.
    const s = scenario({ n: 4, mode: '2v2', marbles: { 0: [30] }, hands: { 0: ['6', '5'] } });
    expect(rankOf(s, 0, (mediumDecide(viewFor(s, 0), 0, listLegalMoves(s, 0), rngFor()) as { move: Move }).move.cardId)).toBe('6');
    expect(rankOf(s, 0, moveOf(s, 0).cardId)).toBe('5');
  });

  it('R-6.2.1: on every stored pass position, passes one of its own cards', () => {
    const passes = botPositions().filter((p) => p.state.phase === 'pass');
    expect(passes.length).toBeGreaterThan(5);
    for (const p of passes) {
      const a = hardDecide(viewFor(p.state, p.seat), p.seat, [], rngFor());
      expect(a?.kind, p.id).toBe('pass');
      expect(p.state.hands[p.seat]!.map((c) => c.id), p.id).toContain((a as { cardId: string }).cardId);
    }
  }, 60_000);

  it('C-051: never kills a teammate when another move exists, and does when it is the only move', () => {
    const spec = (hand: string[]): ScenarioSpec => ({ n: 4, mode: '2v2', marbles: { 0: [10], 2: [15], 1: [30] }, hands: { 0: hand } });
    const free = scenario(spec(['5', '2']));
    expect(rankOf(free, 0, moveOf(free, 0).cardId)).toBe('2');
    const forced = scenario(spec(['5']));
    expect(boardAfter(forced, 0, moveOf(forced, 0))!.marbles.find((x) => x.id === 'm2-0')!.loc.kind).toBe('base');
  });
});

describe('Hard counts its own danger once (bot-levels §2.2, Q11, approved 2026-12-11)', () => {
  it('bot-levels §2.2: the shared score\'s danger term is dropped for its own marbles where the threat model applies', () => {
    // n = 3 FFA (track 54). Hard's last card, an 8: 37 → 45 lands 5 ahead of seat 1's marble at 40, but every 5 and 7 is
    // face up, so the threat model says no seat can kill it there. 2 → 10 lands 6 ahead of seat 2's marble at 4, and
    // four 6s are unseen. The old Hard also took the shared score's 0.4 × worth for 45 and avoided the safe square.
    const s = dealHidden(playAll(scenario({ n: 3, marbles: { 0: [37, 2], 1: [40], 2: [4] }, hands: { 0: ['8'] } }), ['5', '7']), [1, 2], 4);
    expect(moveOf(s, 0)).toMatchObject({ type: 'forward', marbleId: 'm0-0', steps: 8 });
  });

  // Stored positions where the old pick (danger counted twice) was worse, judged by the real hands of the seats that
  // play before Hard's next turn (bot-levels-strength.md). Each pins the new pick, which the old code did not make.
  const pinned: [string, Partial<Move>][] = [
    ['open-5FFA-8', { type: 'switch', marbleId: 'm0-2', targetId: 'm4-1' }],
    ['open-8FFA-6', { type: 'start', marbleId: 'm2-2' }],
    ['scen-63v3-4', { type: 'back4', marbleId: 'm4-1' }],
    ['scen-7FFA-38', { type: 'forward', marbleId: 'm3-1', steps: 6 }],
  ];
  it.each(pinned)('bot-levels §2.2: on stored position %s it takes the safer move', (id, want) => {
    const p = botPositions().find((q) => q.id === id)!;
    expect(moveOf(p.state, p.seat)).toMatchObject(want);
  });
});
