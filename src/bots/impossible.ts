// Impossible bot — bot-levels spec §2.3, RULES.md R-15.5 ("deep search, sees every hand and the deck order"). Pure and
// synchronous. The only bot level that takes the full State (spec §3): it runs where the State already is, the Room DO
// online and the phone offline, and returns only a BotAction, so nothing it reads leaves that place (R-5.4).
// It never reads other seats' pending pass picks (they are blanked first, Q4) and never gets the game rng: the search
// plays moves with a throwaway rng, and the only randomness it draws is one botRng tie-break.
import { applyMove, boardAfter, checkWin, createSeededRng, discard, listLegalMoves, viewFor, type BoardView, type Card, type Move, type Rng, type State } from '../engine/index';
import type { BotAction } from './easy';
import { capSplits, mediumDecide, passTargetOf, pickBest, scoredMoves, spendOrder, topScored } from './medium';
import { OTHER_OPPONENT_WEIGHT, scoreBoard, seatValue, worth } from './score';

/**
 * bot-levels §4: the most positions one Impossible decision counts. A position is counted for every move listed at a
 * searched node (all of them, so a long list of 7 splits costs what it takes to list), for every root move scored, and
 * for every root move played out for the deeper plies. A node count, never a clock: the same position gives the same
 * choice on any device. Sized by measurement so the worst stored position stays under the 200 ms flag, cold first call
 * included (Blake, 2026-12-10: the spec's 20,000 can't fit with applyMove; plan Task 5.3 has the numbers).
 */
export const IMPOSSIBLE_NODE_CAP = 2_000;

/** bot-levels §2.3 / §4: plies past the first search only Medium's top 12 root moves (as Hard prunes, §2.2). */
export const IMPOSSIBLE_TOP = 12;

/** One root option and its searched value, from the deciding seat's side. */
export interface SearchOption {
  m: Move;
  spend: number;
  value: number;
}

export interface SearchResult {
  /**
   * The root moves (one card per rank, 7 splits capped, C-051 filter), valued by the deepest finished iteration: every
   * root move at depth 1, Medium's top IMPOSSIBLE_TOP once a deeper iteration has finished.
   */
  options: SearchOption[];
  /** Plies of the deepest finished iteration (1 = the root moves scored as Medium does). */
  depth: number;
  /** True when that iteration reached the end of the round (or a win) on every line: nothing deeper to search. */
  complete: boolean;
  /** Positions counted (bot-levels §4). */
  nodes: number;
}

/**
 * bot-levels §2: the shared score (`scoreBoard`) for every seat at once, worked out from one pass of `seatValue` per
 * seat. Equal to `scoreBoard(view, k)` for each k; the search needs every seat's score at a Free-for-All leaf (max-n).
 */
export function scoreAll(view: BoardView): number[] {
  const n = view.team.length;
  const win = checkWin(view);
  if (win) return view.team.map((_, k) => ((win.kind === 'seat' ? win.seat === k : win.seats.includes(k)) ? Infinity : -Infinity));
  const values = view.team.map((_, k) => seatValue(view, k));
  const key = (k: number) => (view.team[k] === null ? `s${k}` : `t${view.team[k]}`);
  const sides = new Map<string, number>();
  for (let k = 0; k < n; k++) sides.set(key(k), (sides.get(key(k)) ?? 0) + values[k]!);
  return view.team.map((t, k) => {
    const mine = key(k);
    let best = -Infinity;
    let total = 0;
    for (const [other, v] of sides) {
      if (other === mine) continue;
      total += v;
      if (v > best) best = v;
    }
    return sides.get(mine)! - best - (t === null ? OTHER_OPPONENT_WEIGHT * (total - best) : 0);
  });
}

/** Q4 / R-5.4: the State as Impossible may read it: every other seat's pending pass pick blanked. */
function blind(s: State, seat: number): State {
  return {
    ...s,
    round: { ...s.round, passes: s.round.passes.map((p, i) => (i === seat ? p : null)), passTimedOut: s.round.passTimedOut.map(() => false) },
  };
}

/** A fresh throwaway rng for each simulated card: elimination rolls only label kills (R-15.1), and the search stops before any deal. */
const throwaway = (): Rng => createSeededRng(0);

