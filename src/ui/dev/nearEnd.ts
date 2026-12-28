// Dev only (#/new?nearEnd=1): the dealt game rewritten so the human is one or two moves from winning, to reach 20 Game
// over on a phone in a few taps. Not a rule: the engine plays every move from here as usual (R-12.1, R-12.2, R-12.3).
// The human has three marbles home and the last two spaces short of Home Entry, with a 3 / 2 / A in hand; a team
// partner is all home (R-12.1), and everyone else is part way, with no cards that could win first.
import type { Card, Location, Rank, State } from '../../session/local/types';

const home = (slot: 1 | 2 | 3 | 4): Location => ({ kind: 'home', slot });

export function nearEndState(base: State, humanSeat: number): State {
  const n = base.settings.playerCount;
  const L = base.board.trackLength;
  const mates = base.team[humanSeat] === null ? [] : base.team.flatMap((t, s) => (t === base.team[humanSeat] && s !== humanSeat ? [s] : []));
  const entry = (18 * humanSeat - 2 + L) % L; // R-2.1: the space before the seat's Home Entry
  const marbles = base.marbles.map((m) => {
    const k = Number(m.id.split('-')[1]);
    if (m.owner === humanSeat) return { ...m, loc: k === 0 ? ({ kind: 'track', index: (entry - 2 + L) % L } as Location) : home((k + 1) as 2 | 3 | 4) };
    if (mates.includes(m.owner)) return { ...m, loc: home((k + 1) as 1 | 2 | 3 | 4) };
    return k < 2 ? { ...m, loc: home((k + 1) as 1 | 2) } : m;
  });
  // Real cards of the wanted ranks, so ids stay unique and the totals are kept.
  const pool: Card[] = [...base.drawPile, ...base.hands.flat(), ...base.played, ...base.foldedPile];
  const take = (rank: Rank) => pool.splice(pool.findIndex((c) => c.rank === rank), 1)[0]!;
  const hands: Card[][] = Array.from({ length: n }, () => []);
  for (const r of ['3', '2', 'A', '5'] as Rank[]) hands[humanSeat]!.push(take(r));
  for (let s = 0; s < n; s++) if (s !== humanSeat) for (const r of ['9', '8', '6', '10'] as Rank[]) hands[s]!.push(take(r));
  return {
    ...base,
    marbles,
    hands,
    drawPile: pool,
    played: [],
    foldedPile: [],
    phase: 'play',
    round: {
      ...base.round,
      dealer: (humanSeat - 1 + n) % n,
      leader: humanSeat,
      passes: Array.from({ length: n }, () => null),
      passTimedOut: Array.from({ length: n }, () => false),
      lastActor: null,
    },
    turn: { seat: humanSeat, number: 0, last: null },
  };
}
