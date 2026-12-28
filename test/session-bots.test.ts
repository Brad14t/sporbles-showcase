import { describe, expect, it, vi } from 'vitest';
import { KEYS } from '../src/app/storage';
import { botRng, easyDecide } from '../src/bots/easy';
import type { Card, GameEvent } from '../src/engine/index';
import { countsOnLeaderboard, resumeLocalSession } from '../src/session/local/session';
import type { SavedGame } from '../src/session/local/types';
import { fakeClock } from './helpers/fakeClock';
import { drive, due, humanAction, memoryStore, over, rig, seatsFor, settingsOf } from './helpers/sessionDriver';
import { savedGameSlot } from '../src/app/storage';

const savedOf = (store: Storage) => (JSON.parse(store.getItem(KEYS.savedGame)!) as { value: SavedGame }).value;

/** Driver steps for a few rounds: never a full game (CLAUDE.md Testing). */
const SHORT = 400;

// C-163 test only: the bot's choice is replaced by one the engine refuses.
const force = vi.hoisted(() => ({ bad: false }));
vi.mock('../src/bots/easy', async (orig) => {
  const real = await orig<typeof import('../src/bots/easy')>();
  return { ...real, easyDecide: (...a: Parameters<typeof real.easyDecide>) => (force.bad ? { kind: 'discard' as const, cardId: 'no-such-card' } : real.easyDecide(...a)) };
});

