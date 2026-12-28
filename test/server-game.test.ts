// Task 5.2: the room's running game (phase-4-online §5; R-4.2, R-5.4, R-6.2.1, R-6.4.4). Never plays a full game:
// each test reaches its state in a few actions (CLAUDE.md Testing). roomRig scans every outgoing message.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSeededRng, type State } from '../src/engine/index';
import { DEFAULT_RULES, newLobby, join, setMode } from '../src/server/room/lobby';
import { batchFor, gameOf, snapshotFor, startGame, type StoredGame } from '../src/server/room/game';
import type { ActResult, SessionAction } from '../src/session/local/types';
import { roomRig, type RoomRig } from './helpers/roomRig';
import { IDS, act, batches, logLen, next, results, started, stored, tamper } from './helpers/startedRoom';

/** Plays up to `max` accepted actions through the sockets. */
function play(r: RoomRig, socks: string[], max: number): void {
  const rng = createSeededRng(11);
  for (let i = 0; i < max && !stored(r).state.result; i++) {
    const { seat, action } = next(r, rng);
    const before = logLen(r);
    act(r, socks[seat]!, `a${i}-${before}`, action); // the id is unique per call: a repeated id is a retry
    expect(logLen(r), `action ${i} (${action.kind}) by seat ${seat} was accepted`).toBe(before + 1);
  }
}

describe('R-4.2: start', () => {
  it('R-4.2: the game starts with seats in lobby order and settled colours', () => {
    const r = roomRig();
    const socks = IDS.slice(0, 3).map((id) => r.join(id, `P${id.slice(-1)}`));
    r.say(socks[0]!, { t: 'lobby.mode', mode: 'FFA' });
    r.say(socks[0]!, { t: 'lobby.swap', a: 0, b: 2 }); // host swaps Seat 1 and Seat 3
    r.say(socks[0]!, { t: 'lobby.start' });
    const snap = r.last(socks[0]!, 'snapshot')!.snap;
    expect(snap.seats.map((s) => s.name)).toEqual(['P3', 'P2', 'Host']);
    expect(snap.you).toBe(2); // the host now sits in Seat 3
    expect(r.last(socks[2]!, 'snapshot')!.snap.you).toBe(0);
    const lobby = r.last(socks[0]!, 'lobby')!.lobby;
    expect(snap.seats.map((s) => s.color)).toEqual(lobby.seats.map((s) => s.color));
    expect(new Set(snap.seats.map((s) => s.color)).size).toBe(3);
  });

  it('R-5.4 §5.3: the snapshot has no legalMoves field and carries the status of its own seat (Q20)', () => {
    const { r, socks } = started(3, 'FFA');
    const turn = stored(r).state.turn.seat;
    for (const [seat, s] of socks.entries()) {
      const snap = r.last(s, 'snapshot')!.snap;
      expect(snap).not.toHaveProperty('legalMoves');
      expect(snap.you).toBe(seat);
    }
    expect(r.last(socks[turn]!, 'snapshot')!.snap.status).toBe('play');
  });
});

