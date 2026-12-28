// Task 7.1: presence grace and host hand-off (phase-4-online §7.1, §4.6; Q9, Q7). Short setups only.
import { describe, expect, it } from 'vitest';
import { roomRig } from './helpers/roomRig';
import { logLen, started, stored } from './helpers/startedRoom';

const presenceMsgs = (r: ReturnType<typeof roomRig>, sock: string) => r.to(sock).filter((m) => m.t === 'presence');

describe('Q9: presence grace', () => {
  it('C-191 Q9: a seat shows offline only after 7 s without a socket (Blake, 2026-12-07)', () => {
    const { r, socks } = started(3, 'FFA');
    r.drop(socks[1]!);
    r.advance(6_999);
    expect(presenceMsgs(r, socks[0]!)).toEqual([]);
    r.advance(1);
    expect(presenceMsgs(r, socks[0]!)).toEqual([{ t: 'presence', seat: 1, online: false }]);
    expect(presenceMsgs(r, socks[2]!)).toEqual([{ t: 'presence', seat: 1, online: false }]);
    // A seat that reconnects after the grace is told online again, and its snapshot says so.
    const back = r.join('#0002');
    expect(presenceMsgs(r, socks[0]!).at(-1)).toEqual({ t: 'presence', seat: 1, online: true });
    expect(r.last(back, 'snapshot')!.snap.presence).toEqual(['online', 'online', 'online']);
  });

  it('Q9: back within 7 s sends no presence change', () => {
    const { r, socks } = started(3, 'FFA');
    r.drop(socks[1]!);
    r.advance(6_000);
    r.join('#0002');
    r.advance(60_000);
    for (const s of [socks[0]!, socks[2]!]) expect(presenceMsgs(r, s)).toEqual([]);
  });

  it('Q9: the offline mark survives a woken DO', () => {
    const { r, socks } = started(3, 'FFA');
    r.drop(socks[1]!);
    r.advance(7_000);
    r.restart();
    const back = r.join('#0003');
    expect(r.last(back, 'snapshot')!.snap.presence).toEqual(['online', 'offline', 'online']);
  });

  it('Q9: the lobby shows a player offline after the same grace', () => {
    const r = roomRig();
    const a = r.join('#0001');
    const b = r.join('#0002');
    r.drop(b);
    r.advance(6_999);
    expect(r.last(a, 'lobby')!.lobby.seats.map((s) => s.online)).toEqual([true, true]);
    r.advance(1);
    expect(r.last(a, 'lobby')!.lobby.seats.map((s) => s.online)).toEqual([true, false]);
  });
});

