// Opening a room from the phone (phase-4-online §2.4, §7.3): the socket, the lobby client on it, and how to close both.
import { browserPage, createSocket, roomProtocols, roomSocketUrl, type Socket, type WebSocketLike } from '../session/network/socket';
import { createLobbyClient, type LobbyClient } from '../session/network/lobbyClient';
import { createNetworkSession, type NetworkSession } from '../session/network/session';
import type { Clock } from '../session/local/types';
import { shownName } from '../ui/logic/seats';
import type { Profile } from './profile';

export interface OnlineRoom {
  code: string;
  socket: Socket;
  client: LobbyClient;
  /** The game, from the moment its first snapshot arrives (built right then, so no batch is missed). */
  session(): NetworkSession | null;
  /** True when that first snapshot was the very start of the game (the 08 countdown shows); false on a Rejoin. */
  fresh(): boolean;
  onSession(fn: () => void): () => void;
  close(): void;
}

/** Connects to `code` as this device. The lobby client is subscribed before the socket starts, so no message is missed. */
export function openRoom(code: string, profile: Profile, clock: Clock, origin: string = window.location.origin): OnlineRoom {
  const socket = createSocket({
    url: roomSocketUrl(origin, code),
    protocols: () => roomProtocols(profile.playerId, profile.token),
    identity: () => ({ playerId: profile.playerId, token: profile.token, name: shownName(profile.name) }),
    open: (url, protocols) => new WebSocket(url, protocols) as unknown as WebSocketLike,
    clock,
    page: browserPage(),
  });
  const client = createLobbyClient(socket);
  let session: NetworkSession | null = null;
  let fresh = false;
  const listeners = new Set<() => void>();
  client.onStart((snap) => {
    fresh = snap.seq === 0;
    session = createNetworkSession(socket, snap, clock);
    for (const fn of [...listeners]) fn();
  });
  socket.start();
  return {
    code,
    socket,
    client,
    session: () => session,
    fresh: () => fresh,
    onSession(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    close() {
      session?.dispose();
      client.dispose();
      socket.close();
    },
  };
}
