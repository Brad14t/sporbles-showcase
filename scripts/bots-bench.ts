// bots:bench (bot-levels plan Task 6.1, spec §4). Times each level's decide call on the stored seeded positions
// (test/fixtures/bot-positions.json). No game is played. Opt-in; never imported by tests.
//   Run: `npm run bots:bench`            warm (best of 3, in one process) on every position; cold on the worst + a spread
//        `npm run bots:bench -- --quick` warm best of 1, cold on 2 worst positions (about 40 s)
// Warm = the call after the code has run before. Cold = the first decide call in a fresh Node process (what the first
// bot move after a Durable Object wakes pays; module load is not timed). Same positions every run; times vary by machine.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listLegalMoves, createSeededRng, viewFor, type State } from '../src/engine/index';
import { easyDecide } from '../src/bots/easy';
import { mediumDecide } from '../src/bots/medium';
import { hardDecide } from '../src/bots/hard';
import { impossibleDecide } from '../src/bots/impossible';
import { botPositions, type BotPosition } from '../test/helpers/botPositions';

const JITI = fileURLToPath(new URL('../node_modules/jiti/lib/jiti-cli.mjs', import.meta.url));
const LEVELS = ['easy', 'medium', 'hard', 'impossible'] as const;
type Level = (typeof LEVELS)[number];
/** Spec §4: [target p50 ms, must stay under ms]. Easy has no target (measured baseline). */
const TARGET: Record<Level, [number, number] | null> = { easy: null, medium: [3, 50], hard: [20, 100], impossible: [80, 200] };

function decide(level: Level, s: State, seat: number): unknown {
  const rng = createSeededRng(7);
  const moves = s.phase === 'play' ? listLegalMoves(s, seat) : [];
  if (level === 'impossible') return impossibleDecide(s, seat, moves, rng);
  const view = viewFor(s, seat);
  return (level === 'easy' ? easyDecide : level === 'medium' ? mediumDecide : hardDecide)(view, seat, moves, rng);
}
const time = (level: Level, p: BotPosition): number => {
  const t = performance.now();
  decide(level, p.state, p.seat);
  return performance.now() - t;
};

const argv = process.argv.slice(2);
const coldAt = argv.indexOf('--cold');
if (coldAt >= 0) {
  // Child: one decide call in a fresh process; prints its milliseconds.
  const [level, id] = [argv[coldAt + 1] as Level, argv[coldAt + 2]!];
  const p = botPositions().find((x) => x.id === id)!;
  console.log(time(level, p));
} else {
  const quick = argv.includes('--quick');
  const all = botPositions();
  const pct = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;
  const warm = {} as Record<Level, number[]>;
  for (const l of LEVELS) {
    for (const p of all) time(l, p); // one throwaway pass so the engine is warm for all levels
  }
  for (const l of LEVELS) warm[l] = all.map((p) => Math.min(...Array.from({ length: quick ? 1 : 3 }, () => time(l, p))));
  const coldSet = quick ? all.filter((p) => p.worst).slice(0, 2) : [...all.filter((p) => p.worst), ...all.filter((_, i) => i % 20 === 0 && !all[i]!.worst)];
  const cold = {} as Record<Level, number[]>;
  const script = fileURLToPath(import.meta.url);
  for (const l of LEVELS) {
    cold[l] = coldSet.map((p) => {
      const r = spawnSync(process.execPath, [JITI, script, '--cold', l, p.id], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`cold run failed (${l} ${p.id}): ${r.stderr}`);
      return Number(r.stdout.trim().split('\n').pop());
    });
  }
  const f = (x: number | undefined) => (x === undefined ? '    -' : x.toFixed(1).padStart(5));
  const easy50 = pct(warm.easy, 0.5);
  console.log(`bots:bench  ${all.length} stored positions, warm = best of ${quick ? 1 : 3}, cold = first call in a fresh process (${coldSet.length} positions, worst + spread). ms.`);
  console.log('level       warm p50  p99  worst  x easy | cold p50 worst | targets p50 / max');
  for (const l of LEVELS) {
    const w = warm[l], c = cold[l];
    const t = TARGET[l];
    const worst = Math.max(...w, ...(c.length ? c : [0]));
    const ok = t ? (pct(w, 0.5) <= t[0] && worst < t[1] ? 'ok' : 'OVER') : 'base';
    console.log(`${l.padEnd(11)} ${f(pct(w, 0.5))} ${f(pct(w, 0.99))} ${f(Math.max(...w))} ${(pct(w, 0.5) / easy50).toFixed(0).padStart(5)}x | ${f(c.length ? pct(c, 0.5) : undefined)} ${f(c.length ? Math.max(...c) : undefined)} | ${t ? `${t[0]} / ${t[1]}` : '-'} ${ok}`);
  }
}
