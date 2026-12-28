// Hard's threat model — bot-levels spec §2.2, Q3. Pure: reads only the seat's own view (its own hand, the public board,
// hand counts and the face-up played/discarded cards, R-5.4). Never another hand (even with OPEN_HANDS ON, Q2), the
// draw pile or folded cards. Never imports State.
import { boardAfter, listLegalMoves, type BoardView, type Card, type Rank, type SeatView } from '../engine/index';

/** R-5.1: 52 cards + 2 Jokers per deck. */
const PER_DECK: Record<Rank, number> = { A: 4, '2': 4, '3': 4, '4': 4, '5': 4, '6': 4, '7': 4, '8': 4, '9': 4, '10': 4, J: 4, Q: 4, K: 4, JOKER: 2 };
const RANKS = Object.keys(PER_DECK) as Rank[];
const DECK_SIZE = 54;

/** A hand's size from the view; an open hand (OPEN_HANDS ON) is read for its length only (Q2). */
const handCount = (h: SeatView['hands'][number]): number => (Array.isArray(h) ? h.length : h.count);

/**
 * Card counting (Q3): every card of the deck(s) minus `seat`'s own hand minus the face-up played and discarded cards
 * the view shows now (R-5.4). The deck count is read from the public totals (hand counts, draw count, folded count).
 */
export function unseenCards(view: SeatView, seat: number): { total: number; byRank: Map<Rank, number> } {
  const own = view.hands[seat];
  const mine: Card[] = Array.isArray(own) ? own : [];
  const hidden = view.hands.reduce((t, h, i) => (i === seat ? t : t + handCount(h)), 0) + view.drawCount + view.foldedCount;
  const decks = Math.max(1, Math.round((hidden + mine.length + view.played.length) / DECK_SIZE));
  const byRank = new Map<Rank, number>(RANKS.map((r) => [r, PER_DECK[r] * decks]));
  for (const c of [...mine, ...view.played]) byRank.set(c.rank, byRank.get(c.rank)! - 1);
  let total = 0;
  for (const [r, k] of byRank) {
    if (k <= 0) byRank.delete(r);
    else total += k;
  }
  return { total, byRank };
}

/** P(a hidden hand of `h` cards, drawn from `total` unseen cards, holds at least one of `k` given cards). */
export function holdChance(total: number, k: number, h: number): number {
  if (k <= 0 || h <= 0) return 0;
  if (h > total - k) return 1;
  let none = 1;
  for (let i = 0; i < h; i++) none *= (total - k - i) / (total - i);
  return 1 - none;
}

/** Seats that play against `seat`: every other seat in Free-for-All, the other teams' seats in team modes. */
const isOpponent = (view: BoardView, seat: number, other: number): boolean =>
  other !== seat && (view.team[other] === null || view.team[other] !== view.team[seat]);

/** Ranks with which `other` could send each of `seat`'s track marbles on `board` to base, asked of the engine itself. */
function killRanks(view: SeatView, seat: number, other: number, board: BoardView, ranks: Rank[]): Map<string, Set<Rank>> {
  const mine = new Set(board.marbles.filter((m) => m.owner === seat && m.loc.kind === 'track').map((m) => m.id));
  const out = new Map<string, Set<Rank>>();
  const add = (id: string, rank: Rank) => {
    let set = out.get(id);
    if (!set) out.set(id, (set = new Set()));
    set.add(rank);
  };
  for (const rank of ranks) {
    if (rank === '7') {
      for (const id of sevenReach(board, seat, other, mine)) add(id, rank);
      continue;
    }
    // `other` holding one card of this rank, on its own turn, on this board. Nothing else of `view` is read.
    const probe: SeatView = {
      ...view,
      ...board,
      phase: 'play',
      result: null,
      hands: view.hands.map((_, i) => (i === other ? [{ id: `probe-${rank}`, rank, suit: null, deck: 0 }] : { count: 0 })),
      turn: { ...view.turn, seat: other },
      round: { ...view.round, folded: view.round.folded.map(() => false) },
    };
    for (const move of listLegalMoves(probe, other)) {
      // A Jack switch only swaps two marbles (R-10.5) and "do nothing" moves none (R-10.1): neither sends one to base.
      if (move.type === 'switch' || move.type === 'jokerNothing') continue;
      const after = boardAfter(board, other, move);
      if (!after) continue;
      for (const m of after.marbles) if (mine.has(m.id) && m.loc.kind === 'base') add(m.id, rank);
    }
  }
  return out;
}

