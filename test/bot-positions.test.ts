// bot-levels plan Task 3.1: the stored positions the level tests read. Only reads the file (no games).
import { describe, expect, it } from 'vitest';
import { listLegalMoves } from '../src/engine/index';
import { botPositions } from './helpers/botPositions';

/** R-5.1: 54 cards per deck; 2 decks for 5, 7 and 8 seats, else 1. */
const decks = (n: number) => (n === 5 || n === 7 || n === 8 ? 2 : 1);

describe('bot-levels stored positions (plan Task 3.1)', () => {
  const all = botPositions();

  it('bot-levels §6.1: about 200 positions with unique ids', () => {
    expect(all.length).toBeGreaterThanOrEqual(180);
    expect(all.length).toBeLessThanOrEqual(240);
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  });

  it('R-2.1 / R-3.2: every seat count 3–8, Free-for-All and every team mode', () => {
    expect(new Set(all.map((p) => p.state.settings.playerCount))).toEqual(new Set([3, 4, 5, 6, 7, 8]));
    expect(new Set(all.map((p) => p.state.settings.mode))).toEqual(new Set(['FFA', '2v2', '2v2v2', '3v3']));
  });

  it('R-15.5: each position is a bot decision that is due, in a game not over', () => {
    for (const p of all) {
      const s = p.state;
      expect(s.result, p.id).toBeNull();
      if (s.phase === 'pass') {
        expect(s.round.passes[p.seat], p.id).toBeNull();
        expect(s.hands[p.seat]!.length, p.id).toBeGreaterThan(0);
      } else {
        expect(s.phase, p.id).toBe('play');
        expect(s.turn.seat, p.id).toBe(p.seat);
      }
    }
  });

  it('R-5.1: every card is somewhere exactly once', () => {
    for (const p of all) {
      const s = p.state;
      const ids = [...s.drawPile, ...s.hands.flat(), ...s.played, ...s.foldedPile].map((c) => c.id);
      expect(ids.length, p.id).toBe(54 * decks(s.settings.playerCount));
      expect(new Set(ids).size, p.id).toBe(ids.length);
    }
  });

  it('bot-levels plan 3.1: pass phase, 7 in hand, no-move turns, crowded tracks and worst cases are all present', () => {
    const tagged = (t: string) => all.filter((p) => p.tags.includes(t));
    expect(tagged('pass').length).toBeGreaterThanOrEqual(15);
    expect(all.filter((p) => p.state.phase === 'pass')).toHaveLength(tagged('pass').length);
    const sevens = all.filter((p) => p.state.phase === 'play' && p.state.hands[p.seat]!.some((c) => c.rank === '7'));
    expect(sevens.length).toBeGreaterThanOrEqual(30);
    expect(tagged('seven')).toHaveLength(sevens.length);
    const noMove = all.filter((p) => p.state.phase === 'play' && listLegalMoves(p.state, p.seat).length === 0);
    expect(noMove.length).toBeGreaterThanOrEqual(5);
    const crowded = tagged('crowded');
    expect(crowded.length).toBeGreaterThanOrEqual(15);
    for (const p of crowded) expect(p.state.marbles.filter((m) => m.loc.kind === 'track').length, p.id).toBeGreaterThanOrEqual(2 * p.state.settings.playerCount);
    expect(tagged('scenario').length).toBeGreaterThanOrEqual(10);
  });

  it('bot-levels §4: the worst cases are the play positions with the most legal moves', () => {
    const worst = all.filter((p) => p.worst);
    expect(worst.length).toBeGreaterThanOrEqual(8);
    const count = (p: (typeof all)[number]) => (p.state.phase === 'play' ? listLegalMoves(p.state, p.seat).length : 0);
    const minWorst = Math.min(...worst.map(count));
    for (const p of all) if (!p.worst) expect(count(p), p.id).toBeLessThanOrEqual(minWorst);
  });
});
