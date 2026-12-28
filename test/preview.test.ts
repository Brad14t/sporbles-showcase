import { describe, expect, it } from 'vitest';
import { applyMove, createSeededRng, listLegalMoves, previewMove, viewFor } from '../src/engine/index';
import type { GameEvent, Location, Move, MovePreview, Settings, State } from '../src/engine/index';
import { scenario } from './helpers/scenario';
import { shortRuns } from './helpers/shortRuns';

const loc = (index: number): Location => ({ kind: 'track', index });
const home = (slot: 1 | 2 | 3 | 4): Location => ({ kind: 'home', slot });
const marble = (s: State, id: string) => s.marbles.find((m) => m.id === id)!;
const ok = (p: MovePreview | null): MovePreview => {
  if (!p) throw new Error('expected a preview');
  return p;
};

/** Play-phase positions from seeded bot games, every mode. */
function* positions(): Generator<State> {
  const configs: Settings[] = [
    { playerCount: 3, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null },
    { playerCount: 4, mode: '2v2', teammateControl: true, homeLock: false, openHands: false, turnTimerSeconds: null },
    { playerCount: 6, mode: '3v3', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null },
    { playerCount: 6, mode: '2v2v2', teammateControl: false, homeLock: false, openHands: true, turnTimerSeconds: null },
    { playerCount: 8, mode: 'FFA', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null },
  ];
  for (const [i, settings] of configs.entries()) {
    for (const s of shortRuns([settings], 9100 + i)) {
      if (s.phase === 'play') yield s;
    }
  }
}

/** The preview's view of what applyMove did: kills without the roll, home entries, where marbles ended. */
function checkAgainstApply(s: State, seat: number, move: Move): void {
  const p = ok(previewMove(s, seat, move));
  const r = applyMove(s, seat, move, createSeededRng(1));
  if (!r.ok) throw new Error(r.reason);
  // Board events come first, before any turn or round events (R-6.4.3).
  const kills = r.events.filter((e): e is Extract<GameEvent, { type: 'kill' }> => e.type === 'kill');
  expect(p.kills).toEqual(kills.map(({ type: _t, attackerSeat: _a, eliminated: _e, eliminationType: _y, ...k }) => k));
  expect(p.enterHome).toEqual(r.events.flatMap((e) => (e.type === 'enterHome' ? [e.marbleId] : [])));
  const killed = new Set(p.kills.map((k) => k.marbleId));
  for (const m of p.marbles) {
    expect(m.from, `${m.marbleId} from`).toEqual(marble(s, m.marbleId).loc);
    expect(m.path.at(-1) ?? m.from, `${m.marbleId} path ends at to`).toEqual(m.to);
    // A marble a later 7 part kills ends in base; every other mover ends where the preview says.
    const after = marble(r.state, m.marbleId).loc;
    if (!killed.has(m.marbleId)) expect(after, `${m.marbleId} to`).toEqual(m.to);
  }
  // Nothing else moved.
  const moved = new Set([...p.marbles.map((m) => m.marbleId), ...killed]);
  for (const m of s.marbles) if (!moved.has(m.id)) expect(marble(r.state, m.id).loc).toEqual(m.loc);
}