/** The node budget (bot-levels §4). `take` fails, and leaves the budget empty, once a list would pass the cap. */
// Exported for tests only (later.md, device-test T1).
export class Budget {
  used = 0;
  constructor(readonly cap: number) {}
  take(k: number): boolean {
    if (this.used + k > this.cap) {
      this.used = this.cap;
      return false;
    }
    this.used += k;
    return true;
  }
}

/** Thrown inside an iteration when the budget runs out; the iteration is dropped. */
const OUT = Symbol('impossible: node cap');

/** One move per rank of card (two cards of a rank give the same boards): the first card of each rank in hand. */
function oneCardPerRank(s: State, seat: number, moves: readonly Move[]): Move[] {
  const firstOfRank = new Map<string, string>();
  for (const c of s.hands[seat] ?? []) if (!firstOfRank.has(c.rank)) firstOfRank.set(c.rank, c.id);
  const keep = new Set(firstOfRank.values());
  return moves.filter((m) => keep.has(m.cardId));
}

/**
 * The positions after each choice of the seat to move: its legal moves (7 splits capped as Medium, one card per rank),
 * or, with none, a burn of each rank it holds (R-6.4.1). The engine settles the rest (folds, round end, R-6.3.7, R-6.5).
 */
function children(s: State, budget: Budget): State[] {
  const seat = s.turn.seat;
  const listed = listLegalMoves(s, seat);
  if (listed.length > 0) {
    if (!budget.take(listed.length)) throw OUT;
    return oneCardPerRank(s, seat, capSplits(listed)).flatMap((m) => {
      const r = applyMove(s, seat, m, throwaway());
      return r.ok ? [r.state] : [];
    });
  }
  // A burn changes no board; one per rank is enough. The engine's discard is the same throwAway applyMove's turn uses.
  const ranks = new Map<string, string>();
  for (const c of s.hands[seat] ?? []) if (!ranks.has(c.rank)) ranks.set(c.rank, c.id);
  if (!budget.take(ranks.size)) throw OUT;
  return [...ranks.values()].flatMap((cardId) => {
    const r = discardOf(s, seat, cardId);
    return r ? [r] : [];
  });
}

/** R-6.4.1: a burn, through the engine. */
const discardOf = (s: State, seat: number, cardId: string): State | null => {
  const r = discard(s, seat, cardId, throwaway());
  return r.ok ? r.state : null;
};

/**
 * bot-levels §2.3 (approved 2026-12-11): the exact kill check at a Free-for-All leaf. On `board`, the seats after
 * `mover` up to `root`'s next turn were not searched on this line; for each that is an opponent, not folded and holding
 * cards (R-6.3.7), every move its real hand gives (one card per rank, 7 splits capped) is tried, and each of `root`'s
 * track marbles one of them sends to base costs its full worth. Returns the sum. Moves listed count against `budget`.
 */
export function unsearchedLoss(s: State, board: BoardView, mover: number, root: number, budget?: Budget): number {
  const n = s.settings.playerCount;
  const mine = new Set(board.marbles.filter((m) => m.owner === root && m.loc.kind === 'track').map((m) => m.id));
  const lost = new Set<string>();
  for (let k = 1; k < n && mine.size > lost.size; k++) {
    const o = (mover + k) % n;
    if (o === root) break;
    if ((s.team[o] !== null && s.team[o] === s.team[root]) || s.round.folded[o] || (s.hands[o] ?? []).length === 0) continue;
    const probe: State = { ...s, marbles: board.marbles, phase: 'play', result: null, turn: { ...s.turn, seat: o } };
    const listed = listLegalMoves(probe, o);
    if (budget && !budget.take(listed.length)) throw OUT;
    for (const m of oneCardPerRank(probe, o, capSplits(listed))) {
      // A Jack switch only swaps (R-10.5) and "do nothing" moves nothing (R-10.1): neither sends a marble to base.
      if (m.type === 'switch' || m.type === 'jokerNothing') continue;
      const after = boardAfter(probe, o, m);
      if (!after) continue;
      for (const x of after.marbles) if (mine.has(x.id) && x.loc.kind === 'base') lost.add(x.id);
    }
  }
  let loss = 0;
  for (const m of board.marbles) if (lost.has(m.id)) loss += worth(board, m);
  return loss;
}

