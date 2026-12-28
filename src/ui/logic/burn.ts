// 13 Discard (burn) & fold (R-6.3, R-6.4.1, R-8.1, C-004; DESIGN-SPEC §6.F "No legal move", §14.3; 13 frames). Pure.
import type { ThemeId } from '../../app/theme/themes';
import type { GameEvent, NoMoveReason, SeatView, TurnStatus } from '../../session/local/types';

export type HandMode = { kind: 'burn'; reason: NoMoveReason } | { kind: 'fold' } | null;

/**
 * What the hand box is doing for `viewer`: burning (status discard; title from noMoveReason, Q14), or folded
 * (R-6.3: never a button — a fold event for the viewer, or a hand already folded this round). Others' folds
 * show only in Moves.
 */
export function handMode(v: SeatView, viewer: number, status: TurnStatus | null, reason: NoMoveReason | null, events: readonly GameEvent[]): HandMode {
  if (events.some((e) => e.type === 'fold' && e.seat === viewer) || (v.phase === 'play' && v.round.folded[viewer])) return { kind: 'fold' };
  if (status === 'discard' && v.phase === 'play' && v.turn.seat === viewer) return { kind: 'burn', reason: reason ?? 'other' };
  return null;
}

/** Q14: "🧱 BLOCKADED 🧱" only when blockaded; Retro and Christmas draw it as their own sign (13 blockaded frames). */
export function burnTitle(theme: ThemeId, reason: NoMoveReason): string {
  if (reason !== 'blockaded') return 'Pick a card to burn 🔥';
  return theme === 'retro' ? 'BLOCKED!' : theme === 'christmas' ? 'SNOWED IN!' : theme === 'regal' ? '🏰 BESIEGED! 🏰' : '🧱 BLOCKADED 🧱';
}

/** §14.3: "Try again next round", in each theme's words (13 folded frames). */
export function foldTitle(theme: ThemeId): string {
  return theme === 'retro' ? 'TRY AGAIN NEXT ROUND' : theme === 'christmas' ? '🪨 Coal this round — try again next round' : theme === 'regal' ? 'Abdicated · try again next round' : 'Try again next round';
}
