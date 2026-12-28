// Task 7.2: rejoin with a fresh per-seat snapshot (phase-4-online §7.2, §7.3; C-164, C-165, C-166). Short setups only.
import { describe, expect, it } from 'vitest';
import { viewFor } from '../src/engine/index';
import { timerCap } from '../src/shared/animation';
import { gameOf } from '../src/server/room/game';
import { PROTOCOL_VERSION } from '../src/shared/protocol';
import { roomRig } from './helpers/roomRig';
import { act, batches, logLen, next, started, stored } from './helpers/startedRoom';

const TURN_MS = 30_000;
const FIRST_CAP = timerCap([{ type: 'roundStart', number: 1 }]);
const DAY = 24 * 3_600_000;

/** A few real moves, each sent by the seat that must act (capped: no full games). */
function play(r: ReturnType<typeof started>['r'], socks: string[], n: number) {
  for (let i = 0; i < n; i++) {
    const { seat, action } = next(r);
    act(r, socks[seat]!, `a${i}`, action);
  }
}

describe('C-166: rejoin', () => {
  it('C-166: a rejoining seat gets a snapshot equal to its own view, hand and history', () => {
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 3);
    expect(logLen(r)).toBe(3);
    r.drop(socks[1]!);
    r.advance(30_000);
    const back = r.join('#0002');
    const snaps = r.to(back).filter((m) => m.t === 'snapshot');
    expect(snaps).toHaveLength(1);
    const snap = r.last(back, 'snapshot')!.snap;
    const g = gameOf(stored(r));
    expect(snap.you).toBe(1);
    expect(snap.seq).toBe(3);
    expect(snap.view).toEqual(viewFor(g.core.state(), 1));
    expect(snap.history).toEqual(g.core.history(1));
    expect(Array.isArray(snap.view.hands[1])).toBe(true); // its own hand in full (the scan proves nobody else's is)
    expect(snap.presence).toEqual(['online', 'online', 'online']);
  });

  it('§7.3: hello with lastSeq gets a snapshot, not missed batches', () => {
    const { r, socks } = started(3, 'FFA');
    r.drop(socks[2]!);
    play(r, socks, 2); // two actions the dropped phone never saw (the actors are seats 0 and 1 or whoever acts)
    const sock = r.open();
    r.say(sock, { t: 'hello', v: PROTOCOL_VERSION, playerId: '#0003', token: 'tok-#0003-0123456789abcdef', name: '#0003', lastSeq: 0 });
    expect(r.to(sock).map((m) => m.t)).toEqual(['snapshot']);
    expect(batches(r, sock)).toEqual([]);
    expect(r.last(sock, 'snapshot')!.snap.seq).toBe(2);
  });

  it('§4.2: a started game\'s join with a seat in it rejoins; without one gives started', () => {
    const { r, socks } = started(3, 'FFA');
    r.drop(socks[0]!);
    const back = r.join('#0001');
    expect(r.last(back, 'snapshot')).not.toBeNull();
    const stranger = r.join('#0009');
    expect(r.last(stranger, 'joinError')).toEqual({ t: 'joinError', error: 'started' });
    expect(r.last(stranger, 'snapshot')).toBeNull();
  });

  it('C-166: a player in the lobby or colour fight rejoins into it (lobby message, not a snapshot)', () => {
    const r = roomRig();
    const a = r.join('#0001');
    const b = r.join('#0002');
    r.drop(b);
    const again = r.join('#0002');
    expect(r.last(again, 'lobby')!.you).toBe('#0002');
    expect(r.last(again, 'snapshot')).toBeNull();
    expect(a).toBeTruthy();
  });
});

describe('Review Focus 2: one player, two sockets', () => {
  it('C-166: a second socket for the same player replaces the first, which receives no further messages', () => {
    const { r, socks } = started(3, 'FFA');
    const second = r.join('#0001'); // Safari + the home-screen app, or a reconnect racing the old socket
    expect(r.closed).toContain(socks[0]);
    const oldCount = r.to(socks[0]!).length;
    // The old socket's own close arrives later: it must not mark the seat gone (the new socket holds it).
    r.room.disconnect(socks[0]!, '#0001');
    r.advance(60_000);
    expect(r.store.get<{ presence: { offline: string[] } }>('room')!.presence.offline).toEqual([]);
    play(r, socks, 1);
    expect(r.to(socks[0]!)).toHaveLength(oldCount);
    expect(batches(r, second).length + batches(r, socks[1]!).length).toBeGreaterThan(0);
    // The old socket's messages are ignored too (it is no longer bound).
    const before = logLen(r);
    r.say(socks[0]!, { t: 'idle', seq: before });
    expect(r.to(socks[0]!)).toHaveLength(oldCount);
  });
});

describe('C-164: offline seat, timer OFF', () => {
  it('C-164: with the timer OFF the game waits with the clock 7 days ahead and no action', () => {
    const { r, socks } = started(3, 'FFA');
    const actor = stored(r).state.turn.seat;
    r.drop(socks[actor]!);
    const before = JSON.stringify(stored(r));
    r.advance(7 * DAY);
    expect(logLen(r)).toBe(0);
    expect(JSON.stringify(stored(r))).toBe(before);
    // ...and it is still waiting for them: they come back and act.
    const back = r.join(`#000${actor + 1}`);
    const { seat, action } = next(r);
    expect(seat).toBe(actor);
    act(r, back, 'x1', action);
    expect(logLen(r)).toBe(1);
  });

  it('C-164: everyone else keeps playing while one seat is offline', () => {
    const { r, socks } = started(3, 'FFA');
    const actor = stored(r).state.turn.seat;
    const away = (actor + 2) % 3; // not first to act
    r.drop(socks[away]!);
    r.advance(15_000);
    const { action } = next(r);
    act(r, socks[actor]!, 'y1', action);
    expect(logLen(r)).toBe(1);
    expect(batches(r, socks[(actor + 1) % 3]!)).toHaveLength(1);
  });
});

describe('C-165: offline seat, timer ON', () => {
  it("C-165: with the timer ON an offline seat's turn burns at 0 on each of its turns", () => {
    const { r, socks } = started(3, 'FFA', { rules: { turnTimerSeconds: 30 } });
    const away = stored(r).state.turn.seat;
    r.drop(socks[away]!);
    r.advance(FIRST_CAP + TURN_MS);
    expect(stored(r).log.map((e) => [e.seat, e.action.kind])).toEqual([[away, 'timeout']]);
    // The two online seats play their turns; then it is the offline seat's turn again and it burns again.
    play(r, socks, 2);
    expect(stored(r).state.turn.seat).toBe(away);
    r.advance(20_000 + TURN_MS); // longest cap + the countdown
    const log = stored(r).log;
    expect(log.filter((e) => e.seat === away).map((e) => e.action.kind)).toEqual(['timeout', 'timeout']);
  });
});
