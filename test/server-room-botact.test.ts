// online-bots Task 1.5: the Room plays bot turns through the alarm (R-15.5, C-163, C-164, C-190; spec §4.1, §4.2, §4.5).
// 2 people + bots, a seeded scenario position, a fake clock, at most 3 bot actions per test. No game is played.
import { describe, expect, it, vi } from 'vitest';
import type { State } from '../src/engine/index';
import { scenario } from '../src/server/room/devScenario';
import { DEFAULT_RULES } from '../src/server/room/lobby';
import type { Scheduled } from '../src/server/room/jobs';
import { ABANDON_MS } from '../src/server/room/room';
import { stored, tamper } from './helpers/startedRoom';
import { roomRig, type RoomRig } from './helpers/roomRig';

// C-163 test only: the bot's decision is replaced by one the engine refuses.
const force = vi.hoisted(() => ({ bad: false }));
vi.mock('../src/server/room/bots', async (orig) => {
  const real = await orig<typeof import('../src/server/room/bots')>();
  return { ...real, botDecision: (...a: Parameters<typeof real.botDecision>) => (force.bad ? { kind: 'discard' as const, cardId: 'no-such-card' } : real.botDecision(...a)) };
});

const P = ['#0001', '#0002'];
const LONG = 60_000; // well past dueAt + cap + 1,200

/** 2 people + `bots` bots (FFA at 3 seats, 2v2 at 4), started, then set to `state`. */
function room(bots: 1 | 2, state: State, timer: number | null = null) {
  const r = roomRig();
  const socks = P.map((id) => r.join(id));
  for (let i = 0; i < bots; i++) r.say(socks[0]!, { t: 'lobby.addBot' });
  r.say(socks[0]!, { t: 'lobby.mode', mode: bots === 2 ? '2v2' : 'FFA' });
  if (timer !== null) r.say(socks[0]!, { t: 'lobby.rules', rules: { ...DEFAULT_RULES, turnTimerSeconds: timer } });
  r.say(socks[0]!, { t: 'lobby.start' });
  tamper(r, (g) => {
    g.state = { ...state, settings: { ...state.settings, turnTimerSeconds: timer } }; // the engine reads the timer from the state
  });
  return { r, socks };
}
const jobs = (r: RoomRig): Scheduled[] => r.store.get<{ jobs: Scheduled[] }>('room')!.jobs;
const botJobsOf = (r: RoomRig) => jobs(r).filter((j) => j.job.kind === 'botAct');
const log = (r: RoomRig) => stored(r).log;
const batches = (r: RoomRig, s: string) => r.to(s).filter((m) => m.t === 'batch').length;

/** 3 seats, the bot (seat 2) to act; seat 0 is next. Everyone has a marble out and cards, so nobody folds (R-6.3.7). */
const botTurn3 = () => scenario({ n: 3, marbles: { 0: [5], 1: [36], 2: [20] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['8', '9'] }, turn: 2 });
/** 2v2: the bots (seats 2, 3) act in turn, then seat 0. */
const botTurn4 = () => scenario({ n: 4, mode: '2v2', marbles: { 0: [5], 1: [60], 2: [20], 3: [40] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['8', '9'], 3: ['10', 'Q'] }, turn: 2 });

