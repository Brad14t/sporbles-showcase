// Task 9.3: the reconnecting socket (phase-4-online §7.3). Fake WebSocket, fake clock, fake page events.
import { describe, expect, it } from 'vitest';
import { backoffMs, createSocket, roomProtocols, roomSocketUrl, type WebSocketLike } from '../src/session/network/socket';
import { PROTOCOL_VERSION, type ServerMsg } from '../src/shared/protocol';
import { fakeClock } from './helpers/fakeClock';

class FakeWs implements WebSocketLike {
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string, readonly protocols: string[]) {}
  send(d: string) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
  }
  /** The server side: the socket opens and the server says something. */
  open() {
    this.onopen?.();
  }
  say(m: ServerMsg | 'pong') {
    this.onmessage?.({ data: m === 'pong' ? 'pong' : JSON.stringify(m) });
  }
  drop() {
    this.onclose?.();
  }
}

function rig() {
  const clock = fakeClock();
  const sockets: FakeWs[] = [];
  const visible = new Set<() => void>();
  const online = new Set<() => void>();
  let isVisible = true;
  const s = createSocket({
    url: 'wss://x/api/rooms/KQWZ/ws',
    protocols: () => roomProtocols('#0001', 'a'.repeat(32)),
    identity: () => ({ playerId: '#0001', token: 'a'.repeat(32), name: 'Ann' }),
    open: (url, protocols) => {
      const w = new FakeWs(url, protocols);
      sockets.push(w);
      return w;
    },
    clock,
    page: {
      visible: () => isVisible,
      onVisible: (fn) => (visible.add(fn), () => void visible.delete(fn)),
      onOnline: (fn) => (online.add(fn), () => void online.delete(fn)),
    },
  });
  const states: string[] = [];
  s.onState((c) => states.push(c));
  const lobby: ServerMsg = { t: 'joinError', error: 'full' };
  void lobby;
  return {
    clock,
    sockets,
    s,
    states,
    last: () => sockets.at(-1)!,
    show: () => ((isVisible = true), visible.forEach((f) => f())),
    hide: () => ((isVisible = false), visible.forEach((f) => f())),
    online: () => online.forEach((f) => f()),
    /** Opens the newest socket and has the server accept the hello. */
    connectOk: () => {
      const w = sockets.at(-1)!;
      w.open();
      w.say({ t: 'presence', seat: 0, online: true });
    },
  };
}

