// Task 7.3: abandoned games and lobbies (phase-4-online §7.5; C-190, C-168, Q10, Q12). Short setups only.
import { describe, expect, it } from 'vitest';
import { roomRig } from './helpers/roomRig';
import { started } from './helpers/startedRoom';

const MIN = 60_000;
const phaseOf = (r: ReturnType<typeof roomRig>) => r.store.get<{ phase: string }>('room')!.phase;
const calls = (r: ReturnType<typeof roomRig>, fn: string) => r.directoryCalls.filter((c) => c.fn === fn);

describe('C-190: abandoned game', () => {
  it('C-190: nobody online for 30 minutes closes the game as abandoned', () => {
    const { r, socks } = started(3, 'FFA');
    for (const s of socks) r.drop(s);
    r.advance(30 * MIN - 1);
    expect(phaseOf(r)).toBe('game');
    r.advance(1);
    expect(phaseOf(r)).toBe('abandoned');
  });

  it('C-190: one player online keeps it open past 30 minutes (C-164)', () => {
    const { r, socks } = started(3, 'FFA');
    r.drop(socks[0]!);
    r.drop(socks[1]!);
    r.advance(3 * 60 * MIN);
    expect(phaseOf(r)).toBe('game');
    expect(calls(r, 'setEnded')).toEqual([]);
  });

  it('C-190: the 30 minutes restart each time the last player leaves, and survive a woken DO', () => {
    const { r, socks } = started(3, 'FFA');
    for (const s of socks) r.drop(s);
    r.advance(20 * MIN);
    r.restart();
    const back = r.join('#0001'); // someone is online again: the clock is cancelled
    r.advance(60 * MIN);
    expect(phaseOf(r)).toBe('game');
    r.drop(back);
    r.advance(29 * MIN);
    expect(phaseOf(r)).toBe('game');
    r.restart();
    r.advance(1 * MIN);
    expect(phaseOf(r)).toBe('abandoned');
  });

  it('C-168: an abandoned game writes no result record', () => {
    const { r, socks } = started(3, 'FFA');
    for (const s of socks) r.drop(s);
    r.advance(30 * MIN);
    expect(calls(r, 'recordResult')).toEqual([]);
    // Every player's Rejoin box now says the game ended (§7.3, DESIGN-SPEC §6.F); a second alarm changes nothing.
    expect(calls(r, 'setEnded').map((c) => c.args)).toEqual([['#0001', 'KQWZ'], ['#0002', 'KQWZ'], ['#0003', 'KQWZ']]);
    r.room.alarm();
    expect(calls(r, 'setEnded')).toHaveLength(3);
  });

  it('§7.5: a player who connects after gets ended abandoned', () => {
    const { r, socks } = started(3, 'FFA');
    for (const s of socks) r.drop(s);
    r.advance(30 * MIN);
    const back = r.join('#0002');
    expect(r.to(back)).toEqual([{ t: 'ended', reason: 'abandoned', code: 'KQWZ' }]);
    expect(r.closed).toContain(back);
  });

  it('§7.5: the abandoned game keeps its record for 30 days, then it is purged', () => {
    const { r, socks } = started(3, 'FFA');
    for (const s of socks) r.drop(s);
    r.advance(30 * MIN);
    expect(r.store.get('game')).not.toBeNull();
    r.advance(30 * 24 * 60 * MIN - 1);
    expect(r.store.get('game')).not.toBeNull();
    r.advance(1);
    expect(r.store.get('game')).toBeNull();
    expect(r.store.list('log:')).toEqual([]);
    expect(phaseOf(r)).toBe('abandoned');
    expect(r.store.alarm).toBeNull();
  });
});

describe('C-190: abandoned lobby (R1 carry-over)', () => {
  it('C-190: a lobby nobody is connected to closes after 30 minutes and frees its players (Q12)', () => {
    const r = roomRig();
    const a = r.join('#0001');
    const b = r.join('#0002');
    r.drop(a);
    r.drop(b);
    r.advance(30 * MIN - 1);
    expect(phaseOf(r)).toBe('lobby');
    r.advance(1);
    expect(phaseOf(r)).toBe('closed');
    expect(calls(r, 'freeCode').map((c) => c.args)).toEqual([['KQWZ']]);
    const cleared = calls(r, 'setActive').filter((c) => c.args[1] === null).map((c) => c.args[0]);
    expect(cleared.sort()).toEqual(['#0001', '#0002']);
    expect(r.last(r.join('#0003'), 'joinError')).toEqual({ t: 'joinError', error: 'closed' });
  });

  it('C-190: a lobby whose creator never connects closes after 30 minutes', () => {
    const r = roomRig();
    r.advance(30 * MIN);
    expect(phaseOf(r)).toBe('closed');
    expect(calls(r, 'setActive').some((c) => c.args[0] === '#0001' && c.args[1] === null)).toBe(true);
  });

  it('C-190: one player connected keeps a lobby open', () => {
    const r = roomRig();
    r.join('#0001');
    r.advance(3 * 60 * MIN);
    expect(phaseOf(r)).toBe('lobby');
  });

  it('C-190: a colour fight nobody is connected to is closed too', () => {
    const r = roomRig();
    const a = r.join('#0001');
    const b = r.join('#0002');
    const c = r.join('#0003');
    r.say(a, { t: 'lobby.mode', mode: 'FFA' });
    r.say(b, { t: 'lobby.color', color: 'Red' }); // the same colour as the host: a fight
    r.say(a, { t: 'lobby.start' });
    expect(phaseOf(r)).toBe('fight');
    for (const s of [a, b, c]) r.drop(s);
    r.advance(30 * MIN);
    expect(phaseOf(r)).toBe('closed');
    expect(r.store.get<{ fight: unknown }>('room')!.fight).toBeNull();
    expect(r.store.alarm).toBeNull();
  });
});
