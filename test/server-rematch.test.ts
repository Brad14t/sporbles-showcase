// Task 10.2: online rematch (phase-4-online Q17, Q17a; §4.6). Shortest setups: a started game with its result set by
// hand (no game is played), then a second Room made from the rematch spec.
import { describe, expect, it } from 'vitest';
import { REMATCH_WAIT_MS, type RematchSpec } from '../src/server/room/rematch';
import { Room } from '../src/server/room/room';
import { createDirectory } from '../src/server/directory/directory';
import { createSeededRng } from '../src/engine/rng';
import { HOST_HANDOFF_MS } from '../src/server/room/presence';
import { started, stored, tamper } from './helpers/startedRoom';
import { MemoryStore, roomRig, type RoomRig } from './helpers/roomRig';

/** A started game of n players that is already over (result set by hand, then the room woken from it). */
function over(n: number, mode: 'FFA' | '2v2', rules: { homeLock?: boolean; turnTimerSeconds?: number | null } = {}) {
  const s = started(n, mode, { rules });
  tamper(s.r, (g) => {
    g.state.result = { kind: 'seat', seat: 0 } as never;
  });
  return s;
}
const rematchMsgs = (r: RoomRig, sock: string) => r.to(sock).filter((m) => m.t === 'rematch');

/** What the Worker does: the old room hands over a spec, a second Room is made from it, the old room is told the code. */
function makeNew(spec: RematchSpec, code = 'NEWC'): RoomRig {
  return roomRig({ code, rematch: spec, seed: 987654 });
}

describe('Q17: who can start a rematch', () => {
  it('Q17: only the host can start a rematch', () => {
    const { r, socks } = over(3, 'FFA');
    r.say(socks[1]!, { t: 'rematch' });
    expect(r.rematchCalls).toHaveLength(0);
    r.say(socks[0]!, { t: 'rematch' });
    expect(r.rematchCalls).toHaveLength(1);
  });

  it('Q17: nothing starts while the game is still running', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    expect(r.rematchCalls).toHaveLength(0);
  });

  it('Q17: a repeat tap while it is being made asks again with the same code, so no second room appears', () => {
    const { r, socks } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    expect(r.rematchCodes).toEqual([undefined]);
    r.room.rematchAllocated('NEWC');
    r.say(socks[0]!, { t: 'rematch' });
    expect(r.rematchCodes).toEqual([undefined, 'NEWC']);
    r.restart(); // a woken room asks again too, with the code it kept
    expect(r.rematchCodes).toEqual([undefined, 'NEWC', 'NEWC']);
  });

  it('Q17: asking for the same code twice gives the same room', () => {
    const { r, socks } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    n.join('#0001');
    const again = Room.createRematch('NEWC', r.rematchCalls[0]!, n.deps);
    expect(again).not.toBeNull();
    expect(Room.createRematch('NEWC', { ...r.rematchCalls[0]!, seats: r.rematchCalls[0]!.seats.slice(1) }, n.deps)).toBeNull();
  });
});

describe('Q17: same settings and seat order', () => {
  it('Q17: the spec and the new room carry the mode, rules, seat order and colours', () => {
    const { r, socks, ids } = over(4, '2v2', { homeLock: true, turnTimerSeconds: 45 });
    r.say(socks[0]!, { t: 'rematch' });
    const spec = r.rematchCalls[0]!;
    expect(spec.seats.map((s) => s.playerId)).toEqual(ids);
    expect(spec.mode).toBe('2v2');
    expect(spec.rules).toEqual({ teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: 45, countsOnLeaderboard: true });
    expect(spec.host).toBe(ids[0]);
    const n = makeNew(spec);
    const lobby = n.store.get<{ lobby: { seats: string[]; mode: string; rules: unknown; host: string; players: Record<string, { color: string }> }; phase: string }>('room')!;
    expect(lobby.phase).toBe('starting');
    expect(lobby.lobby.seats).toEqual(ids);
    expect(lobby.lobby.mode).toBe('2v2');
    expect(lobby.lobby.rules).toEqual(spec.rules);
    expect(lobby.lobby.host).toBe(ids[0]);
    for (const s of stored(r).seats) expect(lobby.lobby.players[stored(r).players[s.seat]!]!.color).toBe(s.color);
  });

  it('Q17a (2): the new game has a fresh seed and the normal first-player rule', () => {
    const { r, socks, ids } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    for (const id of ids) n.join(id);
    const g = n.store.get<{ seed: unknown; seats: { color: string; name: string }[]; settings: unknown; state: { round: { number: number } } }>('game')!;
    expect(g.seed).not.toEqual(stored(r).seed);
    expect(g.seats.map((s) => s.color)).toEqual(stored(r).seats.map((s) => s.color));
    expect(g.settings).toEqual(stored(r).settings);
    expect(g.state.round.number).toBe(1); // R-4.3: a new game starts at round 1 with the dealer rule applied by the engine
  });
});

