// Lists every legal option for the seat to move — RULES.md R-6.4.2, R-6.4.4, C-162.
import { canStartOwner, controllableMarbles, teammates } from './control';
import { isBlocker, marbleAt } from './query';
import { hasSevenMove, sevenMoves, validateSplit } from './seven';
import type { BoardView, Card, Marble, Move, State } from './types';
import { forwardOptions, walk } from './walk';
import { deepEqual } from './effects';
import { withOwnHand } from './ownHand';
import type { SeatView } from './view';

const STARTERS = new Set(['A', 'K', 'JOKER']);

/**
 * R-8.7 / C-020–C-022: can this marble start? Its owner's Starter Spot must not
 * hold a marble of the same owner; any other marble there is killed.
 * Returns the id of the marble that would be killed, or null; undefined = illegal.
 */
export function startTarget(s: BoardView, m: Marble): { kills: string | null } | undefined {
  if (m.loc.kind !== 'base') return undefined;
  const spot = s.board.starter[m.owner]!;
  const there = marbleAt(s, spot);
  if (there && there.owner === m.owner) return undefined; // C-021
  return { kills: there ? there.id : null }; // C-022
}

function startMoves(s: State, seat: number, card: Card): Move[] {
  if (!STARTERS.has(card.rank)) return [];
  const moves: Move[] = [];
  // One option per owner: base marbles are interchangeable, so offer the lowest id.
  for (const owner of [seat, ...teammates(s, seat)]) {
    if (!canStartOwner(s, seat, card.rank, owner)) continue;
    const m = s.marbles.find((x) => x.owner === owner && x.loc.kind === 'base');
    if (m && startTarget(s, m)) moves.push({ type: 'start', cardId: card.id, marbleId: m.id });
  }
  return moves;
}

/** Forward value per rank (§10). The 7 is handled as a split (R-10.7); the 4 moves back. */
export const FORWARD: Partial<Record<Card['rank'], number>> = {
  A: 1, '2': 2, '3': 3, '5': 5, '6': 6, '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13,
};

function forwardMoves(s: State, seat: number, card: Card): Move[] {
  const steps = FORWARD[card.rank];
  if (steps === undefined) return [];
  const moves: Move[] = [];
  for (const m of controllableMarbles(s, seat)) {
    if (m.loc.kind === 'base') continue;
    // R-7.3: the full value or nothing. Home fits may give two options (C-044).
    for (const opt of forwardOptions(s, m.id, steps, 'normal')) {
      moves.push(
        opt.goHome === undefined
          ? { type: 'forward', cardId: card.id, marbleId: m.id, steps }
          : { type: 'forward', cardId: card.id, marbleId: m.id, steps, goHome: opt.goHome },
      );
    }
  }
  return moves;
}

/** R-10.6: back 4, only for track marbles; never into home (R-7.9, C-061, C-068). */
function backMoves(s: State, seat: number, card: Card): Move[] {
  if (card.rank !== '4') return [];
  return controllableMarbles(s, seat)
    .filter((m) => m.loc.kind === 'track' && walk(s, m.id, 4, 'back', 'normal').ok)
    .map((m) => ({ type: 'back4', cardId: card.id, marbleId: m.id }));
}

/**
 * R-10.5 Jack switch: a controllable track marble swaps with any other track marble of
 * another color (C-105). Base and home marbles can't be picked (C-104). A Blocker can be
 * picked only by a seat that controls it (R-8.5, C-102, C-103). Two controllable marbles
 * (own ↔ teammate's) are listed once.
 */
function switchMoves(s: State, seat: number, card: Card): Move[] {
  if (card.rank !== 'J') return [];
  const mine = new Set(controllableMarbles(s, seat).map((m) => m.id));
  const onTrack = s.marbles.filter((m) => m.loc.kind === 'track');
  const moves: Move[] = [];
  for (const a of onTrack) {
    if (!mine.has(a.id)) continue;
    for (const b of onTrack) {
      if (b.owner === a.owner) continue; // C-105: never two marbles of one color
      if (isBlocker(s, b) && !mine.has(b.id)) continue; // R-8.5
      if (mine.has(b.id) && b.id < a.id) continue; // same swap, other way round
      moves.push({ type: 'switch', cardId: card.id, marbleId: a.id, targetId: b.id });
    }
  }
  return moves;
}

