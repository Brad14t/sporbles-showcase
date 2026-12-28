// Task 5.3: the 7 picker (R-10.7, C-080–C-094; DESIGN-SPEC §6.F 7 picker, §14.4; addendum Q6 prefix filter).
import { describe, expect, it } from 'vitest';
import { listLegalMoves, previewMove, type Move, type Settings, type SplitPart, type State } from '../src/engine/index';
import { nextParts, sevenPath, sevenSteps } from '../src/ui/logic/sevenPicker';
import { playOverlay } from '../src/ui/logic/cardChoices';
import { buildMoveIndex, type MoveIndex } from '../src/ui/logic/moveIndex';
import { initialTap, litTargets, tap, type TapEvent, type TapState } from '../src/ui/logic/tapMachine';
import { scenario } from './helpers/scenario';
import { shortRuns } from './helpers/shortRuns';

type Split = Extract<Move, { type: 'split7' }>;
const key = (p: { marbleId: string; steps: number; goHome?: boolean | null }) => `${p.marbleId}:${p.steps}:${p.goHome ?? null}`;
const splitKey = (m: Split) => m.parts.map(key).join('|');

/** Play-phase positions from seeded bot games where the seat to move holds a 7 with several splits. */
function* sevenPositions(limit: number): Generator<{ s: State; seat: number; cardId: string; legal: Move[] }> {
  const configs: Settings[] = [
    { playerCount: 4, mode: '2v2', teammateControl: true, homeLock: false, openHands: false, turnTimerSeconds: null },
    { playerCount: 6, mode: 'FFA', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null },
    { playerCount: 3, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null },
  ];
  let found = 0;
  for (const [i, settings] of configs.entries()) {
    for (const s of shortRuns([settings], 5300 + i)) {
      if (s.phase === 'play') {
        const seat = s.turn.seat;
        const seven = s.hands[seat]!.find((c) => c.rank === '7');
        if (seven) {
          const legal = listLegalMoves(s, seat);
          if (legal.filter((m) => m.cardId === seven.id).length > 3) {
            yield { s, seat, cardId: seven.id, legal };
            if (++found >= limit) return;
          }
        }
      }
    }
  }
}

