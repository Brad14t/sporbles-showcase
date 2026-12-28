// Task 9.2: NetworkSession on the real server core (phase-4-online §5.3, §5.4). The fake server wraps a roomRig Room.
import { describe, expect, it } from 'vitest';
import { listLegalMoves, viewFor } from '../src/engine/index';
import { createNetworkSession, type NetworkSession, type Transport } from '../src/session/network/session';
import { offset } from '../src/session/network/clockOffset';
import type { EventBatch } from '../src/session/local/types';
import type { ServerMsg } from '../src/shared/protocol';
import { fakeLink, firstSnapshot, type FakeLink } from './helpers/fakeServer';
import { next, started, stored, tamper } from './helpers/startedRoom';

/** One NetworkSession per seat of a started game. */
function sessions(n = 3, opts: Parameters<typeof started>[2] = {}, skew = 0) {
  const g = started(n, 'FFA', opts);
  const links: FakeLink[] = g.ids.map((id, i) => fakeLink(g.r, id, g.socks[i]!));
  const clock = { now: () => g.r.clock.now() + skew };
  const ss: NetworkSession[] = g.ids.map((_, i) => createNetworkSession(links[i]!, firstSnapshot(g.r, g.socks[i]!), clock));
  return { ...g, links, ss, clock };
}

describe('§5.4: reads come from the cache', () => {
  it('§5.4: view, legalMoves, status, history, seats and meta come from the last snapshot and batches', async () => {
    const { r, ss } = sessions();
    const actor = next(r).seat;
    const me = ss[actor]!;
    expect(me.you()).toBe(actor);
    expect(me.view(actor)).toEqual(viewFor(stored(r).state, actor));
    expect(me.seats()).toHaveLength(3);
    expect(me.meta()).toEqual({ bot: false, dev: false, counts: true });
    expect(me.status(actor)).toBe('play');
    expect(me.history(actor)).toEqual([]);
    // Q20: the phone lists its own moves from its own view.
    expect(me.legalMoves(actor)).toEqual(listLegalMoves(me.view(actor), actor));
    expect(me.legalMoves((actor + 1) % 3)).toEqual([]); // not the seat to act (and not this phone's seat)
    // After the actor's move every phone has one more history entry and the new view.
    const mine = next(r);
    expect((await me.act(mine.seat, mine.action)).ok).toBe(true);
    for (const s of ss) {
      expect(s.history(s.you()).map((e) => e.seq)).toEqual([1]);
      expect(s.view(s.you())).toEqual(viewFor(stored(r).state, s.you())); // the batch's view, not the first snapshot's
    }
  });

  it('§5.4: preview and noMoveReason run locally on the cached view', () => {
    const { r, ss, links } = sessions();
    const { seat } = next(r);
    const me = ss[seat]!;
    const moves = me.legalMoves(seat);
    const before = links[seat]!.sent.length;
    expect(moves.length).toBeGreaterThan(0);
    expect(me.preview(seat, moves[0]!)).not.toBeNull();
    expect(me.noMoveReason(seat)).toBeNull(); // it has a legal move
    expect(links[seat]!.sent.length).toBe(before); // no round trip (Q20)
  });
});

describe('§5.4: acting', () => {
  it("§5.4: act resolves with the server's actResult", async () => {
    const { r, ss, links } = sessions();
    const { seat, action } = next(r);
    const res = await ss[seat]!.act(seat, action);
    expect(res.ok).toBe(true);
    const sent = links[seat]!.sent.find((m) => m.t === 'act')!;
    expect(sent).toMatchObject({ t: 'act', seq: 0 });
    // A refused action comes back refused, not thrown.
    const bad = await ss[seat]!.act(seat, { kind: 'discard', cardId: 'nope' });
    expect(bad.ok).toBe(false);
  });

  it('§5.4: a second act before the first actResult is refused and sends nothing', async () => {
    const { r, ss, links } = sessions();
    const { seat, action } = next(r);
    links[seat]!.hold(true); // the server's answer is still on the wire
    const first = ss[seat]!.act(seat, action);
    const sentBefore = links[seat]!.sent.length;
    const second = await ss[seat]!.act(seat, action);
    expect(second).toEqual({ ok: false, reason: 'busy' });
    expect(links[seat]!.sent.length).toBe(sentBefore);
    links[seat]!.hold(false);
    expect((await first).ok).toBe(true);
  });

  it('§5.4: idle sends idle with the last seq', async () => {
    const { r, ss, links } = sessions(3, { rules: { turnTimerSeconds: 30 } });
    const { seat, action } = next(r);
    await ss[seat]!.act(seat, action);
    ss[(seat + 1) % 3]!.idle();
    expect(links[(seat + 1) % 3]!.sent.at(-1)).toEqual({ t: 'idle', seq: 1 });
  });
});