describe('R-6.4.4: actions', () => {
  it('R-6.4.4: an illegal move is refused and nothing is broadcast', () => {
    const { r, socks } = started(3, 'FFA');
    const { seat } = next(r);
    const before = JSON.stringify(stored(r));
    const sent = r.sent.length;
    act(r, socks[seat]!, 'bad', { kind: 'discard', cardId: 'no-such-card' });
    expect(results(r, socks[seat]!).at(-1)).toMatchObject({ t: 'actResult', id: 'bad', result: { ok: false } });
    expect(r.sent.length).toBe(sent + 1); // the refusal to the sender only
    expect(JSON.stringify(stored(r))).toBe(before);
    expect(batches(r, socks[seat]!)).toHaveLength(0);
  });

  it('R-6.4.4 §5.1: an act with a stale seq is refused', () => {
    const { r, socks } = started(3, 'FFA');
    const first = next(r);
    act(r, socks[first.seat]!, 'a1', first.action);
    expect(logLen(r)).toBe(1);
    const second = next(r);
    act(r, socks[second.seat]!, 'a2', second.action, 0); // still carrying the seq from before a1
    expect(results(r, socks[second.seat]!).at(-1)).toMatchObject({ id: 'a2', result: { ok: false, reason: 'stale' } });
    expect(logLen(r)).toBe(1);
    act(r, socks[second.seat]!, 'a3', second.action); // the right seq works
    expect(logLen(r)).toBe(2);
  });

  it('R-6.4.4 §5.1: a repeated action id returns the first result and applies once', () => {
    const { r, socks } = started(3, 'FFA');
    const a = next(r);
    act(r, socks[a.seat]!, 'same', a.action);
    const first = results(r, socks[a.seat]!).at(-1);
    act(r, socks[a.seat]!, 'same', a.action, 0); // a retry after a reconnect: same id, old seq
    const again = results(r, socks[a.seat]!).at(-1);
    expect(again).toEqual(first);
    expect((first as { result: ActResult }).result.ok).toBe(true);
    expect(logLen(r)).toBe(1);
    for (const s of socks) expect(batches(r, s)).toHaveLength(1); // one batch per seat, not two
  });

  it("R-6.2.1 §5.1: simultaneous pass picks all land, each carrying the seq it last saw", () => {
    const { r, socks } = started(4, '2v2');
    expect(stored(r).state.phase).toBe('pass');
    const hands = stored(r).state.hands;
    // Every seat sends at seq 0: the first pick moves the log on, the others' decisions are still due (Blake, R2 item 1).
    for (const seat of [0, 1, 2, 3]) act(r, socks[seat]!, `p${seat}`, { kind: 'pass', cardId: hands[seat]![0]!.id }, 0);
    expect(logLen(r)).toBe(4);
    for (const seat of [0, 1, 2, 3]) expect(r.last(socks[seat]!, 'actResult')).toMatchObject({ id: `p${seat}`, result: { ok: true } });
  });

  it('R-6.2.1 §5.1: changing a pick does not make the other seats stale, and a pick after the pass phase is', () => {
    const { r, socks } = started(4, '2v2');
    const hands = stored(r).state.hands;
    act(r, socks[0]!, 'a', { kind: 'pass', cardId: hands[0]![0]!.id }, 0);
    act(r, socks[0]!, 'b', { kind: 'pass', cardId: hands[0]![1]!.id }, 0);
    expect(r.last(socks[0]!, 'actResult')).toMatchObject({ id: 'b', result: { ok: true } }); // the engine lets a pick change until all lock
    for (const seat of [1, 2, 3]) act(r, socks[seat]!, `p${seat}`, { kind: 'pass', cardId: hands[seat]![0]!.id }, 0);
    expect(stored(r).state.phase).toBe('play');
    expect(logLen(r)).toBe(5);
    // The pass phase is over: a pick still carrying seq 0 is stale, whoever sends it.
    act(r, socks[2]!, 'late', { kind: 'pass', cardId: hands[2]![1]!.id }, 0);
    expect(r.last(socks[2]!, 'actResult')).toMatchObject({ id: 'late', result: { ok: false, reason: 'stale' } });
  });

  it("R-6.4.4 §5.1: a seat can't act for another seat by naming it", () => {
    const { r, socks } = started(3, 'FFA');
    const a = next(r);
    const other = (a.seat + 1) % 3;
    // The protocol has no seat field: a message that names one is dropped like any malformed message (§9).
    const sent = r.sent.length;
    r.sayRaw(socks[other]!, JSON.stringify({ t: 'act', id: 'x', seq: 0, seat: a.seat, action: a.action }));
    expect(r.sent.length).toBe(sent);
    expect(logLen(r)).toBe(0);
    // And a seat that is not due is refused even with the due seat's action.
    act(r, socks[other]!, 'y', a.action);
    expect(results(r, socks[other]!).at(-1)).toMatchObject({ id: 'y', result: { ok: false } });
    expect(logLen(r)).toBe(0);
  });

  it('C-163: a client cannot send its own timeout; only the server timer does', () => {
    const { r, socks } = started(3, 'FFA', { rules: { turnTimerSeconds: 30 } });
    const { seat } = next(r);
    act(r, socks[seat]!, 't', { kind: 'timeout' });
    expect(results(r, socks[seat]!).at(-1)).toMatchObject({ id: 't', result: { ok: false } });
    expect(logLen(r)).toBe(0);
  });

  it('R-5.2 §7.4: a restart mid-game changes nothing: the next deal, reshuffle and rng position match a twin that never restarted', () => {
    const run = (restartAt: number | null) => {
      const { r } = started(3, 'FFA', { rules: { turnTimerSeconds: 30 } });
      // A 3-card draw pile: when the hands run out the next deal must reshuffle, which draws from the rng.
      tamper(r, (g) => {
        g.state = { ...g.state, drawPile: g.state.drawPile.slice(0, 3), played: [...g.state.played, ...g.state.drawPile.slice(3)] };
      });
      const round0 = stored(r).state.round.number;
      const draws0 = stored(r).draws; // the deal already drew from the rng
      expect(draws0).toBeGreaterThan(0);
      for (let i = 0; i < 40 && stored(r).state.round.number === round0; i++) {
        if (i === restartAt) r.restart();
        r.advance(60_000); // every decision times out: the server plays on its own
        if (i === 0) expect(stored(r).draws, 'the first timeout draws once, from where the deal left the rng').toBe(draws0 + 1);
      }
      return { stored: stored(r), round0 };
    };
    const twin = run(null);
    const restarted = run(6);
    expect(twin.stored.state.round.number).toBeGreaterThan(twin.round0); // the reshuffle really happened
    expect(restarted.stored.state.round.number).toBe(twin.stored.state.round.number);
    expect(restarted.stored.draws).toBe(twin.stored.draws);
    expect(JSON.stringify(restarted.stored.state)).toBe(JSON.stringify(twin.stored.state));
    expect(restarted.stored.log.length).toBe(twin.stored.log.length);
  });
});

