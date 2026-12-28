// Applies one legal move — RULES.md R-6.4.4, R-7.7, §10.
import { eliminationChance, rollKill } from './elimination';
import { kill, setLocation } from './effects';
import { findLegalMove, startTarget } from './legal';
import { marbleById } from './query';
import type { Rng } from './rng';
import { applySevenPart } from './seven';
import { countKills } from './stats';
import { advanceTurn } from './turn';
import { checkWin } from './win';
import type { BoardView, GameEvent, KillEvent, Location, Move, Result, State } from './types';
import { walk } from './walk';

/** One marble that moves, for previews (addendum A2): where from, where to, and every location on the way. */
export type MarbleStep = { marbleId: string; from: Location; to: Location; path: Location[]; part: number | null };
type Step<S extends BoardView> = { state: S; kills: string[]; path: Location[] };
/** A board event before `applyMove` adds the seat that played and the elimination roll (R-15.1). */
export type BoardEvent =
  | Omit<KillEvent, 'attackerSeat' | 'eliminated' | 'eliminationType'>
  | Extract<GameEvent, { type: 'enterHome' }>;
type Resolved<S extends BoardView> = { state: S; kills: string[]; events: BoardEvent[]; steps: MarbleStep[] };

/** A normal-card walk: only the marble landed on is killed (R-7.5, R-7.6, R-10.6). */
function resolveWalk<S extends BoardView>(s: S, marbleId: string, steps: number, dir: 'fwd' | 'back', goHome?: boolean): Step<S> {
  const w = walk(s, marbleId, steps, dir, 'normal', goHome ? { goHome: true } : {});
  if (!w.ok) throw new Error(`resolveBoard: ${w.reason}`);
  let next = s;
  const kills: string[] = [];
  if (w.landedOn) {
    next = kill(next, w.landedOn);
    kills.push(w.landedOn);
  }
  return { state: setLocation(next, marbleId, w.end), kills, path: w.path };
}

/**
 * Events for one step of a card, in order: kills along the way, then entering home (R-7.8, R-10.7.7).
 * Each kill records where the victim died and whether the attacker ended on that space
 * (it didn't if a 7 passed over it), for the kill marker (R-15.2, C-185).
 */
function stepEvents(before: BoardView, after: BoardView, marbleId: string, kills: string[], part: number | null): BoardEvent[] {
  const end = marbleById(after, marbleId).loc;
  const events: BoardEvent[] = kills.map((id) => {
    const victim = marbleById(before, id);
    if (victim.loc.kind !== 'track') throw new Error(`stepEvents: killed marble ${id} was not on the track`);
    const index = victim.loc.index;
    return {
      type: 'kill',
      marbleId: id,
      victimSeat: victim.owner,
      attackerMarbleId: marbleId,
      index,
      attackerOnSpace: end.kind === 'track' && end.index === index,
      part,
    };
  });
  if (marbleById(before, marbleId).loc.kind === 'track' && marbleById(after, marbleId).loc.kind === 'home') {
    events.push({ type: 'enterHome', marbleId });
  }
  return events;
}

/**
 * The effect of a move on the board, with its events in order, without touching cards or turns.
 * Reads only the public board (BoardView), so `previewMove` runs the same code on any view (addendum A2).
 */
