import { describe, expect, it } from 'vitest';
import { applyMove, createSeededRng, discard, listLegalMoves, nextRoundLeader, timeout, turnOrder, turnStatus } from '../src/engine/index';
import { viewFor } from '../src/engine/view';
import type { State } from '../src/engine/types';
import { scenario } from './helpers/scenario';

/** n=4, seat 0 to move (dealer 3), every seat holding one card. */
const table = (): State => scenario({ n: 4, hands: { 0: ['2'], 1: ['2'], 2: ['2'], 3: ['2'] } });

describe('turn bar helpers (R-5.3)', () => {
  it('R-5.3: first turn shows the dealer as previous and the next seat clockwise as next', () => {
    expect(turnOrder(table())).toEqual({ previous: 3, current: 0, next: 1 });
  });

  it('R-5.3: next skips folded seats and seats with no cards; previous stays the last actor (addendum A1)', () => {
    const s = table();
    const folded: State = {
      ...s,
      hands: s.hands.map((h, i) => (i === 1 || i === 3 ? [] : h)),
      round: { ...s.round, folded: [false, true, false, false], lastActor: 3 },
    };
    expect(turnOrder(folded)).toEqual({ previous: 3, current: 0, next: 2 });
  });

  it('R-5.3: next is null when no other seat can play; previous falls back to the dealer', () => {
    const s = table();
    expect(turnOrder({ ...s, hands: s.hands.map((h, i) => (i === 0 ? h : [])) })).toEqual({ previous: 3, current: 0, next: null });
  });

  it('R-5.3: turnOrder is null outside the play phase', () => {
    expect(turnOrder({ ...table(), phase: 'pass' })).toBeNull();
    expect(turnOrder({ ...table(), phase: 'over', result: { kind: 'seat', seat: 0 } })).toBeNull();
  });

  it('R-5.3: the next round is led by the seat two clockwise from the dealer, for n = 3–8', () => {
    for (let n = 3; n <= 8; n++) {
      // scenario puts the dealer on the right of the seat to move.
      expect(nextRoundLeader(scenario({ n, turn: 1 })), `n=${n}`).toBe(2 % n); // dealer 0
      expect(nextRoundLeader(scenario({ n, turn: 0 })), `n=${n}`).toBe(1); // dealer n−1
    }
  });

  it('R-5.3: nextRoundLeader is null once the game is over', () => {
    expect(nextRoundLeader({ ...table(), phase: 'over', result: { kind: 'seat', seat: 0 } })).toBeNull();
  });

  it('R-5.3: helpers give the same answer on a SeatView as on the State', () => {
    const s = table();
    for (const seat of [0, 1, null]) {
      expect(turnOrder(viewFor(s, seat))).toEqual(turnOrder(s));
      expect(nextRoundLeader(viewFor(s, seat))).toBe(nextRoundLeader(s));
    }
  });

  describe('previous = the seat that last played or burned this round (addendum A1)', () => {
    const rng = () => createSeededRng(7);
    /** n=4 2v2: every seat has a marble on its starter and one card, seat 0 to move (dealer 3). */
    const live = (hands: Record<number, string[]>, extra: Partial<Parameters<typeof scenario>[0]> = {}): State => {
      const probe = scenario({ n: 4 });
      const st = (k: number) => probe.board.starter[k]!;
      return scenario({ n: 4, marbles: { 0: [st(0) + 2], 1: [st(1) + 2], 2: [st(2) + 2], 3: [st(3) + 2] }, hands, ...extra });
    };
    const ok = (r: ReturnType<typeof applyMove>): State => {
      if (!r.ok) throw new Error(r.reason);
      return r.state;
    };

    it('R-5.3: previous = dealer at round start', () => {
      const s = live({ 0: ['2'], 1: ['2'], 2: ['2'], 3: ['2'] });
      expect(s.round.lastActor).toBeNull();
      expect(turnOrder(s)!.previous).toBe(s.round.dealer);
    });

    it('R-5.3: previous = the seat that moved / did nothing with a Joker / discarded / timed out', () => {
      const moved = live({ 0: ['2'], 1: ['2'], 2: ['2'], 3: ['2'] });
      const m = ok(applyMove(moved, 0, listLegalMoves(moved, 0)[0]!, rng()));
      expect(m.round.lastActor).toBe(0);
      expect(turnOrder(m)).toEqual({ previous: 0, current: 1, next: 2 });

      const joker = live({ 0: ['JOKER'], 1: ['2'], 2: ['2'], 3: ['2'] });
      const nothing = listLegalMoves(joker, 0).find((x) => x.type === 'jokerNothing')!;
      expect(turnOrder(ok(applyMove(joker, 0, nothing, rng())))!.previous).toBe(0);

      // Seat 0's only marble sits right behind seat 1's Blocker, so its 2 can't move: discard (R-6.4.1).
      const probe = scenario({ n: 4 });
      const blocked = scenario({
        n: 4,
        marbles: { 0: [probe.board.starter[1]! - 1], 1: [probe.board.starter[1]!], 2: [probe.board.starter[2]! + 2], 3: [probe.board.starter[3]! + 2] },
        hands: { 0: ['2'], 1: ['2'], 2: ['2'], 3: ['2'] },
      });
      expect(turnStatus(blocked, 0)).toBe('discard');
      const d = ok(discard(blocked, 0, blocked.hands[0]![0]!.id, rng()));
      expect(turnOrder(d)!.previous).toBe(0);

      const timed = live({ 0: ['2'], 1: ['2'], 2: ['2'], 3: ['2'] }, { settings: { turnTimerSeconds: 30 } });
      expect(turnOrder(ok(timeout(timed, 0, rng())))!.previous).toBe(0); // Q2: a timeout burn counts
    });

    it("R-5.3: a fold doesn't change previous", () => {
      // Seat 1 has nothing on the track and no starter: it folds when its turn comes (R-6.3.7).
      const probe = scenario({ n: 4 });
      const s = scenario({
        n: 4,
        marbles: { 0: [probe.board.starter[0]! + 2], 2: [probe.board.starter[2]! + 2], 3: [probe.board.starter[3]! + 2] },
        hands: { 0: ['2'], 1: ['2'], 2: ['2'], 3: ['2'] },
      });
      const after = ok(applyMove(s, 0, listLegalMoves(s, 0)[0]!, rng()));
      expect(after.round.folded[1]).toBe(true);
      expect(turnOrder(after)).toEqual({ previous: 0, current: 2, next: 3 });
    });

    it('R-5.3: a seat that played its last card stays previous', () => {
      const s = live({ 0: ['2'], 1: ['2', '3'], 2: ['2', '3'], 3: ['2', '3'] });
      const after = ok(applyMove(s, 0, listLegalMoves(s, 0)[0]!, rng()));
      expect(after.hands[0]).toHaveLength(0);
      expect(turnOrder(after)!.previous).toBe(0);
    });

    it('R-5.3: new round resets to the dealer', () => {
      // FFA, 3 players: only seat 0 holds a card, so playing it ends the round and deals the next.
      const probe = scenario({ n: 3 });
      const s = scenario({ n: 3, marbles: { 0: [probe.board.starter[0]! + 2] }, hands: { 0: ['2'] } });
      const after = ok(applyMove(s, 0, listLegalMoves(s, 0)[0]!, rng()));
      expect(after.round.number).toBe(s.round.number + 1);
      expect(after.round.lastActor).toBeNull();
      expect(after.phase).toBe('play'); // FFA: no pass phase
      expect(after.result).toBeNull();
      expect(turnOrder(after)!.previous).toBe(after.round.dealer);
    });

    it('R-5.3: turnOrder on viewFor equals on State', () => {
      const s = live({ 0: ['2'], 1: ['2'], 2: ['2'], 3: ['2'] });
      const after = ok(applyMove(s, 0, listLegalMoves(s, 0)[0]!, rng()));
      for (const seat of [0, 1, 2, 3, null]) expect(turnOrder(viewFor(after, seat))).toEqual(turnOrder(after));
    });
  });
});
