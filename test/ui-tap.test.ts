// Task 5.1: move index and tap state machine (R-6.4.3, R-6.4.4, C-160, C-162, C-180, C-181, C-044).
import { describe, expect, it } from 'vitest';
import { listLegalMoves, previewMove, type Move, type State } from '../src/engine/index';
import { buildMoveIndex, type MoveIndex } from '../src/ui/logic/moveIndex';
import { initialTap, litMarbles, litTargets, tap, type TapState } from '../src/ui/logic/tapMachine';
import { scenario } from './helpers/scenario';
import { shortRuns } from './helpers/shortRuns';

const indexOf = (s: State, seat = 0): MoveIndex => buildMoveIndex(listLegalMoves(s, seat), (m) => previewMove(s, seat, m));
const cardOf = (s: State, rank: string, seat = 0) => s.hands[seat]!.find((c) => c.rank === rank)!.id;

/** Runs a sequence of taps; returns the last state and any move played. */
function run(ix: MoveIndex, evs: Parameters<typeof tap>[1][]): { state: TapState; play: Move | null } {
  let state = initialTap();
  let play: Move | null = null;
  for (const ev of evs) {
    const r = tap(state, ev, ix);
    state = r.state;
    if (r.play) play = r.play;
  }
  return { state, play };
}

