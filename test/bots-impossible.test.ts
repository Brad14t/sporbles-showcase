// Impossible bot (bot-levels spec §2.3, plan Tasks 5.1–5.2). Stored positions and small scenarios only, no games.
import { describe, expect, it } from 'vitest';
import { HARD_TOP, hardDecide } from '../src/bots/hard';
import { Budget, IMPOSSIBLE_TOP, Search, impossibleDecide, impossibleSearch, scoreAll, unsearchedLoss } from '../src/bots/impossible';
import { scoreBoard, worth } from '../src/bots/score';
import { applyMove, boardAfter, createSeededRng, discard, listLegalMoves, viewFor, type Move, type State } from '../src/engine/index';
import { botPositions } from './helpers/botPositions';
import { scenario } from './helpers/scenario';

const rngFor = (k = 1) => createSeededRng(4242 + k);
const decide = (s: State, seat: number, k = 1) => impossibleDecide(s, seat, listLegalMoves(s, seat), rngFor(k));
const moveOf = (s: State, seat: number, k = 1) => {
  const a = decide(s, seat, k);
  expect(a?.kind).toBe('move');
  return (a as { kind: 'move'; move: Move }).move;
};
const rankOf = (s: State, seat: number, cardId: string) => s.hands[seat]!.find((c) => c.id === cardId)!.rank;
const hardMove = (s: State, seat: number) => {
  const view = viewFor(s, seat);
  const a = hardDecide(view, seat, listLegalMoves(view, seat), rngFor());
  return (a as { kind: 'move'; move: Move }).move;
};

/** Every 4th stored play position (the search is the slowest level; the node guard covers the worst ones, Task 5.3). */
const sample = () => botPositions().filter((p, i) => p.state.phase === 'play' && i % 4 === 0);

/**
 * n = 3 FFA (track 54, seat 0's Home Entry 52). Seat 0 has three marbles home and the last at 43, hand 8 and 2: 8 then
 * 2, or 2 then 8, wins on its second turn. Seat 1's only card is a 3 and its marble is at 48: after the 8 (to 51) it
 * kills; after the 2 (to 45) it can't. Seat 2 has no cards. Hard can't see seat 1's 3; both orders win in its own-hand
 * plan, so it spends the 8 first (keep order, bot-levels §2.1).
 */
const twoTurnWin = (): State => scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', 43], 1: [48] }, hands: { 0: ['8', '2'], 1: ['3'] } });

