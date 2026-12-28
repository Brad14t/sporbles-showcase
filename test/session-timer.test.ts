import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/engine/index';
import { due, rig, settingsOf, type Rig } from './helpers/sessionDriver';

const timeouts = (r: Rig, seat: number) => r.session.history(0).filter((e) => e.seat === seat && e.action.kind === 'timeout').length;

/** Lets the bots play until seat 0 must act. */
function untilHumanDue(r: Rig): void {
  for (let i = 0; i < 5_000 && !due(r.session, 0); i++) if (!r.clock.runNext()) throw new Error('stalled');
  expect(due(r.session, 0)).toBe(true);
}

describe('LocalSession turn timer (phase-3-ui §3.4)', () => {
  it('C-163: timer at 0 calls timeout once', () => {
    const r = rig(settingsOf(3, 'FFA', { turnTimerSeconds: 5 }), { seed: 12 });
    r.session.idle();
    untilHumanDue(r);
    const deadline = r.session.deadline(0)!;
    expect(deadline).toBe(r.clock.now() + 5_000); // the batch drained at once, so it started now
    r.clock.advance(deadline - r.clock.now() - 1);
    expect(timeouts(r, 0)).toBe(0);
    r.clock.advance(1);
    expect(timeouts(r, 0)).toBe(1);
    expect(r.session.history(0).at(-1)).toMatchObject({ seat: 0, action: { kind: 'timeout' } });
    // R-6.4.4 / C-163: the timeout burned a card, shown as a discard with timeout: true.
    expect(r.batches.at(-1)!.events.some((e) => e.type === 'discard' && e.seat === 0 && e.timeout)).toBe(true);
  });

  it('C-163: the countdown starts when the event queue goes idle (Blake, 2026-12-04)', () => {
    const r = rig(settingsOf(3, 'FFA', { turnTimerSeconds: 5 }), { seed: 12, autoIdle: false });
    r.session.idle();
    for (let i = 0; i < 5_000 && !due(r.session, 0); i++) {
      if (!r.clock.runNext()) r.session.idle(); // the queue drains
    }
    expect(due(r.session, 0)).toBe(true);
    expect(r.session.deadline(0)).toBeNull(); // the last move is still animating
    r.clock.advance(3_000);
    r.session.idle();
    expect(r.session.deadline(0)).toBe(r.clock.now() + 5_000);
    r.session.idle(); // a second idle doesn't restart it
    r.clock.advance(1_000);
    r.session.idle();
    expect(r.session.deadline(0)).toBe(r.clock.now() + 4_000);
  });

  it('C-163: a clock jump past the deadline calls timeout exactly once', () => {
    const r = rig(settingsOf(3, 'FFA', { turnTimerSeconds: 5 }), { seed: 12 });
    r.session.idle();
    untilHumanDue(r);
    const before = r.session.history(0).length;
    // iOS froze the app: no timer ran, then the app comes back a minute later.
    r.clock.jump(r.clock.now() + 60_000);
    r.session.resync(); // visibilitychange
    r.session.resync();
    r.clock.advance(0); // the frozen timer fires late
    expect(timeouts(r, 0)).toBe(1);
    expect(r.session.history(0).slice(before).filter((e) => e.action.kind === 'timeout')).toHaveLength(1);
  });

  it('C-174: pass-phase timer', () => {
    const r = rig(settingsOf(4, '2v2', { turnTimerSeconds: 5 }), { seed: 8 });
    r.session.idle();
    expect(r.session.deadline(0)).toBe(r.clock.now() + 5_000);
    r.clock.advance(4_999);
    expect(r.session.view(0).phase).toBe('pass'); // the bots picked; the human hasn't
    expect(timeouts(r, 0)).toBe(0);
    r.clock.advance(1);
    expect(timeouts(r, 0)).toBe(1);
    expect(r.session.view(0).phase).toBe('play');
    const sent = r.batches.flatMap((b) => b.events).filter((e): e is Extract<GameEvent, { type: 'passSent' }> => e.type === 'passSent');
    expect(sent).toEqual([expect.objectContaining({ seat: 0, timeout: true })]);
    // The bots never timed out (they act within timer / 4).
    for (const seat of [1, 2, 3]) expect(timeouts(r, seat)).toBe(0);
  });

  it('session timer (TURN_TIMER OFF): timer OFF never times out', () => {
    const r = rig(settingsOf(3, 'FFA'), { seed: 12 });
    r.session.idle();
    untilHumanDue(r);
    expect(r.session.deadline(0)).toBeNull();
    r.clock.advance(24 * 3_600_000);
    r.session.resync();
    expect(timeouts(r, 0)).toBe(0);
    expect(due(r.session, 0)).toBe(true);
  });
});

describe('game over (replaces the full-game session runs, CLAUDE.md Testing)', () => {
  it('C-163 / R-15.5: once a game is over nobody is due, so no bot acts and no turn timer runs', async () => {
    const engine = await import('../src/engine/index');
    const { dueSeats } = await import('../src/session/local/timer');
    const { nearEnd, run, NEAR_END_STEPS } = await import('./helpers/shortRuns');
    const settings = { playerCount: 4, mode: '2v2', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: 30 } as const;
    let last = nearEnd({ ...settings }, 3);
    const none = [false, false, false, false];
    expect(dueSeats(last, none, 0)).not.toEqual([]); // play: the seat to move is due
    for (const s of run(last, engine.createSeededRng(3), NEAR_END_STEPS)) last = s;
    expect(last.result).not.toBeNull();
    expect(last.phase).toBe('over');
    expect(dueSeats(last, none, 99)).toEqual([]);
  });
});
