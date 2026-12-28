// Hard bot — bot-levels spec §2.2, RULES.md R-15.5 ("short look-ahead search"). Pure and synchronous, like Easy and
// Medium: it sees only its own SeatView (own hand, public board, hand counts, face-up played cards), its legalMoves and
// its own rng (R-5.4). Never imports State.
import { listLegalMoves, type BoardView, type Card, type Marble, type Move, type Rng, type SeatView } from '../engine/index';
import type { BotAction } from './easy';
import { mediumDecide, passTargetOf, pickBest, scoredMoves, spendOrder, SPLIT_CAP, topScored, type Scored } from './medium';
import { scoreBoard, worth } from './score';
import { killChances } from './threat';

/** bot-levels §2.2 pruning: at most this many candidate moves per turn (Medium's top 12). */
export const HARD_TOP = 12;
/** bot-levels §2.2 pruning: at most this many follow-ups kept per candidate (the best by the shared score). */
export const HARD_FOLLOW = 12;

/**
 * bot-levels §4: the most positions one Hard decision scores (every shared-score call: the first ply, every follow-up
 * scored whether kept or not, and the pass's probes). A node count, never a clock, so the choice is the same on any
 * device; sized so the worst stored position stays well under the 100 ms ceiling (plan Task 4.4).
 */
export const HARD_NODE_CAP = 1_000;

/** bot-levels §2.2 2v2: extra worth of killing an opponent marble 1–13 behind a teammate's lead marble (× the lead's worth). */
export const LEAD_GUARD = 0.5;
/** bot-levels §2.2 2v2: cost of leaving an own marble on a teammate's Starter Spot while it has marbles in base (× its worth). */
export const STARTER_BLOCK = 0.5;
/** Forward reach of a threat (A … K), as the shared score's danger term. */
const REACH = 13;

/**
 * bot-levels §2.2 (approved 2026-12-11): Hard's score of a board, the shared score without the danger term for its own
 * marbles, since the threat model's expected loss prices them (the danger is counted once).
 */
export const hardScore = (b: BoardView, seat: number): number => scoreBoard(b, seat, { noDangerFor: seat });

/**
 * One candidate of the own-hand plan: Medium's move (picked by Medium's score, §2.2 pruning), with `score` Hard's own
 * score of the board after it, plus its best follow-ups by Hard's score, best first.
 */
export interface PlanStep extends Scored {
  follow: Scored[];
}

/** One card per rank of `rest` (a second card of the same rank gives the same boards), split into 7s and the rest. */
function followCards(rest: readonly Card[]): { plain: Card[]; sevens: Card[] } {
  const seen = new Set<string>();
  const cards = rest.filter((c) => !seen.has(c.rank) && seen.add(c.rank));
  return { plain: cards.filter((c) => c.rank !== '7'), sevens: cards.filter((c) => c.rank === '7') };
}

/** The moves `cards` give `seat` on `next` (asked of the engine one card at a time), at most `budget`, in list order. */
function movesOf(next: SeatView, seat: number, cards: readonly Card[], budget: number): Move[] {
  const out: Move[] = [];
  for (const c of cards) {
    if (out.length >= budget) break;
    const one: SeatView = { ...next, hands: next.hands.map((h, i) => (i === seat ? [c] : h)) };
    out.push(...listLegalMoves(one, seat).slice(0, budget - out.length));
  }
  return out;
}

/**
 * bot-levels §2.2 own-hand plan (2 own turns): Medium's top 12 moves; for each, the moves the rest of its own hand
 * then has on the board after it (its next turn, others' moves not guessed), scored the same way, top 12 kept.
 * A win or loss on the first move, or no card left, gives no follow-up. Reads only its own hand and the board (R-5.4).
 *
 * bot-levels §4: every position scored counts against HARD_NODE_CAP, follow-ups kept or not, and each kept candidate's
 * second scoring (Hard's own score, §2.2). Cheap ones go first:
 * after the first ply, every candidate's follow-ups without a 7 (one card per rank, an even share of the budget each); then what is left goes to the
 * 7's splits (often hundreds, R-10.7), best candidate first, at most SPLIT_CAP each, in list order. A 7 is listed only
 * while budget is left. Same position → same nodes → same choice.
 */
