import { describe, expect, it } from 'vitest';
import { startRound } from '../src/engine/deck';
import { passTarget, resolvePasses, submitPass } from '../src/engine/pass';
import { createSeededRng } from '../src/engine/rng';
import { setupGame } from '../src/engine/setup';
import type { GameEvent, Mode, Settings, State } from '../src/engine/types';
import { eventsFor, pass, timeout } from '../src/engine/index';
import { scenario } from './helpers/scenario';

const ok = (r: ReturnType<typeof submitPass>): State => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const hands4 = { 0: ['A', '2'], 1: ['3', '5'], 2: ['6', '8'], 3: ['9', '10'] };

/** Every seat passes its first card. */
function passAll(s: State): State {
  let t = s;
  for (let seat = 0; seat < s.settings.playerCount; seat++) t = ok(submitPass(t, seat, t.hands[seat]![0]!.id));
  return t;
}

describe('pass phase (§6.2)', () => {
  it('R-6.2.2: 2v2 and 2v2v2 partners swap', () => {
    const two = scenario({ n: 4, phase: 'pass' });
    expect([0, 1, 2, 3].map((s) => passTarget(two, s))).toEqual([2, 3, 0, 1]);
    const three = scenario({ n: 6, mode: '2v2v2', phase: 'pass' });
    expect([0, 1, 2, 3, 4, 5].map((s) => passTarget(three, s))).toEqual([3, 4, 5, 0, 1, 2]);
  });

  it('R-6.2.2 / C-013: 3v3 direction follows the game round number, unaffected by reshuffles', () => {
    const settings: Settings = { playerCount: 6, mode: '3v3' as Mode, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };
    const rng = createSeededRng(3);
    let s = setupGame(settings, rng);
    const clockwise = [2, 3, 4, 5, 0, 1];
    const counter = [4, 5, 0, 1, 2, 3];
    for (let round = 1; round <= 5; round++) {
      expect(s.round.number).toBe(round);
      expect([0, 1, 2, 3, 4, 5].map((x) => passTarget(s, x)), `round ${round}`).toEqual(round % 2 === 1 ? clockwise : counter);
      // 6 players, 1 deck: 5-4 pattern, so round 3 and round 5 follow a reshuffle.
      if (round === 3 || round === 5) expect(s.round.handSize).toBe(5);
      const done = { ...s, played: [...s.played, ...s.hands.flat()], hands: s.hands.map(() => []) };
      const r = startRound(done, rng);
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
    }
  });

  it('R-6.2.1: no card moves until every seat has picked', () => {
    let s = scenario({ n: 4, phase: 'pass', hands: hands4 });
    for (const seat of [0, 1, 2]) s = ok(submitPass(s, seat, s.hands[seat]![0]!.id));
    expect(s.hands.map((h) => h.map((c) => c.rank))).toEqual([['A', '2'], ['3', '5'], ['6', '8'], ['9', '10']]);
    expect(resolvePasses(s).ok).toBe(false);
    s = ok(submitPass(s, 3, s.hands[3]![0]!.id));
    const r = resolvePasses(s);
    if (!r.ok) throw new Error(r.reason);
    // Seats swap with partners: 0↔2, 1↔3.
    expect(r.state.hands.map((h) => h.map((c) => c.rank).sort())).toEqual([['2', '6'], ['5', '9'], ['8', 'A'], ['10', '3']]);
    expect(r.state.phase).toBe('play');
    expect(r.state.round.passes).toEqual([null, null, null, null]);
  });

  it('R-6.2.1: a pick can be changed until the passes resolve', () => {
    let s = scenario({ n: 4, phase: 'pass', hands: hands4 });
    s = ok(submitPass(s, 0, s.hands[0]![0]!.id));
    s = ok(submitPass(s, 0, s.hands[0]![1]!.id));
    expect(s.round.passes[0]).toBe(s.hands[0]![1]!.id);
  });

  it('R-6.2.3: passing your only starter is allowed', () => {
    const s = scenario({ n: 4, phase: 'pass', hands: hands4 }); // seat 0's only starter is its Ace
    expect(submitPass(s, 0, s.hands[0]![0]!.id).ok).toBe(true);
  });

  it('R-6.2.4: a seat with all marbles home still passes and receives', () => {
    const s = scenario({ n: 4, phase: 'pass', marbles: { 0: ['H1', 'H2', 'H3', 'H4'] }, hands: hands4 });
    const r = resolvePasses(passAll(s));
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.hands[0]!.map((c) => c.rank).sort()).toEqual(['2', '6']);
  });

  it('R-6.2.5: there is a pass phase every round in team modes', () => {
    const settings: Settings = { playerCount: 4, mode: '2v2', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };
    const rng = createSeededRng(8);
    let s = setupGame(settings, rng);
    for (let i = 0; i < 4; i++) {
      expect(s.phase).toBe('pass');
      const r = startRound({ ...s, played: [...s.played, ...s.hands.flat()], hands: s.hands.map(() => []) }, rng);
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
    }
  });

  it('R-6.2.6: submitPass is rejected in FFA', () => {
    const s = scenario({ n: 3, phase: 'pass', hands: { 0: ['A'] } });
    expect(submitPass(s, 0, s.hands[0]![0]!.id).ok).toBe(false);
  });

  it('R-6.2.1: submitPass rejects a card not in hand or outside the pass phase', () => {
    const s = scenario({ n: 4, phase: 'pass', hands: hands4 });
    expect(submitPass(s, 0, s.hands[1]![0]!.id).ok).toBe(false);
    expect(submitPass(s, 0, 'no-such-card').ok).toBe(false);
    const play = scenario({ n: 4, phase: 'play', hands: hands4 });
    expect(submitPass(play, 0, play.hands[0]![0]!.id).ok).toBe(false);
  });

  describe('private pass events (addendum A3)', () => {
    const game = (n: number, mode: Mode, timer: number | null = null): State =>
      setupGame({ playerCount: n, mode, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: timer }, createSeededRng(11));
    /** Every seat passes its first card (or times out) through the public API; returns the last call's events. */
    const passEvery = (s: State, timedOut: number[] = []) => {
      const rng = createSeededRng(5);
      let events: GameEvent[] = [];
      let t = s;
      for (let seat = 0; seat < s.settings.playerCount; seat++) {
        const r = timedOut.includes(seat) ? timeout(t, seat, rng) : pass(t, seat, t.hands[seat]![0]!.id, rng);
        if (!r.ok) throw new Error(r.reason);
        events = r.events;
        t = r.state;
      }
      return { events };
    };
    const sent = (es: GameEvent[]) => es.filter((e): e is Extract<GameEvent, { type: 'passSent' }> => e.type === 'passSent');
    const received = (es: GameEvent[]) => es.filter((e): e is Extract<GameEvent, { type: 'passReceived' }> => e.type === 'passReceived');

    /** The table of a round: 2v2, 2v2v2, 3v3 round 1 (odd) and 3v3 round 2 (even, C-013). */
    const tables = (): { label: string; s: State }[] => {
      const r1 = game(6, '3v3');
      const r2 = startRound({ ...r1, played: [...r1.played, ...r1.hands.flat()], hands: r1.hands.map(() => []) }, createSeededRng(12));
      if (!r2.ok) throw new Error(r2.reason);
      return [
        { label: '2v2', s: game(4, '2v2') },
        { label: '2v2v2', s: game(6, '2v2v2') },
        { label: '3v3 round 1', s: r1 },
        { label: '3v3 round 2', s: r2.state },
      ];
    };

    it('R-6.2.1 / R-6.2.2: after the last pick, one passReceived per seat with the right from and cardId (2v2, 2v2v2, 3v3 odd and even rounds, C-013)', () => {
      for (const { label, s } of tables()) {
        const n = s.settings.playerCount;
        const { events } = passEvery(s);
        const want = Array.from({ length: n }, (_, to) => {
          const from = Array.from({ length: n }, (_, k) => k).find((k) => passTarget(s, k) === to)!;
          return { type: 'passReceived', seat: to, from, cardId: s.hands[from]![0]!.id };
        });
        expect(received(events), label).toEqual(want);
      }
    });

    it('R-6.2.1: one passSent per seat with the right to and cardId, before the passReceived events', () => {
      for (const { label, s } of tables()) {
        const { events } = passEvery(s);
        expect(sent(events), label).toEqual(
          s.hands.map((h, seat) => ({ type: 'passSent', seat, to: passTarget(s, seat), cardId: h[0]!.id, timeout: false })),
        );
        const types = events.map((e) => e.type);
        const firstReceived = types.indexOf('passReceived');
        expect(types.indexOf('passesResolved'), label).toBeLessThan(types.indexOf('passSent'));
        expect(types.lastIndexOf('passSent'), label).toBeLessThan(firstReceived);
      }
    });

    it('C-174: passSent.timeout is true only for timed-out picks, including one that is not the last; a timeout pick still delivers', () => {
      const s = game(4, '2v2', 30);
      const { events } = passEvery(s, [1, 3]); // seat 1 times out early, seat 3 times out last
      expect(sent(events).map((e) => e.timeout)).toEqual([false, true, false, true]);
      const given = (seat: number) => sent(events)[seat]!.cardId;
      expect(s.hands[1]!.some((c) => c.id === given(1))).toBe(true);
      expect(received(events).find((e) => e.seat === 3)).toEqual({ type: 'passReceived', seat: 3, from: 1, cardId: given(1) });
      expect(received(events).find((e) => e.seat === 1)).toEqual({ type: 'passReceived', seat: 1, from: 3, cardId: given(3) });
    });

    it('C-174: changing a timed-out pick by hand before the passes resolve clears its timeout flag', () => {
      const rng = createSeededRng(5);
      let s = game(4, '2v2', 30);
      const t = timeout(s, 0, rng);
      if (!t.ok) throw new Error(t.reason);
      expect(t.state.round.passTimedOut).toEqual([true, false, false, false]);
      const changed = pass(t.state, 0, t.state.hands[0]!.find((c) => c.id !== t.state.round.passes[0])!.id, rng);
      if (!changed.ok) throw new Error(changed.reason);
      expect(changed.state.round.passTimedOut).toEqual([false, false, false, false]);
      s = changed.state;
      for (const seat of [1, 2, 3]) {
        const r = pass(s, seat, s.hands[seat]![0]!.id, rng);
        if (!r.ok) throw new Error(r.reason);
        if (seat === 3) {
          expect(sent(r.events).map((e) => e.timeout)).toEqual([false, false, false, false]);
          expect(r.state.round.passTimedOut).toEqual([false, false, false, false]);
        }
        s = r.state;
      }
    });

    it('R-5.4: eventsFor keeps only seat k\'s passSent and passReceived; a spectator gets none; every other event is untouched and in order', () => {
      const { events } = passEvery(game(4, '2v2'));
      const isPrivate = (e: GameEvent) => e.type === 'passSent' || e.type === 'passReceived';
      for (const k of [0, 1, 2, 3]) {
        const mine = eventsFor(events, k);
        expect(mine).toEqual(events.filter((e) => !isPrivate(e) || e.seat === k));
        expect(mine.filter(isPrivate).map((e) => e.type)).toEqual(['passSent', 'passReceived']);
      }
      expect(eventsFor(events, null)).toEqual(events.filter((e) => !isPrivate(e)));
      expect(eventsFor(events, 0)).not.toBe(events);
    });
  });
});