/** A leaf: every seat's score on the board after one choice of the seat to move. */
interface Leaf {
  v: number[];
  b: BoardView;
  /** The round ends with this choice (the last card held): `v` stands, no exact kill check (§2.3, Blake 2026-12-11). */
  end?: boolean;
}

/** The search, from `root`'s side. `cut` is set when a line was stopped by depth before the round's end. */
// Exported for tests only (later.md, device-test T1).
export class Search {
  cut = false;
  constructor(
    readonly root: number,
    readonly round: number,
    readonly budget: Budget,
    /**
     * Free-for-All lines already played out, shared by the iterations of one decision (bot-levels §2.3, §4): each
     * position is made, and counted, once; a deeper iteration walks the same objects. Same results as remaking them.
     */
    readonly lines: { reply: Map<State, State | null>; kids: Map<State, State[]> } = { reply: new Map(), kids: new Map() },
  ) {}

  /** The round is over (a new deal, so a reshuffle may follow), or the game is: nothing past here is searched (§2.3). */
  terminal(s: State): boolean {
    return !!s.result || s.phase !== 'play' || s.round.number !== this.round;
  }

  /**
   * The last ply: every seat's score after each choice of the seat to move. Leaves are only scored, so the board after
   * each move (boardAfter: the same board applyMove makes, engine-board-after addendum) is enough; a burn changes no
   * board. Counts the moves listed, like `children`. Marks the iteration cut unless the round ends with this card.
   */
  leaves(s: State): Leaf[] {
    const seat = s.turn.seat;
    const listed = listLegalMoves(s, seat);
    const goesOn = s.hands.reduce((a, h) => a + h.length, 0) > 1;
    if (listed.length === 0) {
      if (!this.budget.take(1)) throw OUT;
      if (goesOn) this.cut = true;
      return [{ v: scoreAll(s), b: s, end: !goesOn }];
    }
    if (!this.budget.take(listed.length)) throw OUT;
    const out: Leaf[] = [];
    for (const m of oneCardPerRank(s, seat, capSplits(listed))) {
      const b = boardAfter(s, seat, m);
      if (b) out.push({ v: scoreAll(b), b, end: !goesOn });
    }
    if (goesOn && out.some((x) => x.v.every(Number.isFinite))) this.cut = true; // a win ends its line
    return out;
  }

  /**
   * bot-levels §2.3: the root's value at a Free-for-All leaf: the shared score without its own danger term, minus the
   * exact kill check of the seats after `mover` (`unsearchedLoss`). A win or loss stands as it is. A leaf that ends the
   * round keeps the shared score, danger term included, like a line that reaches `terminal`: the next round is dealt
   * fresh, so the kill check doesn't apply (Blake, 2026-12-11).
   */
  exact(s: State, x: Leaf, mover: number): number[] {
    if (x.end || !Number.isFinite(x.v[this.root]!)) return x.v;
    const v = [...x.v];
    v[this.root] = scoreBoard(x.b, this.root, { noDangerFor: this.root }) - unsearchedLoss(s, x.b, mover, this.root, this.budget);
    return v;
  }

  /**
   * The root's own last ply in Free-for-All: its best leaf by `exact`. The loss is never negative, so the score without
   * danger bounds each leaf from above: leaves are checked best bound first, stopping once no bound can beat the best
   * found (the same choice as checking every one, first on ties, at a fraction of the cost).
   */
  rootLeaf(s: State, xs: Leaf[]): number[] {
    const bound = xs.map((x) => (!x.end && Number.isFinite(x.v[this.root]!) ? scoreBoard(x.b, this.root, { noDangerFor: this.root }) : x.v[this.root]!));
    const order = xs.map((_, i) => i).sort((a, b) => (bound[b]! > bound[a]! ? 1 : bound[b]! < bound[a]! ? -1 : a - b));
    let best: number[] | null = null;
    let bestAt = -1;
    for (const i of order) {
      if (best && (bound[i]! < best[this.root]! || (bound[i] === best[this.root] && i > bestAt))) break;
      const v = this.exact(s, xs[i]!, this.root);
      if (!best || v[this.root]! > best[this.root]! || (v[this.root] === best[this.root] && i < bestAt)) [best, bestAt] = [v, i];
    }
    return best!;
  }