describe('§5.4: batches and snapshots', () => {
  it('§5.4: subscribe delivers batches in seq order and drops duplicates', async () => {
    const { r, ss, links, ids, socks, clock } = sessions();
    const actorSeat = next(r).seat;
    const w = (actorSeat + 1) % 3;
    // The watcher's phone, with a wire we can also push a message into by hand.
    const handlers = new Set<(m: ServerMsg) => void>();
    const wire: Transport = { ...links[w]!, onMessage: (fn) => (handlers.add(fn), links[w]!.onMessage(fn)) };
    const watcher = createNetworkSession(wire, firstSnapshot(r, socks[w]!), clock);
    const seen: number[] = [];
    watcher.subscribe((b: EventBatch) => seen.push(b.seq));
    const a = next(r);
    await ss[a.seat]!.act(a.seat, a.action);
    expect(seen).toEqual([1]);
    // The same batch arrives again (a retry on a flaky link): dropped.
    const dup = links[w]!.received.filter((m): m is Extract<ServerMsg, { t: 'batch' }> => m.t === 'batch').at(-1)!;
    for (const fn of handlers) fn(dup);
    expect(seen).toEqual([1]);
    const b = next(r);
    await ss[b.seat]!.act(b.seat, b.action);
    expect(seen).toEqual([1, 2]);
    // An old batch (seq 1) after seq 2 is dropped too, and a jump (a lost batch) asks for a fresh snapshot instead of showing it.
    for (const fn of handlers) fn(dup);
    expect(seen).toEqual([1, 2]);
    void ids;
  });

  it('§5.4: a gap in the batches reconnects for a fresh snapshot instead of showing a jump', async () => {
    const { r, ss, links, socks, clock } = sessions();
    const w = (next(r).seat + 1) % 3;
    const handlers = new Set<(m: ServerMsg) => void>();
    let reconnects = 0;
    const wire: Transport = { ...links[w]!, onMessage: (fn) => (handlers.add(fn), links[w]!.onMessage(fn)), reconnect: () => void reconnects++ };
    const watcher = createNetworkSession(wire, firstSnapshot(r, socks[w]!), clock);
    const seen: number[] = [];
    watcher.subscribe((b) => seen.push(b.seq));
    const a = next(r);
    await ss[a.seat]!.act(a.seat, a.action);
    const real = links[w]!.received.filter((m): m is Extract<ServerMsg, { t: 'batch' }> => m.t === 'batch').at(-1)!;
    for (const fn of handlers) fn({ t: 'batch', batch: { ...real.batch, seq: 5 } });
    expect(seen).toEqual([1]);
    expect(reconnects).toBe(1);
  });

  it('§5.4: a snapshot after reconnect replaces the cache without firing batches', async () => {
    const { r, ss, links } = sessions();
    const fired: number[] = [];
    const snaps: number[] = [];
    const watcher = ss.find((s) => s.you() !== next(r).seat)!;
    watcher.subscribe((b) => fired.push(b.seq));
    watcher.onSnapshot((seq) => snaps.push(seq));
    const link = links[watcher.you()]!;
    link.cut();
    // Two actions happen while it is away.
    for (let i = 0; i < 2; i++) {
      const { seat, action } = next(r);
      const s = ss[seat]!;
      if (s === watcher) throw new Error('the watcher must not be the actor in this scripted run');
      await s.act(seat, action);
    }
    expect(fired).toEqual([]);
    link.reconnect();
    expect(snaps).toEqual([2]);
    expect(fired).toEqual([]); // a rejoin never replays animations
    expect(watcher.history(watcher.you()).map((e) => e.seq)).toEqual([1, 2]); // the Moves log has what happened
    expect(watcher.view(watcher.you())).toEqual(viewFor(stored(r).state, watcher.you()));
  });
});

describe('§5.4: the clock', () => {
  it('§5.4: deadline is converted with the clock offset', async () => {
    const skew = 7_000; // this phone's clock runs 7 s ahead of the server's
    const { r, ss } = sessions(3, { rules: { turnTimerSeconds: 30 } }, skew);
    const { seat } = next(r);
    const watcher = ss.find((s) => s.you() !== seat)!;
    ss[seat]!.idle(); // the actor's queue drained: its countdown starts
    const dl = r.last(r.deps.hub.sockets().find((s) => s.playerId === `#000${watcher.you() + 1}`)!.id, 'deadline')!;
    expect(dl.at).not.toBeNull();
    // The server says "at" in its clock; the phone shows it in its own: at − (serverNow − localNow).
    expect(watcher.deadline(seat)).toBe(dl.at! - offset(dl.serverNow, r.clock.now() + skew));
    expect(watcher.deadline(seat)).toBe(dl.at! + skew);
    expect(watcher.deadline((seat + 1) % 3)).toBeNull();
  });
});