describe('Impossible full-state search (bot-levels §2.3, plan Task 5.1)', () => {
  it('R-15.5: returns a move from legalMoves, or a burn of its own card, on stored positions', () => {
    const ps = sample();
    expect(ps.length).toBeGreaterThan(20);
    for (const p of ps) {
      const legal = listLegalMoves(p.state, p.seat);
      const a = impossibleDecide(p.state, p.seat, legal, rngFor());
      expect(a, p.id).not.toBeNull();
      if (legal.length > 0) {
        // R-6.4.2: never a burn while a move exists.
        expect(a!.kind, p.id).toBe('move');
        expect(legal, p.id).toContainEqual((a as { move: Move }).move);
      } else {
        expect(a!.kind, p.id).toBe('discard');
        expect(p.state.hands[p.seat]!.map((c) => c.id), p.id).toContain((a as { cardId: string }).cardId);
      }
    }
  }, 120_000);

  it('R-12.1: takes a winning move when one exists', () => {
    // Three marbles home, the last at 51: the 2 enters H1 and wins; the 9 would go round the track.
    const s = scenario({ n: 3, marbles: { 0: ['H2', 'H3', 'H4', 51], 1: [20] }, hands: { 0: ['9', '2', '5'], 1: ['3', '4'], 2: ['6'] } });
    const m = moveOf(s, 0);
    const r = applyMove(s, 0, m, createSeededRng(1));
    expect(r.ok && r.state.result).toEqual({ kind: 'seat', seat: 0 });
  });

  it('bot-levels §2.3: finds a 2-turn win Hard can\'t see (it needs seat 1\'s hidden hand)', () => {
    const s = twoTurnWin();
    expect(rankOf(s, 0, hardMove(s, 0).cardId)).toBe('8'); // Hard walks into seat 1's 3
    const m = moveOf(s, 0);
    expect(rankOf(s, 0, m.cardId)).toBe('2');
    const best = impossibleSearch(s, 0, listLegalMoves(s, 0)).options.find((o) => o.m.cardId === m.cardId)!;
    expect(best.value).toBe(Infinity);
  });

  it('bot-levels §2.3: iterative deepening reaches the end of the round when the round is short', () => {
    const r = impossibleSearch(twoTurnWin(), 0, listLegalMoves(twoTurnWin(), 0));
    expect(r.complete).toBe(true);
    expect(r.depth).toBe(3); // seat 0, seat 1, seat 0: the round's three cards
  });

  it('bot-levels §2.3: the search stops at the round end (the next deal, and any reshuffle, never matters)', () => {
    // Every hand runs out inside the search, so the next round would be dealt from the draw pile: its order can't change the choice.
    const s = twoTurnWin();
    const want = decide(s, 0);
    for (const k of [1, 2, 3]) {
      const rng = createSeededRng(70 + k);
      const pile = [...s.drawPile].sort(() => rng.next() - 0.5);
      expect(decide({ ...s, drawPile: pile }, 0)).toEqual(want);
    }
  });

  it('bot-levels §2.3: in Free-for-All each opponent picks what is best for itself (max-n, not "everyone against me")', () => {
    // n = 3 FFA. Seat 2 leads (three marbles home), so it is seat 1's strongest opponent. Seat 0's 10 takes its marble
    // from 5 to 15, where seat 1's marble at 10 could kill it with seat 1's only card, a 5; but that 5 also takes seat
    // 1's marble at 12 into home (Home Entry 16), which is worth more to seat 1. The 10's value is the home-run line.
    const s = scenario({ n: 3, marbles: { 0: [5], 1: [10, 12], 2: ['H2', 'H3', 'H4', 30] }, hands: { 0: ['10', '2'], 1: ['5'] } });
    const ten = listLegalMoves(s, 0).find((m) => rankOf(s, 0, m.cardId) === '10')!;
    const play = (st: State, seat: number, pickMove: (m: Move) => boolean): State => {
      if (st.turn.seat !== seat || st.round.number !== s.round.number) return st; // folded (R-6.3.7), or the round is over
      const m = listLegalMoves(st, seat).find(pickMove);
      const r = m ? applyMove(st, seat, m, createSeededRng(1)) : discard(st, seat, st.hands[seat]![0]!.id, createSeededRng(1));
      if (!r.ok) throw new Error(r.reason);
      return r.state;
    };
    const afterTen = play(s, 0, (m) => m.cardId === ten.cardId);
    const homeRun = play(play(afterTen, 1, (m) => m.type === 'forward' && m.marbleId === 'm1-1' && m.goHome === true), 0, () => true);
    // After the kill seat 0 has nothing on the track, so its 2 folds (R-6.3.7) and the round ends.
    const kill = play(play(afterTen, 1, (m) => m.type === 'forward' && m.marbleId === 'm1-0'), 0, () => true);
    // Seat 1's own best reply is the home run, and that is the line the search values the 10 by.
    expect(scoreBoard(homeRun, 1)).toBeGreaterThan(scoreBoard(kill, 1));
    const r = impossibleSearch(s, 0, listLegalMoves(s, 0));
    expect(r.complete).toBe(true);
    // The home-run line ends the round with seat 0's 2: it takes the shared score, danger term included (below).
    expect(r.options.find((o) => o.m.cardId === ten.cardId)!.value).toBe(scoreBoard(homeRun, 0));
    expect(scoreBoard(kill, 0)).toBeLessThan(scoreBoard(homeRun, 0)); // "everyone against me" would have used this
  });

  it('bot-levels §2.3: in team modes the opponents play against its team (alpha-beta): it keeps clear of their real cards', () => {
    // 2v2, n = 4 (track 72). Seat 0 at 20: the 9 lands on 29 and the 5 on 25, both 1–13 ahead of seat 1's marble at 24,
    // so the shared score marks both in danger and Medium and Hard take the bigger step. Seat 1 really holds a 5: 29 dies.
    const s = scenario({ n: 4, mode: '2v2', marbles: { 0: [20], 1: [24], 2: [50], 3: [60] }, hands: { 0: ['9', '5'], 1: ['5'], 2: ['2'], 3: ['2'] } });
    expect(rankOf(s, 0, hardMove(s, 0).cardId)).toBe('9');
    expect(rankOf(s, 0, moveOf(s, 0).cardId)).toBe('5');
  });

  it('bot-levels §2.4 (Q5): two Impossible bots don\'t team up: each kills the other when that is its best move', () => {
    // n = 3 FFA, mirror images: seat 0 can kill seat 1's marble with its 5, and seat 1 can kill seat 0's with its 5.
    const s0 = scenario({ n: 3, marbles: { 0: [10], 1: [15] }, hands: { 0: ['5', '2'], 1: ['2'], 2: ['2'] } });
    expect(moveOf(s0, 0)).toMatchObject({ marbleId: 'm0-0', steps: 5 });
    const s1 = scenario({ n: 3, turn: 1, marbles: { 1: [28], 0: [33] }, hands: { 1: ['5', '2'], 0: ['2'], 2: ['2'] } });
    expect(moveOf(s1, 1)).toMatchObject({ marbleId: 'm1-0', steps: 5 });
  });

  it('C-051: never kills a teammate while another move exists', () => {
    // 2v2: seat 0 at 10, partner (seat 2) at 15; the 5 would kill the partner, the 2 is a plain step.
    const s = scenario({ n: 4, mode: '2v2', marbles: { 0: [10], 2: [15] }, hands: { 0: ['5', '2'], 1: ['2'], 2: ['2'], 3: ['2'] } });
    expect(rankOf(s, 0, moveOf(s, 0).cardId)).toBe('2');
  });

  it('bot-levels §2.4: the full-state score is the shared score for every seat (Free-for-All and team modes)', () => {
    for (const p of botPositions().filter((_, i) => i % 10 === 0)) {
      const all = scoreAll(p.state);
      p.state.team.forEach((_, k) => expect(all[k], `${p.id} seat ${k}`).toBe(scoreBoard(p.state, k)));
    }
  });

  it('determinism: the same seed and position give the same action; it draws only from the rng it is given', () => {
    for (const p of sample().slice(0, 12)) {
      const legal = listLegalMoves(p.state, p.seat);
      let draws = 0;
      const counted = createSeededRng(9);
      const spy = { next: () => (draws++, counted.next()) };
      const a = impossibleDecide(p.state, p.seat, legal, spy);
      expect(impossibleDecide(p.state, p.seat, legal, createSeededRng(9)), p.id).toEqual(a);
      expect(draws, p.id).toBeLessThanOrEqual(1); // at most one draw, for a last tie
    }
  }, 60_000);
});

