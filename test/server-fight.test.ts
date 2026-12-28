// Task 4.3: the colour fight in the room (R-2.3, C-176, C-177, C-188, C-189; phase-4-online §4.5, Q19).
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import { COLORS, type Color, type LobbyPlayer } from '../src/lobby/colorFight';
import { startFight, takenColors } from '../src/server/room/fight';
import type { RoomMeta } from '../src/server/room/room';
import type { FightView } from '../src/shared/protocol';
import { roomRig, type RoomRig } from './helpers/roomRig';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `#000${i + 1}`);
const stored = (r: RoomRig) => r.store.get<RoomMeta>('room')!;
const fightView = (r: RoomRig, socket: string): FightView => r.last(socket, 'fight')!.fight;

/** FFA room of `n` players; `shared` seats (0-based) take Red like the host. Started; sockets are indexed by seat. */
function started(n: number, shared: number[], seed = 1): { r: RoomRig; s: string[] } {
  const r = roomRig({ seed });
  const s = ids(n).map((id, i) => r.join(id, `P${i + 1}`));
  for (const i of shared) if (i !== 0) r.say(s[i]!, { t: 'lobby.color', color: 'Red' });
  r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
  r.say(s[0]!, { t: 'lobby.start' });
  return { r, s };
}

/** Everyone taps the deck until the draws are done (a tie needs another round). Taps by players not in the round are ignored. */
function drawAll(r: RoomRig, s: string[]): void {
  for (let i = 0; i < 12 && fightView(r, s[0]!).drawDeadline !== null; i++) for (const sock of s) r.say(sock, { t: 'fight.draw' });
}

/** The first seed whose fight for the host's colour ties on the first round (or does not). */
function seedWhere(tie: boolean, n = 3, shared = [1]): number {
  for (let seed = 1; seed < 500; seed++) {
    const { r } = started(n, shared, seed);
    const f = stored(r).fight!;
    if ((f.result.fights[0]!.rounds.length > 1) === tie) return seed;
  }
  throw new Error('no seed found');
}

describe('R-2.3: the fight, pure', () => {
  const players: LobbyPlayer[] = [
    { id: 'a', color: 'Red' },
    { id: 'b', color: 'Red' },
    { id: 'c', color: 'Lime' },
  ];

  it('R-2.3: no shared colours → the game starts without a fight', () => {
    expect(startFight([{ id: 'a', color: 'Red' }, { id: 'b', color: 'Lime' }], createSeededRng(1), 0)).toBeNull();
    expect(startFight(players, createSeededRng(1), 0)).not.toBeNull();
    // Through the room: distinct colours go straight to the start, with no fight message at all.
    const r = roomRig();
    const s = ids(3).map((id) => r.join(id));
    r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    r.say(s[0]!, { t: 'lobby.start' });
    expect(r.last(s[0]!, 'lobby')!.lobby.phase).toBe('starting');
    expect(r.sent.some((m) => m.msg.t === 'fight')).toBe(false);
  });

  it('R-2.3: takenColors are the colours of everyone not still to pick, plus picks made', () => {
    const f = startFight(players, createSeededRng(3), 0)!;
    expect(takenColors(players, f)).toEqual(['Red', 'Lime'].sort((a, b) => COLORS.indexOf(a as Color) - COLORS.indexOf(b as Color)));
  });
});

