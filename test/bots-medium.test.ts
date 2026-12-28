// Medium bot (bot-levels spec §2.1, plan Tasks 3.3–3.4). Stored positions and small scenarios only, no games.
import { describe, expect, it } from 'vitest';
import { capSplits, mediumDecide, passTargetOf, SPLIT_CAP } from '../src/bots/medium';
import { passTarget } from '../src/engine/pass';
import { boardAfter, checkWin, createSeededRng, listLegalMoves, viewFor, type Move, type State } from '../src/engine/index';
import { botPositions } from './helpers/botPositions';
import { scenario, type ScenarioSpec } from './helpers/scenario';

const rngFor = (k = 1) => createSeededRng(4242 + k);
/** Medium's decision for `seat`, from its own view only (the same path offline and online). */
const decide = (s: State, seat: number, k = 1) => {
  const view = viewFor(s, seat);
  return mediumDecide(view, seat, listLegalMoves(view, seat), rngFor(k));
};
const moveOf = (s: State, seat: number) => {
  const a = decide(s, seat);
  expect(a?.kind).toBe('move');
  return (a as { kind: 'move'; move: Move }).move;
};
const rankOf = (s: State, seat: number, cardId: string) => s.hands[seat]!.find((c) => c.id === cardId)!.rank;
const marbleAt = (s: State, seat: number, move: Move) => boardAfter(s, seat, move)!.marbles;

/** Every card outside `seat`'s hand and the face-up pile, dealt again at random into the same places and counts. */
function reshuffleHidden(s: State, seat: number, seed: number): State {
  const rng = createSeededRng(seed);
  const hidden = [...s.drawPile, ...s.foldedPile, ...s.hands.flatMap((h, i) => (i === seat ? [] : h))];
  for (let i = hidden.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [hidden[i], hidden[j]] = [hidden[j]!, hidden[i]!];
  }
  const take = (n: number) => hidden.splice(0, n);
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === seat ? h : take(h.length))),
    drawPile: take(s.drawPile.length),
    foldedPile: take(s.foldedPile.length),
  };
}

const playPositions = () => botPositions().filter((p) => p.state.phase === 'play');