export function hardPlan(view: SeatView, seat: number, legalMoves: readonly Move[]): PlanStep[] {
  const own = view.hands[seat];
  const hand = Array.isArray(own) ? own : [];
  const first = scoredMoves(view, seat, legalMoves);
  const top = topScored(first, HARD_TOP);
  let left = HARD_NODE_CAP - first.length - top.length;
  const steps = top.map((y) => {
    const x: Scored = { ...y, score: hardScore(y.after, seat) };
    const rest = hand.filter((c) => c.id !== x.m.cardId);
    const open = rest.length > 0 && Number.isFinite(x.score);
    const next: SeatView = { ...view, ...x.after, hands: view.hands.map((h, j) => (j === seat ? rest : h)) };
    return { x, next, cards: followCards(open ? rest : []), moves: [] as Move[] };
  });
  steps.forEach((st, i) => {
    // An even share of what is left, so every candidate gets its cheap follow-ups; unused budget passes on (R4).
    st.moves = movesOf(st.next, seat, st.cards.plain, Math.max(0, Math.floor(left / (steps.length - i))));
    left -= st.moves.length;
  });
  for (const st of steps) {
    const extra = movesOf(st.next, seat, st.cards.sevens, Math.min(SPLIT_CAP, Math.max(0, left)));
    st.moves.push(...extra);
    left -= extra.length;
  }
  const byHard = (b: BoardView) => hardScore(b, seat);
  return steps.map(({ x, next, moves }) => ({ ...x, follow: topScored(scoredMoves(next, seat, moves, byHard), HARD_FOLLOW) }));
}

/** bot-levels §2.2: what `seat` expects to lose on `board` before its next turn (threat model from public cards). */
export function expectedLoss(view: SeatView, seat: number, board: BoardView): number {
  let loss = 0;
  for (const [id, p] of killChances(view, seat, board)) loss += p * worth(board, board.marbles.find((m) => m.id === id)!);
  return loss;
}

const teammatesOf = (view: BoardView, seat: number): number[] =>
  view.team.flatMap((t, o) => (o !== seat && t !== null && t === view.team[seat] ? [o] : []));
const onTrack = (m: Marble): m is Marble & { loc: { kind: 'track'; index: number } } => m.loc.kind === 'track';

/**
 * bot-levels §2.2 team play, on the board after the move (teammates play before its next turn):
 * + LEAD_GUARD × the lead's worth for each opponent marble killed that was 1–13 behind a teammate's lead track marble;
 * − STARTER_BLOCK × its worth for each own marble left on a teammate's Starter Spot while that teammate has a marble in
 * base (the teammate's start would kill it, C-022, or be held back, C-051). 0 in Free-for-All.
 */
export function teamPlay(view: BoardView, seat: number, after: BoardView): number {
  const L = view.board.trackLength;
  let v = 0;
  for (const mate of teammatesOf(view, seat)) {
    const lead = view.marbles.filter((m) => m.owner === mate && onTrack(m)).reduce<Marble | null>((a, m) => (!a || worth(view, m) > worth(view, a) ? m : a), null);
    if (lead && onTrack(lead)) {
      for (const m of view.marbles) {
        if (!onTrack(m) || view.team[m.owner] === view.team[seat]) continue;
        const d = (lead.loc.index - m.loc.index + L) % L;
        const killed = after.marbles.find((x) => x.id === m.id)?.loc.kind === 'base';
        if (d >= 1 && d <= REACH && killed) v += LEAD_GUARD * worth(view, lead);
      }
    }
    if (!after.marbles.some((m) => m.owner === mate && m.loc.kind === 'base')) continue;
    const spot = after.board.starter[mate];
    for (const m of after.marbles) if (m.owner === seat && onTrack(m) && m.loc.index === spot) v -= STARTER_BLOCK * worth(after, m);
  }
  return v;
}

/**
 * A plan step's worth: the score after its best follow-up (or after the move itself when none: last card, win or
 * loss, or no legal follow-up, which would be a burn), minus the threat model's expected loss after the move (§2.2).
 */
function planValue(view: SeatView, seat: number, x: PlanStep, loss: (b: BoardView) => number): number {
  if (!Number.isFinite(x.score)) return x.score;
  const end = x.follow.length > 0 ? x.follow[0]!.score : x.score;
  return end - loss(x.after) + teamPlay(view, seat, x.after);
}

/** expectedLoss for one decision, worked out once per board (two cards of a rank give the same boards). */
function lossCache(view: SeatView, seat: number): (b: BoardView) => number {
  const seen = new Map<string, number>();
  return (b) => {
    const key = b.marbles.map((m) => `${m.id}:${m.loc.kind}:${'index' in m.loc ? m.loc.index : 'slot' in m.loc ? m.loc.slot : ''}`).join('|');
    let v = seen.get(key);
    if (v === undefined) seen.set(key, (v = expectedLoss(view, seat, b)));
    return v;
  };
}

