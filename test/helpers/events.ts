import type { GameEvent } from '../../src/engine/types';

export type BoardEventSummary = { type: 'kill' | 'enterHome'; marbleId: string };

/**
 * Only the board events a card caused (kills and home entries), not the turn flow that follows.
 * Kills are cut down to `{ type, marbleId }`, so movement tests don't depend on roll or event detail.
 */
export function boardEvents(events: GameEvent[]): BoardEventSummary[] {
  return events.flatMap((e) => (e.type === 'kill' || e.type === 'enterHome' ? [{ type: e.type, marbleId: e.marbleId }] : []));
}