  /** Team modes: alpha-beta on the team score; the root's team maximises, every other team minimises (fail-soft). */
  alphaBeta(s: State, depth: number, alpha: number, beta: number): number {
    if (this.terminal(s)) return scoreAll(s)[this.root]!;
    if (depth === 0) {
      this.cut = true;
      return scoreAll(s)[this.root]!;
    }
    const max = s.team[s.turn.seat] === s.team[this.root];
    if (depth === 1) {
      const values = this.leaves(s).map((x) => x.v[this.root]!);
      if (values.length === 0) return scoreAll(s)[this.root]!;
      return max ? Math.max(...values) : Math.min(...values);
    }
    const kids = children(s, this.budget);
    if (kids.length === 0) return scoreAll(s)[this.root]!;
    let best = max ? -Infinity : Infinity;
    for (const k of kids) {
      const v = this.alphaBeta(k, depth - 1, alpha, beta);
      if (max) {
        if (v > best) best = v;
        if (best > alpha) alpha = best;
      } else {
        if (v < best) best = v;
        if (best < beta) beta = best;
      }
      if (alpha >= beta) break;
    }
    return best;
  }

  /**
   * bot-levels §2.3 (approved 2026-12-11): an opponent's single best reply in Free-for-All. Every choice of its real
   * hand is scored on the board after it (boardAfter, counted as `leaves` does) by its own shared score, and only the
   * best (first on ties) is played with applyMove (counted). With no move, it burns its first card (R-6.4.1): a burn
   * changes no board, so any card gives the same line. Null when the engine refuses or the seat holds no card (never expected).
   */
  reply(s: State): State | null {
    const known = this.lines.reply.get(s);
    if (known !== undefined) return known;
    const next = this.bestReply(s);
    this.lines.reply.set(s, next);
    return next;
  }

  private bestReply(s: State): State | null {
    const seat = s.turn.seat;
    const listed = listLegalMoves(s, seat);
    if (listed.length === 0) {
      const card = s.hands[seat]?.[0];
      // No card: no reply (later.md, device-test T1). Unreachable in play (the engine skips an empty hand, R-6.3.7).
      if (!card) return null;
      if (!this.budget.take(1)) throw OUT;
      return discardOf(s, seat, card.id);
    }
    if (!this.budget.take(listed.length + 1)) throw OUT;
    let best: Move | null = null;
    let bestScore = -Infinity;
    for (const m of oneCardPerRank(s, seat, capSplits(listed))) {
      const b = boardAfter(s, seat, m);
      if (!b) continue;
      const v = scoreAll(b)[seat]!;
      if (best === null || v > bestScore) [best, bestScore] = [m, v];
    }
    if (!best) return null;
    const r = applyMove(s, seat, best, throwaway());
    return r.ok ? r.state : null;
  }

  /**
   * Free-for-All: max-n. The root seat picks the child best for itself (first on ties); every opponent plays only its
   * single best reply (`reply`, §2.3), so the search reaches the root's own next turn. Returns every seat's score.
   */
  maxN(s: State, depth: number): number[] {
    if (this.terminal(s)) return scoreAll(s);
    if (depth === 0) {
      this.cut = true;
      return scoreAll(s);
    }
    const mover = s.turn.seat;
    const pick = (vs: number[][]): number[] => vs.reduce((a, v) => (v[mover]! > a[mover]! ? v : a), vs[0]!);
    if (depth === 1) {
      const xs = this.leaves(s);
      if (xs.length === 0) return scoreAll(s);
      if (mover === this.root) return this.rootLeaf(s, xs);
      // An opponent picks by its own score (first on ties); only that leaf gets the root's exact kill check (§2.3).
      const chosen = xs.reduce((a, x) => (x.v[mover]! > a.v[mover]! ? x : a), xs[0]!);
      return this.exact(s, chosen, mover);
    }
    if (mover !== this.root) {
      const next = this.reply(s);
      return next ? this.maxN(next, depth - 1) : scoreAll(s);
    }
    let kids = this.lines.kids.get(s);
    if (!kids) this.lines.kids.set(s, (kids = children(s, this.budget)));
    if (kids.length === 0) return scoreAll(s);
    return pick(kids.map((k) => this.maxN(k, depth - 1)));
  }
}

