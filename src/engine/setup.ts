// Game setup — RULES.md R-3.1, R-3.2, R-4.1–R-4.3.
import { createBoard } from './board';
import { startRound } from './deck';
import { beginTurn } from './turn';
import { randomInt, type Rng } from './rng';
import { ZERO_STATS } from './stats';
import type { Marble, Mode, Settings, State } from './types';

/** R-3.1: which modes each player count allows. */
export const MODES_BY_COUNT: Record<number, Mode[]> = {
  3: ['FFA'],
  4: ['2v2'],
  5: ['FFA'],
  6: ['2v2v2', '3v3', 'FFA'],
  7: ['FFA'],
  8: ['FFA'],
};

/** R-3.2: team id per seat index (Seat 1 = index 0). */
export function teamsFor(mode: Mode, n: number): (number | null)[] {
  const seats = Array.from({ length: n }, (_, s) => s);
  switch (mode) {
    case 'FFA':
      return seats.map(() => null);
    case '2v2': // seats 1&3 vs 2&4
    case '3v3': // seats 1,3,5 vs 2,4,6
      return seats.map((s) => s % 2);
    case '2v2v2': // 1&4, 2&5, 3&6
      return seats.map((s) => s % 3);
  }
}

export function setupGame(settings: Settings, rng: Rng): State {
  const n = settings.playerCount;
  const allowed = MODES_BY_COUNT[n];
  if (!allowed) throw new RangeError(`player count must be 3–8, got ${n}`);
  if (!allowed.includes(settings.mode)) {
    throw new RangeError(`mode ${settings.mode} is not allowed for ${n} players (R-3.1)`);
  }

  // R-4.1: every marble starts in base.
  const marbles: Marble[] = [];
  for (let seat = 0; seat < n; seat++) {
    for (let k = 0; k < 4; k++) marbles.push({ id: `m${seat}-${k}`, owner: seat, loc: { kind: 'base' } });
  }

  // R-4.2: random first dealer. R-4.3: the dealer's left leads.
  const dealer = randomInt(rng, n);
  const leader = (dealer + 1) % n;

  const initial: State = {
    settings: { ...settings },
    board: createBoard(n),
    team: teamsFor(settings.mode, n),
    marbles,
    drawPile: [],
    hands: Array.from({ length: n }, () => []),
    played: [],
    foldedPile: [],
    phase: 'play',
    round: {
      number: 0,
      dealer,
      leader,
      handSize: 5,
      folded: Array.from({ length: n }, () => false),
      passes: Array.from({ length: n }, () => null),
      passTimedOut: Array.from({ length: n }, () => false),
      lastActor: null,
    },
    turn: { seat: leader, number: 0, last: null },
    result: null,
    stats: Array.from({ length: n }, () => ({ ...ZERO_STATS })), // R-15.3
  };

  // Round 1 is dealt straight away (§6).
  const first = startRound(initial, rng);
  if (!first.ok) throw new Error(first.reason);
  return first.state;
}

/**
 * The public way to start a game: setup, the first deal, and the first turn settled
 * (R-6.3.1), so a leader with nothing to do has already folded.
 */
export function newGame(settings: Settings, rng: Rng): State {
  const r = beginTurn(setupGame(settings, rng), rng);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}