describe('previewMove (addendum A2)', () => {
  it('R-6.4.3: preview to / kills / enterHome match applyMove over 1,000+ seeded positions', () => {
    let count = 0;
    let moves = 0;
    for (const s of positions()) {
      const seat = s.turn.seat;
      const legal = listLegalMoves(s, seat);
      if (legal.length === 0) continue;
      // Every non-7 move; a sample of 7 splits (a 7 can have thousands).
      const sevens = legal.filter((m) => m.type === 'split7');
      const sample = [...legal.filter((m) => m.type !== 'split7'), ...sevens.filter((_, i) => i % Math.max(1, Math.floor(sevens.length / 12)) === 0)];
      for (const m of sample) checkAgainstApply(s, seat, m);
      count++;
      moves += sample.length;
    }
    expect(count).toBeGreaterThanOrEqual(1000);
    expect(moves).toBeGreaterThan(count);
  }, 300_000);

  it('R-7.2: a forward path counts from the next space and ends at to', () => {
    const s = scenario({ n: 4, marbles: { 0: [5] }, hands: { 0: ['3'] } });
    const p = ok(previewMove(s, 0, { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 3 }));
    expect(p.marbles).toEqual([{ marbleId: 'm0-0', from: loc(5), to: loc(8), path: [loc(6), loc(7), loc(8)], part: null }]);
    expect(p.kills).toEqual([]);
    expect(p.enterHome).toEqual([]);
  });

  it('R-10.6: back-4 path goes backwards', () => {
    const s = scenario({ n: 4, marbles: { 0: [1] }, hands: { 0: ['4'] } });
    const L = s.board.trackLength;
    const p = ok(previewMove(s, 0, { type: 'back4', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0' }));
    expect(p.marbles[0]!.path).toEqual([loc(0), loc(L - 1), loc(L - 2), loc(L - 3)]);
    expect(p.marbles[0]!.to).toEqual(loc(L - 3));
  });

  it('R-7.8 / C-044: both goHome options preview, one into home, one past', () => {
    // Seat 0's Home Entry is L − 2; a 3 from L − 3 fits H2 or goes on past.
    const probe = scenario({ n: 4 });
    const entry = probe.board.homeEntry[0]!;
    const L = probe.board.trackLength;
    const s = scenario({ n: 4, marbles: { 0: [entry - 1] }, hands: { 0: ['3'] } });
    const cardId = s.hands[0]![0]!.id;
    const into = ok(previewMove(s, 0, { type: 'forward', cardId, marbleId: 'm0-0', steps: 3, goHome: true }));
    expect(into.marbles[0]!.path).toEqual([loc(entry), home(1), home(2)]);
    expect(into.enterHome).toEqual(['m0-0']);
    const past = ok(previewMove(s, 0, { type: 'forward', cardId, marbleId: 'm0-0', steps: 3, goHome: false }));
    expect(past.marbles[0]!.to).toEqual(loc((entry + 2) % L));
    expect(past.enterHome).toEqual([]);
  });

  it('R-10.7.3: a 7 path per part, passed kills attackerOnSpace false, with the right part', () => {
    // Part 0: m0-0 from 5 walks 4 over seat 1's marble at 7. Part 1: m0-1 from 20 walks 3 onto seat 2's marble at 23.
    const s = scenario({ n: 4, marbles: { 0: [5, 20], 1: [7], 2: [23] }, hands: { 0: ['7'] } });
    const move: Move = { type: 'split7', cardId: s.hands[0]![0]!.id, parts: [{ marbleId: 'm0-0', steps: 4 }, { marbleId: 'm0-1', steps: 3 }] };
    const p = ok(previewMove(s, 0, move));
    expect(p.marbles).toEqual([
      { marbleId: 'm0-0', from: loc(5), to: loc(9), path: [loc(6), loc(7), loc(8), loc(9)], part: 0 },
      { marbleId: 'm0-1', from: loc(20), to: loc(23), path: [loc(21), loc(22), loc(23)], part: 1 },
    ]);
    expect(p.kills).toEqual([
      { marbleId: 'm1-0', victimSeat: 1, attackerMarbleId: 'm0-0', index: 7, attackerOnSpace: false, part: 0 },
      { marbleId: 'm2-0', victimSeat: 2, attackerMarbleId: 'm0-1', index: 23, attackerOnSpace: true, part: 1 },
    ]);
    checkAgainstApply(s, 0, listLegalMoves(s, 0).find((m) => JSON.stringify(m) === JSON.stringify(move))!);
  });

  it('C-022: a start onto an occupied starter shows the kill', () => {
    const probe = scenario({ n: 4 });
    const spot = probe.board.starter[0]!;
    const s = scenario({ n: 4, marbles: { 1: [spot] }, hands: { 0: ['A'] } });
    const p = ok(previewMove(s, 0, { type: 'start', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0' }));
    expect(p.marbles).toEqual([{ marbleId: 'm0-0', from: { kind: 'base' }, to: loc(spot), path: [loc(spot)], part: null }]);
    expect(p.kills).toEqual([{ marbleId: 'm1-0', victimSeat: 1, attackerMarbleId: 'm0-0', index: spot, attackerOnSpace: true, part: null }]);
  });

  it('R-10.5: a switch moves two marbles, no kills', () => {
    const s = scenario({ n: 4, marbles: { 0: [5], 1: [30] }, hands: { 0: ['J'] } });
    const p = ok(previewMove(s, 0, { type: 'switch', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', targetId: 'm1-0' }));
    expect(p.marbles).toEqual([
      { marbleId: 'm0-0', from: loc(5), to: loc(30), path: [loc(30)], part: null },
      { marbleId: 'm1-0', from: loc(30), to: loc(5), path: [loc(5)], part: null },
    ]);
    expect(p.kills).toEqual([]);
  });

  it('R-10.1: Joker do-nothing gives an empty preview', () => {
    const s = scenario({ n: 4, hands: { 0: ['JOKER'] } });
    expect(previewMove(s, 0, { type: 'jokerNothing', cardId: s.hands[0]![0]!.id })).toEqual({ marbles: [], kills: [], enterHome: [] });
  });

  it('R-8.1: an illegal board walk previews as null', () => {
    // m0-0 at starter(1) − 1 can't pass seat 1's Blocker.
    const probe = scenario({ n: 4 });
    const b = probe.board.starter[1]!;
    const s = scenario({ n: 4, marbles: { 0: [b - 1], 1: [b] }, hands: { 0: ['2', '7'] } });
    expect(previewMove(s, 0, { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm0-0', steps: 2 })).toBeNull();
    expect(previewMove(s, 0, { type: 'split7', cardId: s.hands[0]![1]!.id, parts: [{ marbleId: 'm0-0', steps: 7 }] })).toBeNull();
    expect(previewMove(s, 0, { type: 'forward', cardId: s.hands[0]![0]!.id, marbleId: 'm9-9', steps: 2 })).toBeNull();
  });

  it('R-5.4: hidden data never changes a preview; a spectator view gives the same preview', () => {
    const s = scenario({ n: 4, mode: '2v2', marbles: { 0: [5, 20], 1: [7], 2: [23] }, hands: { 0: ['7', '2'], 1: ['K', 'Q'], 2: ['3'] } });
    const other: State = {
      ...s,
      hands: s.hands.map((h, i) => (i === 0 ? h : [...h].reverse().slice(0, 1))),
      drawPile: [...s.drawPile].reverse().slice(3),
      foldedPile: s.drawPile.slice(0, 3),
      round: { ...s.round, passes: s.round.passes.map((_, i) => (i === 1 ? s.hands[1]![0]!.id : null)) },
    };
    for (const m of listLegalMoves(s, 0)) {
      const p = previewMove(s, 0, m);
      expect(previewMove(other, 0, m)).toEqual(p);
      expect(previewMove(viewFor(s, null), 0, m)).toEqual(p);
      expect(previewMove(viewFor(s, 2), 0, m)).toEqual(p);
    }
  });

  it('R-6.4.3: previewMove takes no rng (none in its signature) and changes nothing', () => {
    const s = scenario({ n: 4, marbles: { 0: [5, 20], 1: [7] }, hands: { 0: ['3', '7', 'J'] } });
    const before = JSON.stringify(s);
    for (const m of listLegalMoves(s, 0)) previewMove(s, 0, m);
    expect(JSON.stringify(s)).toBe(before);
    expect(previewMove.length).toBe(3); // (view, seat, move): addendum §4, nothing to draw from
  });
});