describe('5.1 move index and tap machine', () => {
  it('R-6.4.4: only cards in legalMoves are tappable', () => {
    // Every marble in base, no starter but the A: only the A can be played.
    const s = scenario({ n: 4, hands: { 0: ['A', '5', '9'] } });
    const ix = indexOf(s);
    expect(ix.playable(cardOf(s, 'A'))).toBe(true);
    expect(ix.playable(cardOf(s, '5'))).toBe(false);
    const r = tap(initialTap(), { kind: 'card', id: cardOf(s, '5') }, ix);
    expect(r.state).toEqual({ kind: 'idle' });
    expect(r.play).toBeNull();
  });

  it('R-6.4.3: card → marble → targets from previewMove.to', () => {
    // Two track marbles and a 5: no marble is picked for the player, so targets wait for the marble tap.
    const s = scenario({ n: 4, marbles: { 0: [3, 20] }, hands: { 0: ['5'] } });
    const ix = indexOf(s);
    const card = cardOf(s, '5');
    const afterCard = run(ix, [{ kind: 'card', id: card }]).state;
    expect(afterCard).toMatchObject({ kind: 'card', cardId: card });
    expect(litMarbles(afterCard, ix).sort()).toEqual(['m0-0', 'm0-1']);
    expect(litTargets(afterCard, ix)).toEqual([]);
    const afterMarble = run(ix, [{ kind: 'card', id: card }, { kind: 'marble', id: 'm0-1' }]).state;
    expect(afterMarble).toMatchObject({ kind: 'marble', cardId: card, marbleId: 'm0-1' });
    const targets = litTargets(afterMarble, ix);
    expect(targets.map((t) => t.loc)).toEqual([previewMove(s, 0, { type: 'forward', cardId: card, marbleId: 'm0-1', steps: 5 })!.marbles[0]!.to]);
    expect(targets[0]!.loc).toEqual({ kind: 'track', index: 25 });
  });

  it('R-6.4.3: a lone movable marble is picked for the player (Blake, 2026-12-04)', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['5'] } });
    const ix = indexOf(s);
    const st = run(ix, [{ kind: 'card', id: cardOf(s, '5') }]).state;
    expect(st).toMatchObject({ kind: 'marble', marbleId: 'm0-0' });
    expect(litTargets(st, ix).map((t) => t.loc)).toEqual([{ kind: 'track', index: 8 }]);
  });

  it('C-180: a non-kill target plays at once', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['5'] } });
    const ix = indexOf(s);
    const card = cardOf(s, '5');
    const st = run(ix, [{ kind: 'card', id: card }]).state;
    const t = litTargets(st, ix)[0]!;
    const r = tap(st, { kind: 'target', id: t.key }, ix);
    expect(r.play).toEqual({ type: 'forward', cardId: card, marbleId: 'm0-0', steps: 5 });
    expect(r.state).toEqual({ kind: 'idle' });
  });

  it('C-181: the first tap on a kill target marks it, the second plays it, elsewhere or ⓧ unmarks', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [8] }, hands: { 0: ['5'] } });
    const ix = indexOf(s);
    const st = run(ix, [{ kind: 'card', id: cardOf(s, '5') }]).state;
    const t = litTargets(st, ix)[0]!;
    expect(t.kill).toBe(true);
    const first = tap(st, { kind: 'target', id: t.key }, ix);
    expect(first.play).toBeNull();
    expect(first.state).toMatchObject({ kind: 'confirmKill', target: t.key });
    // Second tap on the same space plays it.
    expect(tap(first.state, { kind: 'target', id: t.key }, ix).play).toEqual(t.move);
    // Tapping elsewhere (the empty board) unmarks; ⓧ cancels everything.
    const away = tap(first.state, { kind: 'elsewhere' }, ix);
    expect(away.play).toBeNull();
    expect(away.state).toMatchObject({ kind: 'marble', marbleId: 'm0-0' });
    expect(tap(first.state, { kind: 'cancel' }, ix).state).toEqual({ kind: 'idle' });
  });

  it('C-160: change card or marble, or cancel, before a space is tapped', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 20] }, hands: { 0: ['5', '8'] } });
    const ix = indexOf(s);
    const five = cardOf(s, '5');
    const eight = cardOf(s, '8');
    let st = run(ix, [{ kind: 'card', id: five }, { kind: 'marble', id: 'm0-0' }]).state;
    // Change marble.
    st = tap(st, { kind: 'marble', id: 'm0-1' }, ix).state;
    expect(st).toMatchObject({ kind: 'marble', cardId: five, marbleId: 'm0-1' });
    // Change card: the marble choice starts over.
    st = tap(st, { kind: 'card', id: eight }, ix).state;
    expect(st).toMatchObject({ kind: 'card', cardId: eight });
    expect(litTargets(st, ix)).toEqual([]);
    // Cancel with ⓧ.
    expect(tap(st, { kind: 'cancel' }, ix)).toEqual({ state: { kind: 'idle' }, play: null });
    // A marble the card can't move does nothing.
    const st2 = run(ix, [{ kind: 'card', id: five }, { kind: 'marble', id: 'm1-0' }]).state;
    expect(st2).toMatchObject({ kind: 'card', cardId: five });
  });

  it('C-162: A/K show Start + +1/+13; J +11 + switch rings; Joker Start spots + Do nothing pill; labels never name players', () => {
    // A with one track marble and three in base: Start lights at once, the lone track marble is picked (+1).
    const a = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['A', 'K'] } });
    const ixA = indexOf(a);
    const stA = run(ixA, [{ kind: 'card', id: cardOf(a, 'A') }]).state;
    expect(litTargets(stA, ixA).map((t) => [t.label, t.loc])).toEqual([
      ['Start', { kind: 'track', index: 0 }],
      ['+1', { kind: 'track', index: 4 }],
    ]);
    const stK = run(ixA, [{ kind: 'card', id: cardOf(a, 'K') }]).state;
    expect(litTargets(stK, ixA).map((t) => t.label)).toEqual(['Start', '+13']);

    // J: +11 and a "switch" target on every other track marble it may swap with.
    const j = scenario({ n: 4, marbles: { 0: [3], 1: [30], 2: [50] }, hands: { 0: ['J'] } });
    const ixJ = indexOf(j);
    const stJ = run(ixJ, [{ kind: 'card', id: cardOf(j, 'J') }]).state;
    const tj = litTargets(stJ, ixJ);
    expect(tj.map((t) => t.label).sort()).toEqual(['+11', 'switch', 'switch']);
    expect(tj.filter((t) => t.label === 'switch').map((t) => t.loc)).toEqual([
      { kind: 'track', index: 30 },
      { kind: 'track', index: 50 },
    ]);

    // Joker in 2v2: my Start and my teammate's Start, each labelled "Start" (Blake, 2026-12-04), plus Do nothing.
    const jk = scenario({ n: 4, mode: '2v2', hands: { 0: ['JOKER'] } });
    const ixK = indexOf(jk);
    const joker = cardOf(jk, 'JOKER');
    const stK2 = run(ixK, [{ kind: 'card', id: joker }]).state;
    const tk = litTargets(stK2, ixK);
    expect(tk.map((t) => t.label)).toEqual(['Start', 'Start']);
    expect(tk.map((t) => t.loc)).toEqual([
      { kind: 'track', index: jk.board.starter[0] },
      { kind: 'track', index: jk.board.starter[2] },
    ]);
    expect(ixK.card(joker)!.doNothing).toEqual({ type: 'jokerNothing', cardId: joker });
    expect(tap(stK2, { kind: 'doNothing' }, ixK).play).toEqual({ type: 'jokerNothing', cardId: joker });
    // Do nothing needs a selected Joker.
    expect(tap(initialTap(), { kind: 'doNothing' }, ixK).play).toBeNull();

    // No label anywhere names a player.
    const labels = [stA, stK].flatMap((st) => litTargets(st, ixA)).concat(tj, tk).map((t) => t.label ?? '');
    for (const l of labels) expect(['Start', '+1', '+13', '+11', 'switch', 'Home', 'Keep going', '']).toContain(l);
  });

  it('C-162: a single-use card (5) lights its spot with no label', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['5'] } });
    const ix = indexOf(s);
    expect(litTargets(run(ix, [{ kind: 'card', id: cardOf(s, '5') }]).state, ix).map((t) => t.label)).toEqual([null]);
  });

  it('C-044 / C-052 / R-7.8: Home and Keep going both light', () => {
    // Find a seat-0 position before Home Entry where a 5 fits into home and can also go past it.
    let found: State | null = null;
    for (let i = 50; i < 72 && !found; i++) {
      const s = scenario({ n: 4, marbles: { 0: [i] }, hands: { 0: ['5'] } });
      if (listLegalMoves(s, 0).some((m) => m.type === 'forward' && m.goHome === true)) found = s;
    }
    expect(found).not.toBeNull();
    const s = found!;
    const ix = indexOf(s);
    const t = litTargets(run(ix, [{ kind: 'card', id: cardOf(s, '5') }]).state, ix);
    expect(t.map((x) => x.label).sort()).toEqual(['Home', 'Keep going']);
    expect(t.find((x) => x.label === 'Home')!.loc.kind).toBe('home');
    expect(t.find((x) => x.label === 'Keep going')!.loc.kind).toBe('track');
  });

  it('R-10.5 / C-105: two of my own marbles never light a switch to each other', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 40] }, hands: { 0: ['J'] } });
    const ix = indexOf(s);
    const card = cardOf(s, 'J');
    for (const mover of ['m0-0', 'm0-1']) {
      const st = run(ix, [{ kind: 'card', id: card }, { kind: 'marble', id: mover }]).state;
      expect(litTargets(st, ix).filter((t) => t.label === 'switch')).toEqual([]);
    }
  });

  it('R-10.5: a switch between my marble and a teammate marble I control lights from either marble', () => {
    // TEAMMATE_CONTROL ON (R-9.1): seat 0 controls seat 2's marbles too.
    const s = scenario({ n: 4, settings: { teammateControl: true }, marbles: { 0: [3], 2: [40] }, hands: { 0: ['J'] } });
    const ix = indexOf(s);
    const card = cardOf(s, 'J');
    for (const [mover, other] of [['m0-0', 40], ['m2-0', 3]] as const) {
      const st = run(ix, [{ kind: 'card', id: card }, { kind: 'marble', id: mover }]).state;
      const sw = litTargets(st, ix).filter((t) => t.label === 'switch');
      expect(sw.map((t) => t.loc)).toEqual([{ kind: 'track', index: other }]);
    }
  });

  it('R-6.4.4: every lit target is a listed legal move (seeded positions)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = scenario({ n: 6, mode: '3v3', seed, marbles: { 0: [3, 20, 'base', 'H1'], 1: [24], 3: [5] }, hands: { 0: ['A', 'J', 'K', 'JOKER', '4'] } });
      const legal = listLegalMoves(s, 0);
      const ix = indexOf(s);
      for (const c of s.hands[0]!) {
        let st = tap(initialTap(), { kind: 'card', id: c.id }, ix).state;
        const seen = [...litTargets(st, ix)];
        for (const m of litMarbles(st, ix)) {
          st = tap(st, { kind: 'marble', id: m }, ix).state;
          seen.push(...litTargets(st, ix));
        }
        for (const t of seen) expect(legal).toContainEqual(t.move);
      }
    }
  });
});