describe('Q9 C-191: heartbeat (lost signal, no close) (Blake, 2026-12-07)', () => {
  /** One second at a time, as the real clock runs: the sweep alarm fires on its own schedule. */
  const steps = (r: ReturnType<typeof roomRig>, n: number) => {
    for (let i = 0; i < n; i++) r.advance(1_000);
  };

  it('C-191 Q9: a phone that goes silent shows ⌛ 14 s after its last heartbeat (7 s silent, then the 7 s grace)', () => {
    const { r, socks } = started(3, 'FFA');
    steps(r, 2); // the sweep is running at some phase
    r.silence(socks[1]!);
    steps(r, 13);
    expect(presenceMsgs(r, socks[0]!)).toEqual([]);
    steps(r, 1);
    expect(presenceMsgs(r, socks[0]!)).toEqual([{ t: 'presence', seat: 1, online: false }]);
    expect(presenceMsgs(r, socks[2]!)).toEqual([{ t: 'presence', seat: 1, online: false }]);
    // The dead socket was closed by the server; the seat comes back with a new one.
    expect(r.closed).toContain(socks[1]!);
    const back = r.join('#0002');
    expect(presenceMsgs(r, socks[0]!).at(-1)).toEqual({ t: 'presence', seat: 1, online: true });
    expect(r.last(back, 'snapshot')!.snap.presence).toEqual(['online', 'online', 'online']);
  });

  it('Q9: phones that keep their heartbeat are never marked, however long nobody acts', () => {
    const { r, socks } = started(3, 'FFA');
    steps(r, 60);
    for (const s of socks) expect(presenceMsgs(r, s)).toEqual([]);
    expect(r.closed).toEqual([]);
  });

  it('Q9: a silent phone back on a new socket before ⌛ sends no presence change', () => {
    const { r, socks } = started(3, 'FFA');
    r.silence(socks[1]!);
    steps(r, 10);
    r.join('#0002');
    steps(r, 30);
    for (const s of [socks[0]!, socks[2]!]) expect(presenceMsgs(r, s)).toEqual([]);
  });

  it('Q9: the lobby shows a silent player offline the same way', () => {
    const r = roomRig();
    const a = r.join('#0001');
    const b = r.join('#0002');
    r.silence(b);
    steps(r, 13);
    expect(r.last(a, 'lobby')!.lobby.seats.map((s) => s.online)).toEqual([true, true]);
    steps(r, 1);
    expect(r.last(a, 'lobby')!.lobby.seats.map((s) => s.online)).toEqual([true, false]);
  });

  it('Q9: no heartbeat alarm runs while nobody is connected (Workers Free cost)', () => {
    const { r, socks } = started(3, 'FFA');
    expect(r.store.get<{ jobs: { job: { kind: string } }[] }>('room')!.jobs.some((j) => j.job.kind === 'sweep')).toBe(true);
    for (const s of socks) r.drop(s);
    steps(r, 8);
    expect(r.store.get<{ jobs: { job: { kind: string } }[] }>('room')!.jobs.some((j) => j.job.kind === 'sweep')).toBe(false);
  });
});

describe('Q7: host hand-off', () => {
  const lobby = () => {
    const r = roomRig();
    const socks = ['#0001', '#0002', '#0003'].map((id) => r.join(id));
    return { r, socks };
  };

  it('Q7: a lobby host offline for 2 minutes passes host by join order', () => {
    const { r, socks } = lobby();
    r.drop(socks[0]!);
    r.advance(119_999);
    expect(r.last(socks[1]!, 'lobby')!.lobby.host).toBe('#0001');
    r.advance(1);
    expect(r.last(socks[1]!, 'lobby')!.lobby.host).toBe('#0002');
    expect(r.last(socks[2]!, 'lobby')!.lobby.host).toBe('#0002');
    // The old host comes back as an ordinary player: host is not taken back.
    const back = r.join('#0001');
    expect(r.last(back, 'lobby')!.lobby.host).toBe('#0002');
  });

  it('Q7: the host back within 2 minutes keeps host', () => {
    const { r, socks } = lobby();
    r.drop(socks[0]!);
    r.advance(100_000);
    r.join('#0001');
    r.advance(600_000);
    expect(r.last(socks[1]!, 'lobby')!.lobby.host).toBe('#0001');
  });

  it('Q7: the host passes to the next player who is connected, skipping an offline one', () => {
    const { r, socks } = lobby();
    r.drop(socks[1]!);
    r.drop(socks[0]!);
    r.advance(120_000);
    expect(r.last(socks[2]!, 'lobby')!.lobby.host).toBe('#0003');
  });

  it('Q7: a host nobody can take over from keeps host', () => {
    const r = roomRig();
    const a = r.join('#0001');
    r.drop(a);
    r.advance(120_000);
    expect(r.store.get<{ lobby: { host: string } }>('room')!.lobby.host).toBe('#0001');
  });
});

describe('C-164: presence has no game effect', () => {
  it('C-164: presence never changes the game state', () => {
    const { r, socks } = started(3, 'FFA');
    const before = JSON.stringify(stored(r));
    r.drop(socks[1]!);
    r.advance(10 * 60_000);
    r.join('#0002');
    r.advance(1_000);
    expect(JSON.stringify(stored(r))).toBe(before);
    expect(logLen(r)).toBe(0);
  });
});