describe('Medium move (bot-levels §2.1, plan Task 3.3)', () => {
  it('R-15.5: on every stored play position with a move, returns a move taken from legalMoves', () => {
    let checked = 0;
    for (const p of playPositions()) {
      const moves = listLegalMoves(viewFor(p.state, p.seat), p.seat);
      if (moves.length === 0) continue;
      const a = mediumDecide(viewFor(p.state, p.seat), p.seat, moves, rngFor());
      expect(a?.kind, p.id).toBe('move');
      expect(moves, p.id).toContain((a as { move: Move }).move);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('R-12.2: takes a winning move when one exists', () => {
    // Three marbles home, one a few spaces before Home Entry (seat 0's is track 52 at n = 3); three cards.
    let seen = 0;
    for (const at of [46, 47, 48, 49, 50, 51]) {
      const s = scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', at], 1: [20] }, hands: { 0: ['2', '3', '5'] } });
      const wins = listLegalMoves(s, 0).filter((m) => checkWin(boardAfter(s, 0, m)!)?.kind === 'seat');
      if (wins.length === 0) continue;
      seen++;
      expect(wins, `marble at ${at}`).toContainEqual(moveOf(s, 0));
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('R-12.1: takes a team win (moving the teammate home) when one exists', () => {
    const s = scenario({ n: 4, mode: '2v2', settings: { teammateControl: true }, marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 2: ['H2', 'H3', 'H4', 36 - 6] }, hands: { 0: ['3', '5', '8'] } });
    const wins = listLegalMoves(s, 0).filter((m) => checkWin(boardAfter(s, 0, m)!)?.kind === 'team');
    expect(wins.length).toBeGreaterThan(0);
    expect(wins).toContainEqual(moveOf(s, 0));
  });

  it('R-7.6: kills the leader over a plain advance', () => {
    // Seat 1 leads (a marble far along); seat 0 can land on it with the 5, or advance its other marble with the 8.
    const t = scenario({ n: 5, marbles: { 0: [40, 3], 1: [45], 2: [36 + 2] }, hands: { 0: ['5', '8'] } });
    const m = moveOf(t, 0);
    expect(rankOf(t, 0, m.cardId)).toBe('5');
    expect(marbleAt(t, 0, m).find((x) => x.id === 'm1-0')!.loc.kind).toBe('base');
  });

  it('C-051: never kills a teammate when another move exists, and does when it is the only move', () => {
    // 2v2: seat 2 is seat 0's teammate. The 5 lands on the teammate; the 2 doesn't.
    const spec = (hand: string[]): ScenarioSpec => ({ n: 4, mode: '2v2', marbles: { 0: [10], 2: [15], 1: [30] }, hands: { 0: hand } });
    const free = scenario(spec(['5', '2']));
    const m = moveOf(free, 0);
    expect(rankOf(free, 0, m.cardId)).toBe('2');
    const forced = scenario(spec(['5']));
    const f = moveOf(forced, 0);
    expect(marbleAt(forced, 0, f).find((x) => x.id === 'm2-0')!.loc.kind).toBe('base');
  });

  it('C-051: a teammate kill that ties on score still loses to any other move (R3 review)', () => {
    // 2v2, seat 0 at 32, teammate (seat 2) at 37, opponent seat 1 at 44. The 5 kills the teammate and the 4 goes back 4;
    // both score the same, and the spend order alone would pick the 5.
    const t = scenario({ n: 4, mode: '2v2', marbles: { 0: [32], 2: [37], 1: [44] }, hands: { 0: ['5', '4'] } });
    const m = moveOf(t, 0);
    expect(marbleAt(t, 0, m).find((x) => x.id === 'm2-0')!.loc.kind).toBe('track');
    expect(rankOf(t, 0, m.cardId)).toBe('4');
  });

  it('bot-levels §2.1: on equal scores keeps the more valuable card (A over K, Joker over A)', () => {
    const ak = scenario({ n: 3, marbles: {}, hands: { 0: ['A', 'K'] } });
    expect(rankOf(ak, 0, moveOf(ak, 0).cardId)).toBe('K');
    const ja = scenario({ n: 3, marbles: {}, hands: { 0: ['JOKER', 'A'] } });
    expect(rankOf(ja, 0, moveOf(ja, 0).cardId)).toBe('A');
  });

  it('bot-levels §2.1 / §4: scores at most the first 200 splits of each 7, in list order', () => {
    expect(SPLIT_CAP).toBe(200);
    const worst = botPositions().filter((p) => p.worst);
    for (const p of worst) {
      const moves = listLegalMoves(viewFor(p.state, p.seat), p.seat);
      const capped = capSplits(moves);
      const perCard = new Map<string, number>();
      for (const m of capped) if (m.type === 'split7') perCard.set(m.cardId, (perCard.get(m.cardId) ?? 0) + 1);
      for (const n of perCard.values()) expect(n, p.id).toBeLessThanOrEqual(SPLIT_CAP);
      expect(capped.filter((m) => m.type !== 'split7')).toEqual(moves.filter((m) => m.type !== 'split7'));
      for (const [card, n] of perCard) expect(capped.filter((m) => m.cardId === card && m.type === 'split7'), p.id).toEqual(moves.filter((m) => m.cardId === card && m.type === 'split7').slice(0, n));
      const a = mediumDecide(viewFor(p.state, p.seat), p.seat, moves, rngFor());
      expect(capped, p.id).toContain((a as { move: Move }).move);
    }
    expect(worst.some((p) => listLegalMoves(p.state, p.seat).filter((m) => m.type === 'split7').length > SPLIT_CAP)).toBe(true);
  });

  it('R-5.4: the same action whatever the other hands, draw pile and folded cards, with OPEN_HANDS OFF and ON', () => {
    for (const p of botPositions()) {
      const want = decide(p.state, p.seat);
      for (const [k, open] of [[1, false], [2, true]] as const) {
        const s = reshuffleHidden(p.state, p.seat, 777 + k);
        const t: State = { ...s, settings: { ...s.settings, openHands: open } };
        expect(decide(t, p.seat), `${p.id} open=${open}`).toEqual(want);
      }
    }
  });

  it('bot-levels §4: the same seed and position always give the same action', () => {
    for (const p of botPositions()) expect(decide(p.state, p.seat, 9), p.id).toEqual(decide(structuredClone(p.state), p.seat, 9));
  });
});

describe('Medium discard, pass and Joker (bot-levels §2.1, plan Task 3.4)', () => {
  const action = (s: State, seat: number) => decide(s, seat);
  const cardRank = (s: State, seat: number, a: ReturnType<typeof decide>) => {
    expect(a && a.kind !== 'move').toBe(true);
    return s.hands[seat]!.find((c) => c.id === (a as { cardId: string }).cardId)!.rank;
  };

  it('R-6.4.2: on every stored play position, never discards while a move exists, and burns an own card when none does', () => {
    let burns = 0;
    for (const p of playPositions()) {
      const a = action(p.state, p.seat);
      if (listLegalMoves(p.state, p.seat).length > 0) expect(a?.kind, p.id).toBe('move');
      else {
        expect(a?.kind, p.id).toBe('discard');
        expect(p.state.hands[p.seat]!.map((c) => c.id), p.id).toContain((a as { cardId: string }).cardId);
        burns++;
      }
    }
    expect(burns).toBeGreaterThan(0);
  });

  it('R-6.4.1: burns the least useful card: the lowest face that is not A, K, 4, 7, J or Joker', () => {
    // Every own marble on the track is stuck behind a Blocker (seat 1's Starter Spot, R-8.1), so nothing moves.
    const stuck = (hand: string[]) => scenario({ n: 3, marbles: { 0: [17], 1: [18] }, hands: { 0: hand } });
    expect(listLegalMoves(stuck(['9', '2', 'Q']), 0)).toEqual([]);
    expect(cardRank(stuck(['9', '2', 'Q']), 0, action(stuck(['9', '2', 'Q']), 0))).toBe('2');
    expect(cardRank(stuck(['Q', '10', '8']), 0, action(stuck(['Q', '10', '8']), 0))).toBe('8');
  });

  const pass = (hand: string[], marbles: ScenarioSpec['marbles'], mode: ScenarioSpec['mode'] = '2v2', n = 4) =>
    scenario({ n, mode, phase: 'pass', marbles, hands: { 0: hand, 1: ['2'], 2: ['3'], 3: ['5'], 4: ['6'], 5: ['8'] } });

  it('R-6.2.1: with the partner\'s marbles in base and 2+ starters, passes a starter (the least valuable, K before A before Joker)', () => {
    // 2v2: seat 2 is seat 0's partner; its marbles are all in base.
    const s = pass(['K', 'A', '9', '3'], { 0: [5] });
    expect(cardRank(s, 0, action(s, 0))).toBe('K');
    const t = pass(['JOKER', 'A', '9', '3'], { 0: [5] });
    expect(cardRank(t, 0, action(t, 0))).toBe('A');
  });

  it('R-6.2.1: otherwise passes its lowest plain card', () => {
    // Partner has every marble out of base: no starter needed.
    const s = pass(['K', 'A', '9', '3'], { 0: [5], 2: [36, 40, 44, 48] });
    expect(cardRank(s, 0, action(s, 0))).toBe('3');
    // Only one starter: keep it, pass the lowest plain card.
    const t = pass(['K', '10', '9', '6'], {});
    expect(cardRank(t, 0, action(t, 0))).toBe('6');
  });

  it('R-6.2.1: never passes its only starter while its own marbles are in base', () => {
    const s = pass(['A', '7', '4', 'J'], { 2: [36, 40, 44, 48] });
    expect(cardRank(s, 0, action(s, 0))).not.toBe('A');
    // With no marble in base the only starter may go (R-6.2.3: any card may be passed).
    const t = pass(['K', '7', '4', 'J'], { 0: [3, 6, 9, 12], 2: [36, 40, 44, 48] });
    expect(['K', '7', '4', 'J']).toContain(cardRank(t, 0, action(t, 0)));
  });

  it('R-6.2.2: in 3v3 the partner is the pass target of the round (next teammate clockwise in odd rounds)', () => {
    // Seat 0's teammates are 2 and 4. Round 1 passes to 2: 2 has marbles in base, 4 has none.
    const round = (r: number) => {
      const s = pass(['K', 'A', '9', '3'], { 0: [5], 4: [72, 76, 80, 84] }, '3v3', 6);
      return { ...s, round: { ...s.round, number: r } };
    };
    expect(cardRank(round(1), 0, action(round(1), 0))).toBe('K'); // to seat 2 (marbles in base)
    expect(cardRank(round(2), 0, action(round(2), 0))).toBe('3'); // to seat 4 (none in base)
  });

  it("R-6.2.2: Medium's pass target, read from its view, is the engine's for every team position and round", () => {
    for (const p of botPositions().filter((q) => q.state.settings.mode !== 'FFA')) {
      for (const r of [1, 2, 3]) {
        const s = { ...p.state, round: { ...p.state.round, number: r } };
        expect(passTargetOf(viewFor(s, p.seat), p.seat), p.id).toBe(passTarget(s, p.seat));
      }
    }
  });

  it('R-10.1: Joker starts a marble when it can, and does nothing only when no start scores higher', () => {
    const start = scenario({ n: 3, marbles: {}, hands: { 0: ['JOKER'] } });
    expect(moveOf(start, 0).type).toBe('start');
    // 2v2: the partner's marble sits on seat 0's Starter Spot and the partner has none in base: every start kills the partner.
    const nothing = scenario({ n: 4, mode: '2v2', marbles: { 2: [0, 40, 50, 60] }, hands: { 0: ['JOKER'] } });
    expect(listLegalMoves(nothing, 0).map((m) => m.type)).toContain('start');
    expect(moveOf(nothing, 0).type).toBe('jokerNothing');
  });

  it('R-15.4: Medium never votes: every decision is a move, burn or pass, and a due decision is never skipped', () => {
    for (const p of botPositions()) {
      const a = action(p.state, p.seat);
      expect(['move', 'discard', 'pass'], p.id).toContain(a?.kind);
      expect(a!.kind === 'pass', p.id).toBe(p.state.phase === 'pass');
    }
  });
});

describe('Medium FFA kills (bot-levels §2.1 "kill an opponent (the leader first)"; Blake, 2026-12-10)', () => {
  it('R-7.6: in Free-for-All, kills a non-leader opponent over a plain advance', () => {
    // Seat 1 leads (48); seat 2 (44) trails. The 6 kills seat 2's marble; the 8 only advances (no marble in danger).
    const s = scenario({ n: 3, marbles: { 0: [38, 20], 1: [48], 2: [44] }, hands: { 0: ['6', '8'] } });
    const m = moveOf(s, 0);
    expect(rankOf(s, 0, m.cardId)).toBe('6');
    expect(marbleAt(s, 0, m).filter((x) => x.owner === 2).every((x) => x.loc.kind === 'base')).toBe(true);
  });

  it('R-7.6: in Free-for-All, kills the leader first when both kills are open', () => {
    // The 5 kills the leader (seat 1 at 45); the 3 kills a trailing opponent (seat 2 at 43). Same card worth.
    const s = scenario({ n: 4, marbles: { 0: [40], 1: [45], 2: [43] }, hands: { 0: ['5', '3'] } });
    expect(rankOf(s, 0, moveOf(s, 0).cardId)).toBe('5');
  });
});
