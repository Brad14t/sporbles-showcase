import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import {
  availableColors,
  COLORS,
  drawCard,
  findConflicts,
  newFightDeck,
  runColorFight,
  type Color,
  type Fight,
  type LobbyPlayer,
} from '../src/lobby/colorFight';
import { scriptedRng } from './helpers/rng';

const p = (id: string, color: Color): LobbyPlayer => ({ id, color });

/** The fight's rule, checked from its own record: the keeper tops the last round alone, and every round's top ties redraw. */
function expectFair(f: Fight, inOrder: string[]) {
  const last = f.rounds[f.rounds.length - 1]!;
  const top = Math.max(...last.map((d) => d.rank));
  expect(last.filter((d) => d.rank === top).map((d) => d.playerId)).toEqual([f.keeper]);
  for (let i = 1; i < f.rounds.length; i++) {
    const prev = f.rounds[i - 1]!;
    const prevTop = Math.max(...prev.map((d) => d.rank));
    expect(f.rounds[i]!.map((d) => d.playerId)).toEqual(prev.filter((d) => d.rank === prevTop).map((d) => d.playerId));
  }
  expect(f.mustRepick).toEqual(inOrder.filter((id) => id !== f.keeper));
}

describe('color fight (R-2.3)', () => {
  it('R-2.3: the eight colors, in rulebook order', () => {
    expect(COLORS).toEqual(['Red', 'Orange', 'Lemon', 'Lime', 'Cyan', 'Royal', 'Magenta', 'Brown']);
  });

  it('R-2.3: no shared color → no fights and nobody repicks', () => {
    const players = [p('a', 'Red'), p('b', 'Lime'), p('c', 'Cyan')];
    expect(findConflicts(players)).toEqual([]);
    expect(runColorFight(players, createSeededRng(1))).toEqual({ fights: [], mustRepick: [] });
  });

  it('C-176: two players share a color → the higher card keeps it, the other repicks', () => {
    const players = [p('a', 'Red'), p('b', 'Red'), p('c', 'Cyan')];
    expect(findConflicts(players)).toEqual([{ color: 'Red', playerIds: ['a', 'b'] }]);
    for (let seed = 1; seed <= 50; seed++) {
      const r = runColorFight(players, createSeededRng(seed));
      expect(r.fights).toHaveLength(1);
      expect(r.fights[0]!.color).toBe('Red');
      expect(r.fights[0]!.rounds[0]!.map((d) => d.playerId)).toEqual(['a', 'b']);
      expectFair(r.fights[0]!, ['a', 'b']);
      expect(r.mustRepick).toEqual(r.fights[0]!.mustRepick);
    }
  });

  it('C-176: a tie for the top redraws only the tied players', () => {
    const players = [p('a', 'Royal'), p('b', 'Royal'), p('c', 'Royal')];
    let found = false;
    for (let seed = 1; seed <= 1000 && !found; seed++) {
      const f = runColorFight(players, createSeededRng(seed)).fights[0]!;
      const r0 = f.rounds[0]!;
      const top = Math.max(...r0.map((d) => d.rank));
      const tied = r0.filter((d) => d.rank === top).map((d) => d.playerId);
      if (tied.length < 2 || tied.length === 3) continue;
      found = true;
      expect(f.rounds[1]!.map((d) => d.playerId)).toEqual(tied);
      expectFair(f, ['a', 'b', 'c']);
    }
    expect(found).toBe(true);
  });

  it('C-177: three players share a color → the rest repick in draw order', () => {
    const players = [p('z', 'Lime'), p('a', 'Lime'), p('m', 'Lime')];
    for (let seed = 1; seed <= 50; seed++) expectFair(runColorFight(players, createSeededRng(seed)).fights[0]!, ['z', 'a', 'm']);
  });

  it('C-177: eight players on one color settle with 7 repickers and 7 colors free', () => {
    const ids = ['1', '2', '3', '4', '5', '6', '7', '8'];
    const players = ids.map((id) => p(id, 'Brown'));
    for (let seed = 1; seed <= 100; seed++) {
      const r = runColorFight(players, createSeededRng(seed));
      expectFair(r.fights[0]!, ids);
      expect(r.mustRepick).toHaveLength(7);
      expect(availableColors(players, r.mustRepick)).toEqual(COLORS.filter((c) => c !== 'Brown'));
    }
  });

  it('C-176: a fight that runs through all 36 cards reshuffles and carries on', () => {
    // 0.999 makes the first shuffle the identity (2,2,2,2,3,3,…), so two players tie for 18 rounds and use up
    // the deck. 0.0 makes the fresh deck start 2,2,2,3,…: round 19 ties again, and round 20 goes to b.
    const rng = scriptedRng([...Array<number>(35).fill(0.999), ...Array<number>(35).fill(0)]);
    const f = runColorFight([p('a', 'Red'), p('b', 'Red')], rng).fights[0]!;
    expect(f.rounds).toHaveLength(20);
    expect(f.rounds[18]!.map((d) => d.rank)).toEqual([2, 2]);
    expect(f.rounds[19]!.map((d) => d.rank)).toEqual([2, 3]);
    expect(f.keeper).toBe('b');
    expect(f.mustRepick).toEqual(['a']);
    expect(rng.calls).toBe(70);
  });

  it('R-2.3: repickers choose one at a time, and a color just picked is no longer offered', () => {
    // Pass only the players who have not repicked yet: a picker leaves mustRepick once they choose.
    let players = [p('a', 'Red'), p('b', 'Red'), p('c', 'Red')];
    const pending = ['b', 'c']; // as if a kept Red
    expect(availableColors(players, pending)).toContain('Lime');
    players = players.map((pl) => (pl.id === 'b' ? { ...pl, color: 'Lime' as Color } : pl));
    pending.shift(); // b has picked
    const forC = availableColors(players, pending);
    expect(forC).not.toContain('Lime');
    expect(forC).not.toContain('Red');
  });

  it('C-177: several shared colors settle in COLORS order', () => {
    const players = [p('a', 'Lime'), p('b', 'Red'), p('c', 'Lime'), p('d', 'Red'), p('e', 'Cyan')];
    expect(findConflicts(players)).toEqual([
      { color: 'Red', playerIds: ['b', 'd'] },
      { color: 'Lime', playerIds: ['a', 'c'] },
    ]);
    const r = runColorFight(players, createSeededRng(3));
    expect(r.fights.map((f) => f.color)).toEqual(['Red', 'Lime']);
    expect(r.mustRepick).toEqual([...r.fights[0]!.mustRepick, ...r.fights[1]!.mustRepick]);
  });

  it('C-176: the same seed gives the same result', () => {
    const players = [p('a', 'Red'), p('b', 'Red'), p('c', 'Red'), p('d', 'Lemon'), p('e', 'Lemon')];
    expect(runColorFight(players, createSeededRng(42))).toEqual(runColorFight(players, createSeededRng(42)));
  });

  it('C-176: the deck is 2–10 × 4, and drawing a 37th card starts a fresh deck', () => {
    const rng = createSeededRng(5);
    let deck = newFightDeck(rng);
    expect(deck.cards).toHaveLength(36);
    const drawn: number[] = [];
    for (let i = 0; i < 37; i++) {
      const d = drawCard(deck, rng);
      drawn.push(d.rank);
      deck = d.deck;
    }
    const first36 = drawn.slice(0, 36);
    for (let rank = 2; rank <= 10; rank++) expect(first36.filter((r) => r === rank), `rank ${rank}`).toHaveLength(4);
    expect(drawn[36]).toBeGreaterThanOrEqual(2);
    expect(drawn[36]).toBeLessThanOrEqual(10);
    expect(deck.cards).toHaveLength(35);
  });

  it('C-176: availableColors excludes colors still held, including the keeper’s', () => {
    const players = [p('a', 'Red'), p('b', 'Red'), p('c', 'Cyan')];
    expect(availableColors(players, ['b'])).toEqual(['Orange', 'Lemon', 'Lime', 'Royal', 'Magenta', 'Brown']);
  });

  it('C-176: duplicate player ids or an unknown color throw RangeError', () => {
    const dup = [p('a', 'Red'), p('a', 'Red')];
    const pink = [{ id: 'a', color: 'Pink' as Color }, p('b', 'Red')];
    for (const bad of [dup, pink]) {
      expect(() => runColorFight(bad, createSeededRng(1))).toThrow(RangeError);
      expect(() => findConflicts(bad)).toThrow(RangeError);
      expect(() => availableColors(bad, [])).toThrow(RangeError);
    }
  });
});
