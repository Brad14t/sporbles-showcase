// Medium bot — bot-levels spec §2.1, RULES.md R-15.5 ("simple strategy"). Pure and synchronous, like Easy: it sees
// only its own SeatView (own hand + public board), its legalMoves and its own rng (R-5.4). Never imports State.
import { boardAfter, type BoardView, type Card, type Move, type Rank, type Rng, type SeatView } from '../engine/index';
import type { BotAction } from './easy';
import { scoreBoard } from './score';

/** bot-levels §2.1 / §4: at most this many splits of each 7 are scored, in list order. */
export const SPLIT_CAP = 200;

/** bot-levels §4: Medium scores about this many positions per decision, before the splits of any 7. */
export const BASE_NODES = 200;
/** The most positions one Medium decision scores: ~200, plus SPLIT_CAP for each 7 in hand (counts, never ms). */
export const mediumNodeCap = (sevensInHand: number): number => BASE_NODES + SPLIT_CAP * sevensInHand;

/** Ties are equal within this (scores are sums of small fractions). */
const EPS = 1e-9;

/** Keep order (bot-levels §2.1): Joker, 7, 4, J, A, K; the rest are spent highest face first. Higher = spend first. */
const KEEP: Rank[] = ['JOKER', '7', '4', 'J', 'A', 'K'];
const FACE: Partial<Record<Rank, number>> = { '2': 2, '3': 3, '5': 5, '6': 6, '8': 8, '9': 9, '10': 10, Q: 12 };
export function spendOrder(rank: Rank): number {
  const k = KEEP.indexOf(rank);
  return k >= 0 ? k : 10 + FACE[rank]!;
}

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng.next() * items.length)]!;

/** The moves Medium scores: every move, but only the first SPLIT_CAP splits of each 7 card, in list order. */
export function capSplits(moves: readonly Move[]): Move[] {
  const seen = new Map<string, number>();
  return moves.filter((m) => {
    if (m.type !== 'split7') return true;
    const n = (seen.get(m.cardId) ?? 0) + 1;
    seen.set(m.cardId, n);
    return n <= SPLIT_CAP;
  });
}

/**
 * bot-levels §4 (later.md R3/R4, device-test T2/T3): two cards of the same rank give the same boards, so only the first
 * card of each rank in `hand` is scored. Keeps a multi-deck hand (five 7s, J J Joker Joker) inside the node caps.
 */
export function oneCardPerRank(hand: readonly Card[], moves: readonly Move[]): Move[] {
  const first = new Map<string, string>();
  for (const c of hand) if (!first.has(c.rank)) first.set(c.rank, c.id);
  const keep = new Set(first.values());
  return moves.filter((m) => keep.has(m.cardId));
}

/** One scored candidate: the move, the board after it, its shared score (§2) and its spend order (§2.1). */
export interface Scored {
  m: Move;
  after: BoardView;
  score: number;
  spend: number;
}

/**
 * bot-levels §2.1: every move Medium considers (one card per rank, 7 splits capped, §4), each with the board after it and its score, in
 * list order. C-051: a move that sends a teammate's marble to base is kept only when every move does. `score` is the
 * shared score unless a caller prices its own danger itself (Hard, bot-levels §2.2).
 */
export function scoredMoves(view: SeatView, seat: number, legalMoves: readonly Move[], score: (after: BoardView) => number = (b) => scoreBoard(b, seat)): Scored[] {
  const own = view.hands[seat];
  const hand = Array.isArray(own) ? own : [];
  const rankOf = new Map(hand.map((c) => [c.id, c.rank]));
  const afters = capSplits(oneCardPerRank(hand, legalMoves)).flatMap((m) => {
    const after = boardAfter(view, seat, m);
    return after ? [{ m, after }] : [];
  });
  const mates = new Set(view.team.flatMap((t, o) => (o !== seat && t !== null && t === view.team[seat] ? [o] : [])));
  const onTrack = new Set(view.marbles.filter((x) => mates.has(x.owner) && x.loc.kind === 'track').map((x) => x.id));
  const killsMate = (after: BoardView) => after.marbles.some((x) => onTrack.has(x.id) && x.loc.kind === 'base');
  const clean = afters.filter((a) => !killsMate(a.after));
  return (clean.length > 0 ? clean : afters).map(({ m, after }) => ({
    m,
    after,
    score: score(after),
    spend: spendOrder(rankOf.get(m.cardId) ?? 'JOKER'),
  }));
}

/**
 * The best of `items` by `value`: ties (within EPS) keep the more valuable card (the higher spend order is spent);
 * a last tie is broken by `rng` (botRng, never the game rng).
 */