/**
 * 2v2, n = 4 (track 72), round-1 pass. Partner = seat 2 (Home Entry 34): three marbles home, the last at 30, so a 5 takes
 * it into H1; the 8 and Q go past, the 3 stops short. Seat 0's marbles are all in base and it holds no starter, so
 * keeping any card is worth the same to it. `partner` is seat 2's hand.
 */
const passScene = (partner: string[]): State =>
  scenario({
    n: 4,
    mode: '2v2',
    phase: 'pass',
    marbles: { 1: [50], 2: ['H2', 'H3', 'H4', 30], 3: [60] },
    hands: { 0: ['8', '5', 'Q', '3'], 1: ['2', '6', '9', '10'], 2: partner, 3: ['2', '6', '9', '10'] },
  });
const passOf = (s: State, seat = 0) => {
  const a = impossibleDecide(s, seat, [], rngFor());
  expect(a?.kind).toBe('pass');
  return rankOf(s, seat, (a as { cardId: string }).cardId);
};

describe('Impossible pass (bot-levels §2.3, plan Task 5.2)', () => {
  it('R-6.2.1: passes the card that most helps the partner\'s known hand', () => {
    expect(passOf(passScene(['2', '9', '10', '6']))).toBe('5');
  });

  it('R-6.2.1: reads the partner\'s real hand: a partner that already holds a 5 gets something else', () => {
    expect(passOf(passScene(['2', '9', '5', '6']))).not.toBe('5');
  });

  it('R-5.4 (Q4): the same pass whatever the other seats\' pending picks', () => {
    const s = passScene(['2', '9', '10', '6']);
    const want = impossibleDecide(s, 0, [], rngFor());
    for (const pick of [0, 1, 2, 3]) {
      const passes = s.round.passes.map((_, i) => (i === 0 ? null : s.hands[i]![pick]!.id));
      const t = { ...s, round: { ...s.round, passes, passTimedOut: passes.map((p, i) => i === 1 && p !== null) } };
      expect(impossibleDecide(t, 0, [], rngFor()), `pick ${pick}`).toEqual(want);
    }
  });

  it('R-6.2.1: nothing to pick once its own pick is in, and every pass is a card from its own hand', () => {
    const s = passScene(['2', '9', '10', '6']);
    expect(impossibleDecide({ ...s, round: { ...s.round, passes: [s.hands[0]![0]!.id, null, null, null] } }, 0, [], rngFor())).toBeNull();
    for (const p of botPositions().filter((q) => q.state.phase === 'pass')) {
      const a = impossibleDecide(p.state, p.seat, [], rngFor());
      expect(a?.kind, p.id).toBe('pass');
      expect(p.state.hands[p.seat]!.map((c) => c.id), p.id).toContain((a as { cardId: string }).cardId);
    }
  }, 60_000);
});