export function movesForCard(s: State, seat: number, card: Card): Move[] {
  const moves = [
    ...startMoves(s, seat, card),
    ...forwardMoves(s, seat, card),
    ...backMoves(s, seat, card),
    ...switchMoves(s, seat, card),
    ...sevenMoves(s, seat, card),
  ];
  if (card.rank === 'JOKER') moves.push({ type: 'jokerNothing', cardId: card.id }); // R-10.1
  return moves;
}

/**
 * Every legal move for `seat`, or none if it isn't that seat's turn to play.
 * Q20: also works on the seat's own SeatView (the phone lists its own moves); the rules read only the
 * public board and that seat's hand (R-5.4), so the answer is the same. A view that can't see the hand gives [].
 */
export function listLegalMoves(s: State | SeatView, seat: number): Move[] {
  const st = withOwnHand(s, seat);
  if (st.phase !== 'play' || st.turn.seat !== seat || st.result || st.round.folded[seat]) return [];
  return movesInHand(st, seat);
}

/** Every move the seat's hand allows on this board, whoever's turn it is (used by the fold check). */
export function movesInHand(s: State, seat: number): Move[] {
  // Every 7 in a hand has the same splits: search once, then stamp each card's id.
  let sevens: Move[] | undefined;
  return (s.hands[seat] ?? []).flatMap((card) => {
    if (card.rank !== '7') return movesForCard(s, seat, card);
    sevens ??= movesForCard(s, seat, card);
    // Fresh part arrays per card, so no two listed moves share objects.
    return sevens.map((m) =>
      m.type === 'split7' ? { ...m, cardId: card.id, parts: m.parts.map((p) => ({ ...p })) } : { ...m, cardId: card.id },
    );
  });
}

/**
 * True if the seat's hand has at least one legal move (the fold/discard check, R-6.3.2),
 * stopping at the first one instead of listing every 7 split.
 */
export function hasLegalMove(s: State, seat: number): boolean {
  return (s.hands[seat] ?? []).some((card) =>
    card.rank === '7' ? hasSevenMove(s, seat) : movesForCard(s, seat, card).length > 0,
  );
}

/** Why `seat` can't act in the play phase now, or null (R-6.3.7, R-6.4). Shared with turn.ts. */
export function seatsTurnReason(s: State, seat: number): string | null {
  if (s.result || s.phase === 'over') return 'the game is over';
  if (s.phase !== 'play') return 'not the play phase';
  if (s.turn.seat !== seat) return "not this seat's turn";
  if (s.round.folded[seat]) return 'this seat has folded';
  return null;
}

/**
 * Q20 / R-6.4.4: checks one submitted move without listing every move (a 7 part by part). Draws no rng.
 * On success, the engine's own canonical copy of the move.
 */
export function validateMove(s: State, seat: number, requested: unknown): { ok: true; move: Move } | { ok: false; reason: string } {
  const why = seatsTurnReason(s, seat);
  if (why) return { ok: false, reason: why };
  if (typeof requested !== 'object' || requested === null) return { ok: false, reason: 'not a legal move' };
  const cardId = (requested as { cardId?: unknown }).cardId;
  if (!(s.hands[seat] ?? []).some((c) => c.id === cardId)) return { ok: false, reason: 'card not in hand' };
  const move = findLegalMove(s, seat, requested);
  return move ? { ok: true, move } : { ok: false, reason: 'not a legal move' };
}

/**
 * The listed move that equals `requested`, or undefined (R-6.4.4). Same answer as searching
 * `listLegalMoves`, but a 7 is checked part by part instead of listing every split.
 */
export function findLegalMove(s: State, seat: number, requested: unknown): Move | undefined {
  if (s.phase !== 'play' || s.turn.seat !== seat || s.result || s.round.folded[seat]) return undefined;
  if (typeof requested !== 'object' || requested === null) return undefined;
  const cardId = (requested as { cardId?: unknown }).cardId;
  const card = (s.hands[seat] ?? []).find((c) => c.id === cardId);
  if (!card) return undefined;
  if (card.rank === '7') return validateSplit(s, seat, card, requested);
  return movesForCard(s, seat, card).find((m) => deepEqual(m, requested));
}