describe('7 picker (R-10.7, C-080–C-094)', () => {
  it('R-10.7.1–R-10.7.9 / C-080–C-094: chips and gold home rows equal the prefix-filtered splits', () => {
    let positions = 0;
    for (const { s, seat, cardId, legal } of sevenPositions(25)) {
      positions++;
      const splits = legal.filter((m): m is Split => m.type === 'split7' && m.cardId === cardId);
      const reached = new Set<string>();
      const walk = (parts: SplitPart[]) => {
        const next = nextParts(legal, cardId, parts);
        // Exactly the k-th parts of the legal splits that start with `parts`.
        const want = new Set(splits.filter((m) => parts.every((p, i) => key(m.parts[i] ?? { marbleId: '', steps: 0 }) === key(p)) && m.parts.length > parts.length).map((m) => key(m.parts[parts.length]!)));
        expect(new Set(next.map(key))).toEqual(want);
        const steps = sevenSteps(legal, cardId, parts, (m) => previewMove(s, seat, m));
        // KEEP GOING chips and GO HOME houses split the same options by goHome.
        expect(new Set(steps.filter((x) => x.goHome !== true).map(key))).toEqual(new Set(next.filter((x) => x.goHome !== true).map(key)));
        expect(new Set(steps.filter((x) => x.goHome === true).map(key))).toEqual(new Set(next.filter((x) => x.goHome === true).map(key)));
        for (const x of steps) {
          const path = [...parts, x.goHome === null ? { marbleId: x.marbleId, steps: x.steps } : { marbleId: x.marbleId, steps: x.steps, goHome: x.goHome }];
          if (x.complete) {
            expect(splits).toContainEqual(x.complete);
            reached.add(splitKey(x.complete));
          } else walk(path);
        }
      };
      walk([]);
      // Every legal split can be reached, and nothing else.
      expect(reached).toEqual(new Set(splits.map(splitKey)));
    }
    expect(positions).toBe(25);
  }, 120_000);

  it('C-092: at most 3 parts, one per marble', () => {
    for (const { cardId, legal } of sevenPositions(25)) {
      const walk = (parts: SplitPart[]) => {
        expect(parts.length).toBeLessThanOrEqual(3);
        expect(new Set(parts.map((p) => p.marbleId)).size).toBe(parts.length);
        for (const x of nextParts(legal, cardId, parts)) {
          expect(parts.map((p) => p.marbleId)).not.toContain(x.marbleId);
          if (parts.reduce((a, p) => a + p.steps, 0) + x.steps < 7) walk([...parts, { marbleId: x.marbleId, steps: x.steps }]);
        }
      };
      walk([]);
    }
  }, 120_000);

  it('R-10.7.3: kill steps flagged from previewMove', () => {
    // Seat 0 at 3 (and 40, to take the rest) with a 7; an opponent at 6: steps 3–7 pass or land on it (11 seven-split frame).
    const s = scenario({ n: 4, marbles: { 0: [3, 40], 1: [6] }, hands: { 0: ['7'] } });
    const legal = listLegalMoves(s, 0);
    const card = s.hands[0]![0]!.id;
    const steps = sevenSteps(legal, card, [], (m) => previewMove(s, 0, m));
    const m0 = steps.filter((x) => x.marbleId === 'm0-0').sort((a, b) => a.steps - b.steps);
    expect(m0.map((x) => [x.steps, x.kill])).toEqual([
      [1, false], [2, false], [3, true], [4, true], [5, true], [6, true], [7, true],
    ]);
    // The full 7 is a complete move; where each step lands comes from the preview.
    expect(m0.find((x) => x.steps === 7)!.complete).toEqual({ type: 'split7', cardId: card, parts: [{ marbleId: 'm0-0', steps: 7 }] });
    expect(m0.find((x) => x.steps === 2)!.to).toEqual({ kind: 'track', index: 5 });
  });

  it('R-10.7.1: a prefix no legal split starts with gives no next parts', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 20] }, hands: { 0: ['7'] } });
    const card = s.hands[0]![0]!.id;
    expect(nextParts(listLegalMoves(s, 0), card, [{ marbleId: 'm1-0', steps: 2 }])).toEqual([]);
  });
});