describe('Impossible pass when the team can already win (R5 finding 1)', () => {
  /** 2v2: seat 0 all home; partner (seat 2) three home and the last at 30, holding a 5 that finishes the team. */
  const won = (hand: string[]): State =>
    scenario({
      n: 4,
      mode: '2v2',
      phase: 'pass',
      marbles: { 0: ['H1', 'H2', 'H3', 'H4'], 1: [50], 2: ['H2', 'H3', 'H4', 30], 3: [60] },
      hands: { 0: hand, 1: ['2', '6', '9', '10'], 2: ['5', '8', 'Q', '6'], 3: ['2', '6', '9', '10'] },
    });

  it('R-6.2.1: with every value +∞ the tie goes by the keep order (the 9 before the Joker), whatever the hand order', () => {
    expect(passOf(won(['JOKER', '2', '3', '9']))).toBe('9');
    expect(passOf(won(['9', '3', '2', 'JOKER']))).toBe('9');
  });
});

describe('Impossible Free-for-All reaches its own next turn (bot-levels §2.3, Q11, approved 2026-12-11)', () => {
  it.each(['open-5FFA-2', 'open-8FFA-9'])(
    'bot-levels §2.3: on stored position %s each opponent plays its single best reply, so the search gets back to its own turn',
    (id) => {
      const p = botPositions().find((q) => q.id === id)!;
      const r = impossibleSearch(p.state, p.seat, listLegalMoves(p.state, p.seat));
      // Its move, one reply per other seat, then its own next move: seats + 1 plies (or the round ends first).
      expect(r.complete || r.depth >= p.state.settings.playerCount + 1, `depth ${r.depth}`).toBe(true);
    },
    60_000,
  );

  // Stored positions where the old pick (every opponent reply searched, so it stopped short of its own turn) was worse,
  // judged by letting the real Hard opponents reply and then its own best next move (bot-levels-strength.md).
  const pinned: [string, Partial<Move>][] = [
    // open-8FFA-4 and open-7FFA-6 were pinned here too; the exact kill check (below) changes their picks.
    ['open-5FFA-2', { type: 'back4', marbleId: 'm2-0' }],
  ];
  it.each(pinned)('bot-levels §2.3: on stored position %s it plays the better move', (id, want) => {
    const p = botPositions().find((q) => q.id === id)!;
    expect(moveOf(p.state, p.seat)).toMatchObject(want);
  }, 60_000);

  it('R-12.1: a win now beats a line that wins later (both +∞): near-7FFA-2 takes the 5 home at once', () => {
    const p = botPositions().find((q) => q.id === 'near-7FFA-2')!;
    const m = moveOf(p.state, p.seat);
    const r = applyMove(p.state, p.seat, m, createSeededRng(1));
    expect(r.ok && r.state.result).toEqual({ kind: 'seat', seat: p.seat });
  }, 60_000);
});

