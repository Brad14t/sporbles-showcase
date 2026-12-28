// Makes test/fixtures/bot-positions.json (bot-levels plan Task 3.1): ~200 seeded positions for the bot-level tests.
// Run: `npx jiti scripts/gen-bot-positions.ts`. Tests only read the file. Never a full game (CLAUDE.md Testing):
// opening runs are capped, near-end runs start from the near-end scenario, and the rest are built with the scenario
// builder. Same code → same file.
import { writeFileSync } from 'node:fs';
import { createSeededRng, listLegalMoves, newGame, type Mode, type Settings, type State } from '../src/engine/index';
import { scenario } from '../src/server/room/devScenario';
import { actorOf, nearEnd, run } from '../test/helpers/shortRuns';

const CONFIGS: [number, Mode][] = [[3, 'FFA'], [4, '2v2'], [5, 'FFA'], [6, '2v2v2'], [6, '3v3'], [6, 'FFA'], [7, 'FFA'], [8, 'FFA']];
const settingsFor = (n: number, mode: Mode, i: number): Settings => ({
  playerCount: n, mode, teammateControl: i % 2 === 1, homeLock: i % 3 === 2, openHands: false, turnTimerSeconds: null,
});

interface Out { id: string; seat: number; tags: string[]; worst: boolean; state: State }
const out: Out[] = [];

const due = (s: State, seat: number) =>
  !s.result && (s.phase === 'pass' ? s.round.passes[seat] === null && s.hands[seat]!.length > 0 : s.phase === 'play' && s.turn.seat === seat);

function add(id: string, source: string, s: State, seat = actorOf(s)): void {
  if (!due(s, seat)) throw new Error(`${id}: no decision due for seat ${seat}`);
  const n = s.settings.playerCount;
  const tags = [source];
  if (s.phase === 'pass') tags.push('pass');
  if (s.phase === 'play' && s.hands[seat]!.some((c) => c.rank === '7')) tags.push('seven');
  if (s.marbles.filter((m) => m.loc.kind === 'track').length >= 2 * n) tags.push('crowded');
  if (s.phase === 'play' && listLegalMoves(s, seat).length === 0) tags.push('no-move');
  out.push({ id, seat, tags, worst: false, state: structuredClone(s) });
}

/** Picks `k` states spread evenly over `states`. */
const spread = <T>(states: T[], k: number): T[] =>
  states.length <= k ? states : Array.from({ length: k }, (_, j) => states[Math.floor(((j + 0.5) * states.length) / k)]!);

for (const [i, [n, mode]] of CONFIGS.entries()) {
  const set = settingsFor(n, mode, i);
  // Opening: capped run from the deal; 10 play turns and up to 3 pass picks.
  const rng = createSeededRng(91_000 + i);
  const states = [...run(newGame(set, rng), rng, 150)].filter((s) => !s.result);
  spread(states.filter((s) => s.phase === 'play'), 10).forEach((s, j) => add(`open-${n}${mode}-${j}`, 'opening', s));
  if (mode !== 'FFA') {
    // Every unpicked seat of the first pass phase, and of a later one when the run reaches it.
    const passes = states.filter((s) => s.phase === 'pass');
    const firsts = passes.filter((s) => s.round.passes.every((p) => p === null));
    firsts.slice(0, 2).forEach((s, r) => [0, 1].forEach((seat) => add(`pass-${n}${mode}-${r}-${seat}`, 'opening', s, (s.round.leader + seat) % n)));
    passes.filter((s) => s.round.passes.some((p) => p !== null)).slice(0, 1).forEach((s, r) => add(`pass-${n}${mode}-mid${r}`, 'opening', s));
  }
  // Near end: each seat close to home, played on a little.
  for (let k = 0; k < 4; k++) {
    const r2 = createSeededRng(92_000 + i * 10 + k);
    const ne = [...run(nearEnd(set, 93_000 + i * 10 + k), r2, 3 * k)].filter((s) => !s.result && s.phase === 'play');
    add(`near-${n}${mode}-${k}`, 'near-end', ne[ne.length - 1]!);
  }
}

// Scenarios: crowded tracks, 7s, Jokers and Jacks in hand, every seat count; plus a few with nothing to play.
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'JOKER'];
for (let k = 0; k < 64; k++) {
  const [n, mode] = CONFIGS[k % CONFIGS.length]!;
  const rng = createSeededRng(94_000 + k);
  const L = 18 * n;
  const used = new Set<number>();
  const marbles: Record<number, (number | 'base' | 'H1' | 'H2' | 'H3' | 'H4')[]> = {};
  const hands: Record<number, string[]> = {};
  const left = new Map(RANKS.map((r) => [r, (r === 'JOKER' ? 2 : 4) * (n === 5 || n === 7 || n === 8 ? 2 : 1) - (r === '7' ? 2 : r === 'JOKER' ? 1 : 0)]));
  const draw = (): string => {
    let r: string;
    do r = RANKS[Math.floor(rng.next() * RANKS.length)]!; while (left.get(r)! <= 0);
    left.set(r, left.get(r)! - 1);
    return r;
  };
  for (let seat = 0; seat < n; seat++) {
    const onTrack = 2 + Math.floor(rng.next() * 2);
    const places: (number | 'base' | 'H1' | 'H2' | 'H3' | 'H4')[] = [];
    for (let m = 0; m < onTrack; m++) {
      let t: number;
      do t = Math.floor(rng.next() * L); while (used.has(t));
      used.add(t);
      places.push(t);
    }
    if (rng.next() < 0.3) places.push('H4');
    marbles[seat] = places;
    hands[seat] = Array.from({ length: 4 }, draw);
  }
  const turn = k % n;
  if (k % 3 === 0) hands[turn] = ['7', ...hands[turn]!.slice(1)];
  if (k % 8 === 7) hands[turn] = ['7', '7', 'JOKER', 'J', '4'];
  add(`scen-${n}${mode}-${k}`, 'scenario', scenario({ n, mode, settings: settingsFor(n, mode, k), marbles, hands, turn, seed: 95_000 + k }));
}
// Nothing to play: every own marble in base, no starter in hand (R-6.4.1 discard turns).
for (let k = 0; k < 6; k++) {
  const [n, mode] = CONFIGS[(k * 3) % CONFIGS.length]!;
  const hands: Record<number, string[]> = { 0: ['2', '3', '5', '9'].slice(0, 2 + (k % 3)), 1: ['A', 'K'] };
  add(`stuck-${n}${mode}-${k}`, 'scenario', scenario({ n, mode, settings: settingsFor(n, mode, k), marbles: { 1: [5, 40] }, hands, turn: 0, seed: 96_000 + k }));
}

// Worst cases: the 10 play positions with the most legal moves.
const count = (p: Out) => (p.state.phase === 'play' ? listLegalMoves(p.state, p.seat).length : 0);
[...out].sort((a, b) => count(b) - count(a)).slice(0, 10).forEach((p) => (p.worst = true));

const stored = out.map(({ state: { board: _board, ...rest }, ...p }) => ({ ...p, state: rest }));
writeFileSync(new URL('../test/fixtures/bot-positions.json', import.meta.url), JSON.stringify({ generator: 'scripts/gen-bot-positions.ts', positions: stored }) + '\n');
console.log(`${out.length} positions; worst legal-move counts ${out.filter((p) => p.worst).map(count).join(', ')}`);
