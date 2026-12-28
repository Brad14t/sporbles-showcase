// A Transport onto a roomRig room (plan Task 9.2): the NetworkSession tests run the real server core, hidden-info scan included.
import type { Connection } from '../../src/session/local/types';
import type { Transport } from '../../src/session/network/session';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg, type Snapshot } from '../../src/shared/protocol';
import type { RoomRig } from './roomRig';

export interface FakeLink extends Transport {
  /** The socket id the room currently knows this phone by. */
  socket(): string;
  /** The network drops: the socket closes without a word and nothing more arrives until `reconnect()`. */
  cut(): void;
  /** Every message this phone sent, in order. */
  sent: ClientMsg[];
  /** Messages that reached this phone. */
  received: ServerMsg[];
  /** Hold messages back (a slow link) and let them through later. */
  hold(on: boolean): void;
}

/** The phone `playerId` (already seated, with a socket `sock`) as a Transport. */
export function fakeLink(rig: RoomRig, playerId: string, sock: string): FakeLink {
  let current = sock;
  let alive = true;
  let holding = false;
  const queue: ServerMsg[] = [];
  const sent: ClientMsg[] = [];
  const received: ServerMsg[] = [];
  const messages = new Set<(m: ServerMsg) => void>();
  const states = new Set<(c: Connection) => void>();
  const deliver = (m: ServerMsg) => {
    received.push(m);
    for (const fn of [...messages]) fn(m);
  };
  rig.tap((to, msg) => {
    if (to !== current || !alive) return;
    if (holding) queue.push(msg);
    else deliver(msg);
  });
  return {
    sent,
    received,
    socket: () => current,
    send(m) {
      sent.push(m);
      if (alive) rig.say(current, m);
    },
    onMessage(fn) {
      messages.add(fn);
      return () => void messages.delete(fn);
    },
    onState(fn) {
      states.add(fn);
      return () => void states.delete(fn);
    },
    cut() {
      if (!alive) return;
      alive = false;
      rig.drop(current);
      for (const fn of [...states]) fn('reconnecting');
    },
    reconnect() {
      if (alive) rig.drop(current);
      current = rig.open(playerId);
      alive = true;
      for (const fn of [...states]) fn('connected');
      const last = [...received].reverse().find((m): m is Extract<ServerMsg, { t: 'snapshot' | 'batch' }> => m.t === 'snapshot' || m.t === 'batch');
      const lastSeq = last ? (last.t === 'snapshot' ? last.snap.seq : last.batch.seq) : null;
      rig.say(current, { t: 'hello', v: PROTOCOL_VERSION, playerId, token: `tok-${playerId}-0123456789abcdef`, name: playerId, lastSeq });
    },
    close() {
      alive = false;
      rig.drop(current);
    },
    hold(on) {
      holding = on;
      if (!on) for (const m of queue.splice(0)) deliver(m);
    },
  };
}

export function firstSnapshot(rig: RoomRig, sock: string): Snapshot {
  const s = rig.last(sock, 'snapshot');
  if (!s) throw new Error('no snapshot sent to this socket yet');
  return s.snap;
}
