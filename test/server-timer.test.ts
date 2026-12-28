// Task 6.2: the server-owned turn timer (phase-4-online §6; C-163, C-165, C-174, C-175). Short setups only: a game is
// started, then the clock is moved. The rig scans every message sent.
import { describe, expect, it } from 'vitest';
import { listLegalMoves } from '../src/engine/index';
import type { State } from '../src/engine/index';
import { scenario } from './helpers/scenario';
import { timerCap } from '../src/shared/animation';
import type { StoredGame } from '../src/server/room/game';
import { shouldTimeOut } from '../src/server/room/timer';
import { act, batches, logLen, next, started, stored, tamper } from './helpers/startedRoom';
import type { RoomRig } from './helpers/roomRig';

const TIMER = { turnTimerSeconds: 30 };
const TURN_MS = 30_000;
/** The cap of the first decision: the deal's "Round N" strip (1.6 s) + 2 s (§6.2). */
const FIRST_CAP = timerCap([{ type: 'roundStart', number: 1 }]);

const deadlines = (r: RoomRig, sock: string) => r.to(sock).filter((m) => m.t === 'deadline');
const turnJobs = (r: RoomRig) => r.store.get<{ jobs: { job: { kind: string } }[] }>('room')!.jobs.filter((j) => j.job.kind === 'turnStart' || j.job.kind === 'turnEnd');
const pending = (r: RoomRig) => Object.keys(r.store.get<{ timer: { pending: object } }>('room')!.timer.pending);
const firstActor = (r: RoomRig) => stored(r).state.turn.seat;

describe('C-163: timeout', () => {
  it('C-163: at 0 a random card is discarded and shown as burned', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    const hand = stored(r).state.hands[seat]!.map((c) => c.id);
    const t0 = r.clock.now();
    r.advance(FIRST_CAP); // no idle: the countdown begins at dueAt + cap
    expect(logLen(r)).toBe(0);
    r.advance(TURN_MS - 1);
    expect(logLen(r)).toBe(0);
    r.advance(1);
    expect(logLen(r)).toBe(1);
    expect(r.clock.now()).toBe(t0 + FIRST_CAP + TURN_MS);
    const entry = stored(r).log[0]!;
    expect(entry).toMatchObject({ seat, action: { kind: 'timeout' } });
    const burned = entry.events.find((e) => e.type === 'discard');
    expect(burned).toMatchObject({ type: 'discard', seat, timeout: true });
    expect(hand).toContain((burned as { cardId: string }).cardId);
    expect(stored(r).state.hands[seat]).toHaveLength(hand.length - 1);
    // Every seat is told, each with its own batch.
    for (const s of socks) expect(batches(r, s)).toHaveLength(1);
  });

  it('C-174: a pass-phase timeout passes a random card', () => {
    const { r, socks } = started(4, '2v2', { rules: TIMER });
    expect(stored(r).state.phase).toBe('pass');
    r.advance(FIRST_CAP + TURN_MS); // all four countdowns began together and end together
    const log = stored(r).log;
    expect(log.map((e) => e.action.kind)).toEqual(['timeout', 'timeout', 'timeout', 'timeout']);
    expect(log.map((e) => e.seat).sort()).toEqual([0, 1, 2, 3]);
    expect(log[0]!.events[0]).toMatchObject({ type: 'pass', timeout: true });
    expect(stored(r).state.phase).toBe('play');
    // Each seat saw only its own passSent / passReceived (the scan would have thrown otherwise).
    for (const [seat, s] of socks.entries()) {
      const mine = batches(r, s).flatMap((m) => (m.t === 'batch' ? m.batch.events : []));
      expect(mine.some((e) => e.type === 'passSent' && e.seat === seat)).toBe(true);
    }
  });

  it('C-175: a timeout with a Joker in hand still discards', () => {
    const { r } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    // Put two Jokers in the actor's hand (swapping places with cards elsewhere), then wake the room from that.
    tamper(r, (g) => {
      const hand = g.state.hands[seat]!;
      const where = [...g.state.hands.flatMap((h, i) => h.map((c, j) => ({ pile: h, j, c, i }))), ...g.state.drawPile.map((c, j) => ({ pile: g.state.drawPile, j, c, i: -1 }))];
      let k = 0;
      for (const slot of where) {
        if (slot.c.rank !== 'JOKER' || slot.i === seat || k >= 2) continue;
        [hand[k], slot.pile[slot.j]] = [slot.c, hand[k]!];
        k++;
      }
      expect(hand.filter((c) => c.rank === 'JOKER').length).toBeGreaterThanOrEqual(1);
    });
    const marbles = JSON.stringify(stored(r).state.marbles);
    const jokers = stored(r).state.hands[seat]!.filter((c) => c.rank === 'JOKER').map((c) => c.id);
    r.advance(FIRST_CAP + TURN_MS); // the restart keeps the decision (same key), so its countdown is unchanged
    expect(logLen(r)).toBe(1);
    expect(stored(r).log[0]!.action).toEqual({ kind: 'timeout' });
    expect(JSON.stringify(stored(r).state.marbles)).toBe(marbles); // nothing moved: a Joker was never played
    expect(stored(r).log[0]!.events.some((e) => e.type === 'discard' && e.timeout)).toBe(true);
    expect(jokers.length).toBeGreaterThan(0);
  });

  it('C-165: an offline actor times out as usual', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    r.deps.hub.close(socks[seat]!); // the actor's phone is gone: no idle will come
    r.advance(FIRST_CAP + TURN_MS);
    expect(logLen(r)).toBe(1);
    expect(stored(r).log[0]).toMatchObject({ seat, action: { kind: 'timeout' } });
  });
});

