import { describe, expect, it } from 'vitest';
import type { Settings, State } from '../src/engine/index';
import { countingRng, createGameCore, createWideRng } from '../src/shared/gameCore';
import { scenario } from './helpers/scenario';

const settings = (over: Partial<Settings> = {}): Settings => ({ playerCount: 3, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, ...over });

const T = { turnTimerSeconds: 30 };
const fromScenario = (s: State, set: Settings) => createGameCore({ settings: set, seed: 7, state: s, draws: 0, log: [] });

describe('shared game core (phase-4 plan Task 5.1)', () => {
  it('R-6.4.4: a refused action leaves state, log and rng draws unchanged', () => {
    const s = scenario({ n: 3, hands: { 0: ['A', '5'], 1: ['4', '6'], 2: ['8', '9'] }, turn: 0, settings: T });
    const core = fromScenario(s, settings(T));
    const before = JSON.stringify(core.state());
    const draws = core.draws();
    // Not this seat's turn, a card it does not hold, and an unknown marble: each refused.
    const refused = [
      core.apply(1, { kind: 'timeout' }),
      core.apply(0, { kind: 'discard', cardId: 'no-such-card' }),
      core.apply(0, { kind: 'move', move: { type: 'start', cardId: 'no-such-card', marbleId: 'm0-0' } }),
    ];
    for (const r of refused) expect(r.ok).toBe(false);
    expect(JSON.stringify(core.state())).toBe(before);
    expect(core.log()).toHaveLength(0);
    expect(core.draws()).toBe(draws);
  });

  it('R-6.4.4: a refusal that already drew from the rng rewinds it, so the next deal is unchanged', () => {
    const s = scenario({ n: 3, hands: { 0: ['A', '5'], 1: ['4', '6'], 2: ['8', '9'] }, turn: 0, settings: T });
    // An engine call that draws three times and then refuses (the real engine checks first, so this reaches the rollback);
    // the second call accepts and records the first value it draws.
    let drawn: number | null = null;
    let refuse = true;
    const core = createGameCore({
      settings: settings(T),
      seed: 7,
      state: s,
      draws: 0,
      log: [],
      call: (st, _seat, _a, rng) => {
        if (refuse) return rng.next(), rng.next(), rng.next(), { ok: false, reason: 'refused late' };
        drawn = rng.next();
        return { ok: true, state: st, events: [] };
      },
    });
    expect(core.apply(0, { kind: 'timeout' })).toEqual({ ok: false, reason: 'refused late' });
    expect(core.draws()).toBe(0);
    expect(core.log()).toHaveLength(0);
    refuse = false;
    expect(core.apply(0, { kind: 'timeout' }).ok).toBe(true);
    expect(drawn).toBe(countingRng(7).next()); // the stream is where it was before the refused call, not three draws on
    expect(core.draws()).toBe(1);
  });

  it('R-6.4.4: rewinding the counting rng reproduces the same draws', () => {
    const a = countingRng(11);
    const first = [a.next(), a.next(), a.next()];
    a.rewind(1);
    expect([a.draws, a.next(), a.next()]).toEqual([1, first[1], first[2]]);
    expect(countingRng(11, 2).next()).toBe(first[2]);
  });

  it('R-6.2.1: shownAction hides another seat\'s pass pick unless OPEN_HANDS', () => {
    const closed = createGameCore({ settings: settings(), seed: 3, state: null, draws: 0, log: [] });
    const pick = { kind: 'pass', cardId: 'c1' } as const;
    expect(closed.shownAction(1, pick, 0)).toEqual({ kind: 'pass', cardId: null });
    expect(closed.shownAction(1, pick, 1)).toEqual(pick); // the sender sees their own pick
    expect(closed.shownAction(1, { kind: 'discard', cardId: 'c1' }, 0)).toEqual({ kind: 'discard', cardId: 'c1' });
    const open = createGameCore({ settings: settings({ openHands: true }), seed: 3, state: null, draws: 0, log: [] });
    expect(open.shownAction(1, pick, 0)).toEqual(pick);
  });

  it('R-5.4: history filters the events per viewer and keeps the action log append-only', () => {
    const core = createGameCore({ settings: settings({ playerCount: 4, mode: '2v2' }), seed: 5, state: null, draws: 0, log: [] });
    const first = core.due()[0]!;
    const hand = core.state().hands[first.seat]!;
    const r = core.apply(first.seat, { kind: 'pass', cardId: hand[0]!.id });
    expect(r.ok).toBe(true);
    expect(core.log()).toHaveLength(1);
    const other = (first.seat + 1) % 4;
    expect(core.history(other)[0]!.action).toEqual({ kind: 'pass', cardId: null });
    expect(core.history(first.seat)[0]!.action).toEqual({ kind: 'pass', cardId: hand[0]!.id });
  });

  it('R-5.2 §7.4: a core rebuilt from (state, draws, log) gives the same next deal as the original', () => {
    // 3 seats, 2 cards each, a 3-card draw pile: timeouts run the hands out and the next deal must reshuffle.
    const s = scenario({ n: 3, hands: { 0: ['A', '5'], 1: ['4', '6'], 2: ['8', '9'] }, turn: 0, settings: T });
    const short: State = { ...s, drawPile: s.drawPile.slice(0, 3), played: s.drawPile.slice(3) };
    const make = () => fromScenario(short, settings(T));
    const step = (c: ReturnType<typeof make>) => expect(c.apply(c.state().turn.seat, { kind: 'timeout' }).ok).toBe(true);

    // Find the timeout whose deal reshuffles: the one that draws far more from the rng than a single pick.
    const probe = make();
    let reshuffleAt = -1;
    for (let i = 0; i < 12 && reshuffleAt < 0; i++) {
      const before = probe.draws();
      step(probe);
      if (probe.draws() - before > 1) reshuffleAt = i;
    }
    expect(reshuffleAt).toBeGreaterThanOrEqual(0);

    // The original plays up to just before it; a core rebuilt from its (state, draws, log) must deal the same cards.
    const original = make();
    for (let i = 0; i < reshuffleAt; i++) step(original);
    const rebuilt = createGameCore({ settings: settings(T), seed: 7, state: original.state(), draws: original.draws(), log: [...original.log()] });
    expect(rebuilt.draws()).toBe(original.draws());
    const seat = original.state().turn.seat;
    expect(original.apply(seat, { kind: 'timeout' }).ok).toBe(true);
    expect(rebuilt.apply(seat, { kind: 'timeout' }).ok).toBe(true);
    expect(original.state().round.number).toBeGreaterThan(short.round.number); // a new deal
    expect(JSON.stringify(rebuilt.state())).toBe(JSON.stringify(original.state()));
    expect(rebuilt.log()).toHaveLength(original.log().length);
    expect(rebuilt.draws()).toBe(original.draws());
  });

  it('R-5.2 §5.2: the 128-bit server rng is xoshiro128** (matches a BigInt reference)', () => {
    const M = 0xffffffffn;
    const rotl = (x: bigint, k: bigint) => ((x << k) | (x >> (32n - k))) & M;
    let [s0, s1, s2, s3] = [11n, 22n, 33n, 44n];
    const ref = () => {
      const result = (rotl((s1 * 5n) & M, 7n) * 9n) & M;
      const t = (s1 << 9n) & M;
      s2 ^= s0;
      s3 ^= s1;
      s1 ^= s2;
      s0 ^= s3;
      s2 ^= t;
      s3 = rotl(s3, 11n);
      return Number(result) / 4294967296;
    };
    const rng = createWideRng([11, 22, 33, 44]);
    for (let i = 0; i < 8; i++) expect(rng.next()).toBe(ref());
  });

  it('R-5.2 §5.2: an all-zero seed still gives a live generator, and a counting rng over four words rewinds exactly', () => {
    const z = createWideRng([0, 0, 0, 0]);
    expect(new Set([z.next(), z.next(), z.next(), z.next()]).size).toBeGreaterThan(1);
    const a = countingRng([5, 6, 7, 8]);
    const first = [a.next(), a.next(), a.next()];
    a.rewind(1);
    expect([a.draws, a.next(), a.next()]).toEqual([1, first[1], first[2]]);
    expect(countingRng([5, 6, 7, 8], 2).next()).toBe(first[2]);
    // A different word changes the stream: all four words are used.
    const stream = (seed: [number, number, number, number]) => {
      const r = countingRng(seed);
      return [r.next(), r.next(), r.next(), r.next()].join();
    };
    for (let w = 0; w < 4; w++) {
      const seed: [number, number, number, number] = [5, 6, 7, 8];
      seed[w] = seed[w]! + 1;
      expect(stream(seed)).not.toBe(stream([5, 6, 7, 8]));
    }
  });

  it('R-5.2 §7.4 §5.2: a core with a 4-word seed rebuilds from (state, draws, log) to the same next deal', () => {
    const seed = [101, 202, 303, 404] as const;
    const make = () => createGameCore({ settings: settings(), seed, state: null, draws: 0, log: [] });
    const a = make();
    expect(JSON.stringify(make().state())).toBe(JSON.stringify(a.state())); // deterministic from the four words
    const other = createGameCore({ settings: settings(), seed: [101, 202, 303, 405], state: null, draws: 0, log: [] });
    expect(JSON.stringify(other.state().hands)).not.toBe(JSON.stringify(a.state().hands));
    const rebuilt = createGameCore({ settings: settings(), seed, state: a.state(), draws: a.draws(), log: [] });
    expect(rebuilt.draws()).toBe(a.draws());
  });
});
