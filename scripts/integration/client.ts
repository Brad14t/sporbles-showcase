// A headless phone for the integration run: real HTTP + WebSocket against a running server (wrangler dev or the live
// Worker), Node's built-in WebSocket, the same protocol and the same Easy-bot decisions the phone makes from its own view.
import { createSeededRng, listLegalMoves, type Move, type SeatView } from '../../src/engine/index';
import { easyDecide } from '../../src/bots/easy';
import { hashToken } from '../../src/shared/hash';
import { PROTOCOL_VERSION, type Batch, type ClientMsg, type LobbyView, type ServerMsg, type Snapshot } from '../../src/shared/protocol';

export const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:8787';
const WS_BASE = BASE.replace(/^http/, 'ws');

const hex = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One device: an ID, a token, and (when connected) one socket. */
export class Phone {
  readonly token = hex();
  /** A made-up network per phone (dev servers only). */
  readonly ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  playerId: string;
  lobby: LobbyView | null = null;
  snap: Snapshot | null = null;
  view: SeatView | null = null;
  seq = 0;
  you = -1;
  actions = 0;
  log: ServerMsg[] = [];
  /** Arrival time (ms since epoch) of each message in `log`, same index. */
  logAt: number[] = [];
  private ws: WebSocket | null = null;
  private waiters: { test: (m: ServerMsg) => boolean; resolve: (m: ServerMsg) => void }[] = [];
  deadline: number | null = null;
  timeouts = 0;
  /** Set false to keep this phone from acting (to let the turn timer run out). */
  acting = true;

  constructor(
    readonly name: string,
    id: string,
  ) {
    this.playerId = id;
  }

  async hello(): Promise<void> {
    const res = await fetch(`${BASE}/api/hello`, { method: 'POST', body: JSON.stringify({ playerId: this.playerId, token: this.token, name: this.name, confirmed: false }) });
    const r = (await res.json()) as { ok: boolean; playerId: string };
    if (!r.ok) throw new Error('hello refused');
    this.playerId = r.playerId;
  }

  async create(color: string): Promise<string> {
    const res = await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ playerId: this.playerId, token: this.token, name: this.name, color }) });
    const r = (await res.json()) as { ok: boolean; code?: string; error?: string };
    if (!r.ok || !r.code) throw new Error(`create: ${r.error}`);
    return r.code;
  }

  async me(): Promise<unknown> {
    const res = await fetch(`${BASE}/api/me`, { headers: { 'x-player-id': this.playerId, 'x-token': this.token } });
    return res.json();
  }

  /** Opens the socket and says hello. Resolves with the first lobby or snapshot (or rejects on joinError). */
  async connect(code: string, lastSeq: number | null = null): Promise<void> {
    // `headers` is Node's own WebSocket option: the dev server lets a run pose as its own network (join limit is per IP).
    const ws = new (WebSocket as unknown as new (u: string, o: object) => WebSocket)(`${WS_BASE}/api/rooms/${code}/ws`, { protocols: ['tock1', `auth.${this.playerId}.${this.token}`], headers: { 'x-test-ip': this.ip } });
    this.ws = ws;
    // Q9 heartbeat, as the phone's own socket sends it: without it the server marks a quiet socket offline after 14 s.
    this.ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 5000);
    ws.onmessage = (e) => this.onRaw(String(e.data));
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('socket error'));
    });
    this.send({ t: 'hello', v: PROTOCOL_VERSION, playerId: this.playerId, token: this.token, name: this.name, lastSeq });
    const first = await this.next((m) => m.t === 'lobby' || m.t === 'snapshot' || m.t === 'joinError' || m.t === 'ended');
    if (first.t === 'joinError') throw new Error(`joinError ${first.error}`);
  }

  send(m: ClientMsg): void {
    this.ws!.send(JSON.stringify(m));
  }

  /** Drops the socket without leaving (a phone going to the background). */
  private ping: ReturnType<typeof setInterval> | null = null;

  drop(): void {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
    this.ws?.close();
    this.ws = null;
  }

  next(test: (m: ServerMsg) => boolean, ms = 20_000): Promise<ServerMsg> {
    const seen = this.log.find(test);
    void seen; // only messages from now on count: callers wait for what they just asked for
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting (last: ${this.log.at(-1)?.t})`)), ms);
      this.waiters.push({ test, resolve: (m) => (clearTimeout(t), resolve(m)) });
    });
  }

  private onRaw(raw: string): void {
    if (raw === 'pong') return; // the keepalive's answer (Q9)
    const m = JSON.parse(raw) as ServerMsg;
    this.log.push(m);
    this.logAt.push(Date.now());
    if (m.t === 'lobby') this.lobby = m.lobby;
    if (m.t === 'snapshot') {
      this.snap = m.snap;
      this.view = m.snap.view;
      this.seq = m.snap.seq;
      this.you = m.snap.you;
      this.deadline = m.snap.deadline;
    }
    if (m.t === 'batch') {
      this.view = m.batch.view;
      this.seq = m.batch.seq;
      this.deadline = m.batch.deadline;
      if (m.batch.action.kind === 'timeout') this.timeouts++;
    }
    const w = this.waiters.findIndex((x) => x.test(m));
    if (w >= 0) this.waiters.splice(w, 1)[0]!.resolve(m);
    if (m.t === 'snapshot' || m.t === 'batch' || m.t === 'deadline') this.maybeAct();
  }

  private readonly rng = createSeededRng(Math.floor(Math.random() * 2 ** 31));
  private inFlight = false;
  /** Hard stop (the plan's cap: a run never plays a game to its end). The test stops everyone once each seat made 20. */
  cap = 120;

  /** The last accepted action's seq: the next one waits for that batch (the server sends actResult first). */
  private expect = 0;

  private maybeAct(): void {
    const v = this.view;
    if (!v || !this.acting || this.inFlight || this.actions >= this.cap || v.result || v.phase === 'over' || this.seq < this.expect) return;
    const legal: Move[] = v.phase === 'play' && v.turn.seat === this.you ? listLegalMoves(v, this.you) : [];
    const d = easyDecide(v, this.you, legal, this.rng);
    if (!d) return;
    this.inFlight = true;
    const id = `${this.playerId}-${++this.sent}`;
    this.send({ t: 'act', id, seq: this.seq, action: d.kind === 'move' ? { kind: 'move', move: d.move } : d });
    const t = setTimeout(() => (this.inFlight = false), 5000);
    void this.next((m) => m.t === 'actResult' && m.id === id, 5000)
      .catch(() => null)
      .then((m) => {
        clearTimeout(t);
        this.inFlight = false;
        if (m && m.t === 'actResult' && m.result.ok) {
          this.actions++;
          this.expect = m.result.seq;
        }
        this.maybeAct();
      });
  }

  private sent = 0;

  /** Lets the phone start deciding from its current view (after `acting` was switched back on). */
  nudge(): void {
    this.maybeAct();
  }

  close(): void {
    this.drop();
  }
}

export { hashToken, sleep };
export type { Batch };
