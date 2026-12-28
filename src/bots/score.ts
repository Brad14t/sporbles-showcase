// Shared position score for Medium, Hard and Impossible's leaves (bot-levels spec §2). Pure: reads only the public
// board (settings, board, team, marbles), never a hand, the draw pile or folded cards (R-5.4).
import { checkWin, type BoardView, type Marble } from '../engine/index';

/** Worth of a marble just out of base (on top of the spaces it has travelled). */
const OUT = 8;
/** Extra worth of a marble in home over the last track space (so home always beats the track). */
const HOME = 16;
/** Per home slot: a deeper slot (H4) is worth more than H1. */
const SLOT = 2;
/** Share of a marble's worth lost when an opponent marble sits 1–13 spaces behind it. */
const DANGER = 0.4;
/**
 * Free-for-All: weight of each opponent but the strongest (who counts in full). Any kill counts, the leader's most
 * (bot-levels §2.1 "kill an opponent (the leader first)"; Blake, 2026-12-10). Team modes are unchanged.
 */
export const OTHER_OPPONENT_WEIGHT = 0.5;
/** Forward reach checked for danger: A … K (bot-levels §2 "within 1–13 spaces"). */
const REACH = 13;

/** Seats that play against `seat`: every other seat in Free-for-All, the other teams' seats in team modes. */
const opponentsOf = (view: BoardView, seat: number): number[] =>
  view.team.flatMap((t, other) => (other !== seat && (t === null || t !== view.team[seat]) ? [other] : []));

/** Spaces travelled from the owner's Starter Spot (0 on it). */
const travelled = (view: BoardView, m: Marble & { loc: { kind: 'track' } }): number =>
  (m.loc.index - view.board.starter[m.owner]! + view.board.trackLength) % view.board.trackLength;

/** A marble's progress worth: what it loses if sent back to base. */
export function worth(view: BoardView, m: Marble): number {
  if (m.loc.kind === 'base') return 0;
  if (m.loc.kind === 'home') return view.board.trackLength + HOME + SLOT * m.loc.slot;
  return OUT + travelled(view, m as Marble & { loc: { kind: 'track' } });
}

/** Options for the shared score. */
export interface ScoreOptions {
  /**
   * bot-levels §2.2 / §2.3 (approved 2026-12-11): this seat's own marbles carry no danger term, because the caller
   * prices their risk itself (Hard's threat model, Impossible's exact kill check). Other seats keep theirs.
   */
  noDangerFor?: number;
}

/**
 * One seat's own worth: progress (out of base, distance, home) minus danger. A track marble is in danger when an
 * opponent marble is 1–13 spaces behind it, unless it is on its own Starter Spot (a Blocker, R-8.1). `danger` false
 * leaves the danger term out (bot-levels §2.2, §2.3).
 */
export function seatValue(view: BoardView, seat: number, danger = true): number {
  const L = view.board.trackLength;
  const opp = new Set(opponentsOf(view, seat));
  const threats = view.marbles.filter((m) => opp.has(m.owner) && m.loc.kind === 'track').map((m) => (m.loc as { index: number }).index);
  let v = 0;
  for (const m of view.marbles) {
    if (m.owner !== seat) continue;
    const w = worth(view, m);
    v += w;
    if (!danger || m.loc.kind !== 'track' || m.loc.index === view.board.starter[seat]) continue;
    const at = m.loc.index;
    if (threats.some((t) => {
      const d = (at - t + L) % L;
      return d >= 1 && d <= REACH;
    })) v -= DANGER * w;
  }
  return v;
}

/**
 * bot-levels §2: the position from `seat`'s side. Own side winning = +∞, another side winning = −∞ (R-12.1, R-12.2).
 * Team modes: own team's total (teammates count like own) minus the best other team's. Free-for-All: own worth minus
 * the strongest opponent's, minus OTHER_OPPONENT_WEIGHT × each other opponent's (Blake, 2026-12-10).
 */
export function scoreBoard(view: BoardView, seat: number, opts: ScoreOptions = {}): number {
  const win = checkWin(view);
  if (win) return (win.kind === 'seat' ? win.seat === seat : win.seats.includes(seat)) ? Infinity : -Infinity;
  const sides = new Map<string, number>();
  view.team.forEach((t, s) => {
    const key = t === null ? `s${s}` : `t${t}`;
    sides.set(key, (sides.get(key) ?? 0) + seatValue(view, s, s !== opts.noDangerFor));
  });
  const mine = view.team[seat] === null ? `s${seat}` : `t${view.team[seat]}`;
  let best = -Infinity;
  let total = 0;
  for (const [key, v] of sides) {
    if (key === mine) continue;
    total += v;
    if (v > best) best = v;
  }
  const others = view.team[seat] === null ? OTHER_OPPONENT_WEIGHT * (total - best) : 0;
  return sides.get(mine)! - best - others;
}
