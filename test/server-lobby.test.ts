// Task 4.2: the lobby in the room (R-3.1–R-3.3, R-2.3, C-169, C-173; phase-4-online §4.2, §4.4, §4.6).
import { describe, expect, it } from 'vitest';
import { MODES_BY_COUNT, teamsFor } from '../src/engine/setup';
import { MODES_FOR_COUNT, join, leave, newLobby, setMode, setRules, swap } from '../src/server/room/lobby';
import type { LobbyRules, LobbyView } from '../src/shared/protocol';
import { roomRig, type RoomRig } from './helpers/roomRig';

const RULES: LobbyRules = { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `#000${i + 1}`);

/** A rig with the host (#0001) and `n - 1` guests in the lobby. Sockets are indexed like the players. */
function lobbyOf(n: number, opts: { dev?: boolean } = {}): { r: RoomRig; s: string[] } {
  const r = roomRig(opts);
  const s = ids(n).map((id, i) => r.join(id, i === 0 ? 'Host' : `P${i + 1}`));
  return { r, s };
}
const view = (r: RoomRig, socket: string): LobbyView => r.last(socket, 'lobby')!.lobby;
const lobbyCount = (r: RoomRig, socket: string) => r.to(socket).filter((m) => m.t === 'lobby').length;

describe('R-3.1: the reducer', () => {
  it('R-3.1: the mode table equals the engine\'s', () => {
    expect(MODES_FOR_COUNT).toEqual(MODES_BY_COUNT);
  });

  it('§4.6: only the host can set mode, rules and seats (notHost)', () => {
    let l = newLobby('KQWZ', { playerId: '#0001', name: 'H', color: 'Red' }, 0);
    for (const id of ['#0002', '#0003', '#0004']) l = (join(l, { playerId: id, name: id, color: null }) as { l: typeof l }).l;
    expect(setMode(l, '#0002', '2v2')).toEqual({ ok: false, error: 'notHost' });
    expect(setRules(l, '#0002', RULES)).toEqual({ ok: false, error: 'notHost' });
    expect(swap(l, '#0002', 0, 1)).toEqual({ ok: false, error: 'notHost' });
    expect(swap(l, '#0001', 0, 9)).toEqual({ ok: false, error: 'badSeat' });
    expect(swap(l, '#0001', 2, 2)).toEqual({ ok: false, error: 'badSeat' });
    expect(setMode(l, '#0001', '3v3')).toEqual({ ok: false, error: 'badMode' });
    expect(leave(l, '#0009')).toBe(l); // not in the lobby: nothing changes
  });
});

