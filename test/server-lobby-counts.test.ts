// Leaderboard v1.1 §3.1: the host's "Counts on leaderboard" switch, from the lobby to the result record (RULES R-12.4,
// R-12.5, C-184). Shortest setups: lobbies, a started room whose result is set by hand (no game is played).
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../src/server/room/lobby';
import { gameOf, type StoredGame } from '../src/server/room/game';
import { buildResult } from '../src/server/room/results';
import { parseClientMsg, type LobbyView } from '../src/shared/protocol';
import { countsOnLeaderboard, notCounted } from '../src/session/local/session';
import { roomRig, type RoomRig } from './helpers/roomRig';
import { started, stored, tamper } from './helpers/startedRoom';

const view = (r: RoomRig, socket: string): LobbyView => r.last(socket, 'lobby')!.lobby;
function lobbyOf(n: number): { r: RoomRig; s: string[] } {
  const r = roomRig();
  const s = Array.from({ length: n }, (_, i) => r.join(`#000${i + 1}`, `P${i + 1}`));
  r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
  return { r, s };
}
const setCounts = (r: RoomRig, sock: string, on: boolean) => r.say(sock, { t: 'lobby.rules', rules: { ...view(r, sock).rules, countsOnLeaderboard: on } });
/** A started game whose result is set by hand: seat 0 has won. */
function over(n: number, countsOnLeaderboard?: boolean, edit?: (g: StoredGame) => void) {
  const s = started(n, 'FFA', countsOnLeaderboard === undefined ? {} : { rules: { countsOnLeaderboard } });
  tamper(s.r, (g) => {
    g.state.result = { kind: 'seat', seat: 0 } as never;
    edit?.(g);
  });
  return s;
}

describe('v1.1 §3.1: the lobby switch', () => {
  it('v1.1 §3.1: the lobby switch is on by default', () => {
    expect(DEFAULT_RULES.countsOnLeaderboard).toBe(true);
    const { r, s } = lobbyOf(3);
    expect(view(r, s[1]!).rules.countsOnLeaderboard).toBe(true);
  });

  it('v1.1 §3.1: only the host can change the switch; every player\'s LobbyView shows it', () => {
    const { r, s } = lobbyOf(3);
    setCounts(r, s[1]!, false);
    for (const sock of s) expect(view(r, sock).rules.countsOnLeaderboard).toBe(true);
    setCounts(r, s[0]!, false);
    for (const sock of s) expect(view(r, sock).rules.countsOnLeaderboard).toBe(false);
    setCounts(r, s[0]!, true);
    for (const sock of s) expect(view(r, sock).rules.countsOnLeaderboard).toBe(true);
  });

  it('v1.1 §3.1: the switch can\'t change once the lobby is in the fight or starting phase', () => {
    // Fight: two players share a colour (R-2.3).
    const f = roomRig();
    const fs = ['#0001', '#0002', '#0003'].map((id) => f.join(id));
    f.say(fs[1]!, { t: 'lobby.color', color: view(f, fs[0]!).seats[0]!.color });
    f.say(fs[0]!, { t: 'lobby.mode', mode: 'FFA' });
    f.say(fs[0]!, { t: 'lobby.start' });
    expect(view(f, fs[0]!).phase).toBe('fight');
    setCounts(f, fs[0]!, false);
    expect(view(f, fs[0]!).rules.countsOnLeaderboard).toBe(true);
    // Starting: no shared colours.
    const { r, s } = lobbyOf(3);
    r.say(s[0]!, { t: 'lobby.start' });
    expect(view(r, s[0]!).phase).toBe('starting');
    setCounts(r, s[0]!, false);
    expect(view(r, s[0]!).rules.countsOnLeaderboard).toBe(true);
    expect(stored(r).meta.counts).toBe(true);
  });

  it('v1.1 §3.1: a rematch keeps the switch', () => {
    for (const on of [true, false]) {
      const { r, socks, ids } = over(3, on);
      expect(stored(r).meta.counts).toBe(on);
      r.say(socks[0]!, { t: 'rematch' });
      const spec = r.rematchCalls[0]!;
      expect(spec.rules.countsOnLeaderboard).toBe(on);
      const n = roomRig({ code: 'NEWC', rematch: spec, seed: 987654 });
      for (const id of ids) n.join(id);
      expect(stored(n).meta.counts).toBe(on);
      expect(stored(n).settings).toEqual(stored(r).settings);
    }
  });
});

describe('v1.1 R-12.4, R-12.5: the switch reaches the result record', () => {
  it('v1.1 R-12.4: a game with the switch off is still saved, with counts false', () => {
    const { r } = over(3, false);
    const g = stored(r);
    expect(g.meta).toEqual({ bot: false, dev: false, counts: false });
    expect('countsOnLeaderboard' in g.settings).toBe(false); // the engine never sees it
    expect(buildResult(gameOf(g), 1000)).toMatchObject({ gameId: g.gameId, counts: false });
    expect(countsOnLeaderboard(g.meta)).toBe(false);
    expect(notCounted(g.meta)).toBe(true);
    const on = stored(over(3, true).r);
    expect(buildResult(gameOf(on), 1000)!.counts).toBe(true);
    expect([countsOnLeaderboard(on.meta), notCounted(on.meta)]).toEqual([true, false]);
  });

  it('v1.1 R-12.5 C-184: a bot game is still not saved, whatever the switch', () => {
    for (const counts of [true, false]) {
      const g = gameOf(stored(over(3, counts).r));
      expect(buildResult({ ...g, meta: { ...g.meta, bot: true } }, 1000)).toBeNull();
      expect(notCounted({ bot: true, dev: false, counts })).toBe(false); // "bots", not "switched off"
    }
  });

  it('v1.1 Review 1: a lobby.rules message without the new key is accepted and keeps the current value', () => {
    const { countsOnLeaderboard: _k, ...old } = DEFAULT_RULES;
    const raw = JSON.stringify({ t: 'lobby.rules', rules: { ...old, homeLock: true } });
    expect(parseClientMsg(raw)).not.toBeNull();
    const { r, s } = lobbyOf(3);
    setCounts(r, s[0]!, false);
    r.sayRaw(s[0]!, raw);
    expect(view(r, s[0]!).rules).toMatchObject({ homeLock: true, countsOnLeaderboard: false });
    setCounts(r, s[0]!, true);
    r.sayRaw(s[0]!, JSON.stringify({ t: 'lobby.rules', rules: old }));
    expect(view(r, s[0]!).rules).toMatchObject({ homeLock: false, countsOnLeaderboard: true });
  });

  it('v1.1 Review 2: a stored game with no meta.counts counts when it finishes', () => {
    const { r } = over(3, undefined, (g) => {
      delete (g.meta as { counts?: boolean }).counts; // saved before v1.1
    });
    const g = stored(r);
    expect('counts' in g.meta).toBe(false);
    expect(buildResult(gameOf(g), 1000)!.counts).toBe(true);
    expect([countsOnLeaderboard(g.meta), notCounted(g.meta)]).toEqual([true, false]);
  });
});