/** R-9.3: whose marbles `other` moves — its own, and its teammates' with TEAMMATE_CONTROL ON or all its own home. */
function movedOwners(board: BoardView, other: number): Set<number> {
  const mates = board.team.flatMap((t, o) => (o !== other && t !== null && t === board.team[other] ? [o] : []));
  const allHome = board.marbles.every((m) => m.owner !== other || m.loc.kind === 'home');
  return new Set(board.settings.teammateControl || allHome ? [other, ...mates] : [other]);
}

/**
 * Which of `seat`'s track marbles a 7 from `other` can kill (R-10.7.3: every marble a part passes over or lands on).
 * Listing every split is too slow (often 1,000+ per probe), so: a marble `other` moves, 1–7 spaces behind the target,
 * whose part of that length the engine resolves onto it (`boardAfter`: walls, Blockers, R-10.7.4–5). A part that can't
 * land on the target can't pass it either. The rest of the 7 is assumed to fit (R-10.7.1), a slight overstatement.
 */
function sevenReach(board: BoardView, seat: number, other: number, mine: Set<string>): string[] {
  const L = board.board.trackLength;
  const owners = movedOwners(board, other);
  const movers = board.marbles.filter((m) => owners.has(m.owner) && m.loc.kind === 'track');
  const out: string[] = [];
  for (const x of board.marbles) {
    if (!mine.has(x.id) || x.loc.kind !== 'track') continue;
    const at = x.loc.index;
    const hit = movers.some((m) => {
      const d = (at - (m.loc as { index: number }).index + L) % L;
      if (d < 1 || d > 7) return false;
      const after = boardAfter(board, other, { type: 'split7', cardId: 'probe-7', parts: [{ marbleId: m.id, steps: d, goHome: false }] });
      return after?.marbles.find((y) => y.id === x.id)?.loc.kind === 'base';
    });
    if (hit) out.push(x.id);
  }
  return out;
}

/**
 * bot-levels §2.2: for each of `seat`'s track marbles on `board` (the board after its move), the chance one of the
 * opponent seats that play before its next turn holds a card that kills it. Each seat's chance is hypergeometric over
 * its hidden hand count and the unseen cards (card counting, Q3); seats are taken as independent. Folded seats and
 * seats with no cards don't play (R-6.3.7). Marbles with no chance are left out.
 */
export function killChances(view: SeatView, seat: number, board: BoardView): Map<string, number> {
  const { total, byRank } = unseenCards(view, seat);
  const ranks = [...byRank.keys()];
  const n = view.settings.playerCount;
  const safe = new Map<string, number>(); // marble id → P(no later seat kills it)
  for (let k = 1; k < n; k++) {
    const other = (seat + k) % n;
    const h = handCount(view.hands[other]!);
    if (!isOpponent(board, seat, other) || view.round.folded[other] || h === 0) continue;
    for (const [id, set] of killRanks(view, seat, other, board, ranks)) {
      const killers = [...set].reduce((t, r) => t + byRank.get(r)!, 0);
      safe.set(id, (safe.get(id) ?? 1) * (1 - holdChance(total, killers, h)));
    }
  }
  const out = new Map<string, number>();
  for (const [id, p] of safe) if (p < 1) out.set(id, 1 - p);
  return out;
}