/**
 * bot-levels §2.3: iterative deepening from the root moves to the end of the round, stopped by IMPOSSIBLE_NODE_CAP.
 * Depth 1 is Medium's one ply (shared score of the board after each move); each deeper iteration takes Medium's top
 * IMPOSSIBLE_TOP root moves and plays every seat's real hand with applyMove on the (blinded) State. An iteration cut short by the cap is dropped and the last finished one
 * stands, so the same position always gives the same values.
 */
export function impossibleSearch(state: State, seat: number, legalMoves: readonly Move[]): SearchResult {
  const s = blind(state, seat);
  const budget = new Budget(IMPOSSIBLE_NODE_CAP);
  // Depth 1: Medium's scoring of every root move (7 splits capped, C-051 filter), one card per rank.
  const rootMoves = capSplits(oneCardPerRank(s, seat, legalMoves));
  const scored = scoredMoves(viewFor(s, seat), seat, rootMoves);
  budget.take(rootMoves.length); // every one is made (boardAfter), even those the C-051 filter then drops
  let options: SearchOption[] = scored.map((x) => ({ m: x.m, spend: x.spend, value: x.score }));
  // R-12.1: a move that wins now beats any line that wins later, though both are +∞ (a deeper search finds those).
  const winsNow = new Set(scored.filter((x) => x.score === Infinity).map((x) => x.m));
  const result = (depth: number, complete: boolean): SearchResult => ({
    options: winsNow.size > 0 ? options.filter((o) => winsNow.has(o.m)) : options,
    depth,
    complete,
    nodes: budget.used,
  });
  if (options.length === 0) return result(1, true);

  // Deeper plies: Medium's top IMPOSSIBLE_TOP root moves only, each played out once with applyMove (counted).
  const top = topScored(scored, IMPOSSIBLE_TOP);
  if (!budget.take(top.length)) return result(1, false);
  const after = top.map((x) => {
    const r = applyMove(s, seat, x.m, throwaway());
    return r.ok ? r.state : null;
  });
  let deep: SearchOption[] = top.map((x) => ({ m: x.m, spend: x.spend, value: x.score }));
  const maxDepth = s.hands.reduce((a, h) => a + h.length, 0); // each turn spends a card (or folds a hand)
  const ffa = s.team[seat] === null;
  const EPS = 1e-9;
  let complete = maxDepth <= 1 || after.every((a) => !a || a.result || a.phase !== 'play' || a.round.number !== s.round.number);
  let depth = 1;
  const lines = { reply: new Map<State, State | null>(), kids: new Map<State, State[]>() };
  for (let d = 2; d <= maxDepth && !complete; d++) {
    const search = new Search(seat, s.round.number, budget, lines);
    // Best first from the last iteration (stable), so alpha-beta cuts early.
    const order = deep.map((_, i) => i).sort((a, b) => (deep[b]!.value > deep[a]!.value ? 1 : deep[b]!.value < deep[a]!.value ? -1 : a - b));
    const values = deep.map((o) => o.value);
    let best = -Infinity;
    try {
      for (const i of order) {
        const a = after[i];
        if (!a) continue;
        if (ffa) values[i] = search.maxN(a, d - 1)[seat]!;
        else {
          // Fail-soft just under the best so far: a worse move comes back below it (never a false tie, §2.1 ties).
          const alpha = best === -Infinity ? -Infinity : best === Infinity ? Number.MAX_VALUE : best - 2 * EPS;
          values[i] = search.alphaBeta(a, d - 1, alpha, Infinity);
        }
        if (values[i]! > best) best = values[i]!;
      }
    } catch (e) {
      if (e !== OUT) throw e;
      break;
    }
    deep = deep.map((o, i) => ({ ...o, value: values[i]! }));
    options = deep;
    depth = d;
    complete = !search.cut;
  }
  return result(depth, complete);
}

/** `s` as if `who` held only `cards` and it were `who`'s play turn: for asking the engine what those cards could do. */
function probe(s: State, who: number, cards: readonly Card[]): State {
  return {
    ...s,
    phase: 'play',
    result: null,
    hands: s.hands.map((_, i) => (i === who ? [...cards] : [])),
    turn: { ...s.turn, seat: who },
    round: { ...s.round, folded: s.round.folded.map(() => false) },
  };
}

