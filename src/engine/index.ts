// The public rules-engine API (spec §4). Callers use only these.
//
// Flow: newGame → (team modes) pass for every seat → each turn: listLegalMoves, then
// applyMove; if turnStatus says 'discard', discard; timeout when TURN_TIMER runs out.
// Folding, round ends and new deals happen inside these calls. There is no undo (C-161).
export { newGame } from './setup';
export { listLegalMoves, validateMove } from './legal';
export { applyMove } from './apply';
export { beginTurn, discard, pass, timeout, turnStatus, type TurnStatus } from './turn';
export { checkWin } from './win';
export { eventsFor, viewFor, type HiddenHand, type SeatView } from './view';
export { createSeededRng, type Rng } from './rng';
// v1.0 read-only helpers (spec v1.0 §3): they take a State or a SeatView and draw no randomness.
export { eliminationChance, progress } from './elimination';
export { nextRoundLeader, turnOrder, type TableView } from './tracker';
// Phase 3 addendum (rules-engine-phase3-addendum.md): read-only, no randomness.
export { previewMove } from './preview';
// Bot look-ahead (engine-board-after addendum): read-only, no randomness.
export { boardAfter } from './preview';
export { noMoveReason } from './reason';
export type * from './types';
