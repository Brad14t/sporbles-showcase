import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/apply';
import { listLegalMoves } from '../src/engine/legal';
import { createSeededRng } from '../src/engine/rng';
import type { Move } from '../src/engine/types';
import { boardEvents } from './helpers/events';
import { scenario } from './helpers/scenario';

const rng = createSeededRng(1);

describe('cards', () => {
  it('R-10.1: Joker offers start and do-nothing (FFA: own marbles only)', () => {
    const s = scenario({ n: 3, hands: { 0: ['JOKER'] } });
    const id = s.hands[0]![0]!.id;
    expect(listLegalMoves(s, 0)).toEqual([
      { type: 'start', cardId: id, marbleId: 'm0-0' },
      { type: 'jokerNothing', cardId: id },
    ]);
  });

  it('R-10.1: do-nothing moves the Joker to played and nothing else', () => {
    const s = scenario({ n: 3, marbles: { 0: [5] }, hands: { 0: ['JOKER', '2'] } });
    const joker = s.hands[0]![0]!;
    const r = applyMove(s, 0, { type: 'jokerNothing', cardId: joker.id }, rng);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.marbles).toEqual(s.marbles);
    expect(r.state.hands[0]!.map((c) => c.rank)).toEqual(['2']);
    expect(r.state.played).toEqual([joker]);
    expect(boardEvents(r.events)).toEqual([]);
  });

  it('R-10.2: Ace offers start', () => {
    const s = scenario({ n: 3, hands: { 0: ['A'] } });
    expect(listLegalMoves(s, 0).map((m) => m.type)).toContain('start');
  });

  it('R-10.3: King offers start', () => {
    const s = scenario({ n: 3, hands: { 0: ['K'] } });
    expect(listLegalMoves(s, 0).map((m) => m.type)).toContain('start');
  });

  it('R-10.9: number cards and the Queen never start a marble', () => {
    const s = scenario({ n: 3, hands: { 0: ['2', '7', '10', 'Q', 'J', '4'] } });
    expect(listLegalMoves(s, 0).filter((m) => m.type === 'start')).toEqual([]);
  });

  it('R-6.4.4: applyMove rejects a move not in listLegalMoves', () => {
    const s = scenario({ n: 3, marbles: { 0: [0] }, hands: { 0: ['A'] } });
    const card = s.hands[0]![0]!.id;
    const illegal: Move[] = [
      { type: 'start', cardId: card, marbleId: 'm0-1' }, // own Blocker on the spot (C-021)
      { type: 'start', cardId: 'no-such-card', marbleId: 'm0-1' },
      { type: 'start', cardId: card, marbleId: 'm1-0' }, // not controllable
      { type: 'jokerNothing', cardId: card }, // an Ace is not a Joker
    ];
    for (const m of illegal) {
      const r = applyMove(s, 0, m, rng);
      expect(r.ok, JSON.stringify(m)).toBe(false);
    }
    // Wrong seat.
    const t = scenario({ n: 3, hands: { 0: ['A'], 1: ['A'] } });
    const move = listLegalMoves(t, 1)[0];
    expect(move).toBeUndefined(); // not seat 1's turn
    expect(applyMove(t, 1, { type: 'start', cardId: t.hands[1]![0]!.id, marbleId: 'm1-0' }, rng).ok).toBe(false);
  });
});

describe('forward values', () => {
  const steps = (rank: string) => {
    const s = scenario({ n: 3, marbles: { 0: [1] }, hands: { 0: [rank] } });
    return listLegalMoves(s, 0)
      .filter((m) => m.type === 'forward')
      .map((m) => (m.type === 'forward' ? m.steps : 0));
  };

  it('R-10.8: 2,3,5,6,8,9,10 move forward by face value', () => {
    for (const v of [2, 3, 5, 6, 8, 9, 10]) expect(steps(String(v)), String(v)).toEqual([v]);
  });
  it('R-10.2: Ace forward 1', () => expect(steps('A')).toEqual([1]));
  it('R-10.3: King forward 13', () => expect(steps('K')).toEqual([13]));
  it('R-10.4: Queen forward 12', () => expect(steps('Q')).toEqual([12]));
  it('R-10.5: Jack forward 11', () => expect(steps('J')).toEqual([11]));

  it('R-7.3: a card\'s full value must be used', () => {
    // A Blocker 3 ahead stops a 5; no shorter move is offered instead.
    const s = scenario({ n: 3, marbles: { 0: [15], 1: [18] }, hands: { 0: ['5', '2'] } });
    const moves = listLegalMoves(s, 0);
    expect(moves).toEqual([{ type: 'forward', cardId: s.hands[0]![1]!.id, marbleId: 'm0-0', steps: 2 }]);
  });
});

describe('move validation (R-6.4.4)', () => {
  it('R-6.4.4: tampered moves are rejected without throwing', () => {
    // Seat 0: marbles at 3 and 20; seat 1 Blocker at 18 and a marble at 30; hand 5, 7, J.
    const s = scenario({ n: 4, marbles: { 0: [3, 20], 1: [18, 30] }, hands: { 0: ['5', '7', 'J'], 2: ['5'] } });
    const [five, seven, jack] = s.hands[0]!.map((c) => c.id) as [string, string, string];
    const otherSeatCard = s.hands[2]![0]!.id;
    const tampered: unknown[] = [
      { type: 'forward', cardId: five, marbleId: 'm0-1', steps: 4 }, // wrong steps
      { type: 'forward', cardId: five, marbleId: 'm0-1', steps: 5, goHome: true }, // no home choice exists
      { type: 'forward', cardId: otherSeatCard, marbleId: 'm0-1', steps: 5 }, // another seat's card
      { type: 'switch', cardId: jack, marbleId: 'm0-1', targetId: 'm1-0' }, // opponent's Blocker (C-103)
      { type: 'split7', cardId: seven, parts: [{ marbleId: 'm0-1', steps: 3 }, { marbleId: 'm0-1', steps: 4 }] }, // C-092
      { type: 'split7', cardId: seven, parts: [{ marbleId: 'm0-1', steps: 7 }, undefined] }, // stray entry
      { type: 'split7', cardId: seven, parts: [{ marbleId: 'm0-1', steps: 7 }, null] },
    ];
    for (const m of tampered) {
      let r: ReturnType<typeof applyMove> | undefined;
      expect(() => (r = applyMove(s, 0, m as Move, rng)), JSON.stringify(m)).not.toThrow();
      expect(r!.ok, JSON.stringify(m)).toBe(false);
    }
  });

  it('R-6.4.4: a 7 split with its parts reordered is a different move and must itself be legal', () => {
    // m0-0 (10) moves 3 past the opponent at 12, then m0-1 (8) moves 4 onto 12. The reverse order walls.
    const s = scenario({ n: 4, marbles: { 0: [10, 8], 1: [12] }, hands: { 0: ['7'] } });
    const seven = s.hands[0]![0]!.id;
    const reversed: Move = { type: 'split7', cardId: seven, parts: [{ marbleId: 'm0-1', steps: 4 }, { marbleId: 'm0-0', steps: 3 }] };
    expect(applyMove(s, 0, reversed, rng).ok).toBe(false);
  });

  it('R-6.4.4: the state records the listed move, not the caller\'s object', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['5'] } });
    const mine = { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 5 } as Move;
    const r = applyMove(s, 0, mine, rng);
    if (!r.ok) throw new Error(r.reason);
    (mine as { steps: number }).steps = 99;
    expect(r.state.turn.last?.move).toMatchObject({ steps: 5 });
  });
});
