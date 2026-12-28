import { describe, expect, it } from 'vitest';
import { createDeck, decksFor, startRound } from '../src/engine/deck';
import { createSeededRng, type Rng } from '../src/engine/rng';
import { setupGame } from '../src/engine/setup';
import type { Card, Mode, Settings, State } from '../src/engine/types';

function settings(playerCount: number, mode: Mode = 'FFA'): Settings {
  return { playerCount, mode, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };
}

const MODE_FOR: Record<number, Mode> = { 3: 'FFA', 4: '2v2', 5: 'FFA', 6: 'FFA', 7: 'FFA', 8: 'FFA' };

/** Simulates a finished round: every hand is played out. */
function playOut(s: State): State {
  return { ...s, played: [...s.played, ...s.hands.flat()], hands: s.hands.map(() => []) };
}

function nextRound(s: State, rng: Rng): State {
  const r = startRound(playOut(s), rng);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

function allCards(s: State): Card[] {
  return [...s.drawPile, ...s.hands.flat(), ...s.played, ...s.foldedPile];
}

describe('deal', () => {
  it('R-5.1: hand pattern per deck cycle matches the table for n=3..8', () => {
    const expected: Record<number, number[]> = {
      3: [5, 4, 4, 4],
      4: [5, 4, 4],
      5: [5, 4, 4, 4, 4],
      6: [5, 4],
      7: [5, 4, 4],
      8: [5, 4, 4],
    };
    for (const n of [3, 4, 5, 6, 7, 8]) {
      const rng = createSeededRng(n);
      let s = setupGame(settings(n, MODE_FOR[n]), rng);
      const sizes: number[] = [s.round.handSize];
      for (;;) {
        s = nextRound(s, rng);
        if (s.round.handSize === 5) break; // next cycle started
        sizes.push(s.round.handSize);
      }
      expect(sizes, `n=${n}`).toEqual(expected[n]);
      // Every hand really holds handSize cards.
      expect(s.hands.every((h) => h.length === 5)).toBe(true);
    }
  });

  it('R-5.1: decks per player count', () => {
    expect([3, 4, 5, 6, 7, 8].map(decksFor)).toEqual([1, 1, 2, 1, 2, 2]);
    expect(createDeck(1)).toHaveLength(54);
    expect(createDeck(2)).toHaveLength(108);
    expect(createDeck(1).filter((c) => c.rank === 'JOKER')).toHaveLength(2);
  });

  it('R-5.2 / C-167: reshuffle takes in played, folded and leftover cards and restarts at 5', () => {
    const rng = createSeededRng(5);
    let s = setupGame(settings(4, '2v2'), rng);
    s = nextRound(s, rng); // 4
    s = nextRound(s, rng); // 4, leaves 2 cards in the draw pile
    expect(s.drawPile).toHaveLength(2);
    // Move one seat's hand to the folded pile, the rest to played.
    const folded = s.hands[0]!;
    s = { ...s, foldedPile: [...s.foldedPile, ...folded], hands: [[], ...s.hands.slice(1)] };
    const r = startRound(playOut(s), rng);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.round.handSize).toBe(5);
    expect(r.state.played).toEqual([]);
    expect(r.state.foldedPile).toEqual([]);
    expect(r.state.drawPile).toHaveLength(54 - 20);
    expect(r.events).toContainEqual({ type: 'reshuffle' });
    const ids = new Set(allCards(r.state).map((c) => c.id));
    for (const c of folded) expect(ids.has(c.id)).toBe(true);
  });

  it('R-5.2: card ids stay unique and the total stays 54×decks across 3 reshuffles', () => {
    const rng = createSeededRng(11);
    let s = setupGame(settings(8), rng);
    let reshuffles = 0;
    while (reshuffles < 3) {
      const r = startRound(playOut(s), rng);
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
      if (r.events.some((e) => e.type === 'reshuffle')) reshuffles++;
      const cards = allCards(s);
      expect(cards).toHaveLength(108);
      expect(new Set(cards.map((c) => c.id)).size).toBe(108);
    }
  });

  it('R-5.3: dealer moves one seat clockwise each round; leader is dealer\'s left', () => {
    const rng = createSeededRng(2);
    let s = setupGame(settings(5), rng);
    expect(s.round.number).toBe(1);
    for (let i = 0; i < 7; i++) {
      const prev = s.round.dealer;
      s = nextRound(s, rng);
      expect(s.round.dealer).toBe((prev + 1) % 5);
      expect(s.round.leader).toBe((s.round.dealer + 1) % 5);
      expect(s.turn.seat).toBe(s.round.leader);
      expect(s.round.number).toBe(i + 2);
    }
  });

  it('R-6.2.6: FFA rounds start in play phase; team modes start in pass phase', () => {
    const rng = createSeededRng(4);
    expect(setupGame(settings(5), rng).phase).toBe('play');
    expect(setupGame(settings(4, '2v2'), rng).phase).toBe('pass');
    expect(setupGame(settings(6, '3v3'), rng).phase).toBe('pass');
    expect(setupGame(settings(6, '2v2v2'), rng).phase).toBe('pass');
    expect(setupGame(settings(6, 'FFA'), rng).phase).toBe('play');
  });
});
