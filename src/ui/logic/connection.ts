// 19 Connection (phase-4-online §7.3, §7.1; DESIGN-SPEC §6.F Connection, C-164, C-165, C-166). Pure.
import type { Connection, Presence } from '../../session/local/types';

/** §7.3: "Reconnecting…" shows after 3 s of a dropped link, "Can't reach the server" after 60 s. */
export const RECONNECTING_AFTER_MS = 3_000;
export const UNREACHABLE_AFTER_MS = 60_000;

export type Banner = 'none' | 'reconnecting' | 'unreachable';

/** `sinceMs` is how long the link has been down (0 while connected). */
export function connectionBanner(c: Connection, sinceMs: number): Banner {
  if (c === 'connected') return 'none';
  if (c === 'unreachable' || sinceMs >= UNREACHABLE_AFTER_MS) return 'unreachable';
  return sinceMs >= RECONNECTING_AFTER_MS ? 'reconnecting' : 'none';
}

/** DESIGN-SPEC §20 "Offline + timer on (C-165)": the note under the bar; null with the timer OFF (the game just waits, C-164). */
export function offlineNote(name: string, timerOn: boolean): string | null {
  return timerOn ? `${name} is offline · at 0:00 a random card burns` : null;
}

/** §7.1: the pills of players with no connection turn dashed with a ⌛ (a pill counts down only with the timer ON, C-165). */
export function markOffline<P extends { seat: number; offline?: boolean }>(pill: P | null, presence: (seat: number) => Presence): P | null {
  return pill === null ? null : presence(pill.seat) === 'offline' ? { ...pill, offline: true } : pill;
}
