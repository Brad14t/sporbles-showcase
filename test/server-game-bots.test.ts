// online-bots Task 1.3: bot seats at start, results and rematch (R-12.5, C-184, R-15.5; spec §4.6, §4.7, §5, Q17a).
// Shortest setups: a started game edited to one winning move from the end; no game is played.
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import type { State } from '../src/engine/index';
import { scenario } from '../src/server/room/devScenario';
import { botSeatsOf } from '../src/server/room/game';
import { botLevelOf, countsOf, type LobbyState } from '../src/server/room/lobby';
import { REMATCH_WAIT_MS, type RematchSpec } from '../src/server/room/rematch';
import { act, next, started, stored, tamper } from './helpers/startedRoom';
import { roomRig, type RoomRig } from './helpers/roomRig';

const P = ['#0001', '#0002'];

/** 2 people + `bots` bots, started (distinct colours: no fight): FFA with 3 seats, 2v2 with 4. */
function startedWithBots(bots = 1) {
  const r = roomRig();
  const socks = P.map((id) => r.join(id));
  for (let i = 0; i < bots; i++) r.say(socks[0]!, { t: 'lobby.addBot' });
  r.say(socks[0]!, { t: 'lobby.mode', mode: bots === 2 ? '2v2' : 'FFA' });
  r.say(socks[0]!, { t: 'lobby.start' });
  return { r, socks };
}

/** Seat 0 is one Ace from its last Home spot (3-seat FFA). */
function oneMoveFromWin(): State {
  return scenario({ n: 3, mode: 'FFA', marbles: { 0: ['H2', 'H3', 'H4', 18 * 3 - 2] }, hands: { 0: ['A'] }, turn: 0 });
}

function over(bots = 1) {
  const h = startedWithBots(bots);
  tamper(h.r, (g) => {
    g.state.result = { kind: 'seat', seat: 0 } as never;
  });
  return h;
}

describe('bots: start and results', () => {
  it('bots R-12.5 C-184: a near-end scenario with one bot seat finishes and writes no record', () => {
    const { r, socks } = startedWithBots(1);
    const g = stored(r);
    expect(g.seats.map((s) => s.controller)).toEqual(['human', 'human', 'bot']);
    expect(g.meta.bot).toBe(true);
    expect(g.meta.dev).toBe(false);
    expect(botSeatsOf(g)).toEqual([2]);
    tamper(r, (x) => {
      x.state = oneMoveFromWin();
    });
    const { seat, action } = next(r, createSeededRng(3));
    expect(seat).toBe(0);
    act(r, socks[0]!, 'win', action);
    expect(stored(r).state.result).not.toBeNull();
    expect(r.directoryCalls.some((c) => c.fn === 'recordResult')).toBe(false);
    // §3.2: a bot has no Rejoin record, so the game's end tells the Directory nothing about it.
    expect(r.directoryCalls.some((c) => c.args.some((x) => typeof x === 'string' && x.startsWith('bot:')))).toBe(false);
  });

  it('bots §4.6: botSeed is stored but in no snapshot, batch or lobby view', () => {
    const { r } = startedWithBots(2);
    const seed = stored(r).botSeed;
    expect(typeof seed).toBe('number');
    const wire = JSON.stringify(r.sent.map((m) => m.msg));
    expect(wire).not.toContain('botSeed');
    expect(wire).not.toContain(String(seed));
  });

  it('bots Review 1: a StoredGame saved before this change loads, has no bot seats and schedules nothing', () => {
    const { r } = started(3, 'FFA');
    tamper(r, (g) => {
      delete (g as { botSeed?: number }).botSeed;
    });
    const g = stored(r);
    expect(g.botSeed).toBeUndefined();
    expect(botSeatsOf(g)).toEqual([]);
    expect(g.meta.bot).toBe(false);
    const jobs = r.store.get<{ jobs: { job: { kind: string } }[] }>('room')!.jobs;
    expect(jobs.some((j) => j.job.kind === 'botAct')).toBe(false);
  });
});