describe('§6.2: when the countdown starts', () => {
  it("C-163 §6.2: the actor's idle starts the timer before the cap", () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    r.advance(500);
    r.say(socks[seat]!, { t: 'idle', seq: 0 });
    const d = deadlines(r, socks[(seat + 1) % 3]!).at(-1);
    expect(d).toMatchObject({ t: 'deadline', seat, at: r.clock.now() + TURN_MS, serverNow: r.clock.now() });
    r.advance(TURN_MS - 1);
    expect(logLen(r)).toBe(0);
    r.advance(1); // 500 + 30,000 ms after the start: well before start + cap + 30,000
    expect(logLen(r)).toBe(1);
  });

  it('C-163 §6.2: with no idle the timer starts at dueAt + cap', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    const t0 = r.clock.now();
    r.advance(FIRST_CAP - 1);
    expect(deadlines(r, socks[seat]!)).toHaveLength(0);
    r.advance(1);
    expect(deadlines(r, socks[seat]!).at(-1)).toMatchObject({ seat, at: t0 + FIRST_CAP + TURN_MS });
  });

  it("R-6.2.1 §6.2: a seat's idle still counts after another seat's pick moved the log on", () => {
    const { r, socks } = started(4, '2v2', { rules: TIMER });
    const hands = stored(r).state.hands;
    act(r, socks[0]!, 'p0', { kind: 'pass', cardId: hands[0]![0]!.id }, 0);
    r.say(socks[1]!, { t: 'idle', seq: 0 }); // seat 1's queue drained before it saw seat 0's pick
    expect(deadlines(r, socks[1]!).at(-1)).toMatchObject({ seat: 1, at: r.clock.now() + TURN_MS });
  });

  it('C-163 §6.2: an idle that carries an old seq is ignored', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    r.say(socks[seat]!, { t: 'idle', seq: 7 });
    expect(deadlines(r, socks[seat]!)).toHaveLength(0);
  });

  it('R-6.2.1 §6.2: in the pass phase each seat\'s own idle starts its own timer', () => {
    const { r, socks } = started(4, '2v2', { rules: TIMER });
    r.advance(100);
    r.say(socks[0]!, { t: 'idle', seq: 0 });
    r.say(socks[1]!, { t: 'idle', seq: 0 });
    // Seats 0 and 1 started 100 ms in; seats 2 and 3 have not been heard from.
    r.advance(TURN_MS);
    expect(stored(r).log.map((e) => e.seat).sort()).toEqual([0, 1]);
    r.advance(FIRST_CAP - 100 - TURN_MS + TURN_MS); // seats 2 and 3 run out at cap + 30 s
    expect(stored(r).log.map((e) => e.seat).sort()).toEqual([0, 1, 2, 3]);
  });

  it('C-163 §6.1: with TURN_TIMER OFF there is no turn alarm (only the Q9 heartbeat sweep)', () => {
    const { r, socks } = started(3, 'FFA');
    const sweepOnly = () => r.store.get<{ jobs: { job: { kind: string } }[] }>('room')!.jobs.map((x) => x.job.kind);
    expect(sweepOnly()).toEqual(['sweep']);
    expect(turnJobs(r)).toEqual([]);
    r.say(socks[firstActor(r)]!, { t: 'idle', seq: 0 });
    expect(sweepOnly()).toEqual(['sweep']);
  });
});