describe('C-169: seats', () => {
  it('C-169: players take seats in join order, host is Seat 1', () => {
    const { r, s } = lobbyOf(4);
    const v = view(r, s[3]!);
    expect(v.seats.map((x) => [x.seat, x.playerId])).toEqual([[0, '#0001'], [1, '#0002'], [2, '#0003'], [3, '#0004']]);
    expect(v.host).toBe('#0001');
    expect(v.code).toBe('KQWZ');
    // Each socket is told who it is.
    expect(r.last(s[2]!, 'lobby')!.you).toBe('#0003');
    // The first unused colour each time: nobody shares one yet.
    expect(new Set(v.seats.map((x) => x.color)).size).toBe(4);
  });

  it('C-169: host swap moves both players and everyone gets one lobby snapshot', () => {
    const { r, s } = lobbyOf(4);
    const before = s.map((x) => lobbyCount(r, x));
    r.say(s[0]!, { t: 'lobby.swap', a: 0, b: 2 });
    s.forEach((x, i) => expect(lobbyCount(r, x) - before[i]!, `socket ${i}`).toBe(1));
    expect(view(r, s[3]!).seats.map((x) => x.playerId)).toEqual(['#0003', '#0002', '#0001', '#0004']);
    expect(view(r, s[3]!).host).toBe('#0001'); // the host is still the host in a new seat
  });

  it('R-3.2: teams follow seats after a swap', () => {
    const { r, s } = lobbyOf(4);
    r.say(s[0]!, { t: 'lobby.mode', mode: '2v2' });
    r.say(s[0]!, { t: 'lobby.swap', a: 0, b: 1 });
    const v = view(r, s[0]!);
    const teams = teamsFor('2v2', v.seats.length);
    const teamOf = (id: string) => teams[v.seats.findIndex((x) => x.playerId === id)];
    expect(teamOf('#0001')).toBe(1); // the host moved to Seat 2
    expect(teamOf('#0002')).toBe(0);
    expect(teamOf('#0003')).toBe(0); // Seats 1 & 3 are partners
    expect(teamOf('#0004')).toBe(1);
  });

  it('Q7: leaving moves later players up one seat', () => {
    const { r, s } = lobbyOf(4);
    r.say(s[1]!, { t: 'lobby.leave' });
    expect(view(r, s[3]!).seats.map((x) => [x.seat, x.playerId])).toEqual([[0, '#0001'], [1, '#0003'], [2, '#0004']]);
    expect(r.closed).toContain(s[1]); // the leaver's socket is done
    expect(r.directoryCalls.some((c) => c.fn === 'setActive' && c.args[0] === '#0002' && c.args[1] === null)).toBe(true);
  });

  it('§4.2: the 9th join gets full', () => {
    const { r, s } = lobbyOf(8);
    expect(view(r, s[7]!).seats).toHaveLength(8);
    const ninth = r.join('#0009', 'P9');
    expect(r.last(ninth, 'joinError')?.error).toBe('full');
    expect(r.closed).toContain(ninth);
    expect(view(r, s[0]!).seats).toHaveLength(8);
  });

  it('C-173: the lobby keeps the name a player joined with', () => {
    const { r, s } = lobbyOf(3);
    // The same player says hello again from a new socket with another name: the lobby still shows the first.
    const again = r.join('#0002', 'Renamed');
    expect(view(r, again).seats.find((x) => x.playerId === '#0002')!.name).toBe('P2');
    expect(view(r, s[0]!).seats.find((x) => x.playerId === '#0002')!.name).toBe('P2');
    expect(view(r, again).seats).toHaveLength(3); // not seated twice
  });

  it('R-2.3: a player picks their own colour, and a taken colour is allowed', () => {
    const { r, s } = lobbyOf(3);
    const hostColor = view(r, s[0]!).seats[0]!.color;
    r.say(s[1]!, { t: 'lobby.color', color: hostColor });
    const v = view(r, s[2]!);
    expect(v.seats[1]!.color).toBe(hostColor);
    expect(v.seats[0]!.color).toBe(hostColor);
  });
});