describe('R-2.3: the fight in the room', () => {
  it('C-176: two players sharing a colour fight; the higher card keeps it, the other picks', () => {
    const { r, s } = started(3, [1]);
    const first = fightView(r, s[2]!);
    expect(first.fights).toHaveLength(1);
    expect(first.fights[0]!.color).toBe('Red');
    expect(first.fights[0]!.shown[0]!.map((d) => [d.playerId, d.rank])).toEqual([['#0001', null], ['#0002', null]]);
    expect(r.last(s[0]!, 'lobby')!.lobby.phase).toBe('fight');
    // The player not in the fight can't draw; the two who are, do.
    r.say(s[2]!, { t: 'fight.draw' });
    expect(fightView(r, s[2]!).fights[0]!.shown[0]!.every((d) => d.rank === null)).toBe(true);
    const secret = stored(r).fight!.result.fights[0]!;
    drawAll(r, s);
    const v = fightView(r, s[2]!);
    const last = v.fights[0]!.shown.at(-1)!;
    const top = Math.max(...last.map((d) => d.rank!));
    expect(v.fights[0]!.keeper).toBe(secret.keeper);
    expect(last.find((d) => d.playerId === secret.keeper)!.rank).toBe(top);
    // The loser picks next, and nobody else.
    const loser = secret.mustRepick[0]!;
    expect(v.picking).toBe(loser);
    const keeper = secret.keeper;
    r.say(s[ids(3).indexOf(keeper)]!, { t: 'fight.pick', color: 'Cyan' });
    expect(fightView(r, s[0]!).picking).toBe(loser); // not the keeper's turn
    r.say(s[ids(3).indexOf(loser)]!, { t: 'fight.pick', color: 'Cyan' });
    const done = r.last(s[0]!, 'lobby')!.lobby;
    expect(done.phase).toBe('starting');
    expect(done.seats.find((x) => x.playerId === keeper)!.color).toBe('Red');
    expect(done.seats.find((x) => x.playerId === loser)!.color).toBe('Cyan');
    expect(new Set(done.seats.map((x) => x.color)).size).toBe(3);
  });

  it('C-177: three sharing pick in draw order', () => {
    const { r, s } = started(3, [1, 2]);
    drawAll(r, s);
    const order = stored(r).fight!.result.fights[0]!.mustRepick;
    expect(order).toHaveLength(2);
    expect(fightView(r, s[0]!).picking).toBe(order[0]);
    const sock = (id: string) => s[ids(3).indexOf(id)]!;
    // The second can't jump the queue.
    r.say(sock(order[1]!), { t: 'fight.pick', color: 'Cyan' });
    expect(fightView(r, s[0]!).picking).toBe(order[0]);
    r.say(sock(order[0]!), { t: 'fight.pick', color: 'Cyan' });
    expect(fightView(r, s[0]!).picking).toBe(order[1]);
    // R-2.3: a taken colour can't be picked (the keeper's Red, the first picker's Cyan).
    r.say(sock(order[1]!), { t: 'fight.pick', color: 'Red' });
    r.say(sock(order[1]!), { t: 'fight.pick', color: 'Cyan' });
    expect(fightView(r, s[0]!).picking).toBe(order[1]);
    expect(fightView(r, s[0]!).taken).toEqual(['Red', 'Cyan']);
    r.say(sock(order[1]!), { t: 'fight.pick', color: 'Lime' });
    expect(r.last(s[0]!, 'lobby')!.lobby.seats.map((x) => x.color).sort()).toEqual(['Cyan', 'Lime', 'Red']);
  });

  it('C-177: losers pick in the order they tapped the deck, not in seat order (Blake, R1 2026-12-06)', () => {
    const { r, s } = started(3, [1, 2], seedWhere(false, 3, [1, 2]));
    // Seat 3 taps first, then seat 2, then the host: the reverse of seat order.
    for (const i of [2, 1, 0]) r.say(s[i]!, { t: 'fight.draw' });
    const losers = stored(r).fight!.result.fights[0]!.mustRepick;
    const tapOrder = ['#0003', '#0002', '#0001'];
    const expected = tapOrder.filter((id) => losers.includes(id));
    expect(expected).toHaveLength(2);
    expect(losers).not.toEqual(expected); // the old seat order would have been wrong
    expect(fightView(r, s[0]!).picking).toBe(expected[0]);
    const sock = (id: string) => s[ids(3).indexOf(id)]!;
    r.say(sock(expected[0]!), { t: 'fight.pick', color: 'Cyan' });
    expect(fightView(r, s[0]!).picking).toBe(expected[1]);
  });

  it('R-2.3: a tie draws again', () => {
    const seed = seedWhere(true);
    const { r, s } = started(3, [1], seed);
    for (const sock of s) r.say(sock, { t: 'fight.draw' });
    const v = fightView(r, s[0]!);
    expect(v.fights[0]!.shown).toHaveLength(2); // the tie round is open now
    const [first, second] = v.fights[0]!.shown;
    expect(new Set(first!.map((d) => d.rank)).size).toBe(1); // a tie
    expect(second!.every((d) => d.rank === null)).toBe(true);
    expect(v.fights[0]!.keeper).toBeNull();
    expect(v.picking).toBeNull();
    drawAll(r, s);
    expect(fightView(r, s[0]!).picking).not.toBeNull();
  });

  it('C-188: a player who hasn\'t drawn after 15 s draws automatically', () => {
    const { r, s } = started(3, [1], seedWhere(false));
    r.say(s[0]!, { t: 'fight.draw' }); // one of the two draws, the other waits
    expect(fightView(r, s[0]!).fights[0]!.shown[0]!.find((d) => d.playerId === '#0002')!.rank).toBeNull();
    r.advance(14_999);
    expect(fightView(r, s[0]!).fights[0]!.shown[0]!.find((d) => d.playerId === '#0002')!.rank).toBeNull();
    r.advance(1);
    const v = fightView(r, s[0]!);
    expect(v.fights[0]!.shown[0]!.every((d) => d.rank !== null)).toBe(true);
    expect(v.picking).not.toBeNull();
  });

  it('C-188: the 15 s restarts for a tie redraw', () => {
    const { r, s } = started(3, [1], seedWhere(true));
    const t0 = r.clock.now();
    expect(fightView(r, s[0]!).drawDeadline).toBe(t0 + 15_000);
    r.advance(15_000); // auto-draws round 1 of the fight, which ties
    const v = fightView(r, s[0]!);
    expect(v.fights[0]!.shown).toHaveLength(2);
    expect(v.drawDeadline).toBe(t0 + 30_000);
    r.advance(14_999);
    expect(fightView(r, s[0]!).fights[0]!.shown[1]!.every((d) => d.rank === null)).toBe(true);
    r.advance(1);
    expect(fightView(r, s[0]!).fights[0]!.shown[1]!.every((d) => d.rank !== null)).toBe(true);
  });

  it('C-189: a player who hasn\'t picked in 20 s gets the first unused colour in COLORS order and the next picker starts', () => {
    const { r, s } = started(3, [1, 2], seedWhere(false, 3, [1, 2]));
    drawAll(r, s);
    const t0 = r.clock.now();
    const order = stored(r).fight!.result.fights[0]!.mustRepick;
    expect(fightView(r, s[0]!).pickDeadline).toBe(t0 + 20_000);
    r.advance(19_999);
    expect(fightView(r, s[0]!).picking).toBe(order[0]);
    r.advance(1);
    // Red is held by the keeper, so the first unused colour is Orange.
    const v = fightView(r, s[0]!);
    expect(v.picking).toBe(order[1]);
    expect(v.taken).toEqual(['Red', 'Orange']);
    expect(v.pickDeadline).toBe(t0 + 40_000); // the next picker's own 20 s
    r.advance(20_000);
    const done = r.last(s[0]!, 'lobby')!.lobby;
    expect(done.phase).toBe('starting');
    expect(done.seats.map((x) => x.color).sort()).toEqual(['Lemon', 'Orange', 'Red']);
    expect(stored(r).jobs.filter((x) => x.job.kind !== 'sweep')).toEqual([]); // no timer left running (the Q9 heartbeat sweep aside)
  });

  it('R-2.3: the deck order and unrevealed ranks are in no message', () => {
    const { r, s } = started(3, [1, 2], seedWhere(true, 3, [1, 2]));
    // (The scan in the rig has already checked every send for deck/seed keys.) Nothing is shown before it is drawn.
    for (const m of r.sent.filter((x) => x.msg.t === 'fight')) {
      const f = (m.msg as { fight: FightView }).fight;
      const text = JSON.stringify(f);
      expect(text).not.toMatch(/"(rounds|result|cards|deck|mustRepick)"/);
      // Only rounds that have opened are listed: a tie that has not happened is not hinted at.
      expect(f.fights[0]!.shown).toHaveLength(1);
      expect(f.fights[0]!.shown[0]!.every((d) => d.rank === null)).toBe(true);
    }
    // One draw reveals only that player's card.
    r.say(s[0]!, { t: 'fight.draw' });
    const shown = fightView(r, s[1]!).fights[0]!.shown[0]!;
    expect(shown.filter((d) => d.rank !== null).map((d) => d.playerId)).toEqual(['#0001']);
  });

  it('R-2.3: a player rejoining mid-fight gets the fight', () => {
    const { r, s } = started(3, [1]);
    const back = r.join('#0003', 'P3');
    expect(r.last(back, 'lobby')!.lobby.phase).toBe('fight');
    expect(fightView(r, back).fights[0]!.color).toBe('Red');
    expect(s.length).toBe(3);
  });

  it('R-2.3: a player leaving mid-fight cancels it; the lobby returns with the mode cleared if the count no longer fits (R-3.1)', () => {
    const { r, s } = started(3, [1]);
    expect(stored(r).fight).not.toBeNull();
    r.say(s[2]!, { t: 'lobby.leave' }); // not even one of the two fighters
    const lobby = r.last(s[0]!, 'lobby')!.lobby;
    expect(lobby.phase).toBe('lobby');
    expect(lobby.seats.map((x) => x.playerId)).toEqual(['#0001', '#0002']);
    expect(lobby.mode).toBeNull(); // 2 players fit no mode
    expect(stored(r).fight ?? null).toBeNull();
    expect(stored(r).jobs.filter((x) => x.job.kind !== 'sweep')).toEqual([]);
    expect(r.store.alarm).toBe(stored(r).jobs.find((x) => x.job.kind === 'sweep')!.at); // only the Q9 heartbeat sweep is armed
    // Drawing is over: a stale draw does nothing, and the colours are still shared.
    const sentBefore = r.sent.length;
    r.say(s[0]!, { t: 'fight.draw' });
    expect(r.sent).toHaveLength(sentBefore);
    expect(lobby.seats.map((x) => x.color)).toEqual(['Red', 'Red']);
    // A leaving fighter does the same, and the mode survives when it still fits.
    const b = started(6, [1]);
    b.r.say(b.s[0]!, { t: 'lobby.leave' }); // a fighter and the host; 5 players still fit Free-for-All
    expect(stored(b.r).fight ?? null).toBeNull();
    const after = b.r.last(b.s[1]!, 'lobby')!.lobby;
    expect([after.phase, after.host, after.mode]).toEqual(['lobby', '#0002', 'FFA']);
  });
});