describe('§6.1: at-least-once and restarts', () => {
  it('C-163 §6.1: the alarm fires twice for the same key and timeout runs once', () => {
    const { r } = started(3, 'FFA', { rules: TIMER });
    const key = pending(r)[0]!;
    const seat = firstActor(r);
    r.advance(FIRST_CAP + TURN_MS);
    expect(logLen(r)).toBe(1);
    // A late duplicate of the same job, and another plain alarm: nothing more happens.
    r.room.schedule({ at: r.clock.now(), job: { kind: 'turnEnd', key, seat } });
    r.room.alarm();
    r.room.alarm();
    expect(logLen(r)).toBe(1);
  });

  it('C-163 §6.1: the deadline survives restart()', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    r.advance(300);
    r.say(socks[seat]!, { t: 'idle', seq: 0 });
    const at = r.clock.now() + TURN_MS;
    r.restart();
    // A phone that comes back gets the real deadline in its snapshot (this also closes "turn deadline on rejoin").
    const again = r.join(stored(r).players[seat]!);
    expect(r.last(again, 'snapshot')!.snap.deadline).toBe(at);
    r.advance(TURN_MS - 1);
    expect(logLen(r)).toBe(0);
    r.advance(1);
    expect(logLen(r)).toBe(1);
  });

  it('C-163 §6.1: a woken room drops the countdown of a decision no longer due and arms the one that is', () => {
    const { r } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    const old = pending(r);
    expect(old).toHaveLength(1);
    tamper(r, (g) => {
      g.state = { ...g.state, turn: { ...g.state.turn, seat: (seat + 1) % 3 } };
    });
    const now = pending(r);
    expect(now).toHaveLength(1);
    expect(now[0]).not.toBe(old[0]);
    expect(turnJobs(r)).toHaveLength(1); // the old turnStart is gone, the new one is queued
  });

  it('C-163 §6.1: a socket that throws on send does not undo the timeout, and the other seats still hear it', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    r.advance(FIRST_CAP); // countdown running
    const bad = socks[(seat + 1) % 3]!;
    const send = r.deps.hub.send;
    r.deps.hub.send = (id, msg) => {
      if (id === bad && msg.t === 'batch') throw new Error('socket exploded');
      send(id, msg);
    };
    r.advance(TURN_MS); // Blake, R2 item 2: committed first, then each send on its own
    r.deps.hub.send = send;
    expect(logLen(r)).toBe(1);
    expect(batches(r, bad)).toHaveLength(0);
    for (const s of socks.filter((x) => x !== bad)) expect(batches(r, s)).toHaveLength(1);
  });

  it('C-163 §6.1: a failed save rolls back the alarm, sends nothing, and the live game follows the store', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    r.advance(FIRST_CAP);
    const put = r.store.put.bind(r.store);
    let once = true;
    r.store.put = (key, value) => {
      if (once && key === 'game' && (value as { logLength: number }).logLength === 1) {
        once = false;
        throw new Error('storage failed');
      }
      put(key, value);
    };
    expect(() => r.advance(TURN_MS)).toThrow('storage failed');
    r.store.put = put;
    expect(logLen(r)).toBe(0);
    for (const s of socks) expect(batches(r, s)).toHaveLength(0); // nothing was told about a timeout that did not stick
    // The live core rolled back too: the actor can still play at seq 0 (a core left at seq 1 would say stale).
    act(r, socks[seat]!, 'late', { kind: 'discard', cardId: stored(r).state.hands[seat]![0]!.id }, 0);
    const res = r.last(socks[seat]!, 'actResult')!;
    expect(res.result.ok === true || (res.result.ok === false && res.result.reason !== 'stale')).toBe(true);
  });

  it('C-163 §6.1: an act whose save fails is undone: the live game, timers and dedupe memory follow the store', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const { seat, action } = next(r);
    const put = r.store.put.bind(r.store);
    r.store.put = () => {
      throw new Error('storage failed');
    };
    expect(() => act(r, socks[seat]!, 'one', action)).toThrow('storage failed');
    r.store.put = put;
    expect(logLen(r)).toBe(0);
    act(r, socks[seat]!, 'one', action); // same id again: not remembered as done, and not stale
    expect(r.last(socks[seat]!, 'actResult')).toMatchObject({ id: 'one', result: { ok: true } });
    expect(logLen(r)).toBe(1);
  });

  it('C-163 §6.1: one save per action, per idle and per timeout', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const puts = { n: 0 };
    const put = r.store.put.bind(r.store);
    r.store.put = (key, value) => {
      if (key === 'room') puts.n++;
      put(key, value);
    };
    const { seat, action } = next(r);
    r.say(socks[seat]!, { t: 'idle', seq: 0 });
    expect(puts.n).toBe(1);
    puts.n = 0;
    act(r, socks[seat]!, 'a', action);
    expect(puts.n).toBe(1);
    puts.n = 0;
    r.advance(20_000 + TURN_MS + 1); // past the longest cap and one countdown: the next seat timed out, once
    expect(logLen(r)).toBe(2);
    expect(puts.n).toBeLessThanOrEqual(4); // one alarm round to start its countdown, one for the timeout, one Q9 heartbeat sweep
  });

  it('C-163 §6.1: waking a room whose timers already agree writes nothing', () => {
    const { r } = started(3, 'FFA', { rules: TIMER });
    let writes = 0;
    const put = r.store.put.bind(r.store);
    r.store.put = (key, value) => {
      writes++;
      put(key, value);
    };
    r.restart();
    expect(writes).toBe(0);
  });

  it('C-163 §6.1: a timeout the engine refuses stays dropped, also after a restart', () => {
    const { r } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    tamper(r, (g) => {
      g.state.hands[seat] = []; // nothing to time out: the engine refuses
    });
    r.advance(FIRST_CAP + TURN_MS);
    expect(logLen(r)).toBe(0);
    expect(pending(r)).toEqual([]);
    r.restart();
    expect(pending(r)).toEqual([]);
    expect(turnJobs(r)).toEqual([]);
  });

  it('C-163 §6.1: shouldTimeOut needs a started countdown whose decision is still due', () => {
    const due = [{ seat: 1, key: 'k1', phaseCode: 1 as const }];
    const t = { pending: { k1: { seat: 1, dueAt: 0, cap: 1, startedAt: 5 }, k2: { seat: 2, dueAt: 0, cap: 1, startedAt: 5 }, k3: { seat: 1, dueAt: 0, cap: 1, startedAt: null } }, refused: [] };
    expect(shouldTimeOut(t, due, 'k1')).toBe(true);
    expect(shouldTimeOut(t, due, 'k2')).toBe(false); // started but no longer due: a stale alarm
    expect(shouldTimeOut(t, [...due, { seat: 1, key: 'k3', phaseCode: 1 }], 'k3')).toBe(false); // not started
    expect(shouldTimeOut(t, due, 'nope')).toBe(false);
  });

});