describe('R-3.1: mode and rules', () => {
  it('R-3.1: a mode that doesn\'t fit the count is refused', () => {
    const { r, s } = lobbyOf(3);
    r.say(s[0]!, { t: 'lobby.mode', mode: '2v2' });
    expect(view(r, s[0]!).mode).toBeNull();
    r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    expect(view(r, s[1]!).mode).toBe('FFA');
  });

  it('R-3.1: leaving clears a mode that no longer fits', () => {
    const { r, s } = lobbyOf(4);
    r.say(s[0]!, { t: 'lobby.mode', mode: '2v2' });
    expect(view(r, s[1]!).mode).toBe('2v2');
    r.say(s[3]!, { t: 'lobby.leave' });
    expect(view(r, s[1]!).mode).toBeNull();
    // A mode that still fits stays: 5 → 4 players doesn't fit FFA either, but 4 → 3 FFA does.
    const b = lobbyOf(4);
    b.r.say(b.s[0]!, { t: 'lobby.leave' });
    expect(view(b.r, b.s[1]!).mode).toBeNull();
    const c = lobbyOf(6);
    c.r.say(c.s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    c.r.say(c.s[5]!, { t: 'lobby.leave' }); // 5 players: FFA fits
    expect(view(c.r, c.s[1]!).mode).toBe('FFA');
  });

  it('R-3.1: a join that leaves the mode not fitting clears it and TEAMMATE_CONTROL (Blake, R1 2026-12-06)', () => {
    const { r, s } = lobbyOf(4);
    r.say(s[0]!, { t: 'lobby.mode', mode: '2v2' });
    r.say(s[0]!, { t: 'lobby.rules', rules: { ...RULES, teammateControl: true } });
    expect(view(r, s[0]!).rules.teammateControl).toBe(true);
    const fifth = r.join('#0005', 'P5');
    for (const sock of [...s, fifth]) {
      const v = view(r, sock);
      expect([v.seats.length, v.mode, v.rules.teammateControl], sock).toEqual([5, null, false]);
    }
    // The Rejoin box's mode follows.
    const calls = r.directoryCalls.filter((c) => c.fn === 'setActive' && c.args[0] === '#0001');
    expect((calls.at(-1)!.args[1] as { mode: string | null }).mode).toBeNull();
    // A mode that still fits stays.
    const b = lobbyOf(5);
    b.r.say(b.s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    b.r.join('#0006', 'P6'); // 6 players: FFA fits
    expect(view(b.r, b.s[0]!).mode).toBe('FFA');
  });

  it('§4.4: TEAMMATE_CONTROL is refused until a team mode is chosen (back to OFF outside team modes)', () => {
    const { r, s } = lobbyOf(6);
    r.say(s[0]!, { t: 'lobby.rules', rules: { ...RULES, teammateControl: true } }); // no mode yet
    expect(view(r, s[0]!).rules.teammateControl).toBe(false);
    r.say(s[0]!, { t: 'lobby.mode', mode: '2v2v2' });
    r.say(s[0]!, { t: 'lobby.rules', rules: { ...RULES, teammateControl: true } });
    expect(view(r, s[0]!).rules.teammateControl).toBe(true);
  });

  it('§4.6: host leaving passes host to the next by join order', () => {
    const { r, s } = lobbyOf(4);
    r.say(s[0]!, { t: 'lobby.swap', a: 0, b: 3 }); // seats now #0004 #0002 #0003 #0001
    r.say(s[0]!, { t: 'lobby.leave' });
    expect(view(r, s[1]!).host).toBe('#0002'); // next joined, not the player in Seat 1
    // The new host can act; the old one's socket is gone.
    r.say(s[1]!, { t: 'lobby.mode', mode: 'FFA' });
    expect(view(r, s[2]!).mode).toBe('FFA');
  });

  it('§4.6: only the host can set mode, rules, seats and start (notHost)', () => {
    const { r, s } = lobbyOf(4);
    const guest = s[1]!;
    r.say(guest, { t: 'lobby.mode', mode: '2v2' });
    r.say(guest, { t: 'lobby.rules', rules: { ...RULES, homeLock: true } });
    r.say(guest, { t: 'lobby.swap', a: 0, b: 1 });
    r.say(guest, { t: 'lobby.start' });
    const v = view(r, s[0]!);
    expect(v.mode).toBeNull();
    expect(v.rules.homeLock).toBe(false);
    expect(v.seats[0]!.playerId).toBe('#0001');
    expect(v.phase).toBe('lobby');
  });

  it('§4.6: there is no remove-player message', () => {
    const { r, s } = lobbyOf(3);
    const before = r.sent.length;
    for (const t of ['lobby.kick', 'lobby.remove', 'lobby.boot']) r.sayRaw(s[0]!, JSON.stringify({ t, playerId: '#0002' }));
    expect(r.sent).toHaveLength(before);
    expect(view(r, s[0]!).seats).toHaveLength(3);
  });

  it('Q11: turn timer 9 s and 601 s are refused, 10 s and 600 s accepted', () => {
    const { r, s } = lobbyOf(3);
    const setTimer = (turnTimerSeconds: number | null) => r.say(s[0]!, { t: 'lobby.rules', rules: { ...RULES, turnTimerSeconds } });
    for (const bad of [9, 601, 0]) {
      setTimer(bad);
      expect(view(r, s[0]!).rules.turnTimerSeconds, `${bad} s`).toBeNull();
    }
    setTimer(10);
    expect(view(r, s[1]!).rules.turnTimerSeconds).toBe(10);
    setTimer(600);
    expect(view(r, s[1]!).rules.turnTimerSeconds).toBe(600);
    setTimer(null);
    expect(view(r, s[1]!).rules.turnTimerSeconds).toBeNull();
  });

  it('§4.4: TEAMMATE_CONTROL is refused in Free-for-All', () => {
    const { r, s } = lobbyOf(3);
    r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    r.say(s[0]!, { t: 'lobby.rules', rules: { ...RULES, teammateControl: true } });
    expect(view(r, s[0]!).rules.teammateControl).toBe(false);
    // In a team mode it is allowed, and a later change to a mode that has no teams drops it.
    const t = lobbyOf(6);
    t.r.say(t.s[0]!, { t: 'lobby.mode', mode: '3v3' });
    t.r.say(t.s[0]!, { t: 'lobby.rules', rules: { ...RULES, teammateControl: true } });
    expect(view(t.r, t.s[0]!).rules.teammateControl).toBe(true);
    t.r.say(t.s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    expect(view(t.r, t.s[0]!).rules.teammateControl).toBe(false);
  });

  it('§5.2: open hands is refused unless dev', () => {
    const prod = lobbyOf(3);
    prod.r.say(prod.s[0]!, { t: 'lobby.rules', rules: { ...RULES, openHands: true } });
    expect(view(prod.r, prod.s[0]!).rules.openHands).toBe(false);
    const dev = lobbyOf(3, { dev: true });
    dev.r.say(dev.s[0]!, { t: 'lobby.rules', rules: { ...RULES, openHands: true } });
    expect(view(dev.r, dev.s[0]!).rules.openHands).toBe(true);
  });
});

describe('§4.2: closed and started', () => {
  it('§4.2: a join after start gets started', () => {
    const { r, s } = lobbyOf(3);
    r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    r.say(s[0]!, { t: 'lobby.start' });
    expect(view(r, s[0]!).phase).not.toBe('lobby');
    const late = r.join('#0009', 'Late');
    expect(r.last(late, 'joinError')?.error).toBe('started');
    expect(r.closed).toContain(late);
  });

  it('§4.6: start needs a mode that fits (nothing starts without one)', () => {
    const { r, s } = lobbyOf(3);
    r.say(s[0]!, { t: 'lobby.start' });
    expect(view(r, s[0]!).phase).toBe('lobby');
  });

  it('§4.6: an empty lobby closes after 8 minutes (fake clock), frees the code, and a later join gets closed', () => {
    const { r, s } = lobbyOf(2);
    r.say(s[0]!, { t: 'lobby.leave' });
    r.say(s[1]!, { t: 'lobby.leave' });
    r.advance(8 * 60_000 - 1);
    expect(r.directoryCalls.some((c) => c.fn === 'freeCode')).toBe(false);
    r.advance(1);
    expect(r.directoryCalls.filter((c) => c.fn === 'freeCode').map((c) => c.args[0])).toEqual(['KQWZ']);
    const late = r.join('#0005', 'Late');
    expect(r.last(late, 'joinError')?.error).toBe('closed');
    // It stays closed across a restart.
    r.restart();
    const later = r.join('#0006', 'Later');
    expect(r.last(later, 'joinError')?.error).toBe('closed');
  });

  it('§4.6: someone joining an emptied lobby before 8 minutes keeps it open', () => {
    const { r, s } = lobbyOf(1);
    r.say(s[0]!, { t: 'lobby.leave' });
    r.advance(5 * 60_000);
    const back = r.join('#0002', 'Back');
    expect(view(r, back).seats.map((x) => x.playerId)).toEqual(['#0002']);
    expect(view(r, back).host).toBe('#0002'); // the first in an emptied lobby hosts it
    r.advance(10 * 60_000);
    expect(r.directoryCalls.some((c) => c.fn === 'freeCode')).toBe(false);
  });
});