/**
 * The best `seat`'s side can reach on the current board when `who` (`seat` or its pass target, a teammate) plays its
 * next two turns from `cards`: a move, then the best follow-up from the rest (others' moves not guessed). Team score
 * (§2), so it is the same from either seat. Counts every move listed against `budget`; once a list would pass it, the
 * pairs found so far stand (same position → same nodes → same value).
 */
function bestTwo(s: State, seat: number, who: number, cards: readonly Card[], budget: Budget): number {
  const score = (b: BoardView) => scoreAll(b)[seat]!;
  let best = score(s);
  const first = probe(s, who, cards);
  const listed = listLegalMoves(first, who);
  if (!budget.take(listed.length)) return best;
  for (const m of oneCardPerRank(first, who, capSplits(listed))) {
    const after = boardAfter(first, who, m);
    if (!after) continue;
    let v = score(after);
    const rest = cards.filter((c) => c.id !== m.cardId);
    if (Number.isFinite(v) && rest.length > 0) {
      const next = probe({ ...first, marbles: after.marbles }, who, rest);
      const follow = listLegalMoves(next, who);
      if (!budget.take(follow.length)) return Math.max(best, v);
      for (const f of oneCardPerRank(next, who, capSplits(follow))) {
        const end = boardAfter(next, who, f);
        if (end) v = Math.max(v, score(end));
      }
    }
    best = Math.max(best, v);
  }
  return best;
}

/**
 * bot-levels §2.3 Impossible pass (R-6.2.1): it knows the partner's hand, so each card is worth what it adds to the
 * partner's next two turns (partner's hand with the card vs without) plus what it keeps for its own next two turns
 * (its hand without the card). The partner's own pending pick is never read (Q4): its whole dealt hand counts.
 * IMPOSSIBLE_NODE_CAP is shared evenly by the probes. Ties give the card spent first by Medium's keep order, then the
 * first in hand.
 */
function impossiblePass(s: State, seat: number, hand: readonly Card[]): Card {
  const target = passTargetOf(viewFor(s, seat), seat);
  const partner = s.hands[target] ?? [];
  const firstOfRank = hand.filter((c, i) => hand.findIndex((x) => x.rank === c.rank) === i);
  const share = Math.floor(IMPOSSIBLE_NODE_CAP / (2 * firstOfRank.length + 1));
  const base = bestTwo(s, seat, target, partner, new Budget(share));
  let best: { c: Card; v: number } | null = null;
  for (const c of firstOfRank) {
    // R5 finding 1: a team that already wins (base +∞) gains nothing from the card, not ∞ − ∞ = NaN.
    const withCard = bestTwo(s, seat, target, [...partner, c], new Budget(share));
    const use = withCard === base ? 0 : withCard - base;
    const keep = bestTwo(s, seat, seat, hand.filter((x) => x !== c), new Budget(share));
    const v = Number.isNaN(use + keep) ? -Infinity : use + keep;
    // `===` covers ±∞ ties, where the difference is NaN (as pickBest).
    const tie = best !== null && (v === best.v || Math.abs(v - best.v) <= 1e-9);
    if (!best || (!tie && v > best.v) || (tie && spendOrder(c.rank) > spendOrder(best.c.rank))) best = { c, v };
  }
  return best!.c;
}

/**
 * Impossible's decision (R-15.5). Pass phase: the pass above, with the partner's hand known. Play turn: the search's
 * best root move; ties keep the more valuable card, a last tie is broken by `rng` (botRng, never the game rng).
 * No legal move: Medium's burn (R-6.4.1, never while a move exists, R-6.4.2). Never folds (R-6.3.7), never votes (R-15.4).
 */
export function impossibleDecide(state: State, seat: number, legalMoves: Move[], rng: Rng): BotAction | null {
  const s = blind(state, seat);
  if (s.result || s.phase === 'over') return null;
  if (s.phase === 'pass') {
    const hand = s.hands[seat] ?? [];
    if (s.round.passes[seat] !== null || hand.length === 0) return null;
    return { kind: 'pass', cardId: impossiblePass(s, seat, hand).id };
  }
  if (s.turn.seat !== seat || legalMoves.length === 0) return mediumDecide(viewFor(s, seat), seat, legalMoves, rng);
  const move = pickBest(impossibleSearch(s, seat, legalMoves).options, (o) => o.value, rng);
  return move ? { kind: 'move', move } : null;
}