describe('Review Focus 3: a human act racing the timeout', () => {
  it('C-163: an act carrying the pre-timeout seq after the timeout fired is refused stale and the hand is unchanged', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    const card = stored(r).state.hands[seat]![0]!.id;
    r.advance(FIRST_CAP + TURN_MS);
    expect(logLen(r)).toBe(1);
    const handAfter = JSON.stringify(stored(r).state.hands[seat]);
    act(r, socks[seat]!, 'late', { kind: 'discard', cardId: card }, 0); // sent just before the timeout, arrives just after
    expect(r.last(socks[seat]!, 'actResult')).toMatchObject({ id: 'late', result: { ok: false, reason: 'stale' } });
    expect(logLen(r)).toBe(1);
    expect(JSON.stringify(stored(r).state.hands[seat])).toBe(handAfter);
  });

  it('C-163: a human act that lands first cancels the timeout (the alarm finds nothing due)', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    const seat = firstActor(r);
    r.advance(FIRST_CAP + 5_000); // countdown running
    const s = stored(r).state;
    const moves = listLegalMoves(s, seat);
    const action = moves.length > 0 ? ({ kind: 'move', move: moves[0]! } as const) : ({ kind: 'discard', cardId: s.hands[seat]![0]!.id } as const);
    act(r, socks[seat]!, 'first', action);
    expect(logLen(r)).toBe(1);
    expect(stored(r).log[0]!.action.kind).not.toBe('timeout');
    expect(pending(r).every((k) => !k.endsWith(`:${seat}`) || !k.startsWith(`t:${s.round.number}:${s.turn.number}:0:`))).toBe(true);
    r.advance(TURN_MS); // the old deadline passes: only the next actor's own countdown may be running, and not yet over
    expect(stored(r).log.filter((e) => e.action.kind === 'timeout')).toHaveLength(0);
  });
});

describe('R-12: no timers after the result', () => {
  it('R-12: no timer jobs once state.result is set', () => {
    const { r, socks } = started(3, 'FFA', { rules: TIMER });
    // Seat 0 to move with three marbles home and the last one a step from Home Entry: its card wins the game.
    const L = 54;
    const win: State = scenario({
      n: 3,
      settings: { turnTimerSeconds: 30 },
      marbles: { 0: ['H2', 'H3', 'H4', L - 2], 1: [10], 2: [30] },
      hands: { 0: ['A'], 1: ['5'], 2: ['6'] },
      turn: 0,
    });
    tamper(r, (g: StoredGame) => {
      g.state = win;
    });
    const winning = listLegalMoves(win, 0).find((m) => m.type === 'forward' && m.goHome === true);
    expect(winning, 'a move that brings the last marble home').toBeDefined();
    act(r, socks[0]!, 'win', { kind: 'move', move: winning! });
    expect(stored(r).state.result).not.toBeNull();
    expect(turnJobs(r)).toEqual([]);
    expect(pending(r)).toEqual([]);
    expect(r.store.alarm).toBe(r.clock.now() + 30 * 24 * 3_600_000); // Q13: only the 30-day purge is left, no timer
    r.advance(10 * 60_000);
    expect(logLen(r)).toBe(1);
  });
});
