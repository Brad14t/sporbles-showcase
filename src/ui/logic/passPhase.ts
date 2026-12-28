// 14 Pass phase (R-6.2.1–R-6.2.6, C-013, C-174; DESIGN-SPEC §6.F "Card pass", §20 pass-phase timeout). Pure.
import type { Card, Color, GameEvent, SeatInfo, SeatView } from '../../session/local/types';
import type { Bubble } from './killMarkers';

/**
 * Who `seat` passes to (R-6.2.1, C-013). The same answer as the engine's passTarget: in 3v3 two seats on,
 * clockwise in odd rounds and anticlockwise in even rounds; otherwise the teammate. The UI can't call the
 * engine, so this mirrors it; test/ui-pass.test.ts keeps them equal in every team mode and round.
 */
export function passReceiver(v: Pick<SeatView, 'settings' | 'team' | 'round'>, seat: number): number {
  const n = v.settings.playerCount;
  if (v.settings.mode === '3v3') return (seat + (v.round.number % 2 === 1 ? 2 : -2) + n) % n;
  const team = v.team[seat];
  const partner = v.team.findIndex((t, i) => i !== seat && t !== null && t === team);
  return partner < 0 ? seat : partner;
}

const rankWord = (r: Card['rank']) => (r === 'JOKER' ? 'Joker' : r);

/** Hand title in the pass phase (14 frames); null outside it (R-6.2.6: Free-for-All never passes). */
export function passTitle(v: SeatView, viewer: number, seats: readonly SeatInfo[], timedOut: boolean): string | null {
  if (v.phase !== 'pass' || v.settings.mode === 'FFA') return null;
  if (!v.round.passLocked[viewer]) return `Pass a card to ${seats[passReceiver(v, viewer)]!.name}`;
  return timedOut ? "Time's up · a random card was passed" : 'Dealing and trading';
}

/**
 * Blake, 2026-12-15 (spec pass-heading.md): the heading flashes in the pass phase until the viewer picks a card
 * (cancelling the pick starts it again). Never in FFA (R-6.2.6), after the pass is locked or timed out (C-174),
 * or outside the pass phase.
 */
export function passPrompt(v: Pick<SeatView, 'phase' | 'settings' | 'round'>, viewer: number, picked: string | null): boolean {
  return v.phase === 'pass' && v.settings.mode !== 'FFA' && !v.round.passLocked[viewer] && picked === null;
}

/** The big button over the hand box: "Pass 9 to [dot] Jo" (14 pass-phase). */
export function passButton(rank: Card['rank'], to: SeatInfo): { label: string; to: SeatInfo } {
  return { label: `Pass ${rankWord(rank)} to`, to };
}

/** The card the viewer received, shown in the sender's colour, and the bubble "Passed you a K" (R-6.2.1). */
export function passReceived(
  events: readonly GameEvent[],
  viewer: number,
  seats: readonly SeatInfo[],
  rankOf: (cardId: string) => Card['rank'],
): { cardId: string; from: number; color: Color; bubble: Bubble } | null {
  const e = events.find((x): x is Extract<GameEvent, { type: 'passReceived' }> => x.type === 'passReceived' && x.seat === viewer);
  if (!e) return null;
  const s = seats[e.from]!;
  return { cardId: e.cardId, from: e.from, color: s.color, bubble: { seat: e.from, name: s.name, color: s.color, text: `Passed you a ${rankWord(rankOf(e.cardId))}`, icon: '', kind: 'pass' } };
}

/** C-174: the private note to the viewer whose pick timed out; nobody else sees one. */
export function passNote(events: readonly GameEvent[], viewer: number, seats: readonly SeatInfo[], rankOf: (cardId: string) => Card['rank']): string | null {
  const e = events.find((x): x is Extract<GameEvent, { type: 'passSent' }> => x.type === 'passSent' && x.seat === viewer && x.timeout);
  return e ? `Time's up · your ${rankWord(rankOf(e.cardId))} was passed to ${seats[e.to]!.name}` : null;
}