describe('bots: rematch', () => {
  const makeNew = (spec: RematchSpec): RoomRig => roomRig({ code: 'NEWC', rematch: spec, seed: 987654 });
  const lobbyOf = (n: RoomRig) => n.store.get<{ lobby: LobbyState; phase: string }>('room')!;

  it('bots §4.7: the rematch spec keeps bots, seats, names, colours, level and the locked switch', () => {
    const { r, socks } = over(2);
    r.say(socks[0]!, { t: 'rematch' });
    const spec = r.rematchCalls[0]!;
    const old = stored(r);
    expect(spec.seats).toEqual(old.seats.map((s) => ({ playerId: old.players[s.seat]!, name: s.name, color: s.color, ...(s.controller === 'bot' ? { botLevel: 'easy' } : {}) })));
    expect(spec.seats.map((s) => s.playerId)).toEqual([...P, 'bot:1', 'bot:2']);
    expect(spec.joinOrder).toEqual(P);
    expect(spec.seats.map((s) => s.botLevel)).toEqual([undefined, undefined, 'easy', 'easy']); // R-15.5 v1.7: per bot
    const l = lobbyOf(makeNew(spec)).lobby;
    expect(l.seats).toEqual([...P, 'bot:1', 'bot:2']);
    expect(l.players['bot:2']).toEqual({ name: old.seats[3]!.name, color: old.seats[3]!.color });
    expect([botLevelOf(l, 'bot:1'), botLevelOf(l, 'bot:2')]).toEqual(['easy', 'easy']);
    expect(countsOf(l)).toBe(false);
  });

  it('bots Q17a: the rematch countdown doesn\'t wait for bots', () => {
    const { r, socks } = over(1);
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    expect(n.directoryCalls.some((c) => (c.args[0] as string).startsWith('bot:'))).toBe(false);
    const a = n.join(P[0]!);
    expect(n.store.get('game')).toBeNull();
    n.join(P[1]!);
    expect(stored(n).seats.map((s) => s.controller)).toEqual(['human', 'human', 'bot']);
    expect(n.last(a, 'snapshot')!.snap.presence[2]).toBe('online');
  });

  it('bots Review 4 R-15.5: a rematch with one person back cannot start before the 30 s are up, and starts when the second comes', () => {
    const { r, socks } = over(2);
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    n.join(P[0]!);
    n.advance(REMATCH_WAIT_MS - 1);
    expect(n.store.get('game')).toBeNull();
    expect(lobbyOf(n).phase).toBe('starting');
    n.join(P[1]!);
    expect(n.store.get('game')).not.toBeNull();
  });

  it('bots Q17a R-15.5: after 30 s with fewer than 2 people back the rematch is cancelled; those back are told and sent to the menu', () => {
    const { r, socks } = over(2);
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    const a = n.join(P[0]!);
    n.advance(REMATCH_WAIT_MS + 1);
    expect(n.store.get('game')).toBeNull();
    expect(n.last(a, 'ended')).toMatchObject({ t: 'ended', reason: 'noRematch' });
    expect(n.closed).toContain(a);
    // The Rejoin boxes are cleared, never a bot's, and a late arrival is told the code is closed.
    const calls = n.directoryCalls.filter((c) => c.fn === 'setActive' && c.args[1] === null);
    expect(calls.map((c) => c.args[0])).toEqual(expect.arrayContaining([P[0], P[1]]));
    expect(calls.some((c) => (c.args[0] as string).startsWith('bot:'))).toBe(false);
    const late = n.join(P[1]!);
    expect(n.last(late, 'joinError')!.error).toBe('closed');
  });

  it('bots R-15.5: the noRematch notice is sent to the player who is back before that socket is closed', () => {
    const { r, socks } = over(2);
    r.say(socks[0]!, { t: 'rematch' });
    const n = makeNew(r.rematchCalls[0]!);
    const a = n.join(P[0]!);
    const order: string[] = [];
    n.tap((to, msg) => {
      if (msg.t === 'ended' && msg.reason === 'noRematch') order.push(n.closed.includes(to) ? 'closed-before-notice' : 'notice');
    });
    n.advance(REMATCH_WAIT_MS + 1);
    expect(order).toEqual(['notice']);
    expect(n.closed).toContain(a);
  });
});