describe('Q17: the countdown waits until everyone is back or 30 s', () => {
  it('Q17: the game starts the moment the last player is back', () => {
    const { r, socks, ids } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    const a = n.join(ids[0]!);
    n.join(ids[1]!);
    expect(n.store.get('game')).toBeNull();
    expect(n.last(a, 'snapshot')).toBeNull();
    const c = n.join(ids[2]!);
    expect(n.store.get('game')).not.toBeNull();
    expect(n.last(a, 'snapshot')!.snap.seq).toBe(0);
    expect(n.last(c, 'snapshot')!.snap.you).toBe(2);
  });

  it('Q17a (1): after 30 s with 2 people back it starts anyway; the missing seat is offline and can still come in', () => {
    const { r, socks, ids } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    const a = n.join(ids[0]!);
    n.join(ids[1]!);
    n.advance(REMATCH_WAIT_MS - 1);
    expect(n.store.get('game')).toBeNull();
    n.advance(1);
    expect(n.store.get('game')).not.toBeNull();
    const snap = n.last(a, 'snapshot')!.snap;
    expect(snap.presence[2]).toBe('offline');
    const late = n.join(ids[2]!);
    expect(n.last(late, 'snapshot')!.snap.you).toBe(2);
  });

  it('Q17: a stranger cannot join the rematch', () => {
    const { r, socks } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    const x = n.join('#0099');
    expect(n.last(x, 'joinError')!.error).toBe('started');
  });
});

describe('Q17: players who are not on Game over', () => {
  it('Q17: a player who left gets a Rematch started Rejoin box until it begins', () => {
    const { r, socks, ids } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    const active = n.directoryCalls.filter((c) => c.fn === 'setActive');
    for (const id of ids) {
      expect(active.some((c) => c.args[0] === id && JSON.stringify(c.args[1]) === JSON.stringify({ code: 'NEWC', mode: 'FFA', phase: 'game', rematch: true }))).toBe(true);
    }
    // Once it begins, the box is the plain Rejoin game one.
    for (const id of ids) n.join(id);
    const last = n.directoryCalls.filter((c) => c.fn === 'setActive' && c.args[0] === ids[2]!).at(-1)!;
    expect((last.args[1] as { rematch?: boolean }).rematch).toBeUndefined();
  });

  it('Q17: the Directory keeps the Rematch started flag for /api/me, and clears the ended notice it replaces', () => {
    const store = new MemoryStore();
    const rng = createSeededRng(7);
    const d = createDirectory({ store, clock: { now: () => 1 }, random: () => Math.floor(rng.next() * 2 ** 32) });
    d.hello({ playerId: '#0001', tokenHash: 'h', name: 'A', confirmed: false });
    d.setEnded('#0001', 'OLDC', 'OLDC');
    d.setActive('#0001', { code: 'NEWC', mode: 'FFA', phase: 'game', rematch: true }, 'NEWC');
    expect(d.me({ playerId: '#0001', tokenHash: 'h' })).toEqual({ ok: true, game: { code: 'NEWC', mode: 'FFA', phase: 'game', rematch: true } });
  });

  it('Q17: the Directory hands out a new live code for a rematch', () => {
    const store = new MemoryStore();
    const rng = createSeededRng(7);
    const d = createDirectory({ store, clock: { now: () => 1 }, random: () => Math.floor(rng.next() * 2 ** 32) });
    const a = d.rematchCode();
    const b = d.rematchCode();
    expect(a).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(b).not.toBe(a);
    d.hello({ playerId: '#0002', tokenHash: 'h2', name: 'B', confirmed: false });
    expect(d.checkJoin({ code: a, playerId: '#0002', tokenHash: 'h2', ip: '1.1.1.1' })).toEqual({ ok: true, code: a });
  });

  it('Q17: once the new room exists, every player on Game over is sent its code; one who comes back later is too', () => {
    const { r, socks, ids } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    r.drop(socks[2]!);
    r.room.rematchReady('NEWC');
    expect(rematchMsgs(r, socks[0]!)).toEqual([{ t: 'rematch', code: 'NEWC' }]);
    expect(rematchMsgs(r, socks[1]!)).toEqual([{ t: 'rematch', code: 'NEWC' }]);
    expect(rematchMsgs(r, socks[2]!)).toHaveLength(0);
    const back = r.join(ids[2]!);
    expect(rematchMsgs(r, back)).toEqual([{ t: 'rematch', code: 'NEWC' }]);
    // A second tap by the host re-sends the code instead of making another room.
    r.say(socks[0]!, { t: 'rematch' });
    expect(r.rematchCalls).toHaveLength(1);
    expect(rematchMsgs(r, socks[0]!)).toHaveLength(2);
  });

  it('Q17: the rematch survives the room waking from storage', () => {
    const { r, socks } = over(3, 'FFA');
    r.say(socks[0]!, { t: 'rematch' });
    r.room.rematchReady('NEWC');
    r.restart();
    r.say(socks[0]!, { t: 'rematch' });
    expect(r.rematchCalls).toHaveLength(1);
  });
});

