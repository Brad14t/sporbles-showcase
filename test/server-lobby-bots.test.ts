// online-bots Task 1.1: bots in the lobby reducer (R-3.3, R-2.3, R-3.1, R-12.5, R-15.5, C-169, C-176; spec §3).
import { describe, expect, it } from 'vitest';
import { BOT_NAMES } from '../src/bots/easy';
import { teamsFor } from '../src/engine/setup';
import {
  addBot,
  botLevelOf,
  botsOf,
  canStart,
  countsOf,
  isBotId,
  join,
  leave,
  lobbyView,
  newLobby,
  peopleCount,
  peopleOf,
  removeBot,
  setColor,
  setMode,
  setRules,
  setStage,
  swap,
  type LobbyResult,
  type LobbyState,
} from '../src/server/room/lobby';
import type { LobbyRules } from '../src/shared/protocol';

const H = '#0001';
const RULES: LobbyRules = { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true };

const ok = (r: LobbyResult): LobbyState => {
  if (!r.ok) throw new Error(`refused: ${r.error}`);
  return r.l;
};
/** The host plus `people - 1` guests, all with the first unused colour. */
function lobby(people: number): LobbyState {
  let l = newLobby('KQWZ', { playerId: H, name: 'Host', color: 'Red' }, 0);
  for (let i = 2; i <= people; i++) l = ok(join(l, { playerId: `#000${i}`, name: `P${i}`, color: null }));
  return l;
}
const bots = (l: LobbyState, n: number): LobbyState => {
  for (let i = 0; i < n; i++) l = ok(addBot(l, H));
  return l;
};