describe('§5.2: the game seed', () => {
  it('R-5.4 §5.2: a server game is seeded with four 32-bit words and none of it appears in any message', () => {
    const { r, socks } = started(4, '2v2');
    play(r, socks, 12);
    const seed = stored(r).seed as readonly number[];
    expect(Array.isArray(seed)).toBe(true);
    expect(seed).toHaveLength(4);
    expect(new Set(seed).size).toBe(4);
    const wire = JSON.stringify(r.sent.map((s) => s.msg));
    expect(wire.length).toBeGreaterThan(1000);
    expect(wire).not.toMatch(/"seed"|"draws"/);
    for (const w of seed.filter((x) => String(x).length >= 8)) expect(wire).not.toContain(String(w));
    // Also the stored game's draw count (the rng position) never goes out.
    expect(wire).not.toContain(`"draws":${stored(r).draws}`);
  });
});

describe('R-5.4: per-seat messages', () => {
  for (const [name, n, mode] of [['2v2', 4, '2v2'], ['FFA 3', 3, 'FFA']] as const) {
    it(`R-5.4: each seat's batch has only its own hand (${name}, 20 actions max, scan on)`, () => {
      const { r, socks } = started(n, mode);
      play(r, socks, 20); // the scan throws on any leak in any message sent
      for (const [seat, s] of socks.entries()) {
        expect(batches(r, s).length).toBeGreaterThan(0);
        for (const m of batches(r, s)) {
          if (m.t !== 'batch') continue;
          m.batch.view.hands.forEach((h, i) => (i === seat ? expect(Array.isArray(h)).toBe(true) : expect(Array.isArray(h)).toBe(false)));
          expect(m.batch).not.toHaveProperty('legalMoves');
        }
      }
    });
  }

  it('R-6.2.1: in the pass phase only the receiver sees the card and the sender', () => {
    const { r, socks } = started(4, '2v2');
    expect(stored(r).state.phase).toBe('pass');
    const hands = stored(r).state.hands;
    // Seat 0 passes to its teammate (seat 2); the other three pick too, which resolves the pass.
    const picks = [0, 1, 2, 3].map((seat) => hands[seat]![0]!.id);
    for (const seat of [0, 1, 2, 3]) act(r, socks[seat]!, `p${seat}`, { kind: 'pass', cardId: picks[seat]! });
    expect(logLen(r)).toBe(4);
    const events = (seat: number) => batches(r, socks[seat]!).flatMap((m) => (m.t === 'batch' ? m.batch.events : []));
    // The pick itself: another seat's batch hides the card.
    const firstFor1 = batches(r, socks[1]!)[0];
    expect(firstFor1?.t === 'batch' && firstFor1.batch.action).toEqual({ kind: 'pass', cardId: null });
    const firstFor0 = batches(r, socks[0]!)[0];
    expect(firstFor0?.t === 'batch' && firstFor0.batch.action).toEqual({ kind: 'pass', cardId: picks[0] });
    for (const seat of [0, 1, 2, 3]) {
      for (const e of events(seat)) {
        if (e.type === 'passSent' || e.type === 'passReceived') expect(e.seat).toBe(seat);
      }
    }
    // Seat 2 is told what it received from seat 0, and seat 0 what it sent; nobody else is told either.
    expect(events(2).some((e) => e.type === 'passReceived' && e.cardId === picks[0])).toBe(true);
    expect(events(0).some((e) => e.type === 'passSent' && e.cardId === picks[0])).toBe(true);
  });

  it('R-5.4: OPEN_HANDS ON shows every hand and the scan allows it', () => {
    const { r, socks } = started(3, 'FFA', { dev: true, rules: { openHands: true } });
    expect(stored(r).meta.dev).toBe(true);
    const snap = r.last(socks[0]!, 'snapshot')!.snap;
    expect(snap.view.hands.every((h) => Array.isArray(h))).toBe(true);
    play(r, socks, 4);
  });
});