describe('Impossible exact kill check at Free-for-All leaves (bot-levels §2.3, Q11, approved 2026-12-11)', () => {
  // n = 3 FFA (track 54). Seat 0 (Impossible) has just moved its marble to 45, 5 ahead of seat 1's marble at 40.
  // Seats 1 and 2 play before its next turn and were not searched on this line: their real hands decide.
  const leaf = (hand1: string[], folded1 = false): State => {
    const s = scenario({ n: 3, marbles: { 0: [45], 1: [40] }, hands: { 0: ['2'], 1: hand1, 2: ['3'] } });
    return { ...s, round: { ...s.round, folded: [false, folded1, false] } };
  };
  const m45 = (s: State) => s.marbles.find((m) => m.id === 'm0-0')!;

  it('bot-levels §2.3: an unsearched opponent whose real hand can kill the marble costs its full worth', () => {
    const s = leaf(['5', 'Q']);
    expect(unsearchedLoss(s, s, 0, 0)).toBe(worth(s, m45(s)));
  });

  it('bot-levels §2.3: no loss when no unsearched hand can kill it, though the shared score marks it in danger', () => {
    const s = leaf(['2', 'Q']);
    expect(scoreBoard(s, 0)).toBeLessThan(scoreBoard(s, 0, { noDangerFor: 0 })); // the 0.4 term it replaces
    expect(unsearchedLoss(s, s, 0, 0)).toBe(0);
  });

  it('bot-levels §2.3 / R-6.3.7: a folded seat, or one already searched on the line, kills nothing', () => {
    const folded = leaf(['5'], true);
    expect(unsearchedLoss(folded, folded, 0, 0)).toBe(0);
    const s = leaf(['5']);
    expect(unsearchedLoss(s, s, 1, 0)).toBe(0); // seat 1 was the last mover searched: only seat 2 is still due
  });

  it('bot-levels §2.3 (Blake, 2026-12-11): a leaf that ends the round takes the shared score with its danger term, not the kill check', () => {
    // The next round is dealt fresh, so the exact kill check (which ignores later rounds) doesn't apply there. Same n = 3
    // FFA as the max-n test: seat 0's 10, seat 1's home run, seat 0's 2 (the round's last card) to 17, 7 ahead of
    // seat 1's marble at 10, so the shared score prices danger that the kill check (no cards left) would not.
    const s = scenario({ n: 3, marbles: { 0: [5], 1: [10, 12], 2: ['H2', 'H3', 'H4', 30] }, hands: { 0: ['10', '2'], 1: ['5'] } });
    const ten = listLegalMoves(s, 0).find((m) => rankOf(s, 0, m.cardId) === '10')!;
    const step = (st: State, seat: number, ok: (m: Move) => boolean) => {
      const r = applyMove(st, seat, listLegalMoves(st, seat).find(ok)!, createSeededRng(1));
      if (!r.ok) throw new Error(r.reason);
      return r.state;
    };
    const after1 = step(step(s, 0, (m) => m.cardId === ten.cardId), 1, (m) => m.type === 'forward' && m.marbleId === 'm1-1' && m.goHome === true);
    const end = boardAfter(after1, 0, listLegalMoves(after1, 0)[0]!)!;
    expect(scoreBoard(end, 0)).toBeLessThan(scoreBoard(end, 0, { noDangerFor: 0 })); // the danger term is there to keep
    const r = impossibleSearch(s, 0, listLegalMoves(s, 0));
    expect(r.options.find((o) => o.m.cardId === ten.cardId)!.value).toBe(scoreBoard(end, 0));
  });

  // Stored positions where the pick before the kill check was worse, judged by letting the real Hard opponents reply
  // and then its own best next move (bot-levels-strength.md).
  const pinned: [string, Record<string, unknown>][] = [
    ['scen-6FFA-53', { type: 'forward', marbleId: 'm5-1', steps: 9 }],
    ['scen-6FFA-5', { type: 'switch', marbleId: 'm5-2', targetId: 'm3-1' }],
    ['scen-6FFA-21', { type: 'forward', marbleId: 'm3-1', steps: 13 }],
  ];
  it.each(pinned)('bot-levels §2.3: on stored position %s it plays the better move', (id, want) => {
    const p = botPositions().find((q) => q.id === id)!;
    expect(moveOf(p.state, p.seat)).toMatchObject(want);
  }, 60_000);
});

