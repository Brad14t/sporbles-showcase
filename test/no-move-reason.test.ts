import { describe, expect, it } from 'vitest';
import { listLegalMoves, noMoveReason, turnStatus, viewFor } from '../src/engine/index';
import type { State } from '../src/engine/index';
import { scenario } from './helpers/scenario';

// n = 4: seat k's Starter Spot is 18k, its Home Entry 18k − 2 (seat 0: 70).
const probe = scenario({ n: 4 });
const B1 = probe.board.starter[1]!; // seat 1's Blocker spot
const ENTRY0 = probe.board.homeEntry[0]!;

/** Seat 0's marble right behind seat 1's Blocker, holding only a 2: it can't move. */
const blockaded = (): State => scenario({ n: 4, marbles: { 0: [B1 - 1], 1: [B1] }, hands: { 0: ['2'] } });

describe('noMoveReason (addendum A4)', () => {
  it('R-8.1: a marble stuck behind a Blocker → blockaded', () => {
    const s = blockaded();
    expect(turnStatus(s, 0)).toBe('discard');
    expect(noMoveReason(s, 0)).toBe('blockaded');
  });

  it('C-046: HOME_LOCK only (marble at its Home Entry, home full, no exact card) → other', () => {
    const s = scenario({ n: 4, settings: { homeLock: true }, marbles: { 0: [ENTRY0, 'H1', 'H2', 'H3'] }, hands: { 0: ['5'] } });
    expect(turnStatus(s, 0)).toBe('discard');
    expect(noMoveReason(s, 0)).toBe('other');
  });

  it('R-8.1: a Blocker and HOME_LOCK both stopping moves → still blockaded (Q3)', () => {
    // The 3 behind the Blocker can't pass it; the one at the Home Entry can't reach H3 (taken) or pass the entry (HOME_LOCK).
    const s = scenario({ n: 4, settings: { homeLock: true }, marbles: { 0: [B1 - 1, ENTRY0, 'H3', 'H4'], 1: [B1] }, hands: { 0: ['3'] } });
    expect(turnStatus(s, 0)).toBe('discard');
    expect(noMoveReason(s, 0)).toBe('blockaded');
  });

  it('R-8.1: a Blocker that only prevents a Jack switch → other (Q4)', () => {
    // The 11 can't move (HOME_LOCK, home full); the only switch target is seat 1's Blocker (R-8.5).
    const s = scenario({ n: 4, settings: { homeLock: true }, marbles: { 0: [ENTRY0, 'H1', 'H2', 'H3'], 1: [B1] }, hands: { 0: ['J'] } });
    expect(turnStatus(s, 0)).toBe('discard');
    expect(noMoveReason(s, 0)).toBe('other');
  });

  it('R-8.1: a 7 stuck only by a Blocker → blockaded', () => {
    const s = scenario({ n: 4, marbles: { 0: [B1 - 1], 1: [B1] }, hands: { 0: ['7'] } });
    expect(turnStatus(s, 0)).toBe('discard');
    expect(noMoveReason(s, 0)).toBe('blockaded');
  });

  it('R-6.4.1: null when a move exists, when it is not the seat\'s turn, or when the seat must fold', () => {
    const moving = scenario({ n: 4, marbles: { 0: [5] }, hands: { 0: ['2'] } });
    expect(noMoveReason(moving, 0)).toBeNull();
    expect(noMoveReason(blockaded(), 1)).toBeNull(); // seat 0's turn
    expect(noMoveReason({ ...blockaded(), phase: 'pass' }, 0)).toBeNull();
    const folding = scenario({ n: 4, hands: { 0: ['2'] } }); // nothing on the track, no starter
    expect(turnStatus(folding, 0)).toBe('fold');
    expect(noMoveReason(folding, 0)).toBeNull();
  });

  it('R-8.1: listLegalMoves still respects Blockers after noMoveReason', () => {
    const s = blockaded();
    noMoveReason(s, 0);
    expect(listLegalMoves(s, 0)).toEqual([]);
    expect(turnStatus(s, 0)).toBe('discard');
  });

  it('R-6.4.1: same answer on the State and on the seat\'s own view; takes no rng and changes nothing', () => {
    const cases = [blockaded(), scenario({ n: 4, settings: { homeLock: true }, marbles: { 0: [ENTRY0, 'H1', 'H2', 'H3'] }, hands: { 0: ['5'] } })];
    for (const s of cases) {
      const before = JSON.stringify(s);
      expect(noMoveReason(viewFor(s, 0), 0)).toBe(noMoveReason(s, 0));
      expect(JSON.stringify(s)).toBe(before);
    }
    // The signature has no rng to draw from (addendum §4): (s, seat).
    expect(noMoveReason.length).toBe(2);
  });

  it("R-5.4: a view that can't see the seat's hand gives null, never a guess (R2 M1)", () => {
    const moving = scenario({ n: 4, marbles: { 0: [5] }, hands: { 0: ['2'] } });
    for (const s of [moving, blockaded()]) {
      expect(noMoveReason(viewFor(s, 1), 0)).toBeNull();
      expect(noMoveReason(viewFor(s, null), 0)).toBeNull();
    }
  });
});
