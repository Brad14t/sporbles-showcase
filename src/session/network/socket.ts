// The phone's WebSocket to a room (phase-4-online §7.3): one Transport that reconnects by itself.
//  - backoff 1, 2, 4 … 30 s while the link is down;
//  - at once when the page becomes visible again or the browser says it is online;
//  - a protocol ping now and then (the server answers without waking), and a link that goes silent is replaced.
// Browser objects are passed in, so tests use fakes. The session and screens only see `Transport`.
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../../shared/protocol';
import type { Clock, Connection } from '../local/types';
import type { Transport } from './session';

/** §7.3: 1, 2, 4, 8, 16, then 30 s for every try after. */
export function backoffMs(attempt: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.max(0, attempt));
}

export interface WebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

export interface SocketDeps {
  /** ws(s)://host/api/rooms/CODE/ws */
  url: string;
  /** The subprotocols for each try: `tock1` and the auth one (§3). Called per try, so a token is never kept in the socket object. */
  protocols(): string[];
  /** The Player ID, token and name for the hello. */
  identity(): { playerId: string; token: string; name: string };
  open(url: string, protocols: string[]): WebSocketLike;
  clock: Clock;
  /** document.visibilityState and its events, window 'online'. Null where there is none (tests). */
  page: {
    visible(): boolean;
    onVisible(fn: () => void): () => void;
    onOnline(fn: () => void): () => void;
  } | null;
}

/** §7.3: a link silent for this long is dead (a phone that lost its network without a close). */
const SILENT_MS = 50_000;
/** Q9 heartbeat (Blake, 2026-12-07): the server marks a socket silent for 7 s as dead, so ping well inside that. */
const PING_MS = 3_000;
/** After the page returns, a ping that gets no answer in this long means the old link died in the background. */
const WAKE_CHECK_MS = 3_000;

export interface Socket extends Transport {
  /** Opens the first connection. */
  start(): void;
  state(): Connection;
}