describe('R3 follow-up: no legal move is out of reach of taps', () => {
  /** Every move a breadth-first walk over all tap events can play from idle. */
  function reachable(ix: MoveIndex, s: State, seat: number): Set<string> {
    const marbles = s.marbles.map((m) => m.id);
    const cards = s.hands[seat]!.map((c) => c.id);
    const played = new Set<string>();
    const seen = new Set<string>();
    const queue: TapState[] = [initialTap()];
    while (queue.length) {
      const st = queue.shift()!;
      const k = JSON.stringify(st);
      if (seen.has(k)) continue;
      seen.add(k);
      const evs: Parameters<typeof tap>[1][] = [
        ...cards.map((id) => ({ kind: 'card' as const, id })),
        ...marbles.map((id) => ({ kind: 'marble' as const, id })),
        ...litTargets(st, ix).map((t) => ({ kind: 'target' as const, id: t.key })),
        { kind: 'doNothing' },
        { kind: 'elsewhere' },
      ];
      for (const ev of evs) {
        const r = tap(st, ev, ix);
        if (r.play) played.add(JSON.stringify(r.play));
        else queue.push(r.state);
      }
    }
    return played;
  }

  it('R-6.4.4 / R-10.5: every legal non-7 move (J switch and +11 included) is played by some tap sequence in seeded games', () => {
    const configs = [
      { playerCount: 4, mode: '2v2', teammateControl: true, homeLock: false, openHands: false, turnTimerSeconds: null },
      { playerCount: 6, mode: '2v2v2', teammateControl: true, homeLock: false, openHands: false, turnTimerSeconds: null },
      { playerCount: 5, mode: 'FFA', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null },
    ] as const;
    let jacks = 0;
    for (const [i, settings] of configs.entries()) {
      for (const s of shortRuns([{ ...settings }], 6200 + i)) {
        if (s.phase === 'play') {
          const seat = s.turn.seat;
          const legal = listLegalMoves(s, seat).filter((m) => m.type !== 'split7');
          const sevenCards = new Set(listLegalMoves(s, seat).filter((m) => m.type === 'split7').map((m) => m.cardId));
          const ix = buildMoveIndex(legal, (m) => previewMove(s, seat, m));
          if (legal.length && !sevenCards.size) {
            const got = reachable(ix, s, seat);
            for (const m of legal) expect(got, `seat ${seat} round ${s.round.number} turn ${s.turn.number}: ${JSON.stringify(m)}`).toContain(JSON.stringify(m));
            if (legal.some((m) => m.type === 'switch')) jacks++;
          }
        }
      }
    }
    expect(jacks).toBeGreaterThan(20);
  }, 120_000);
});
