// Task 9.1 carry-overs from R1: a bound identity, and a freed code that can host again (phase-4-online §3, §4.6).
import { describe, expect, it } from 'vitest';
import { Room } from '../src/server/room/room';
import { PROTOCOL_VERSION } from '../src/shared/protocol';
import { roomRig } from './helpers/roomRig';

describe('§3: the socket is bound to the Player ID the Worker verified', () => {
  it('§3: a hello claiming another player\'s ID is refused and the socket closed', () => {
    const r = roomRig();
    const s = r.open('#0002'); // the Worker verified #0002 for this socket
    r.say(s, { t: 'hello', v: PROTOCOL_VERSION, playerId: '#0001', token: 'x'.repeat(32), name: 'Thief', lastSeq: null });
    expect(r.closed).toContain(s);
    expect(r.to(s)).toEqual([]); // nothing about the lobby was sent to it
    expect(r.deps.hub.sockets().find((x) => x.id === s)).toBeUndefined();
  });

  it('§3: a hello for the verified ID is accepted', () => {
    const r = roomRig();
    const s = r.open('#0002');
    r.say(s, { t: 'hello', v: PROTOCOL_VERSION, playerId: '#0002', token: 'x'.repeat(32), name: 'Two', lastSeq: null });
    expect(r.last(s, 'lobby')?.you).toBe('#0002');
  });
});

describe('§4.6: a code freed by a closed lobby can host a new lobby', () => {
  it('§4.6: a code freed by a closed lobby can host a new lobby', () => {
    const r = roomRig();
    const host = r.join('#0001', 'Host');
    r.say(host, { t: 'lobby.leave' }); // the lobby is empty now
    r.advance(8 * 60_000 + 1); // 8 minutes: it closes and frees its code
    expect(r.directoryCalls.some((c) => c.fn === 'freeCode')).toBe(true);
    const gone = r.join('#0002', 'Late');
    expect(r.last(gone, 'joinError')?.error).toBe('closed');
    // The Directory hands the code out again: the same Room DO is made new for the new host.
    const again = Room.createOrReset('KQWZ', { playerId: '#0009', name: 'New', color: 'Lime' }, r.deps);
    expect(again).not.toBeNull();
    r.room = again!;
    const s = r.join('#0009', 'New');
    const lobby = r.last(s, 'lobby')!;
    expect(lobby.lobby.seats.map((x) => x.playerId)).toEqual(['#0009']);
    expect(lobby.lobby.phase).toBe('lobby');
  });

  it('§4.6: a code whose room is still open is not taken over', () => {
    const r = roomRig();
    expect(Room.createOrReset('KQWZ', { playerId: '#0009', name: 'New', color: 'Lime' }, r.deps)).toBeNull();
  });
});

describe('Q12 (Blake, 2026-12-07): Create new game leaves the old one', () => {
  it('§4.6 Q12: leaving by Create new frees a lobby seat (the others see it); a started game keeps the seat (C-164)', async () => {
    const r = roomRig();
    const host = r.join('#0001', 'Host');
    const two = r.join('#0002', 'Two');
    r.room.leaveBy('#0002');
    expect(r.last(host, 'lobby')!.lobby.seats.map((s) => s.playerId)).toEqual(['#0001']);
    expect(r.closed).toContain(two);
    const { started } = await import('./helpers/startedRoom');
    const g = started(3, 'FFA');
    g.r.room.leaveBy('#0002');
    expect(g.r.last(g.socks[0]!, 'snapshot')!.snap.seats).toHaveLength(3);
    expect(g.r.closed).not.toContain(g.socks[1]);
  });
});