describe('§5.4: chat and collusion go through the server', () => {
  it('C-187 §5.4: chat and onChat go through the server', () => {
    const { ss } = sessions();
    const got: string[] = [];
    ss[1]!.onChat((m) => got.push(`${m.seat}:${m.text}`));
    ss[0]!.chat(0, 'hello');
    expect(got).toEqual(['0:hello']);
  });

  it('R-15.4 §5.4: startCollusion, vote and onCollusion round-trip', async () => {
    const { ss } = sessions(3);
    const shown: string[][] = [[], [], []];
    ss.forEach((s, i) => s.onCollusion((c) => shown[i]!.push(c.kind)));
    expect(ss[0]!.collusionUsed(0)).toBe(false);
    const r = await ss[0]!.startCollusion(0, [1]);
    expect(r.ok).toBe(true);
    expect(ss[0]!.collusionUsed(0)).toBe(true); // once per round (C-182)
    expect((await ss[0]!.startCollusion(0, [2])).ok).toBe(false);
    expect(shown.every((k) => k[0] === 'open')).toBe(true);
    await ss[1]!.vote(1, true);
    await ss[2]!.vote(2, true);
    expect(shown.every((k) => k.at(-1) === 'passed')).toBe(true);
  });

  it('C-182 §5.4: the 🚨 you used comes back when the next round starts, with no rejoin', async () => {
    const { r, ss } = sessions(3);
    await ss[0]!.startCollusion(0, [1]);
    expect(ss[0]!.collusionUsed(0)).toBe(true);
    tamper(r, (g) => (g.state.round.number += 1)); // the next round (a position reached by editing, not by playing)
    const mine = next(r);
    expect((await ss[mine.seat]!.act(mine.seat, mine.action)).ok).toBe(true);
    expect(ss[0]!.view(0).round.number).toBe(2);
    expect(ss[0]!.collusionUsed(0)).toBe(false);
    expect((await ss[0]!.startCollusion(0, [2])).ok).toBe(true);
  });

  it("§8.2 Q14: every phone can ask which vote is open; the deadline is in the phone's own clock; it ends on passed or closed", async () => {
    const { ss, r } = sessions(3, {}, 5_000);
    expect(ss[1]!.openCollusion!()).toBeNull();
    await ss[0]!.startCollusion(0, [2]);
    for (const s of ss) {
      const v = s.openCollusion!();
      expect(v).toMatchObject({ kind: 'open', starter: 0, accused: [2] });
      expect(v!.deadline).toBe(r.clock.now() + 20_000 + 5_000); // 20 s after the start, read on this phone's clock (skew +5 s)
    }
    await ss[1]!.vote(1, false);
    await ss[2]!.vote(2, false);
    for (const s of ss) expect(s.openCollusion!()).toBeNull(); // a vote that cannot pass ends silently (C-183)
  });

  it('§7.3 §8.2: a phone that reconnects while a vote is open gets it back from the snapshot', async () => {
    const { ss, links } = sessions(3);
    await ss[0]!.startCollusion(0, [2]);
    links[1]!.cut();
    links[1]!.reconnect();
    expect(ss[1]!.openCollusion!()).toMatchObject({ kind: 'open', starter: 0, accused: [2] });
  });

  it('§8.2: a phone that opens the app while a vote is open starts with it', async () => {
    const { ss, links, clock } = sessions(3);
    await ss[0]!.startCollusion(0, [2]);
    links[1]!.cut();
    links[1]!.reconnect();
    const snap = [...links[1]!.received].reverse().find((m) => m.t === 'snapshot');
    if (snap?.t !== 'snapshot') throw new Error('no snapshot');
    const fresh = createNetworkSession(links[1]!, snap.snap, clock); // a relaunch: a new session from the snapshot
    expect(fresh.openCollusion!()).toMatchObject({ kind: 'open', starter: 0, accused: [2] });
  });

  it('R-15.4 §8.2: a vote is final: it stays voted across a reconnect, and a new vote starts unvoted', async () => {
    const { ss, links } = sessions(3);
    await ss[0]!.startCollusion(0, [2]);
    expect(ss[1]!.collusionVoted!()).toBe(false);
    await ss[1]!.vote(1, true);
    links[1]!.cut();
    links[1]!.reconnect();
    expect(ss[1]!.collusionVoted!()).toBe(true);
  });

  it('Q9 §7.1: a seat gone 7 s tells the board (⌛ shows), and its return clears it (Blake, 2026-12-07 online test)', () => {
    const { r, ss, links } = sessions();
    const heard: number[] = [];
    ss[0]!.onPresence((seat) => heard.push(seat));
    links[1]!.cut();
    r.advance(6_999);
    expect(heard).toEqual([]);
    r.advance(1);
    expect(heard).toEqual([1]);
    expect(ss[0]!.presence(1)).toBe('offline');
    links[1]!.reconnect();
    expect(heard).toEqual([1, 1]);
    expect(ss[0]!.presence(1)).toBe('online');
  });

  it('Q9 §5.4: presence follows the server and the connection state follows the transport', () => {
    const { ss, links } = sessions();
    const states: string[] = [];
    ss[0]!.onConnection((c) => states.push(c));
    links[1]!.cut();
    // The grace has not run out: still online (Q9).
    expect(ss[0]!.presence(1)).toBe('online');
    links[0]!.cut();
    links[0]!.reconnect();
    expect(states).toEqual(['reconnecting', 'connected']);
  });
});