describe('bots: the lobby reducer', () => {
  it('bots §3.2: bot IDs are bot:1 … bot:7 only', () => {
    expect(['bot:1', 'bot:7'].every(isBotId)).toBe(true);
    expect(['bot:0', 'bot:8', 'bot:', 'bot:1x', '#0001', 'xbot:1'].some(isBotId)).toBe(false);
  });

  it('bots R-3.3: Add a bot takes the next seat, a free name and the first unused colour', () => {
    const l = ok(addBot(lobby(2), H)); // people hold Red and Orange
    expect(l.seats).toEqual([H, '#0002', 'bot:1']);
    expect(l.players['bot:1']).toEqual({ name: BOT_NAMES[0], color: 'Lemon' });
    expect(l.joinOrder).toEqual([H, '#0002']); // §3.2: never in the join order
    expect(botsOf(l)).toEqual(['bot:1']);
    expect(botLevelOf(l, 'bot:1')).toBe('easy');
    const l2 = ok(addBot(l, H));
    expect(l2.seats[3]).toBe('bot:2');
    expect(l2.players['bot:2']).toEqual({ name: BOT_NAMES[1], color: 'Lime' });
  });

  it('bots R-3.3: Remove a bot moves later seats up; teams follow (R-3.2)', () => {
    let l = bots(lobby(2), 2); // H, #0002, bot:1, bot:2
    l = ok(join(l, { playerId: '#0003', name: 'P3', color: null }));
    l = ok(swap(l, H, 1, 2)); // H, bot:1, #0002, bot:2, #0003
    const r = ok(removeBot(l, H, 'bot:1'));
    expect(r.seats).toEqual([H, '#0002', 'bot:2', '#0003']);
    expect(r.players['bot:1']).toBeUndefined();
    // 2v2: teams are seats 0+2 and 1+3, so the host's partner is now bot:2.
    const teams = teamsFor('2v2', 4);
    expect(r.seats.filter((_, s) => teams[s] === teams[0])).toEqual([H, 'bot:2']);
    expect(removeBot(r, H, '#0002')).toEqual({ ok: false, error: 'notBot' });
    expect(removeBot(r, H, 'bot:5')).toEqual({ ok: false, error: 'notBot' });
  });

  it('bots R-3.3: only the host can add or remove; refused at 8 seats', () => {
    const l = bots(lobby(2), 1);
    expect(addBot(l, '#0002')).toEqual({ ok: false, error: 'notHost' });
    expect(removeBot(l, '#0002', 'bot:1')).toEqual({ ok: false, error: 'notHost' });
    const full = bots(lobby(2), 6);
    expect(full.seats).toHaveLength(8);
    expect(addBot(full, H)).toEqual({ ok: false, error: 'full' });
  });

  it('bots Review 2: add and remove are refused once the fight or starting phase has begun', () => {
    // Start runs from the Mode stage (06); the Room refuses every lobby message in the fight and starting phases
    // (test/server-room-bots.test.ts). Here: the reducer refuses outside the Waiting stage, and nothing changes.
    let l = bots(lobby(3), 1);
    l = ok(setMode(l, H, '2v2'));
    l = ok(setStage(l, H, 'mode'));
    expect(addBot(l, H)).toEqual({ ok: false, error: 'notWaiting' });
    expect(removeBot(l, H, 'bot:1')).toEqual({ ok: false, error: 'notWaiting' });
  });

  it('bots R-3.1: adding or removing clears a mode that no longer fits and returns to Waiting', () => {
    let l = ok(setMode(bots(lobby(3), 1), H, '2v2'));
    l = ok(setRules(l, H, { ...RULES, teammateControl: true }));
    const added = ok(addBot(l, H)); // 5 seats: 2v2 no longer fits
    expect(added.mode).toBeNull();
    expect(added.stage).toBe('waiting');
    expect(added.rules.teammateControl).toBe(false);
    const fits = ok(setMode(bots(lobby(2), 2), H, '2v2'));
    const removed = ok(removeBot(fits, H, 'bot:2')); // 3 seats
    expect(removed.mode).toBeNull();
    expect(removed.stage).toBe('waiting');
  });

  it('bots C-169: a bot seat swaps like any seat', () => {
    const l = ok(swap(bots(lobby(2), 1), H, 0, 2));
    expect(l.seats).toEqual(['bot:1', '#0002', H]);
    expect(l.host).toBe(H);
  });

  it('bots R-2.3 C-176: a person picks a bot\'s colour → the bot moves to a free colour; the fight list has no bots', () => {
    const l = bots(lobby(2), 2); // H Red, #0002 Orange, bot:1 Lemon, bot:2 Lime
    // The person's old colour is free: the bot takes it.
    const a = setColor(l, '#0002', 'Lemon');
    expect(a.players['#0002']!.color).toBe('Lemon');
    expect(a.players['bot:1']!.color).toBe('Orange');
    // The old colour is still held by another person: the bot takes the first unused one.
    const shared = setColor(l, '#0002', 'Red'); // two people on Red (a fight later, R-2.3)
    const b = setColor(shared, H, 'Lime');
    expect(b.players[H]!.color).toBe('Lime');
    expect(b.players['bot:2']!.color).toBe('Orange'); // Red is still held by #0002; Orange is the first unused
    // A colour held by a person stays shared (R-2.3); no bot moves.
    expect(setColor(l, H, 'Orange').players['#0002']!.color).toBe('Orange');
    // The colour fight is among people only (C-176): bots are not in the list.
    expect(peopleOf(b).map((p) => p.id)).toEqual([H, '#0002']);
    expect(new Set(Object.values(b.players).map((p) => p.color)).size).toBe(4);
  });

  it('bots R-15.5 Q5: start is refused with 1 person + bots, allowed with 2 people', () => {
    const one = ok(setMode(bots(lobby(1), 2), H, 'FFA'));
    expect(peopleCount(one)).toBe(1);
    expect(canStart(one)).toBe(false);
    const two = ok(setMode(bots(lobby(2), 1), H, 'FFA'));
    expect(peopleCount(two)).toBe(2);
    expect(canStart(two)).toBe(true);
    expect(canStart(bots(lobby(2), 1))).toBe(false); // no mode yet
  });

  it('bots Q10: a person can\'t join while bots and people fill 8 seats', () => {
    const full = bots(lobby(3), 5);
    expect(join(full, { playerId: '#0009', name: 'Late', color: null })).toEqual({ ok: false, error: 'full' });
    const room = ok(removeBot(full, H, 'bot:3'));
    expect(ok(join(room, { playerId: '#0009', name: 'Late', color: null })).seats).toHaveLength(8);
  });

  it('bots R-12.5 Q1: the switch reads off while a bot is seated and returns to the host\'s choice when the last bot leaves', () => {
    const l = bots(lobby(2), 1);
    expect(countsOf(l)).toBe(false);
    expect(lobbyView(l, () => true).rules.countsOnLeaderboard).toBe(false);
    expect(l.rules.countsOnLeaderboard).toBe(true); // the host's choice is kept
    // A rules change while a bot is seated (the phone shows the switch off) keeps the host's stored choice.
    const timed = ok(setRules(l, H, { ...RULES, countsOnLeaderboard: false, turnTimerSeconds: 30 }));
    expect(timed.rules.countsOnLeaderboard).toBe(true);
    expect(countsOf(ok(removeBot(timed, H, 'bot:1')))).toBe(true);
    // The host had it off: it stays off after the bot leaves.
    const off = ok(setRules(lobby(2), H, { ...RULES, countsOnLeaderboard: false }));
    expect(countsOf(ok(removeBot(ok(addBot(off, H)), H, 'bot:1')))).toBe(false);
  });

  it('bots Q8: a removed bot\'s name is free again; seven bots get seven different names', () => {
    const seven = bots(lobby(1), 7);
    expect(botsOf(seven).map((id) => seven.players[id]!.name)).toEqual([...BOT_NAMES]);
    const l = ok(removeBot(bots(lobby(2), 3), H, 'bot:2')); // Dot is free again
    const back = ok(addBot(l, H));
    expect(back.seats).toEqual([H, '#0002', 'bot:1', 'bot:3', 'bot:2']);
    expect(back.players['bot:2']!.name).toBe(BOT_NAMES[1]);
  });

  it('bots §3.2: a lobby saved before bots has no bots and Easy level', () => {
    const old = lobby(3);
    expect(botsOf(old)).toEqual([]);
    expect(peopleCount(old)).toBe(3);
    expect(leave(old, H).host).toBe('#0002');
  });
});