describe('§7.3: reconnecting', () => {
  it('§7.3: backoff is 1, 2, 4, 8, 16, 30, 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(backoffMs)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  it('§3 §7.3: the hello carries the protocol version, the identity and the last seq; the token rides in a subprotocol, not the URL', () => {
    const r = rig();
    r.s.start();
    expect(r.last().url).toBe('wss://x/api/rooms/KQWZ/ws');
    expect(r.last().url).not.toContain('aaaa');
    expect(r.last().protocols).toEqual(['tock1', `auth.#0001.${'a'.repeat(32)}`]);
    r.last().open();
    expect(JSON.parse(r.last().sent[0]!)).toEqual({ t: 'hello', v: PROTOCOL_VERSION, playerId: '#0001', token: 'a'.repeat(32), name: 'Ann', lastSeq: null });
    r.last().say({ t: 'batch', batch: { seq: 7 } as never });
    r.last().drop();
    r.clock.advance(1000);
    r.last().open();
    expect(JSON.parse(r.last().sent[0]!).lastSeq).toBe(7);
    expect(roomSocketUrl('https://game.example', 'KQWZ')).toBe('wss://game.example/api/rooms/KQWZ/ws');
  });

  it('§7.3: a dropped link retries after 1, 2, 4 s; a good connection starts the backoff over', () => {
    const r = rig();
    r.s.start();
    r.connectOk();
    expect(r.s.state()).toBe('connected');
    r.last().drop();
    expect(r.s.state()).toBe('reconnecting');
    expect(r.sockets).toHaveLength(1);
    r.clock.advance(999);
    expect(r.sockets).toHaveLength(1);
    r.clock.advance(1);
    expect(r.sockets).toHaveLength(2);
    r.last().drop(); // failed again, never connected
    r.clock.advance(1999);
    expect(r.sockets).toHaveLength(2);
    r.clock.advance(1);
    expect(r.sockets).toHaveLength(3);
    r.last().drop();
    r.clock.advance(4000);
    expect(r.sockets).toHaveLength(4);
    r.connectOk();
    expect(r.s.state()).toBe('connected');
    r.last().drop();
    r.clock.advance(1000); // back to 1 s after a success
    expect(r.sockets).toHaveLength(5);
  });

  it('§7.3: visibilitychange to visible and online reconnect at once', () => {
    const r = rig();
    r.s.start();
    r.connectOk();
    r.last().drop(); // iOS closed it in the background
    expect(r.sockets).toHaveLength(1);
    r.show();
    expect(r.sockets).toHaveLength(2); // no waiting for the 1 s backoff
    r.last().drop();
    r.clock.advance(500);
    r.online();
    expect(r.sockets).toHaveLength(3);
  });

  it('Q9 §7.1: the app going to the background or closing closes the socket, so the server starts the 7 s grace; back in front it reconnects at once (Blake, 2026-12-07 online test)', () => {
    const r = rig();
    r.s.start();
    r.connectOk();
    r.hide();
    expect(r.last().closed).toBe(true); // the server hears the close now, not when iOS gets round to it
    r.clock.advance(120_000);
    expect(r.sockets).toHaveLength(1); // no retries while hidden
    r.show();
    expect(r.sockets).toHaveLength(2);
    r.connectOk();
    expect(r.states.at(-1)).toBe('connected');
  });

  it('§7.3: back in the foreground with a link that looks open but is silent is replaced after 3 s', () => {
    const r = rig();
    r.s.start();
    r.connectOk();
    r.show();
    expect(r.last().sent.at(-1)).toBe('ping');
    r.clock.advance(3000);
    expect(r.sockets).toHaveLength(2); // no pong: the old link was dead
    // A link that answers is kept.
    r.connectOk();
    r.show();
    r.last().say('pong');
    r.clock.advance(3000);
    expect(r.sockets).toHaveLength(2);
  });

  it('§7.3 Q9: a heartbeat ping goes out every 3 s while connected (the server marks a silent seat offline), and a link silent for 50 s is replaced (Blake, 2026-12-07)', () => {
    const r = rig();
    r.s.start();
    r.connectOk();
    r.clock.advance(2_999);
    expect(r.last().sent.filter((m) => m === 'ping')).toHaveLength(0);
    r.clock.advance(1);
    expect(r.last().sent.filter((m) => m === 'ping')).toHaveLength(1);
    for (let i = 0; i < 10; i++) {
      r.last().say('pong');
      r.clock.advance(3_000);
    }
    expect(r.last().sent.filter((m) => m === 'ping')).toHaveLength(11);
    expect(r.sockets).toHaveLength(1); // answered every time
    r.clock.advance(60_000); // then nothing at all
    expect(r.sockets.length).toBeGreaterThan(1);
  });

  it('§4.2 §7.6: a joinError, an ended or an updateRequired closes for good: no retry', () => {
    for (const m of [{ t: 'joinError', error: 'full' }, { t: 'ended', reason: 'abandoned', code: 'KQWZ' }, { t: 'updateRequired' }] as ServerMsg[]) {
      const r = rig();
      const got: string[] = [];
      r.s.onMessage((x) => got.push(x.t));
      r.s.start();
      r.last().open();
      r.last().say(m);
      r.last().drop();
      r.clock.advance(120_000);
      expect(r.sockets, m.t).toHaveLength(1);
      expect(got).toEqual([m.t]); // the screen still hears why
    }
  });

  it('§7.3: close() stops everything', () => {
    const r = rig();
    r.s.start();
    r.connectOk();
    r.s.close();
    r.clock.advance(300_000);
    r.show();
    r.online();
    expect(r.sockets).toHaveLength(1);
    expect(r.last().closed).toBe(true);
  });
});
