// Task 0.1 (Q2): the worst-case 7 as a fixture for the Workers CPU bench. Never plays a full game:
// BENCH_FIXTURE=1 replays WORST_SEVEN (103 actions) once to write the file; normally only the file is read.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyMove, createSeededRng, discard, listLegalMoves, newGame, pass, timeout, type Result, type Rng, type State } from '../src/engine/index';
import type { SessionAction } from '../src/session/local/types';
import { reachCase } from '../src/ui/dev/sevenBench';
import { WORST_SEVEN } from '../src/ui/dev/worstSeven';
import { bench, median, serverAction, type WorstSevenFixture } from '../scripts/bench-worker/bench';

const FILE = new URL('./fixtures/worst-seven.json', import.meta.url);

function counting(seed: number): Rng & { draws: number } {
  const base = createSeededRng(seed);
  const r = { draws: 0, next: () => (r.draws++, base.next()) };
  return r;
}

function engineCall(s: State, seat: number, a: SessionAction, rng: Rng): Result {
  if (a.kind === 'move') return applyMove(s, seat, a.move, rng);
  if (a.kind === 'discard') return discard(s, seat, a.cardId, rng);
  if (a.kind === 'pass') return pass(s, seat, a.cardId, rng);
  return timeout(s, seat, rng);
}

async function build(): Promise<WorstSevenFixture> {
  const session = await reachCase(WORST_SEVEN);
  // Each pass pick is only visible to its own seat, so take every entry from its actor's history.
  const log = session.history(0).map((e) => session.history(e.seat).find((h) => h.seq === e.seq)!);
  const rng = counting(WORST_SEVEN.seed);
  let state = newGame(WORST_SEVEN.settings, rng);
  let prev: WorstSevenFixture['prev'] | null = null;
  for (const [i, e] of log.entries()) {
    const action = e.action as SessionAction;
    const draws = rng.draws;
    const r = engineCall(state, e.seat, action, rng);
    if (!r.ok) throw new Error(`replay refused action ${i}: ${r.reason}`);
    if (i === log.length - 1) {
      if (action.kind !== 'move') throw new Error('the action before the 7 is not a move');
      prev = { before: state, draws, seat: e.seat, move: action.move };
    }
    state = r.state;
  }
  const listed = listLegalMoves(state, WORST_SEVEN.seat).filter((m) => m.type === 'split7');
  return { settings: WORST_SEVEN.settings, seed: WORST_SEVEN.seed, draws: rng.draws, seat: WORST_SEVEN.seat, state, prev: prev!, seven: listed[listed.length - 1]! };
}

describe('Q2 worst-case 7 fixture', () => {
  if (process.env.BENCH_FIXTURE === '1') {
    it('R-10.7: regenerate the worst-case 7 fixture (BENCH_FIXTURE=1)', async () => {
      const f = await build();
      writeFileSync(FILE, JSON.stringify(f));
      expect(listLegalMoves(f.state, f.seat).filter((m) => m.type === 'split7')).toHaveLength(WORST_SEVEN.splits);
    }, 120_000);
    return;
  }

  it('R-10.7: the worst-case 7 fixture has 6,946 splits', () => {
    expect(existsSync(FILE)).toBe(true);
    const f = JSON.parse(readFileSync(FILE, 'utf8')) as WorstSevenFixture;
    const splits = listLegalMoves(f.state, f.seat).filter((m) => m.type === 'split7');
    expect(splits).toHaveLength(6946);
    expect(splits).toContainEqual(f.seven);
  });

  it('Q20 R-6.4.4: one server action under Q20 sends no batch over 64 KB at the worst-case 7', () => {
    const f = JSON.parse(readFileSync(FILE, 'utf8')) as WorstSevenFixture;
    expect(serverAction(f.prev.before, f.prev.seat, f.prev.move, f.seed, f.prev.draws)).toBeLessThan(64 * 1024);
    expect(serverAction(f.state, f.seat, f.seven, f.seed, f.draws)).toBeLessThan(64 * 1024);
  });

  it('R-6.4.4: the action before the 7 replays to the fixture state and hands the 7 to the fixture seat', () => {
    const f = JSON.parse(readFileSync(FILE, 'utf8')) as WorstSevenFixture;
    const rng = counting(f.seed);
    for (let i = 0; i < f.prev.draws; i++) rng.next();
    const r = applyMove(f.prev.before, f.prev.seat, f.prev.move, rng);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state).toEqual(f.state);
      expect(r.state.turn.seat).toBe(f.seat);
    }
  });

  // Desktop reference numbers for docs/plans/phase-4-step0-results.md (BENCH_LOCAL=1 prints them).
  it.runIf(process.env.BENCH_LOCAL === '1')('Q2: desktop timing of the worst-case 7 (reference only)', () => {
    const f = JSON.parse(readFileSync(FILE, 'utf8')) as WorstSevenFixture;
    const r = bench(f, 15, () => performance.now());
    const p99 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.99) - 1]!;
    console.log(JSON.stringify({ phoneLegalMs: median(r.phoneLegalMs), perActionMs: median(r.perActionMs), perActionMax: p99(r.perActionMs), sevenActionMs: median(r.sevenActionMs), sevenActionMax: p99(r.sevenActionMs), rehydrateMs: median(r.rehydrateMs), splits: r.splits, batchBytes: r.batchBytes }));
  });
});