describe("Impossible always searches Hard's top pick (bot-levels §2.3, Q11, approved 2026-12-11)", () => {
  it("bot-levels §2.3: Hard's pick (same card rank, same board) is among the searched root moves on every stored play position", () => {
    // Hard's candidates are Medium's top HARD_TOP moves (§2.2); Impossible searches Medium's top IMPOSSIBLE_TOP with one
    // card per rank, which holds every distinct board of Hard's, so Hard's pick is always searched. Guarded here.
    expect(IMPOSSIBLE_TOP).toBeGreaterThanOrEqual(HARD_TOP);
    let checked = 0;
    for (const p of botPositions().filter((q) => q.state.phase === 'play')) {
      const s = p.state;
      const legal = listLegalMoves(s, p.seat);
      if (legal.length === 0) continue;
      const hard = (hardDecide(viewFor(s, p.seat), p.seat, legal, rngFor()) as { move: Move }).move;
      const rank = (m: Move) => s.hands[p.seat]!.find((c) => c.id === m.cardId)!.rank;
      const key = (m: Move) => `${rank(m)} ${JSON.stringify(boardAfter(s, p.seat, m)!.marbles)}`;
      const searched = new Set(impossibleSearch(s, p.seat, legal).options.map((o) => key(o.m)));
      expect(searched.has(key(hard)), p.id).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  }, 240_000);
});

describe('Impossible reply when the seat to move holds no card (later.md, device-test T1)', () => {
  it('bot-levels §2.3 / R-6.3.7: gives null (no line), not a spent budget, and takes no nodes', () => {
    // Seat 2 holds no cards (twoTurnWin). The engine never gives it the turn; if a line ever did, the honest answer
    // is "no reply", not "budget spent" (which dropped the whole iteration).
    const base = twoTurnWin();
    const s: State = { ...base, turn: { ...base.turn, seat: 2 } };
    const budget = new Budget(100);
    const search = new Search(0, s.round.number, budget);
    expect(() => search.reply(s)).not.toThrow();
    expect(search.reply(s)).toBeNull();
    expect(budget.used).toBe(0);
  });
});