describe('§5.2: dev-only features', () => {
  const lobby = (open: boolean) => {
    let l = newLobby('KQWZ', { playerId: '#0001', name: 'A', color: 'Red' }, 0);
    for (const id of ['#0002', '#0003']) {
      const j = join(l, { playerId: id, name: id, color: null });
      if (j.ok) l = j.l;
    }
    const m = setMode(l, '#0001', 'FFA');
    if (m.ok) l = m.l;
    if (open) l = { ...l, rules: { ...l.rules, openHands: true } };
    return l;
  };
  const colors = { '#0001': 'Red', '#0002': 'Blue', '#0003': 'Green' } as never;
  const rnd = (() => {
    let v = 1_000_003;
    return () => (v += 7919);
  })();

  it('R-5.4 §5.2: open table is refused in production', () => {
    expect(() => startGame(lobby(true), colors, { random: rnd, dev: false })).toThrow(/open table/);
    expect(startGame(lobby(true), colors, { random: rnd, dev: true }).meta.dev).toBe(true);
    // And the room never lets the setting in: the lobby re-sends the old rules.
    const r = roomRig();
    const host = r.join('#0001');
    r.say(host, { t: 'lobby.rules', rules: { ...DEFAULT_RULES, openHands: true } });
    expect(r.last(host, 'lobby')!.lobby.rules.openHands).toBe(false);
  });

  it('R-5.4 §5.2: a near-end start is refused in production', () => {
    expect(() => startGame(lobby(false), colors, { random: rnd, dev: false }, 'nearEnd')).toThrow(/near-end/);
    const g = startGame(lobby(false), colors, { random: rnd, dev: true }, 'nearEnd');
    expect(g.meta.dev).toBe(true);
    expect(g.core.state().marbles.filter((m) => m.loc.kind === 'home').length).toBeGreaterThanOrEqual(6);
    expect(g.core.log()).toHaveLength(0);
  });

  it('R-5.4 §5.2: a normal start has dev false, even on a dev server', () => {
    expect(startGame(lobby(false), colors, { random: rnd, dev: true }).meta.dev).toBe(false);
  });
});

describe('§4.6: starting', () => {
  it('R-4.2 §4.6: a start that throws leaves the room in the lobby, not stuck in starting', () => {
    const r = roomRig();
    const socks = IDS.slice(0, 3).map((id) => r.join(id));
    r.say(socks[0]!, { t: 'lobby.mode', mode: 'FFA' });
    // A stored lobby that production would never accept (the open table): startGame refuses it.
    const meta = r.store.get<{ lobby: { rules: { openHands: boolean } } }>('room')!;
    meta.lobby.rules.openHands = true;
    r.store.put('room', meta);
    r.restart();
    r.say(socks[0]!, { t: 'lobby.start' });
    expect(r.store.get<{ phase: string }>('room')!.phase).toBe('lobby');
    expect(r.last(socks[0]!, 'lobby')!.lobby.phase).toBe('lobby');
  });
});

describe('Review Focus 1', () => {
  it('R-6.4.4: the batch to the seat holding the worst-case 7 is under 1 MiB', () => {
    const f = JSON.parse(readFileSync(new URL('./fixtures/worst-seven.json', import.meta.url), 'utf8')) as {
      settings: State['settings'];
      seed: number;
      draws: number;
      seat: number;
      state: State;
      prev: { seat: number; move: Extract<SessionAction, { kind: 'move' }>['move'] };
    };
    const n = f.settings.playerCount;
    const s: StoredGame = {
      code: 'KQWZ',
      seats: Array.from({ length: n }, (_, seat) => ({ seat, name: `P${seat}`, color: 'Red', controller: 'human', team: f.state.team[seat] ?? null })),
      players: Array.from({ length: n }, (_, i) => `#000${i}`),
      meta: { bot: false, dev: false },
      gameId: 'g1',
      seed: f.seed,
      settings: f.settings,
      actionIds: {},
      state: f.state,
      draws: f.draws,
      log: [],
    };
    const g = gameOf(s);
    const entry = { seq: 1, seat: f.prev.seat, action: { kind: 'move', move: f.prev.move } as SessionAction, events: [], noMove: null };
    const batch = batchFor(g, entry, f.seat, null, 0);
    const snap = snapshotFor(g, f.seat, { presence: [], chat: [], collusion: null, collusionUsed: false, deadline: null, serverNow: 0 });
    const bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify({ t: 'batch', x })).length;
    expect(bytes(batch)).toBeLessThan(1_048_576);
    expect(bytes(snap)).toBeLessThan(1_048_576);
    // Q20: no list of moves, so the 7-holder's batch is small (the full list was 984,513 B).
    expect(bytes(batch)).toBeLessThan(100_000);
  });
});