describe('LocalSession bots (bots-easy §6, phase-3-ui §3.3)', () => {
  it('C-163, R-6.4.1: a refused bot choice falls back like the server (first legal move), so the game never freezes (TURN_TIMER off)', () => {
    const s = settingsOf(5, 'FFA');
    const r = rig(s, { seats: seatsFor(s, 'bot'), autoIdle: false, dev: true });
    r.session.idle();
    force.bad = true;
    try {
      r.clock.advance(800);
    } finally {
      force.bad = false;
    }
    expect(r.session.history(0)).toHaveLength(1);
    expect(r.session.history(0)[0]!.action.kind).toBe('move');
  });

  it('R-15.5: bots act only after the queue-idle signal + delay', () => {
    const s = settingsOf(5, 'FFA');
    const r = rig(s, { seats: seatsFor(s, 'bot'), autoIdle: false, dev: true });
    r.clock.advance(60_000);
    expect(r.session.history(0)).toHaveLength(0); // no idle yet: nothing happens

    r.session.idle();
    r.clock.advance(799);
    expect(r.session.history(0)).toHaveLength(0);
    const v = r.session.view(r.session.view(0).turn.seat);
    const seat = v.turn.seat;
    const expected = easyDecide(v, seat, r.session.legalMoves(seat), botRng(3, seat, v.round.number, v.turn.number, 1));
    r.clock.advance(1);
    expect(r.session.history(0)).toHaveLength(1);
    expect(r.session.history(0)[0]).toMatchObject({ seat, action: expected });

    // The next bot waits for the queue to drain again.
    r.clock.advance(60_000);
    expect(r.session.history(0)).toHaveLength(1);
    r.session.idle();
    r.clock.advance(800);
    expect(r.session.history(0)).toHaveLength(2);
  });

  it('R-15.5: bot pass picks are staggered 800 + 250 × bot index after idle (bots-easy Q4)', () => {
    const s = settingsOf(4, '2v2');
    const r = rig(s, { autoIdle: false });
    r.session.idle();
    const passers = () => r.session.history(0).map((e) => e.seat);
    r.clock.advance(799);
    expect(passers()).toEqual([]);
    r.clock.advance(1);
    expect(passers()).toEqual([1]);
    r.clock.advance(249);
    expect(passers()).toEqual([1]);
    r.clock.advance(1);
    expect(passers()).toEqual([1, 2]);
    r.clock.advance(250);
    expect(passers()).toEqual([1, 2, 3]); // the human hasn't picked, so the phase waits on seat 0
    expect(r.session.view(0).phase).toBe('pass');
  });

  it('R-15.5: with TURN_TIMER ON the bot delay is min(800, timer / 4) (bots-easy Q5)', () => {
    const s = settingsOf(5, 'FFA', { turnTimerSeconds: 2 });
    const r = rig(s, { seats: seatsFor(s, 'bot'), autoIdle: false, dev: true });
    r.session.idle();
    r.clock.advance(499);
    expect(r.session.history(0)).toHaveLength(0);
    r.clock.advance(1);
    expect(r.session.history(0)).toHaveLength(1);
  });

  it('R-15.5: stop() cancels pending bot timers; the next idle() (the board back on screen) schedules them again', () => {
    const s = settingsOf(5, 'FFA');
    const r = rig(s, { seats: seatsFor(s, 'bot'), dev: true, autoIdle: false });
    r.session.idle();
    expect(r.clock.pending()).toBeGreaterThan(0);
    r.session.stop();
    expect(r.clock.pending()).toBe(0);
    r.clock.advance(60_000);
    expect(r.session.history(0)).toHaveLength(0);
    r.session.idle();
    r.clock.advance(800);
    expect(r.session.history(0)).toHaveLength(1);
  });

  // No full games (CLAUDE.md Testing, Blake 2026-12-05): these drive a few rounds, not to the end.
  it('C-184: a Play vs AI game saves with bot: true; dev games (open table, autoplay, #/new) are never recorded', () => {
    const s = settingsOf(4, '2v2');
    const ai = rig(s, { seed: 21 });
    ai.session.idle();
    drive(ai, [0], SHORT);
    expect(ai.session.history(0).length).toBeGreaterThan(20);
    const saved = savedOf(ai.store);
    expect(saved).toMatchObject({ bot: true, dev: false });
    expect(ai.session.meta()).toEqual({ bot: true, dev: false });
    expect(countsOnLeaderboard(ai.session.meta())).toBe(false);

    // Dev games: open table (every seat human), autoplay (every seat a bot), anything from #/new.
    const open = rig(s, { seed: 21, seats: seatsFor(s, 'all-human'), open: true, dev: true });
    expect(open.store.getItem(KEYS.savedGame)).toBeNull(); // nothing saved before the first action
    expect(open.session.meta()).toEqual({ bot: false, dev: true });
    expect(countsOnLeaderboard(open.session.meta())).toBe(false);
    const auto = rig(s, { seed: 21, seats: seatsFor(s, 'bot'), dev: true });
    auto.session.idle();
    drive(auto, [], SHORT);
    expect(savedOf(auto.store)).toMatchObject({ bot: true, dev: true });
    expect(countsOnLeaderboard(auto.session.meta())).toBe(false);
    // Only a game with no bot seats that isn't a dev game would count (Phase 4's online games).
    expect(countsOnLeaderboard({ bot: false, dev: false })).toBe(true);
   }, 60_000);

  it('R-5.4: every batch delivered to seat 0 over several rounds of a seeded 3v3 bot game has no other seat\'s private events and no other hand', () => {
    const s = settingsOf(6, '3v3');
    const r = rig(s, { seed: 5 });
    const leaks: string[] = [];
    let ownReceived = 0;
    r.session.subscribe((b) => {
      for (const e of b.events) {
        if ((e.type === 'passSent' || e.type === 'passReceived') && e.seat !== 0) leaks.push(JSON.stringify(e));
        if (e.type === 'passReceived' && e.seat === 0) ownReceived++;
      }
      const v = r.session.view(0);
      v.hands.forEach((h, i) => {
        if (i !== 0 && Array.isArray(h)) leaks.push(`hand ${i} at seq ${b.seq}`);
      });
    });
    r.session.idle();
    drive(r, [0], SHORT);
    expect(r.session.view(0).round.number).toBeGreaterThanOrEqual(3); // several pass phases and trades
    expect(leaks).toEqual([]);
    expect(ownReceived).toBeGreaterThan(0); // the filter keeps seat 0's own private events
   }, 60_000);

  it('R-5.4: the open table delivers each batch filtered for the acting seat', () => {
    const s = settingsOf(4, '2v2');
    const r = rig(s, { seats: seatsFor(s, 'all-human'), open: true, dev: true });
    const seen: { actor: number; events: GameEvent[] }[] = [];
    let actor = -1;
    r.session.subscribe((b) => seen.push({ actor, events: b.events }));
    for (const seat of [2, 1, 3, 0]) {
      actor = seat;
      const hand = r.session.view(seat).hands[seat] as Card[];
      expect(r.session.actNow(seat, { kind: 'pass', cardId: hand[0]!.id }).ok).toBe(true);
    }
    for (const { actor: a, events } of seen) {
      for (const e of events) if (e.type === 'passSent' || e.type === 'passReceived') expect(e.seat).toBe(a);
    }
    expect(seen.at(-1)!.events.some((e) => e.type === 'passReceived')).toBe(true); // seat 0 resolved the passes
  });

  it('session resume: resume with a bot action pending reschedules it and reaches the same state as an uninterrupted run', () => {
    const s = settingsOf(6, '2v2v2');
    const full = rig(s, { seed: 33 });
    full.session.idle();
    drive(full, [0], SHORT);
    const target = full.session.history(0).length;

    // Same game, "crashed" while a bot's delay was running.
    const part = rig(s, { seed: 33 });
    part.session.idle();
    drive(part, [0], 120);
    expect(part.clock.pending()).toBeGreaterThan(0); // a bot action is pending
    const store = memoryStore();
    store.setItem(KEYS.savedGame, part.store.getItem(KEYS.savedGame)!);
    const clock = fakeClock(5_000_000);
    const back = resumeLocalSession(savedOf(store), { clock, slot: savedGameSlot(store) });
    const r = { session: back, clock, store, batches: [] };
    back.subscribe(() => back.idle());
    expect(clock.pending()).toBe(0); // nothing runs until the board says it is idle
    back.idle();
    expect(clock.pending()).toBeGreaterThan(0); // the pending bot is rescheduled
    // Play the resumed game on to the same number of actions as the uninterrupted run, then compare.
    for (let i = 0; i < 20_000 && back.history(0).length < target; i++) drive(r, [0], 1);
    expect(back.history(0)).toEqual(full.session.history(0));
    expect(back.view(0)).toEqual(full.session.view(0));
   }, 60_000);

  it('C-187: chat never changes state or the action log', () => {
    const s = settingsOf(4, '2v2');
    const r = rig(s, { seed: 9 });
    r.session.idle();
    drive(r, [0], 30);
    const heard: { seat: number; text: string }[] = [];
    r.session.onChat((m) => heard.push({ seat: m.seat, text: m.text }));
    const before = { views: [0, 1, 2, 3].map((i) => r.session.view(i)), history: r.session.history(0), saved: r.store.getItem(KEYS.savedGame), pending: r.clock.pending() };
    r.session.chat(0, 'gg 🎉');
    expect(heard).toEqual([{ seat: 0, text: 'gg 🎉' }]);
    expect({ views: [0, 1, 2, 3].map((i) => r.session.view(i)), history: r.session.history(0), saved: r.store.getItem(KEYS.savedGame), pending: r.clock.pending() }).toEqual(before);
  });

  it('R-6.4.3 / R-6.4.1: preview and noMoveReason come from the engine for the seat\'s own view', () => {
    const s = settingsOf(3, 'FFA');
    const r = rig(s, { seed: 4 });
    r.session.idle();
    // Play until seat 0 holds a legal move, then preview it.
    for (let i = 0; i < 5_000 && r.session.legalMoves(0).length === 0; i++) {
      if (r.session.view(0).turn.seat === 0) {
        expect(r.session.noMoveReason(0)).toMatch(/blockaded|other/);
        const hand = r.session.view(0).hands[0] as Card[];
        r.session.actNow(0, { kind: 'discard', cardId: hand[0]!.id });
      } else r.clock.runNext();
    }
    const m = r.session.legalMoves(0)[0]!;
    const p = r.session.preview(0, m);
    expect(p).not.toBeNull();
    expect(p!.marbles.length).toBeGreaterThan(0);
    expect(r.session.noMoveReason(0)).toBeNull(); // it has a move
    expect(r.session.noMoveReason(1)).toBeNull(); // not its turn
  });

  it('R-6.4.3: preview can run on an earlier view, so the board can draw the last move\'s path after it was played', () => {
    const s = settingsOf(3, 'FFA');
    const r = rig(s, { seed: 4 });
    r.session.idle();
    let before = r.session.view(0);
    for (let i = 0; i < 200; i++) {
      before = r.session.view(0);
      r.clock.runNext();
      const after = r.session.view(0);
      const last = after.turn.last;
      const lastAction = r.session.history(0).at(-1)?.action;
      if (last && lastAction?.kind === 'move' && last.move.type === 'forward') {
        const p = r.session.preview(last.seat, last.move, before)!;
        expect(p.marbles[0]!.to).toEqual(after.marbles.find((m) => m.id === p.marbles[0]!.marbleId)!.loc);
        expect(r.session.preview(last.seat, last.move)).not.toEqual(p); // the current board gives another answer
        return;
      }
      if (due(r.session, 0)) r.session.actNow(0, humanAction(r.session, 0));
    }
    throw new Error('no forward move seen');
  });

  it("R-6.2.1 / R-5.4: a batch names its seat and action; another seat's pass card is hidden unless OPEN_HANDS", () => {
    for (const openHands of [false, true]) {
      const r = rig(settingsOf(4, '2v2', { openHands }), { seed: 6 });
      r.session.idle();
      r.clock.advance(2_000); // the three bots pass
      const passes = r.batches.filter((b) => b.action.kind === 'pass');
      expect(passes.map((b) => b.seat)).toEqual([1, 2, 3]);
      for (const b of passes) expect(b.action).toEqual({ kind: 'pass', cardId: openHands ? expect.any(String) : null });
      expect(r.batches.map((b) => b.action)).toEqual(r.session.history(0).map((e) => e.action));
    }
  });
});