describe('Q17a (3): the host of a finished game', () => {
  it('Q17a: the snapshot says who the host is', () => {
    const { r, socks } = over(3, 'FFA');
    const back = r.join('#0002');
    expect(r.last(back, 'snapshot')!.snap.host).toBe(0);
    expect(socks).toHaveLength(3);
  });

  it('Q17a: a host who stays offline for 2 minutes after the game passes the host on by join order, who may then start it', () => {
    const { r, socks, ids } = over(3, 'FFA');
    r.drop(socks[0]!);
    r.advance(HOST_HANDOFF_MS - 1);
    r.say(socks[1]!, { t: 'rematch' });
    expect(r.rematchCalls).toHaveLength(0);
    r.advance(1);
    expect(r.to(socks[1]!).filter((m) => m.t === 'host').at(-1)).toEqual({ t: 'host', seat: 1 });
    r.say(socks[1]!, { t: 'rematch' });
    expect(r.rematchCalls).toHaveLength(1);
    expect(r.rematchCalls[0]!.host).toBe(ids[1]);
  });

  it('Q17a: a host whose phone died without a close is found by the heartbeat and replaced', () => {
    const { r, socks } = over(3, 'FFA');
    r.silence(socks[0]!);
    r.advance(30_000); // sweeps run while no rematch is made
    r.advance(HOST_HANDOFF_MS);
    expect(r.to(socks[1]!).filter((m) => m.t === 'host').at(-1)).toEqual({ t: 'host', seat: 1 });
  });

  it('Q17a: a host who is away when others reconnect later is replaced two minutes after the first of them is back', () => {
    const { r, socks, ids } = over(3, 'FFA');
    r.drop(socks[0]!);
    r.drop(socks[1]!);
    r.drop(socks[2]!);
    r.advance(HOST_HANDOFF_MS + 1000); // nobody was there to take over
    const b = r.join(ids[1]!);
    r.advance(HOST_HANDOFF_MS);
    expect(r.to(b).filter((m) => m.t === 'host').at(-1)).toEqual({ t: 'host', seat: 1 });
  });

  it('Q17a: a host who was already offline when the game ended is handed over too', () => {
    const s = started(3, 'FFA');
    s.r.drop(s.socks[0]!);
    s.r.advance(1000);
    // The game ended while the host was away: the room wakes (or the end is stored) with the host still gone.
    tamper(s.r, (g) => {
      g.state.result = { kind: 'seat', seat: 1 } as never;
    });
    s.r.advance(HOST_HANDOFF_MS);
    expect(s.r.to(s.socks[1]!).filter((m) => m.t === 'host').at(-1)).toEqual({ t: 'host', seat: 1 });
  });
});