describe('7 picker taps (R-10.7, C-160, C-181; Blake 2026-12-04)', () => {
  const setup = (s: State) => {
    const ix = buildMoveIndex(listLegalMoves(s, 0), (m) => previewMove(s, 0, m));
    const card = s.hands[0]!.find((c) => c.rank === '7')!.id;
    const go = (evs: TapEvent[]) => evs.reduce<{ st: TapState; play: Move | null }>((a, ev) => { const r = tap(a.st, ev, ix); return { st: r.state, play: r.play ?? a.play }; }, { st: initialTap(), play: null });
    const over = (st: TapState) => playOverlay(st, ix, (id) => s.hands[0]!.find((c) => c.id === id)!.rank, (seat) => ['Blake', 'Sam', 'Ana', 'Max'][seat]!);
    return { ix, card, go, over };
  };
  const stepKey = (ix: MoveIndex, st: TapState, steps: number) => litTargets(st, ix).find((t) => t.step === steps)!.key;

  it('R-10.7.1: tap the 7, a marble, a step number; the rest carries to the next marble; the last part plays the split', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 40] }, hands: { 0: ['7'] } });
    const { ix, card, go, over } = setup(s);
    let { st } = go([{ kind: 'card', id: card }]);
    expect(st).toMatchObject({ kind: 'seven', parts: [], marbleId: null });
    expect(over(st).title).toBe('7 · tap a marble to move');
    st = go([{ kind: 'card', id: card }, { kind: 'marble', id: 'm0-0' }]).st;
    expect(over(st).title).toBe('7 · tap how far to move');
    expect(litTargets(st, ix).map((t) => t.step).sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const r1 = tap(st, { kind: 'target', id: stepKey(ix, st, 3) }, ix);
    expect(r1.play).toBeNull();
    // The other marble is the only one left: picked for the player, 4 to go.
    expect(r1.state).toMatchObject({ kind: 'seven', parts: [{ marbleId: 'm0-0', steps: 3 }], marbleId: 'm0-1' });
    expect(over(r1.state).title).toBe('7 · 4 left for this marble');
    expect(litTargets(r1.state, ix).map((t) => t.step).sort()).toEqual([4]);
    const r2 = tap(r1.state, { kind: 'target', id: stepKey(ix, r1.state, 4) }, ix);
    expect(r2.play).toEqual({ type: 'split7', cardId: card, parts: [{ marbleId: 'm0-0', steps: 3 }, { marbleId: 'm0-1', steps: 4 }] });
    expect(r2.state).toEqual({ kind: 'idle' });
  });

  it('C-160 (Blake, 2026-12-04): ⓧ cancels a 7 until its last part is sent', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 40] }, hands: { 0: ['7'] } });
    const { ix, card, go } = setup(s);
    const st = go([{ kind: 'card', id: card }, { kind: 'marble', id: 'm0-0' }]).st;
    const r1 = tap(st, { kind: 'target', id: stepKey(ix, st, 3) }, ix);
    expect(tap(r1.state, { kind: 'cancel' }, ix)).toEqual({ state: { kind: 'idle' }, play: null });
  });

  it('C-181 / R-10.7.3: a step that kills is marked first and played on the second tap', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 40], 1: [6] }, hands: { 0: ['7'] } });
    const { ix, card, go, over } = setup(s);
    const st = go([{ kind: 'card', id: card }, { kind: 'marble', id: 'm0-0' }]).st;
    expect(over(st).subtitle).toBe('Red = this move kills a marble');
    const k = stepKey(ix, st, 7);
    const first = tap(st, { kind: 'target', id: k }, ix);
    expect(first.play).toBeNull();
    expect(over(first.state).title).toBe('Tap the red spot again to kill Sam');
    expect(tap(first.state, { kind: 'target', id: k }, ix).play).toEqual({ type: 'split7', cardId: card, parts: [{ marbleId: 'm0-0', steps: 7 }] });
    expect(tap(first.state, { kind: 'elsewhere' }, ix).state).toMatchObject({ kind: 'seven', marked: null });
  });

  it('R-10.7 / C-162: a marble that could go home opens the chip panel instead of board numbers (Blake, 2026-12-04)', () => {
    let found: State | null = null;
    for (let i = 55; i < 72 && !found; i++) {
      const s = scenario({ n: 4, marbles: { 0: [i, 30] }, hands: { 0: ['7'] } });
      if (listLegalMoves(s, 0).some((m) => m.type === 'split7' && m.parts.some((p) => p.marbleId === 'm0-0' && p.goHome === true))) found = s;
    }
    expect(found).not.toBeNull();
    const { ix, card, go, over } = setup(found!);
    const st = go([{ kind: 'card', id: card }, { kind: 'marble', id: 'm0-0' }]).st;
    const o = over(st);
    expect(o.title).toBe('7 · pick how far to move this marble');
    expect(litTargets(st, ix)).toEqual([]);
    expect(o.panel).not.toBeNull();
    // R3 (Blake, 2026-12-05): with the panel open, landing spots draw a solid ring, stronger than pass-only spaces.
    expect(o.sevenPath.length).toBeGreaterThan(0);
    for (const x of o.sevenPath) expect(x.ring).toBe(x.landing ? 'land' : 'pass');
    expect(o.panel!.left).toBe(7);
    expect(o.panel!.home.length).toBeGreaterThan(0);
    expect(o.panel!.keep.every((c) => !c.home)).toBe(true);
    // A chip plays like a board number.
    const chip = o.panel!.home[0]!;
    const r = tap(st, { kind: 'target', id: chip.key }, ix);
    expect(r.state.kind === 'seven' || r.play !== null).toBe(true);
  });
});

