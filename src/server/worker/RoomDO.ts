// The Room Durable Object (phase-4-online §2.4, §7). A thin adapter: SQLite as the store, hibernating WebSockets as the
// hub, the one DO alarm as the Room's alarm. Every rule is in src/server/room.
import { DurableObject } from 'cloudflare:workers';
import type { Color } from '../../lobby/colorFight';
import type { ServerMsg } from '../../shared/protocol';
import type { DirectoryPort, RoomDeps, SocketHub } from '../room/deps';
import { Room } from '../room/room';
import type { RematchSpec } from '../room/rematch';
import { DIRECTORY_NAME, WS_PROTOCOL, type Env } from './env';
import { sqliteStore, type SqliteStore } from './store';

const random = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Kept on each socket across hibernation (≤ 2 KB). */
interface Attachment {
  id: string;
  playerId: string | null;
  verified: string | null;
  /** Q9 heartbeat: when the socket was accepted, until its first ping is answered. */
  openedAt?: number;
}

export class RoomDO extends DurableObject<Env> {
  private readonly store: SqliteStore;
  private room: Room | null = null;
  private readonly deps: RoomDeps;
  /** Sockets the Room asked to close: gone from `sockets()` at once, though the runtime closes them a moment later. */
  private readonly closing = new Set<string>();
  /** Directory calls go out one at a time, in order, and are retried: the index must end up as the Room last said. */
  private dirQueue: Promise<void> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = sqliteStore(ctx.storage);
    // Protocol pings never wake the DO (§7.3).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.deps = { clock: { now: () => Date.now() }, store: this.store, hub: this.hub(), random, directory: this.directoryPort(), rematch: { start: (spec, code) => this.ctx.waitUntil(this.makeRematch(spec, code)) }, dev: env.DEV_STARTS === '1' };
  }

  // ---- Adapters ---------------------------------------------------------------------------------------------

  private attachmentOf(ws: WebSocket): Attachment {
    return ws.deserializeAttachment() as Attachment;
  }

  private socketOf(id: string): WebSocket | undefined {
    return this.ctx.getWebSockets().find((ws) => this.attachmentOf(ws).id === id);
  }

  private hub(): SocketHub {
    return {
      send: (id, msg: ServerMsg) => this.socketOf(id)?.send(JSON.stringify(msg)),
      close: (id) => {
        this.closing.add(id);
        try {
          this.socketOf(id)?.close(1000, 'closed');
        } catch {
          // Already closed.
        }
      },
      sockets: () =>
        this.ctx
          .getWebSockets()
          .map((ws) => this.attachmentOf(ws))
          .filter((a) => !this.closing.has(a.id))
          .map((a) => ({ id: a.id, playerId: a.playerId, verified: a.verified })),
      bind: (id, playerId) => {
        const ws = this.socketOf(id);
        if (ws) ws.serializeAttachment({ ...this.attachmentOf(ws), playerId } satisfies Attachment);
      },
      // Q9 heartbeat: the runtime notes each auto-answered ping without waking the DO.
      lastSeen: (id) => {
        const ws = this.socketOf(id);
        if (!ws) return null;
        const seen = Math.max(this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0, this.attachmentOf(ws).openedAt ?? 0);
        return seen > 0 ? seen : null;
      },
    };
  }

  private directoryPort(): DirectoryPort {
    const call = (fn: (d: DurableObjectStub<import('./DirectoryDO').DirectoryDO>) => Promise<unknown>): void => {
      this.dirQueue = this.dirQueue.then(async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await fn(this.env.DIRECTORY.get(this.env.DIRECTORY.idFromName(DIRECTORY_NAME)));
            return;
          } catch {
            // Retried; after three tries the index is left as it was (code only in the log, §9).
          }
        }
        console.error('directory call failed after 3 tries');
      });
    };
    // Q12: each call names this room, so a room the player has moved on from cannot change their record.
    const from = (): string => this.store.get<{ code: string }>('room')?.code ?? '';
    return {
      setActive: (playerId, game) => {
        const code = from();
        call((d) => d.setActive(playerId, game, code));
      },
      setEnded: (playerId, code) => {
        const room = from();
        call((d) => d.setEnded(playerId, code, room));
      },
      freeCode: (code) => call((d) => d.freeCode(code)),
      recordResult: (r, names) => call((d) => d.recordResult(r, names)),
    };
  }

  /**
   * Q17: the host tapped Rematch. A fresh code from the Directory, the new Room made from the spec (another DO), then this Room
   * is told its code so it can send it to everyone on Game over. Any failure frees the code and lets the host tap again.
   */
  private async makeRematch(spec: RematchSpec, known?: string): Promise<void> {
    let code = known ?? null;
    try {
      if (code === null) {
        code = await this.env.DIRECTORY.get(this.env.DIRECTORY.idFromName(DIRECTORY_NAME)).rematchCode();
        // Stored before the room is made: a retry or a restart then reuses it, and no second room can appear.
        this.current()?.rematchAllocated(code);
        await this.settle();
      }
      if (await this.env.ROOM.get(this.env.ROOM.idFromName(code)).initRematch(code, spec)) this.current()?.rematchReady(code);
    } catch {
      // The room may or may not exist: the code is kept, and the host's next tap asks again with it.
      console.error('rematch room failed');
    }
    await this.settle();
  }

  /** Q17: make this DO's Room the rematch room for `code` (the Directory handed it out). False when the code's Room is in use. */
  async initRematch(code: string, spec: RematchSpec): Promise<boolean> {
    const room = Room.createRematch(code, spec, this.deps);
    if (room === null) return false;
    this.room = room;
    await this.settle();
    return true;
  }

  /** The Room for this DO, woken from storage; null until a lobby was created here. */
  private current(): Room | null {
    if (this.room) return this.room;
    if (this.store.get('room') === null) return null;
    this.room = Room.load(this.deps);
    return this.room;
  }

  /** Applies the alarm the Room asked for during this event (never inside a transaction). */
  private async settle(): Promise<void> {
    const a = this.store.takeAlarm();
    if (a === undefined) return;
    if (a === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(a);
  }

  // ---- RPC from the Worker ----------------------------------------------------------------------------------

  /** §4.1: the Directory has handed out `code`. A closed room under that code is wiped (R1 carry-over). */
  async init(code: string, host: { playerId: string; name: string; color: Color }): Promise<boolean> {
    const room = Room.createOrReset(code, host, this.deps);
    if (room === null) return false;
    this.room = room;
    await this.settle();
    return true;
  }

  /** Q12 (Blake, 2026-12-07): the player created a new game; a lobby seat here is freed, a game seat stays (C-164). */
  async leave(playerId: string): Promise<void> {
    const room = this.current();
    if (!room) return;
    try {
      room.leaveBy(playerId);
    } catch {
      console.error('room leave failed');
    }
    await this.settle();
  }

  // ---- Sockets ----------------------------------------------------------------------------------------------

  /** The Worker has verified the player (ID + token) and passes the ID in a header; the socket is bound to it. */
  override async fetch(request: Request): Promise<Response> {
    const verified = request.headers.get('x-verified-player');
    if (request.headers.get('upgrade') !== 'websocket' || verified === null) return new Response('expected a websocket', { status: 426 });
    const room = this.current();
    if (room === null) return new Response('no such room', { status: 404 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const id = crypto.randomUUID();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, playerId: null, verified, openedAt: Date.now() } satisfies Attachment);
    room.connect(id);
    return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': WS_PROTOCOL } });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const a = this.attachmentOf(ws);
    const room = this.current();
    if (room === null || typeof message !== 'string') return void ws.close(1003, 'text only');
    try {
      room.message(a.id, message);
    } catch {
      // A thrown job was rolled back by the Room; log the code only (§9: no names, text or tokens).
      console.error('room message failed');
    }
    await this.settle();
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.gone(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.gone(ws);
  }

  private async gone(ws: WebSocket): Promise<void> {
    const a = this.attachmentOf(ws);
    this.closing.add(a.id);
    try {
      this.current()?.disconnect(a.id, a.playerId);
    } catch {
      console.error('room disconnect failed');
    }
    await this.settle();
  }

  override async alarm(): Promise<void> {
    const room = this.current();
    if (room === null) return;
    try {
      room.alarm();
    } catch {
      // R3 finding 2: the Room backed the alarm off; log the count and the wait (code only, §9).
      console.error(`room alarm failed (${this.store.get<number>('alarmFails') ?? 1} in a row); retry in ${Math.round((Math.max(0, (await this.ctx.storage.getAlarm()) ?? 0) - Date.now()) / 1000)} s`);
    }
    await this.settle();
  }
}