export function createSocket(deps: SocketDeps): Socket {
  const { clock } = deps;
  let ws: WebSocketLike | null = null;
  let state: Connection = 'reconnecting';
  let attempt = 0;
  let lastSeq: number | null = null;
  let lastFrame = 0;
  /** Counts every frame heard, so "did anything arrive since" never depends on two timestamps differing. */
  let frames = 0;
  let retryTimer: number | null = null;
  let pingTimer: number | null = null;
  let wakeTimer: number | null = null;
  let closed = false;
  /** The server refused or ended this connection on purpose: nothing to retry. */
  let fatal = false;
  const messages = new Set<(m: ServerMsg) => void>();
  const states = new Set<(c: Connection) => void>();

  const setState = (c: Connection) => {
    if (c === state) return;
    state = c;
    for (const fn of [...states]) fn(c);
  };
  const clearTimer = (id: number | null) => id !== null && clock.clearTimeout(id);

  const detach = () => {
    const old = ws;
    ws = null;
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = old.onerror = null;
    try {
      old.close(1000, 'bye');
    } catch {
      // Already closed.
    }
  };

  const schedulePing = () => {
    clearTimer(pingTimer);
    pingTimer = clock.setTimeout(() => {
      if (!ws || closed) return;
      if (clock.now() - lastFrame > SILENT_MS) return lost(); // silent: replace the link
      try {
        ws.send('ping');
      } catch {
        return lost();
      }
      schedulePing();
    }, PING_MS);
  };

  /** The link is gone or dead: say so, and try again after the backoff. */
  const lost = () => {
    detach();
    clearTimer(pingTimer);
    if (closed || fatal) return;
    setState('reconnecting');
    clearTimer(retryTimer);
    retryTimer = clock.setTimeout(connect, backoffMs(attempt++));
  };

  const connect = () => {
    retryTimer = null;
    if (closed || fatal) return;
    detach();
    let sock: WebSocketLike;
    try {
      sock = deps.open(deps.url, deps.protocols());
    } catch {
      return lost();
    }
    ws = sock;
    lastFrame = clock.now();
    sock.onopen = () => {
      const id = deps.identity();
      const hello: ClientMsg = { t: 'hello', v: PROTOCOL_VERSION, playerId: id.playerId, token: id.token, name: id.name, lastSeq };
      sock.send(JSON.stringify(hello));
    };
    sock.onmessage = (e) => {
      lastFrame = clock.now();
      frames++;
      if (typeof e.data !== 'string' || e.data === 'pong') return;
      let m: ServerMsg;
      try {
        m = JSON.parse(e.data) as ServerMsg;
      } catch {
        return;
      }
      if (m.t === 'snapshot') lastSeq = m.snap.seq;
      else if (m.t === 'batch') lastSeq = m.batch.seq;
      if (m.t === 'joinError' || m.t === 'updateRequired' || m.t === 'ended') fatal = true; // the server closes next; do not retry
      // The first real message proves the hello was accepted: only now is the link "connected".
      if (!fatal && state !== 'connected') {
        attempt = 0;
        setState('connected');
        schedulePing();
      }
      for (const fn of [...messages]) fn(m);
    };
    sock.onclose = sock.onerror = () => {
      if (ws === sock) lost();
    };
  };

  /** Now, not after the backoff (§7.3). */
  const reconnectNow = () => {
    if (closed || fatal) return;
    clearTimer(retryTimer);
    attempt = 0;
    setState('reconnecting');
    connect();
  };

  const offPage: (() => void)[] = [];
  if (deps.page) {
    const page = deps.page;
    offPage.push(
      page.onVisible(() => {
        if (closed || fatal) return;
        if (!page.visible()) {
          // Q9, §7.1 (Blake, 2026-12-07 online test): close the link ourselves when the app is hidden or closed, so the
          // server hears it now and starts the 7 s grace; iOS may otherwise keep a dead socket "open" for minutes.
          detach();
          clearTimer(pingTimer);
          clearTimer(retryTimer);
          clearTimer(wakeTimer);
          setState('reconnecting');
          return;
        }
        if (state !== 'connected' || !ws) return reconnectNow();
        // iOS may have closed the socket while the app was away, without telling the page: ask, and replace it if it is silent.
        const before = frames;
        try {
          ws.send('ping');
        } catch {
          return reconnectNow();
        }
        clearTimer(wakeTimer);
        wakeTimer = clock.setTimeout(() => frames === before && !closed && reconnectNow(), WAKE_CHECK_MS);
      }),
      page.onOnline(() => page.visible() && reconnectNow()),
    );
  }

  return {
    start: () => connect(),
    state: () => state,
    send(m) {
      if (ws && state === 'connected') ws.send(JSON.stringify(m));
    },
    onMessage(fn) {
      messages.add(fn);
      return () => void messages.delete(fn);
    },
    onState(fn) {
      states.add(fn);
      return () => void states.delete(fn);
    },
    reconnect: reconnectNow,
    close() {
      closed = true;
      clearTimer(retryTimer);
      clearTimer(pingTimer);
      clearTimer(wakeTimer);
      for (const off of offPage) off();
      detach();
    },
  };
}

/** The real browser's pieces. */
export function browserPage(): NonNullable<SocketDeps['page']> {
  // pagehide: a closed tab or app may not get a visibilitychange first (§7.1).
  let gone = false;
  return {
    visible: () => document.visibilityState === 'visible' && !gone,
    onVisible(fn) {
      const hide = () => ((gone = true), fn());
      const show = () => ((gone = false), fn());
      document.addEventListener('visibilitychange', fn);
      window.addEventListener('pagehide', hide);
      window.addEventListener('pageshow', show);
      return () => {
        document.removeEventListener('visibilitychange', fn);
        window.removeEventListener('pagehide', hide);
        window.removeEventListener('pageshow', show);
      };
    },
    onOnline(fn) {
      window.addEventListener('online', fn);
      return () => window.removeEventListener('online', fn);
    },
  };
}

/** `wss://host/api/rooms/CODE/ws` from the page's own origin (the Worker serves both, §2.4). */
export function roomSocketUrl(origin: string, code: string): string {
  return `${origin.replace(/^http/, 'ws')}/api/rooms/${code}/ws`;
}

/** §3: `tock1` plus the auth subprotocol; the token never rides in the URL. */
export function roomProtocols(playerId: string, token: string): string[] {
  return ['tock1', `auth.${playerId}.${token}`];
}