export function pickBest<T extends { m: Move; spend: number }>(items: readonly T[], value: (x: T) => number, rng: Rng): Move | null {
  let best: Move[] = [];
  let bestScore = -Infinity;
  let bestSpend = -Infinity;
  for (const x of items) {
    const score = value(x);
    // `===` covers ±∞ (a win or a loss), where the difference is NaN.
    const tie = score === bestScore || Math.abs(score - bestScore) <= EPS;
    if (best.length === 0 || (!tie && score > bestScore) || (tie && x.spend > bestSpend)) {
      best = [x.m];
      bestScore = score;
      bestSpend = x.spend;
    } else if (tie && x.spend === bestSpend) {
      best.push(x.m);
    }
  }
  return best.length === 0 ? null : best.length === 1 ? best[0]! : pick(best, rng);
}

/** Hard's pruning (bot-levels §2.2 "Medium's top 12"): the top `k`, best first by score, then spend order, then list order. */
export function topScored(scored: readonly Scored[], k: number): Scored[] {
  const cmp = (a: Scored, b: Scored): number => (a.score === b.score ? 0 : a.score > b.score ? -1 : 1) || b.spend - a.spend;
  return scored
    .map((x, i) => ({ x, i }))
    .sort((a, b) => cmp(a.x, b.x) || a.i - b.i)
    .slice(0, k)
    .map(({ x }) => x);
}

/**
 * One ply (bot-levels §2.1): score the board after each move (shared score, §2) and take the best. Ties keep the
 * more valuable card; a last tie is broken by `rng` (botRng, never the game rng).
 */
function bestMove(view: SeatView, seat: number, legalMoves: readonly Move[], rng: Rng): Move | null {
  return pickBest(scoredMoves(view, seat, legalMoves), (x) => x.score, rng);
}

const STARTERS: Rank[] = ['A', 'K', 'JOKER'];
/** Plain cards: not A, K, 4, 7, J or Joker (bot-levels §2.1). */
const isPlain = (c: Card) => FACE[c.rank] !== undefined;

/** The card to give up: the lowest plain card, else the most spendable one by the keep order; first in hand on ties. */
function leastUseful(cards: readonly Card[]): Card | undefined {
  const plain = cards.filter(isPlain);
  if (plain.length > 0) return plain.reduce((a, c) => (FACE[c.rank]! < FACE[a.rank]! ? c : a));
  return cards.reduce<Card | undefined>((a, c) => (!a || spendOrder(c.rank) > spendOrder(a.rank) ? c : a), undefined);
}

/**
 * R-6.2.2: who `seat` passes to. 2v2 / 2v2v2: the partner. 3v3: the next teammate clockwise in odd rounds,
 * counter-clockwise in even rounds (C-013). Same answer as the engine's passTarget, read from the public view.
 */
export function passTargetOf(view: SeatView, seat: number): number {
  const n = view.settings.playerCount;
  if (view.settings.mode === '3v3') return (seat + (view.round.number % 2 === 1 ? 2 : -2) + n) % n;
  return view.team.findIndex((t, other) => other !== seat && t !== null && t === view.team[seat]);
}

/**
 * bot-levels §2.1 pass (R-6.2.1): if the partner has marbles in base (public board) and Medium holds 2+ starters,
 * pass a starter (the least valuable: K, then A, then Joker); else its lowest plain card. Never its only starter
 * while its own marbles are in base. Reads only its own hand and the board (R-5.4).
 */
function passPick(view: SeatView, seat: number, hand: readonly Card[]): Card {
  const inBase = (owner: number) => view.marbles.some((m) => m.owner === owner && m.loc.kind === 'base');
  const starters = hand.filter((c) => STARTERS.includes(c.rank));
  if (inBase(passTargetOf(view, seat)) && starters.length >= 2) return leastUseful(starters)!;
  const keep = starters.length === 1 && inBase(seat) ? starters[0] : undefined;
  return leastUseful(hand.filter((c) => c !== keep)) ?? hand[0]!;
}

/**
 * Medium's decision (R-15.5): the pass pick in the pass phase; on its play turn the best move by the shared score,
 * or, with no legal move, a burn of its least useful card (R-6.4.1, never while a move exists, R-6.4.2).
 * Never folds (the engine does, R-6.3.7) and never votes (R-15.4).
 */
export function mediumDecide(view: SeatView, seat: number, legalMoves: Move[], rng: Rng): BotAction | null {
  if (view.result || view.phase === 'over') return null;
  const own = view.hands[seat];
  const hand = Array.isArray(own) ? own : [];
  if (view.phase === 'pass') {
    if (view.round.myPass !== null || hand.length === 0) return null;
    return { kind: 'pass', cardId: passPick(view, seat, hand).id };
  }
  if (view.turn.seat !== seat) return null;
  if (legalMoves.length > 0) {
    const move = bestMove(view, seat, legalMoves, rng);
    return move ? { kind: 'move', move } : null;
  }
  const burn = leastUseful(hand);
  return burn ? { kind: 'discard', cardId: burn.id } : null;
}
