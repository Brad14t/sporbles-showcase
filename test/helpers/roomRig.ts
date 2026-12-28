// Drives a Room with a fake clock, an in-memory store and a recording socket hub. EVERY outgoing message goes
// through the hidden-info scan (phase-4-online §10.2); a test may not turn it off.
import type { State } from '../../src/engine/index';
import { createSeededRng } from '../../src/engine/rng';
import type { Color } from '../../src/lobby/colorFight';
import { Room } from '../../src/server/room/room';
import type { RematchSpec } from '../../src/server/room/rematch';
import type { DirectoryPort, RoomDeps, RoomStore, SocketHub } from '../../src/server/room/deps';
import type { ClientMsg, ServerMsg } from '../../src/shared/protocol';
import { PROTOCOL_VERSION } from '../../src/shared/protocol';
import { fakeClock, type FakeClock } from './fakeClock';
import { scanOutgoing } from './hiddenScan';

export class MemoryStore implements RoomStore {
  data = new Map<string, string>();
  alarm: number | null = null;
  get<T>(key: string): T | null {
    const v = this.data.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  put(key: string, value: unknown): void {
    this.data.set(key, JSON.stringify(value));
  }
  delete(key: string): void {
    this.data.delete(key);
  }
  list(prefix: string): string[] {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
  transaction(fn: () => void): void {
    const before = new Map(this.data);
    const alarm = this.alarm;
    try {
      fn();
    } catch (e) {
      this.data = before;
      this.alarm = alarm;
      throw e;
    }
  }
  setAlarm(at: number | null): void {
    this.alarm = at;
  }
}

export interface RoomRig {
  room: Room;
  clock: FakeClock;
  store: MemoryStore;
  sent: { to: string; msg: ServerMsg }[];
  closed: string[];
  /** Adds a socket and sends its hello. Returns the socket id. */
  join(playerId: string, name?: string, color?: Color): string;
  /** Adds a socket that has NOT said hello. `as` = the Player ID the Worker verified for it (§3). */
  open(as?: string): string;
  say(socketId: string, msg: ClientMsg): void;
  /** Sends a raw string as that socket's message. */
  sayRaw(socketId: string, raw: string): void;
  /** Moves the clock and fires the alarm while it is due (the runtime re-fires an alarm set in the past). */
  advance(ms: number): void;
  /** Room.load from the same store: a woken DO. */
  restart(): void;
  last<T extends ServerMsg['t']>(socketId: string, t: T): Extract<ServerMsg, { t: T }> | null;
  /** Q9: the phone loses signal: its heartbeat stops from now, and no close ever comes. */
  silence(socketId: string): void;
  /** The phone's socket closes (iOS backgrounding, a drop): the hub forgets it and the room is told. */
  drop(socketId: string): void;
  /** Everything one socket was sent. */
  to(socketId: string): ServerMsg[];
  /** Calls `fn` for every message the room sends from now on (the fake server's wire). Returns the unsubscribe. */
  tap(fn: (to: string, msg: ServerMsg) => void): () => void;
  /** Where the scan finds the running game's hands (by default the stored room). */
  scanContext: { state: () => State | null; seatOf: (playerId: string | null) => number | null; openHands: () => boolean };
  /** Seed and tokens the scan must never see. */
  secrets: string[];
  directoryCalls: { fn: string; args: unknown[] }[];
  /** The deps the room was built with (tests may call deps.random() or deps.hub.send() to probe the scan). */
  deps: RoomDeps;
  /** Make the next Directory call of that kind throw (to test a failing job). */
  failNext: { freeCode: boolean };
  /** Q17: every spec the room handed to the rematch port, in order. */
  rematchCalls: RematchSpec[];
  /** The code (if any) each of those calls carried. */
  rematchCodes: (string | undefined)[];
}

/** `rematch`: the room is the NEW room of a rematch, made from that spec (Q17), not a fresh lobby. */
export function roomRig(opts: { seed?: number; dev?: boolean; code?: string; rematch?: RematchSpec } = {}): RoomRig {
  const clock = fakeClock();
  const store = new MemoryStore();
  const rng = createSeededRng(opts.seed ?? 1);
  const sent: RoomRig['sent'] = [];
  const closed: string[] = [];
  const sockets = new Map<string, string | null>();
  /** What the Worker verified at the upgrade (§3); join() sets it to the player, open() leaves it unset. */
  const verified = new Map<string, string>();
  /** Sockets whose heartbeat stopped (silence), with when. Every other open socket pings on time. */
  const silent = new Map<string, number>();
  const taps = new Set<(to: string, msg: ServerMsg) => void>();
  let nextSocket = 1;
  const secrets: string[] = [];
  const scanErrors: Error[] = [];
  const checkScan = () => {
    const e = scanErrors.shift();
    if (e) throw e;
  };
  const directoryCalls: RoomRig['directoryCalls'] = [];
  // The scan reads the running game from the stored room, so every game message is checked against the real hands.
  type StoredHead = { state: State; players: string[]; settings: { openHands: boolean } };
  const game = () => store.get<StoredHead>('game'); // the head only: the scan needs the hands, not the log
  const scanContext: RoomRig['scanContext'] = {
    state: () => game()?.state ?? null,
    seatOf: (playerId) => {
      const i = playerId === null ? -1 : (game()?.players.indexOf(playerId) ?? -1);
      return i < 0 ? null : i;
    },
    openHands: () => game()?.settings.openHands ?? false,
  };

  const hub: SocketHub = {
    send(socketId, msg) {
      // The room swallows a throwing send (one bad socket must not undo the others), so a leak is remembered here and
      // rethrown by the next rig call: a test can never miss it.
      try {
        scanOutgoing(msg, { seat: scanContext.seatOf(sockets.get(socketId) ?? null), state: scanContext.state(), openHands: scanContext.openHands(), secrets, fight: store.get<{ fight: { revealed: string[]; round: number } | null }>('room')?.fight ?? null });
      } catch (e) {
        scanErrors.push(e as Error);
        throw e;
      }
      sent.push({ to: socketId, msg });
      for (const fn of [...taps]) fn(socketId, msg);
    },
    close(socketId) {
      closed.push(socketId);
      sockets.delete(socketId);
    },
    sockets: () => [...sockets].map(([id, playerId]) => ({ id, playerId, verified: verified.get(id) ?? null })),
    bind(socketId, playerId) {
      sockets.set(socketId, playerId);
    },
    lastSeen: (socketId) => (sockets.has(socketId) ? (silent.get(socketId) ?? clock.now()) : null),
  };
  const failNext = { freeCode: false };
  const directory: DirectoryPort = {
    setActive: (...args) => void directoryCalls.push({ fn: 'setActive', args }),
    setEnded: (...args) => void directoryCalls.push({ fn: 'setEnded', args }),
    freeCode: (...args) => {
      if (failNext.freeCode) {
        failNext.freeCode = false;
        throw new Error('directory down');
      }
      directoryCalls.push({ fn: 'freeCode', args });
    },
    recordResult: (...args) => void directoryCalls.push({ fn: 'recordResult', args }),
  };
  const rematchCalls: RematchSpec[] = [];
  const rematchCodes: (string | undefined)[] = [];
  const deps: RoomDeps = { clock, store, hub, random: () => {
      // Every random value the server draws (the fight seed, ...) is a secret the scan must never see.
      const v = Math.floor(rng.next() * 2 ** 32);
      secrets.push(String(v));
      return v;
    },
    directory, rematch: { start: (spec, code) => void (rematchCalls.push(spec), rematchCodes.push(code)) }, dev: opts.dev ?? false };
  secrets.push(String(opts.seed ?? 1));

  const rig: RoomRig = {
    room: opts.rematch ? Room.createRematch(opts.code ?? 'KQWZ', opts.rematch, deps)! : Room.create(opts.code ?? 'KQWZ', { playerId: '#0001', name: 'Host', color: 'Red' }, deps),
    clock,
    store,
    sent,
    closed,
    open(as) {
      const id = `s${nextSocket++}`;
      sockets.set(id, null);
      if (as !== undefined) verified.set(id, as);
      rig.room.connect(id);
      return id;
    },
    join(playerId, name = playerId, _color) {
      const id = rig.open(playerId);
      const token = `tok-${playerId}-0123456789abcdef`;
      secrets.push(token);
      rig.say(id, { t: 'hello', v: PROTOCOL_VERSION, playerId, token, name, lastSeq: null });
      return id;
    },
    say(socketId, msg) {
      rig.room.message(socketId, JSON.stringify(msg));
      checkScan();
    },
    sayRaw(socketId, raw) {
      rig.room.message(socketId, raw);
      checkScan();
    },
    advance(ms) {
      clock.jump(clock.now() + ms);
      // Like the Workers runtime: an alarm set at or before now fires again straight away (F2: the room re-arms that way
      // after one botAct). Bounded, so a bug cannot spin; a failing alarm backs off into the future and stops the loop.
      for (let i = 0; i < 100 && store.alarm !== null && store.alarm <= clock.now(); i++) rig.room.alarm();
      checkScan();
    },
    restart() {
      rig.room = Room.load(deps);
    },
    last(socketId, t) {
      for (let i = sent.length - 1; i >= 0; i--) {
        const s = sent[i]!;
        if (s.to === socketId && s.msg.t === t) return s.msg as never;
      }
      return null;
    },
    silence(socketId) {
      silent.set(socketId, clock.now());
    },
    drop(socketId) {
      const playerId = sockets.get(socketId) ?? null;
      sockets.delete(socketId);
      rig.room.disconnect(socketId, playerId);
      checkScan();
    },
    tap(fn) {
      taps.add(fn);
      return () => void taps.delete(fn);
    },
    to: (socketId) => sent.filter((s) => s.to === socketId).map((s) => s.msg),
    scanContext,
    secrets,
    directoryCalls,
    deps,
    failNext,
    rematchCalls,
    rematchCodes,
  };
  return rig;
}
