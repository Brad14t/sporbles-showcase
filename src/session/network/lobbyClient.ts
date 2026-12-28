// The lobby side of a room connection (phase-4-online §4): holds the last lobby, colour fight and join answer the server
// sent, so screens 02, 05, 06 and 07 only read it and send. The game starts when the first snapshot arrives.
import { readRematchWait, type ClientMsg, type FightView, type JoinError, type LobbyView, type RematchWait, type ServerMsg, type Snapshot } from '../../shared/protocol';
import type { Connection } from '../local/types';
import type { Transport } from './session';

export interface LobbyClient {
  lobby(): LobbyView | null;
  fight(): FightView | null;
  /** Q17b: the rematch wait (who is back, when it ends) while the lobby is 'starting'; null otherwise. */
  rematchWait(): RematchWait | null;
  /** My Player ID, as the server saw it. */
  you(): string | null;
  /** The server refused the join (and closes the socket); null while all is well. */
  error(): JoinError | null;
  /** The game started (or I rejoined one): its first snapshot. */
  snapshot(): Snapshot | null;
  /** The game is over for me (abandoned) or the app is too old. */
  ended(): Extract<ServerMsg, { t: 'ended' | 'updateRequired' }> | null;
  /** Q17: the code of the rematch room, once the host has started it. */
  rematch(): string | null;
  /** Q17a: the seat of the host of a finished game (it can pass on); null until a snapshot says. */
  host(): number | null;
  connection(): Connection;
  /** Any change to the above. */
  on(fn: () => void): () => void;
  /** Called once, synchronously, when the first snapshot arrives (so a session can subscribe before the next message). */
  onStart(fn: (snap: Snapshot) => void): () => void;
  send(m: ClientMsg): void;
  dispose(): void;
}

export function createLobbyClient(t: Transport): LobbyClient {
  let lobby: LobbyView | null = null;
  let fight: FightView | null = null;
  let you: string | null = null;
  let error: JoinError | null = null;
  let snapshot: Snapshot | null = null;
  let ended: ReturnType<LobbyClient['ended']> = null;
  let rematch: string | null = null;
  let hostSeat: number | null = null;
  let connection: Connection = 'reconnecting';
  const listeners = new Set<() => void>();
  const starts = new Set<(s: Snapshot) => void>();
  const changed = () => {
    for (const fn of [...listeners]) fn();
  };

  const offMessage = t.onMessage((m) => {
    switch (m.t) {
      case 'lobby':
        lobby = m.lobby;
        you = m.you;
        // A fight view only means something while the fight runs; a lobby message after it ends or cancels clears it (Q19).
        if (m.lobby.phase !== 'fight') fight = null;
        return changed();
      case 'fight':
        fight = m.fight;
        return changed();
      case 'joinError':
        error = m.error;
        return changed();
      case 'snapshot': {
        const first = snapshot === null;
        snapshot = m.snap;
        hostSeat = m.snap.host ?? hostSeat;
        if (first) for (const fn of [...starts]) fn(m.snap);
        return changed();
      }
      case 'rematch':
        rematch = m.code;
        return changed();
      case 'host':
        hostSeat = m.seat;
        return changed();
      case 'ended':
      case 'updateRequired':
        ended = m;
        return changed();
      default:
        return;
    }
  });
  const offState = t.onState((c) => {
    connection = c;
    changed();
  });

  return {
    lobby: () => lobby,
    fight: () => fight,
    rematchWait: () => (lobby ? readRematchWait(lobby) : null),
    you: () => you,
    error: () => error,
    snapshot: () => snapshot,
    ended: () => ended,
    rematch: () => rematch,
    host: () => hostSeat,
    connection: () => connection,
    on(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    onStart(fn) {
      starts.add(fn);
      return () => void starts.delete(fn);
    },
    send: (m) => t.send(m),
    dispose() {
      offMessage();
      offState();
      listeners.clear();
      starts.clear();
    },
  };
}