/** `view` as if `who` held only `cards` and it were `who`'s play turn: for asking the engine what those cards could do. */
function probe(view: SeatView, who: number, cards: Card[]): SeatView {
  return {
    ...view,
    phase: 'play',
    result: null,
    hands: view.hands.map((h, i) => (i === who ? cards : Array.isArray(h) ? { count: h.length } : h)),
    turn: { ...view.turn, seat: who },
    round: { ...view.round, folded: view.round.folded.map(() => false) },
  };
}

/**
 * The best one-move score `who` could reach with `cards` on the current board (the board's own score if no move),
 * scoring at most `budget` moves (bot-levels §4), cheap cards before the 7's splits. `who` is `seat` or its pass target,
 * a teammate, so the team score of a board is the same from either side (§2).
 */
function bestWith(view: SeatView, seat: number, who: number, cards: Card[], loss: ((b: BoardView) => number) | null, budget: number): number {
  const value = (b: BoardView, sc: number): number => (loss && Number.isFinite(sc) ? sc - loss(b) : sc);
  // §2.2: with the threat model on (own side), its own danger is the expected loss, not the shared score's term.
  const score = (b: BoardView): number => (loss ? hardScore(b, seat) : scoreBoard(b, seat));
  const p = probe(view, who, cards);
  const { plain, sevens } = followCards(cards);
  const moves = movesOf(p, who, plain, budget);
  moves.push(...movesOf(p, who, sevens, Math.min(SPLIT_CAP, budget - moves.length)));
  const options = topScored(scoredMoves(p, who, moves, score), HARD_TOP);
  return options.length > 0 ? Math.max(...options.map((x) => value(x.after, x.score))) : value(view, score(view));
}

/**
 * bot-levels §2.2 Hard pass (R-6.2.1): each card is worth "what the partner can do with it on the current board"
 * (the best move that one card gives the pass target, team score) minus "what I lose by giving it" (own best move with
 * the whole hand vs. without it, threat model included). Never reads the partner's hand (R-5.4). Ties give the card
 * spent first by Medium's keep order, then the first in hand.
 */
function hardPass(view: SeatView, seat: number, hand: readonly Card[]): Card {
  const target = passTargetOf(view, seat);
  const here = scoreBoard(view, seat);
  let best: { c: Card; v: number } | null = null;
  // bot-levels §4: `here` is one node; each card's two probes share the rest of HARD_NODE_CAP evenly (≤ budget + 1 each).
  const budget = Math.max(0, Math.floor((HARD_NODE_CAP - 1) / hand.length / 2) - 1);
  // Each card's keep-probe reaches mostly the same boards: the threat model runs once per board (R4 finding 2).
  const loss = lossCache(view, seat);
  for (const c of hand) {
    const use = bestWith(view, seat, target, [c], null, budget) - here;
    const keep = bestWith(view, seat, seat, hand.filter((x) => x !== c), loss, budget);
    const v = Number.isNaN(use + keep) ? -Infinity : use + keep;
    if (!best || v > best.v + 1e-9 || (Math.abs(v - best.v) <= 1e-9 && spendOrder(c.rank) > spendOrder(best.c.rank))) best = { c, v };
  }
  return best!.c;
}

/**
 * Hard's decision (R-15.5). Pass phase: the pass above. Play turn: the own-hand plan's first move with the best worth
 * (§2.2); ties as Medium. No legal move: Medium's burn (R-6.4.1). Never folds (R-6.3.7), never votes (R-15.4).
 */
export function hardDecide(view: SeatView, seat: number, legalMoves: Move[], rng: Rng): BotAction | null {
  if (!view.result && view.phase === 'pass') {
    const own = view.hands[seat];
    const hand = Array.isArray(own) ? own : [];
    if (view.round.myPass !== null || hand.length === 0) return null;
    return { kind: 'pass', cardId: hardPass(view, seat, hand).id };
  }
  if (view.result || view.phase !== 'play' || view.turn.seat !== seat || legalMoves.length === 0) {
    return mediumDecide(view, seat, legalMoves, rng);
  }
  const loss = lossCache(view, seat);
  const move = pickBest(hardPlan(view, seat, legalMoves), (x) => planValue(view, seat, x, loss), rng);
  return move ? { kind: 'move', move } : null;
}