describe('bots: the Room runs botAct', () => {
  it('bots §4.1: the alarm applies the bot\'s move and every person gets their batch', () => {
    const { r, socks } = room(1, botTurn3());
    expect(botJobsOf(r)).toHaveLength(1);
    const n = log(r).length;
    const before = socks.map((s) => batches(r, s));
    r.advance(LONG);
    expect(log(r)).toHaveLength(n + 1);
    expect(log(r)[n]!.seat).toBe(2);
    expect(log(r)[n]!.action.kind).not.toBe('timeout');
    expect(socks.map((s) => batches(r, s))).toEqual(before.map((b) => b + 1));
    expect(botJobsOf(r)).toEqual([]); // seat 0 (a person) is next
  });

  it('bots §4.1: a repeated or late botAct does nothing', () => {
    const { r } = room(1, botTurn3());
    const job = botJobsOf(r)[0]!;
    r.advance(LONG);
    const n = log(r).length;
    r.room.schedule({ at: r.clock.now(), job: job.job });
    r.advance(0);
    expect(log(r)).toHaveLength(n);
    expect(botJobsOf(r)).toEqual([]);
  });

  it('bots §4.1: drop the job, reload the room → the job comes back', () => {
    const { r } = room(1, botTurn3());
    const want = botJobsOf(r)[0]!.job;
    const meta = r.store.get<{ jobs: Scheduled[] }>('room')!;
    r.store.put('room', { ...meta, jobs: meta.jobs.filter((j) => j.job.kind !== 'botAct') });
    r.restart();
    expect(botJobsOf(r).map((j) => j.job)).toEqual([want]);
    const n = log(r).length;
    r.advance(LONG);
    expect(log(r)).toHaveLength(n + 1);
  });

  /** Runs one bot decision the engine refuses; returns the log entry that followed and the error log text. */
  function refused(timer: number | null) {
    const { r } = room(1, botTurn3(), timer);
    const n = log(r).length;
    const hand = stored(r).state.hands[2]!.map((c) => c.id);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    force.bad = true;
    try {
      r.advance(LONG);
    } finally {
      force.bad = false;
    }
    const line = error.mock.calls.map((c) => c.join(' ')).join('\n');
    error.mockRestore();
    expect(log(r)).toHaveLength(n + 1);
    expect(log(r)[n]!.seat).toBe(2);
    expect(stored(r).state.hands[2]).toHaveLength(1);
    // The log line names the decision, never a card.
    expect(line).toContain('bot');
    for (const id of hand) expect(line).not.toContain(id);
    return log(r)[n]!;
  }

  it('bots C-163: an engine refusal discards a random card and the game moves on', () => {
    expect(refused(10).action.kind).toBe('timeout');
  });

  it('bots C-163: with TURN_TIMER off (no timeout in the engine) a refusal still moves the game on with a legal move', () => {
    expect(refused(null).action.kind).toBe('move');
  });

  it('bots C-164: a disconnected person\'s turn waits; the bot before it still plays', () => {
    const { r, socks } = room(1, botTurn3());
    r.drop(socks[0]!);
    const n = log(r).length;
    r.advance(LONG);
    expect(log(r)).toHaveLength(n + 1); // the bot played
    expect(stored(r).state.turn.seat).toBe(0);
    r.advance(10 * LONG);
    expect(log(r)).toHaveLength(n + 1); // nobody plays for the person
  });

  it('bots Review 3: with every person offline the bots play their due turns and nothing is queued while nothing is due', () => {
    const { r, socks } = room(2, botTurn4());
    for (const s of socks) r.drop(s);
    const n = log(r).length;
    r.advance(LONG);
    r.advance(LONG);
    expect(log(r).slice(n).map((e) => e.seat)).toEqual([2, 3]);
    expect(stored(r).state.turn.seat).toBe(0);
    expect(botJobsOf(r)).toEqual([]);
    r.advance(LONG);
    expect(log(r)).toHaveLength(n + 2);
  });

  it('bots C-190: no person online for 30 min → abandoned, even with bots', () => {
    const { r, socks } = room(1, botTurn3());
    for (const s of socks) r.drop(s);
    r.advance(LONG);
    r.advance(ABANDON_MS);
    expect(r.store.get<{ phase: string }>('room')!.phase).toBe('abandoned');
    expect(r.directoryCalls.some((c) => c.args.some((x) => typeof x === 'string' && x.startsWith('bot:')))).toBe(false); // §3.2
  });

  it('bots TURN_TIMER: a bot never times out', () => {
    const { r } = room(1, botTurn3(), 10);
    const bot = botJobsOf(r)[0]!;
    const key = (bot.job as { key: string }).key;
    // The countdown has begun (turnStart ran) and its end comes early (a late or stray alarm): the bot still plays itself.
    r.advance(bot.at - r.clock.now() - 1);
    expect(r.store.get<{ timer: { pending: Record<string, { startedAt: number | null }> } }>('room')!.timer.pending[key]!.startedAt).not.toBeNull();
    const n = log(r).length;
    r.room.schedule({ at: r.clock.now(), job: { kind: 'turnEnd', key, seat: 2 } });
    r.advance(0);
    expect(log(r)).toHaveLength(n);
    r.advance(LONG);
    expect(log(r)).toHaveLength(n + 1);
    expect(log(r)[n]!.action.kind).not.toBe('timeout');
  });
});

describe('bots: one heavy bot decision per alarm (F2, bot-levels Task 5.3)', () => {
  /** 2v2 round-1 pass: both bots (seats 2, 3) still to pick, the people too, so the pass phase stays open. */
  const pass4 = () =>
    scenario({ n: 4, mode: '2v2', phase: 'pass', marbles: { 0: [5], 1: [60], 2: [20], 3: [40] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['8', '9'], 3: ['10', 'Q'] } });

  it('F2 / bot-levels §4: an alarm with two botAct jobs due runs one, and re-arms at once for the other', () => {
    const { r } = room(2, pass4());
    expect(botJobsOf(r)).toHaveLength(2);
    const n = log(r).length;
    r.clock.jump(r.clock.now() + LONG); // a late alarm: both picks (250 ms apart) are due together
    r.room.alarm();
    expect(log(r)).toHaveLength(n + 1);
    expect(botJobsOf(r)).toHaveLength(1);
    expect(r.store.alarm).not.toBeNull();
    expect(r.store.alarm!).toBeLessThanOrEqual(r.clock.now()); // the DO fires again straight away
    r.room.alarm();
    expect(log(r)).toHaveLength(n + 2);
    expect(log(r).slice(n).map((e) => e.seat)).toEqual([2, 3]);
    expect(botJobsOf(r)).toEqual([]);
  });
});
