// Presence and host hand-off (phase-4-online §7.1, §4.6; Q9, Q7). Pure: the Room owns the sockets and the clock.
// Presence is only ever shown; it never touches the game (C-164).
import type { Presence } from '../../session/local/types';
import type { Job, Scheduled } from './jobs';

/** Q9, C-191: a seat shows offline only after this long without a socket (a glance at Messages must not flash ⌛). Blake, 2026-12-07: 7 s. */
export const OFFLINE_GRACE_MS = 7_000;
/**
 * Q9, C-191 heartbeat (Blake, 2026-12-07): a phone that loses signal sends no close, so the server checks each socket's last
 * auto-answered ping. One silent this long is dead: it is closed and its grace counts from then, so ⌛ shows 14 s after
 * the last heartbeat. The phone pings every 3 s (socket.ts), so two missed pings are forgiven.
 */
export const HEARTBEAT_STALE_MS = 7_000;
/** How often the room looks, only while someone is connected. ≤ HEARTBEAT_STALE_MS, so a dead socket is found in time. */
export const HEARTBEAT_SWEEP_MS = 7_000;

/** Sockets whose last heartbeat is HEARTBEAT_STALE_MS old or more, with the time each went stale. */
export function staleSockets<S extends { id: string }>(sockets: readonly S[], lastSeen: (id: string) => number | null, now: number): { s: S; staleAt: number }[] {
  const out: { s: S; staleAt: number }[] = [];
  for (const s of sockets) {
    const seen = lastSeen(s.id);
    if (seen !== null && now - seen >= HEARTBEAT_STALE_MS) out.push({ s, staleAt: seen + HEARTBEAT_STALE_MS });
  }
  return out;
}
/** Q7: a lobby host offline this long passes host by join order. */
export const HOST_HANDOFF_MS = 120_000;

export interface PresenceState {
  /** Players shown offline (their grace has run out). Stored, so a woken DO still shows them. */
  offline: string[];
}

export const emptyPresence = (): PresenceState => ({ offline: [] });

/** The player's last socket closed: the grace job, and for the lobby host the hand-off job. */
export function onSocketGone(p: PresenceState, playerId: string, now: number, isLobbyHost: boolean): { p: PresenceState; jobs: Scheduled[] } {
  const jobs: Scheduled[] = [{ at: now + OFFLINE_GRACE_MS, job: { kind: 'offline', playerId } }];
  if (isLobbyHost) jobs.push({ at: now + HOST_HANDOFF_MS, job: { kind: 'hostHandoff', playerId } });
  return { p, jobs };
}

/** A socket is back (or new): no longer offline. `changed` says whether others must be told. */
export function onSocketBack(p: PresenceState, playerId: string): { p: PresenceState; changed: boolean } {
  if (!p.offline.includes(playerId)) return { p, changed: false };
  return { p: { offline: p.offline.filter((id) => id !== playerId) }, changed: true };
}

/** The grace ran out. */
export function markOffline(p: PresenceState, playerId: string): { p: PresenceState; changed: boolean } {
  if (p.offline.includes(playerId)) return { p, changed: false };
  return { p: { offline: [...p.offline, playerId] }, changed: true };
}

export const presenceOf = (p: PresenceState, playerId: string): Presence => (p.offline.includes(playerId) ? 'offline' : 'online');

/** The jobs a returning socket cancels. */
export const isPresenceJobOf = (j: Job, playerId: string): boolean => (j.kind === 'offline' || j.kind === 'hostHandoff') && j.playerId === playerId;

/** Q7, §4.6: the host passes to the next player by join order who is connected; nobody connected: it stays. */
export function nextHost(joinOrder: readonly string[], host: string, hasSocket: (id: string) => boolean): string | null {
  return joinOrder.find((id) => id !== host && hasSocket(id)) ?? null;
}