describe('Moves log source (phase-3-ui §3.5, Task 6.2)', () => {
  it('R-5.4: history carries each action\'s events as the seat sees them, the same after a resume', () => {
    const s = settingsOf(4, '2v2');
    const r = rig(s, { seed: 12 });
    r.session.idle();
    drive(r, [0], SHORT);
    const h = r.session.history(0);
    expect(h.length).toBeGreaterThan(30);
    // Every entry has its events; another seat's pass pick never shows (R-5.4).
    for (const e of h) {
      expect(Array.isArray(e.events)).toBe(true);
      for (const ev of e.events) if (ev.type === 'passSent' || ev.type === 'passReceived') expect(ev.seat).toBe(0);
    }
    // The events match what the live batches delivered to seat 0.
    const live = new Map(r.batches.map((b) => [b.seq, b.events]));
    for (const e of h) if (live.has(e.seq)) expect(e.events).toEqual(live.get(e.seq));
    // A resume replays to the same history.
    const back = resumeLocalSession(savedOf(r.store), { clock: fakeClock(9_000_000), slot: savedGameSlot(memoryStore()) });
    expect(back.history(0)).toEqual(h);
  });

  it('R-6.4.1 / R-8.1: a burn in history keeps its no-move reason (blockaded or other); other actions have none', () => {
    const s = settingsOf(4, '2v2');
    // Seed 12 stopped burning within SHORT once C-105 (v1.8) took own-colour Jack switches away; 13 does.
    const r = rig(s, { seed: 13 });
    r.session.idle();
    drive(r, [0], SHORT);
    const h = r.session.history(0);
    for (const e of h) {
      if (e.action.kind === 'discard') expect(['blockaded', 'other']).toContain(e.noMove);
      else expect(e.noMove).toBeNull();
    }
    expect(h.some((e) => e.action.kind === 'discard')).toBe(true);
  });
});