describe('7 path: every space passed and landed on, and every kill on the way (Blake, 2026-12-05)', () => {
  const ix = (s: State) => buildMoveIndex(listLegalMoves(s, 0), (m) => previewMove(s, 0, m));

  it('DESIGN-SPEC §14.4 / R-10.7.3: a lone marble that must use all 7 shows steps 1–7 along its path; only 7 is a landing spot', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5, 8] }, hands: { 0: ['7'] } });
    const cardId = s.hands[0]![0]!.id;
    const p = sevenPath(listLegalMoves(s, 0), cardId, [], 'm0-0', (m) => previewMove(s, 0, m));
    expect(p.spots.map((x) => [x.step, x.loc])).toEqual([1, 2, 3, 4, 5, 6, 7].map((k) => [k, { kind: 'track', index: 3 + k }]));
    expect(p.spots.filter((x) => x.landing).map((x) => x.step)).toEqual([7]);
    // R-10.7.3: both marbles passed or landed on are killed, so both are marked, each on its own spot.
    expect(p.victims).toEqual(['m1-0', 'm1-1']);
    expect(p.spots.filter((x) => x.victims.length).map((x) => [x.step, x.victims])).toEqual([[2, ['m1-0']], [5, ['m1-1']]]);
  });

  it('DESIGN-SPEC §14.4: with a second marble to take the rest, every step 1–7 is a landing spot', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 40], 1: [5] }, hands: { 0: ['7'] } });
    const cardId = s.hands[0]![0]!.id;
    const p = sevenPath(listLegalMoves(s, 0), cardId, [], 'm0-0', (m) => previewMove(s, 0, m));
    expect(p.spots.map((x) => x.step)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(p.spots.every((x) => x.landing)).toBe(true);
    expect(p.victims).toEqual(['m1-0']);
  });

  it('DESIGN-SPEC §14.4: after a first part, the second marble counts what is left (after 3, it shows 1–4)', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 40] }, hands: { 0: ['7'] } });
    const cardId = s.hands[0]![0]!.id;
    const p = sevenPath(listLegalMoves(s, 0), cardId, [{ marbleId: 'm0-0', steps: 3 }], 'm0-1', (m) => previewMove(s, 0, m));
    expect(p.spots.map((x) => [x.step, x.loc])).toEqual([1, 2, 3, 4].map((k) => [k, { kind: 'track', index: 40 + k }]));
  });

  it('DESIGN-SPEC §14.4: the overlay draws the path of the picked marble and rings every marble the 7 would kill', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5, 8] }, hands: { 0: ['7'] } });
    const cardId = s.hands[0]![0]!.id;
    const i = ix(s);
    const st = tap(initialTap(), { kind: 'card', id: cardId }, i).state;
    const o = playOverlay(st, i, () => '7', (seat) => `P${seat}`);
    expect(o.sevenPath.map((x) => x.step)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // The kill rings come from the spots' victims: every marble the 7 would kill on the way.
    expect(o.sevenPath.flatMap((x) => x.victims)).toEqual(['m1-0', 'm1-1']);
    // Board taps: the landing spot is a lit target; spaces it only passes get the faint ring.
    expect(o.sevenPath.map((x) => x.ring)).toEqual(['pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'target']);
  });

  it('R-6.4.4: path spots and kill marks only come from legal splits (fuzz over seeded positions)', () => {
    for (const { s, seat, cardId, legal } of sevenPositions(40)) {
      const pv = (m: Move) => previewMove(s, seat, m);
      for (const n of nextParts(legal, cardId, [])) {
        const p = sevenPath(legal, cardId, [], n.marbleId, pv);
        const landings = new Set(sevenSteps(legal, cardId, [], pv).filter((x) => x.marbleId === n.marbleId).map((x) => JSON.stringify(x.to)));
        expect(new Set(p.spots.filter((x) => x.landing).map((x) => JSON.stringify(x.loc)))).toEqual(landings);
        for (const v of p.victims) expect(s.marbles.find((m) => m.id === v)!.loc.kind).toBe('track');
        const steps = p.spots.map((x) => x.step);
        expect(Math.max(...steps)).toBeLessThanOrEqual(7);
      }
    }
  }, 120_000);
});