describe('Q17b: who is back during the rematch wait', () => {
  /** A hand-made spec (no game is played): 3 people (FFA) and, if asked, one bot (2v2; R-3.1: 4 seats is 2v2 only). */
  const spec = (bot = false): RematchSpec => ({
    host: '#0001',
    mode: bot ? '2v2' : 'FFA',
    rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true },
    seats: [
      { playerId: '#0001', name: 'A', color: 'Red' },
      { playerId: '#0002', name: 'B', color: 'Lime' },
      { playerId: '#0003', name: 'C', color: 'Cyan' },
      ...(bot ? [{ playerId: 'bot:1', name: 'Bot 1', color: 'Orange' as const }] : []),
    ],
    joinOrder: ['#0001', '#0002', '#0003'],
    ...(bot ? { botLevel: 'easy' as const } : {}),
  });
  const lobbies = (r: RoomRig, sock: string) => r.to(sock).flatMap((m) => (m.t === 'lobby' ? [m.lobby] : []));
  const lastBack = (r: RoomRig, sock: string) => r.last(sock, 'lobby')!.lobby.back;

  it('Q17b: bots are back from the start', () => {
    const n = makeNew(spec(true));
    const start = n.clock.now();
    const a = n.join('#0001');
    const l = n.last(a, 'lobby')!.lobby;
    expect(l.phase).toBe('starting');
    expect(l.back).toEqual(['#0001', 'bot:1']);
    expect(l.waitEndsAt).toBe(start + REMATCH_WAIT_MS);
    expect(l.serverNow).toBe(n.clock.now());
  });

  it('Q17b: back grows when a player connects and shrinks when they drop', () => {
    const n = makeNew(spec());
    const a = n.join('#0001');
    expect(lastBack(n, a)).toEqual(['#0001']);
    n.advance(1000);
    const b = n.join('#0002');
    expect(lastBack(n, a)).toEqual(['#0001', '#0002']);
    expect(lastBack(n, b)).toEqual(['#0001', '#0002']);
    expect(n.last(a, 'lobby')!.lobby.serverNow).toBe(n.clock.now()); // each message carries the server's time now
    const before = lobbies(n, a).length;
    n.drop(b);
    expect(lobbies(n, a).length).toBe(before + 1); // a new lobby message at once, not after the 7 s grace
    expect(lastBack(n, a)).toEqual(['#0001']);
  });

  it('Q17b: back is cleared when the game starts or is cancelled (R-15.5)', () => {
    // Started: everyone back → snapshots, and no lobby message with `back` after the first snapshot.
    const n = makeNew(spec());
    const a = n.join('#0001');
    n.join('#0002');
    n.join('#0003');
    const msgs = n.to(a);
    const firstSnap = msgs.findIndex((m) => m.t === 'snapshot');
    expect(firstSnap).toBeGreaterThan(0);
    expect(msgs.slice(firstSnap).some((m) => m.t === 'lobby')).toBe(false);
    // Cancelled: one person back at 30 s → ended noRematch, and nothing with `back` after it.
    const c = makeNew(spec());
    const x = c.join('#0001');
    expect(lastBack(c, x)).toEqual(['#0001']);
    c.advance(REMATCH_WAIT_MS);
    const xs = c.to(x);
    expect(xs.at(-1)).toEqual({ t: 'ended', reason: 'noRematch', code: 'NEWC' });
    expect(xs.at(-2)!.t).toBe('lobby'); // the last lobby came before the end
  });

  it('Q17b: no seed, draw pile or card IDs in any rematch-wait message', () => {
    const n = makeNew(spec(true));
    const socks = ['#0001', '#0002'].map((id) => n.join(id));
    n.drop(socks[1]!);
    n.join('#0002');
    const waits = n.sent.filter((s) => s.msg.t === 'lobby').map((s) => JSON.stringify(s.msg));
    expect(waits.length).toBeGreaterThan(0);
    n.join('#0003'); // the game starts: its seed is drawn and the cards are dealt
    const g = n.store.get<{ state: { hands: { id: string }[][]; drawPile: { id: string }[] } }>('game')!;
    const cardIds = [...g.state.drawPile, ...g.state.hands.flat()].map((c) => c.id);
    expect(cardIds.length).toBeGreaterThan(0);
    for (const w of waits) {
      for (const secret of n.secrets) expect(w).not.toContain(secret);
      for (const id of cardIds) expect(w).not.toContain(`"${id}"`);
      expect(w).not.toMatch(/"(seed|drawPile|hand|hands|deck|token)"/);
    }
  });

  it('Q17b: `back` holds only IDs already in `lobby.players`', () => {
    const n = makeNew(spec(true));
    const a = n.join('#0001');
    n.join('#0099'); // a stranger is refused and never counts as back
    n.join('#0002');
    for (const l of lobbies(n, a)) {
      const seated = l.seats.map((s) => s.playerId);
      for (const id of l.back ?? []) expect(seated).toContain(id);
    }
    expect(lastBack(n, a)).toEqual(['#0001', '#0002', 'bot:1']);
  });
});