export function resolveBoard<S extends BoardView>(s: S, move: Move): Resolved<S> {
  const one = (step: Step<S>, marbleId: string): Resolved<S> => ({
    state: step.state,
    kills: step.kills,
    events: stepEvents(s, step.state, marbleId, step.kills, null),
    steps: [{ marbleId, from: marbleById(s, marbleId).loc, to: marbleById(step.state, marbleId).loc, path: step.path, part: null }],
  });
  switch (move.type) {
    case 'jokerNothing':
      return { state: s, kills: [], events: [], steps: [] };
    case 'start': {
      const m = marbleById(s, move.marbleId);
      const target = startTarget(s, m);
      if (!target) throw new Error('resolveBoard: illegal start');
      let next = s;
      const kills: string[] = [];
      if (target.kills) {
        next = kill(next, target.kills);
        kills.push(target.kills);
      }
      const spot: Location = { kind: 'track', index: s.board.starter[m.owner]! };
      next = setLocation(next, m.id, spot);
      return one({ state: next, kills, path: [spot] }, m.id);
    }
    case 'forward':
      return one(resolveWalk(s, move.marbleId, move.steps, 'fwd', move.goHome), move.marbleId);
    case 'back4':
      return one(resolveWalk(s, move.marbleId, 4, 'back'), move.marbleId);
    case 'switch': {
      // R-10.5: a swap, not a move. Nothing is killed.
      const a = marbleById(s, move.marbleId);
      const b = marbleById(s, move.targetId);
      return {
        state: setLocation(setLocation(s, a.id, b.loc), b.id, a.loc),
        kills: [],
        events: [],
        steps: [
          { marbleId: a.id, from: a.loc, to: b.loc, path: [b.loc], part: null },
          { marbleId: b.id, from: b.loc, to: a.loc, path: [a.loc], part: null },
        ],
      };
    }
    case 'split7': {
      // R-10.7.7: parts resolve one at a time, and their events follow the same order.
      let state = s;
      const kills: string[] = [];
      const events: BoardEvent[] = [];
      const steps: MarbleStep[] = [];
      for (const [i, part] of move.parts.entries()) {
        const r = applySevenPart(state, part);
        if (!r) throw new Error('resolveBoard: illegal 7 part');
        events.push(...stepEvents(state, r.state, part.marbleId, r.kills, i));
        steps.push({ marbleId: part.marbleId, from: marbleById(state, part.marbleId).loc, to: marbleById(r.state, part.marbleId).loc, path: r.path, part: i });
        state = r.state;
        kills.push(...r.kills);
      }
      return { state, kills, events, steps };
    }
  }
}

/**
 * Applies `move` for `seat` if, and only if, `listLegalMoves` would offer it (R-6.4.4).
 * The card goes from the hand to the face-up played pile, then the turn passes on (§6.4).
 */
export function applyMove(s: State, seat: number, requested: Move, rng: Rng): Result {
  // Use the engine's own listed move from here on, never the caller's object.
  const move = findLegalMove(s, seat, requested);
  if (!move) return { ok: false, reason: 'not a legal move' };
  const card = s.hands[seat]!.find((c) => c.id === move.cardId)!;
  // C-179: the chance is worked out once, before any part of the card resolves.
  const chance = eliminationChance(s);
  const { state: board, kills, events: boardEvents } = resolveBoard(s, move);
  // R-15.1 / C-178: one roll per kill, in event order. Positions are already final; the roll only labels the kill.
  const events: GameEvent[] = boardEvents.map((e) =>
    e.type === 'kill' ? { ...e, attackerSeat: seat, ...rollKill(rng, chance) } : e,
  );
  const state: State = {
    ...board,
    hands: board.hands.map((h, i) => (i === seat ? h.filter((c) => c.id !== card.id) : h)),
    played: [...board.played, card],
    round: { ...board.round, lastActor: seat }, // R-5.3 (addendum A1)
    turn: { ...board.turn, last: { seat, move, kills } },
    // R-15.3 / C-186: counted before the win check, so a winning card's kills count too.
    stats: countKills(
      s.stats,
      seat,
      events.filter((e) => e.type === 'kill'),
    ),
  };
  // R-12.3: the win is checked once the whole card has resolved; the game then ends at once.
  const winner = checkWin(state);
  if (winner) return { ok: true, state: { ...state, result: winner, phase: 'over' }, events };
  const next = advanceTurn(state, rng);
  if (!next.ok) return next;
  return { ok: true, state: next.state, events: [...events, ...next.events] };
}
