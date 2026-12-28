// Q17b: what the rematch waiting screen (23) shows. Pure: rows from the lobby, and the countdown on the server's clock.
import type { LobbyView, RematchWait } from '../../shared/protocol';
import type { Color } from '../../lobby/colorFight';

export interface RematchRow {
  seat: number;
  name: string;
  color: Color;
  /** ✓ (a connected person, or any bot) or "waiting...". */
  back: boolean;
  bot: boolean;
}

/** One row per seat; `back` is the server's list of seat Player IDs. A bot is always back (Q17b: bots from the start). */
export function rematchRows(lobby: Pick<LobbyView, 'seats'>, back: readonly string[]): RematchRow[] {
  return lobby.seats.map((s) => ({ seat: s.seat, name: s.name, color: s.color, bot: s.bot === true, back: s.bot === true || back.includes(s.playerId) }));
}

/** Milliseconds left in the wait. Server time only: the phone adds the time since the message arrived (`receivedAt`, its own clock). */
export function rematchRemainingMs(wait: Pick<RematchWait, 'waitEndsAt' | 'serverNow'>, receivedAt: number, now: number): number {
  return Math.max(0, wait.waitEndsAt - wait.serverNow - Math.max(0, now - receivedAt));
}

/** "0:24": whole seconds, rounded up, stops at "0:00". */
export function countdownText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function rematchCountdown(wait: Pick<RematchWait, 'waitEndsAt' | 'serverNow'>, receivedAt: number, now: number): string {
  return countdownText(rematchRemainingMs(wait, receivedAt, now));
}

/** Q17b: a normal start also sends a 'starting' lobby (no wait fields); only a real rematch wait shows the Rematch screen. */
export function showsRematchWait(phase: LobbyView['phase'], wait: RematchWait | null): boolean {
  return phase === 'starting' && wait !== null;
}
