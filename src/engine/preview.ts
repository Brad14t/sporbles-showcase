// What a move will do on the board, before it's played — addendum A2, RULES.md R-6.4.3, C-180, C-181.
import { resolveBoard } from './apply';
import { controllableMarbles } from './control';
import { isBlocker } from './query';
import type { BoardView, Move, MovePreview } from './types';

/**
 * Path, end spots, kills and home entries of `move` for `seat`, from the public board only
 * (`BoardView`: a hand, the draw pile, passes or folded cards can't be read, R-5.4).
 * Runs `applyMove`'s own board step (`resolveBoard`), so it always matches what the move then does;
 * elimination rolls (R-15.1) happen on play and aren't shown.
 * Doesn't check the card or the turn (the UI previews only `legalMoves`), but does check the board:
 * a move this board can't resolve (Blocker, own marble, home lock, past H4, no such marble…) gives null.
 * Draws no rng.
 */
export function previewMove(view: BoardView, seat: number, move: Move): MovePreview | null {
  const r = resolveOrNull(view, seat, move);
  if (!r) return null;
  return {
    marbles: r.steps,
    kills: r.events.flatMap((e) => (e.type === 'kill' ? [{ marbleId: e.marbleId, victimSeat: e.victimSeat, attackerMarbleId: e.attackerMarbleId, index: e.index, attackerOnSpace: e.attackerOnSpace, part: e.part }] : [])),
    enterHome: r.events.flatMap((e) => (e.type === 'enterHome' ? [e.marbleId] : [])),
  };
}

/**
 * The public board after `move` for `seat` (engine-board-after addendum, R-6.4.3): the board half of `previewMove`.
 * Reads only the four `BoardView` keys and returns a new object with only those keys, so no hand, draw pile
 * or folded card comes in or goes out (R-5.4). Null exactly where `previewMove` is null.
 * No card or turn check, no draw, no turn advance, no win check (R-12.3: the caller checks), and no
 * elimination roll: a roll only labels a kill and never moves a marble (R-15.1, C-178). Draws no rng.
 */
export function boardAfter(view: BoardView, seat: number, move: Move): BoardView | null {
  const board: BoardView = { settings: view.settings, board: view.board, team: view.team, marbles: view.marbles };
  const r = resolveOrNull(board, seat, move);
  if (!r) return null;
  return { settings: board.settings, board: board.board, team: board.team, marbles: r.state.marbles };
}

/** The shared step: switch check (R-10.5), then applyMove's own board step; a board refusal gives null, any other error is thrown. */
function resolveOrNull(view: BoardView, seat: number, move: Move): ReturnType<typeof resolveBoard<BoardView>> | null {
  if (move.type === 'switch' && !switchOk(view, seat, move)) return null;
  try {
    return resolveBoard(view, move);
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.startsWith('resolveBoard:') || msg.startsWith('no marble')) return null;
    throw e;
  }
}

/** R-10.5 / C-104 / C-105 / R-8.5: both marbles on the track and of different colors, the mover controllable, a Blocker target only if controllable. */
function switchOk(view: BoardView, seat: number, move: Extract<Move, { type: 'switch' }>): boolean {
  const a = view.marbles.find((m) => m.id === move.marbleId);
  const b = view.marbles.find((m) => m.id === move.targetId);
  if (!a || !b || a.owner === b.owner || a.loc.kind !== 'track' || b.loc.kind !== 'track') return false;
  const mine = new Set(controllableMarbles(view, seat).map((m) => m.id));
  return mine.has(a.id) && (!isBlocker(view, b) || mine.has(b.id));
}
