// 09 turn bar, Starting next, hand box and timer face (R-5.3, R-5.4, R-6.4.4, C-163). Pure.
import { nextRoundLeader, turnOrder, type Card, type Color, type Move, type SeatInfo, type SeatView } from '../../session/local/types';
import type { HandState } from './cardFace';

export interface SeatTag {
  seat: number;
  name: string;
  color: Color;
}
export interface Pill extends SeatTag {
  /** R-4.3: the D coin. */
  dealer: boolean;
  you: boolean;
  /** 19 Connection (gallery only in Phase 3, no network): the player is offline, shown dashed with a ⌛. */
  offline?: boolean;
  /** online-bots §6.F: a bot seat; its pill shows a small 🤖 after the name. */
  bot?: boolean;
}
/** online-bots §6.F: a bot's pill carries 🤖 (online games only; the caller decides). */
export function markBots<P extends { seat: number; bot?: boolean }>(pill: P | null, seats: readonly SeatInfo[]): P | null {
  return pill === null ? null : seats[pill.seat]?.controller === 'bot' ? { ...pill, bot: true } : pill;
}

export type TurnBar = (
  | { kind: 'pills'; previous: Pill | null; current: Pill; next: Pill | null }
  /** Outside the play phase: "Round N · Dealing · [dot] Name starts" (DESIGN-SPEC §6.F, 09 new-round). */
  | { kind: 'strip'; round: number; starter: SeatTag; /** 14: "Card pass" during the pass phase (DESIGN-SPEC §6.F); else Dealing. */ label?: 'Dealing' | 'Card pass' }
  | { kind: 'none' }
) & { startingNext?: SeatTag | null };

const tag = (seats: readonly SeatInfo[], seat: number): SeatTag => {
  const s = seats[seat]!;
  return { seat, name: s.name, color: s.color };
};

/** R-5.3: previous · current · next from turnOrder (previous = last to play or burn, A1), D coin from round.dealer. */
export function turnBar(v: SeatView, seats: readonly SeatInfo[], viewer: number): TurnBar & { startingNext: SeatTag | null } {
  const lead = nextRoundLeader(v);
  // Blake, 2026-12-04: when the viewer leads the next round, Starting next says "You".
  const startingNext = lead === null ? null : lead === viewer ? { ...tag(seats, lead), name: 'You' } : tag(seats, lead);
  const pill = (seat: number | null): Pill | null =>
    seat === null ? null : { ...tag(seats, seat), dealer: seat === v.round.dealer, you: seat === viewer };
  const order = turnOrder(v);
  if (order) return { kind: 'pills', previous: pill(order.previous), current: pill(order.current)!, next: pill(order.next), startingNext };
  if (v.phase === 'over' || v.result) return { kind: 'none', startingNext };
  return { kind: 'strip', round: v.round.number, starter: tag(seats, v.round.leader), label: v.phase === 'pass' ? 'Card pass' : 'Dealing', startingNext };
}

export interface HandBox {
  cards: { card: Card; state: HandState }[];
  /** Step 3 F14: on others' turns the whole box dims. */
  waiting: boolean;
  /** R-5.4: other hands only behind 🃏 Hands, and only with OPEN_HANDS ON. */
  handsButton: boolean;
}

/**
 * R-5.4: only the viewer's own cards, even when OPEN_HANDS puts other hands in the view.
 * R-6.4.4: on the viewer's turn a card with no legal move can't be played; with no legal move at all,
 * every card is one to burn (R-6.4.1).
 */
export function handBox(v: SeatView, viewer: number, legal: readonly Move[]): HandBox {
  const own = v.hands[viewer];
  const hand = Array.isArray(own) ? own : [];
  const mine = v.phase === 'play' && !v.result && v.turn.seat === viewer;
  const playable = new Set(legal.map((m) => m.cardId));
  const state = (c: Card): HandState => (!mine ? 'normal' : legal.length === 0 ? 'burn' : playable.has(c.id) ? 'normal' : 'cantPlay');
  // The hand waits (dims) only on others' play turns; a freshly dealt hand stays bright (09 new-round).
  // 14 pass-waiting: after the viewer's pick, the hand waits for the trade too.
  const waiting = (v.phase === 'play' && !v.result && !mine) || (v.phase === 'pass' && v.round.passLocked[viewer] === true);
  return { cards: hand.map((card) => ({ card, state: state(card) })), waiting, handsButton: v.settings.openHands };
}

/** Hand box title (09 frames; §6 table for the pass phase until Step 5.6 adds the pick). */
export function handTitle(v: SeatView, seats: readonly SeatInfo[], viewer: number): string {
  if (v.phase === 'pass') return 'Dealing and trading';
  if (v.phase !== 'play' || v.result) return '';
  if (v.turn.seat === viewer) return 'Your turn · pick a card';
  return `${seats[v.turn.seat]!.name} is playing.`;
}

/** C-163: the countdown in the current pill ("0:23", whole seconds rounded up) and the bar's fraction left. */
export function timerFace(msLeft: number, totalMs: number): { label: string; fraction: number } {
  const left = Math.max(0, msLeft);
  const s = Math.ceil(left / 1000);
  return { label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, fraction: totalMs > 0 ? Math.min(1, left / totalMs) : 0 };
}
