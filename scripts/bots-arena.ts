// bots:arena (bot-levels plan Task 6.2, spec §6.2). PLAYS FULL GAMES: only Blake runs it (CLAUDE.md Testing, Q8).
// Each level plays the level below it: Medium v Easy, Hard v Medium, Impossible v Hard; in FFA (1 of L+1 against the
// rest at L) and 2v2 (team L+1 against team L); 200 seeded games each, the L+1 seat or team rotated every game.
// Seeded: game i of a pairing always uses the same deal and the same bot seeds, so the same run gives the same table.
//   Run: `npm run bots:arena`
//   Options: `-- --dry` (1 game, 5 actions per pairing; checks the plumbing) · `--games N` · `--max-steps N`
//            (actions before a game is called unfinished, default 4000; an unfinished game counts as a loss for L+1)
//            · `--ffa-seats N` (3, 5, 6, 7 or 8; default 5, see below)
//            · `--only hard,impossible` (only the pairings whose stronger level is listed, both modes; any case).
//   Re-run only the changed pairings: `npm run bots:arena -- --only hard,impossible`
// FFA seat count: R-3.1 gives 4 players only the 2v2 mode, so FFA defaults to 5 seats (1 v 4, fair share 20%).
// Pass bars (spec §6.2, approved 2026-12-11): FFA win rate ≥ 1.6 × the fair share (1 / seats; 32% at 5 seats), 2v2
// ≥ 65%, and the 95% (Wilson) interval's low end above the fair share.
import { applyMove, createSeededRng, discard, listLegalMoves, newGame, pass, timeout, viewFor } from '../src/engine/index';
import type { Mode, Rng, Settings, State } from '../src/engine/index';
import { botRng, easyDecide, type BotAction } from '../src/bots/easy';
import { mediumDecide } from '../src/bots/medium';
import { hardDecide } from '../src/bots/hard';
import { impossibleDecide } from '../src/bots/impossible';

const LEVELS = ['Easy', 'Medium', 'Hard', 'Impossible'] as const;
type Level = (typeof LEVELS)[number];

const arg = (name: string, d: number): number => {
  const i = process.argv.indexOf(name);
  return i < 0 ? d : Number(process.argv[i + 1]);
};
const DRY = process.argv.includes('--dry');
const GAMES = DRY ? 1 : arg('--games', 200);
const MAX_STEPS = DRY ? 5 : arg('--max-steps', 4_000);
const FFA_SEATS = arg('--ffa-seats', 5);
/** Spec §6.2 (approved 2026-12-11): the FFA bar is this many times the fair share for the seat count. */
const FFA_BAR = 1.6;
const onlyAt = process.argv.indexOf('--only');
const ONLY: Set<string> | null = onlyAt < 0 ? null : new Set((process.argv[onlyAt + 1] ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
if (ONLY) {
  const unknown = [...ONLY].filter((x) => !LEVELS.slice(1).some((l) => l.toLowerCase() === x));
  if (ONLY.size === 0 || unknown.length > 0) throw new Error(`--only takes medium, hard and/or impossible (got: ${process.argv[onlyAt + 1] ?? ''})`);
}

function decide(level: Level, s: State, seat: number, botSeed: number): BotAction | null {
  const phaseCode = s.phase === 'pass' ? 0 : 1;
  const moves = s.phase === 'play' ? listLegalMoves(s, seat) : [];
  const rng = botRng(botSeed, seat, s.round.number, s.turn.number, phaseCode);
  if (level === 'Impossible') return impossibleDecide(s, seat, moves, rng);
  const view = viewFor(s, seat);
  return (level === 'Easy' ? easyDecide : level === 'Medium' ? mediumDecide : hardDecide)(view, seat, moves, rng);
}

/** The seat to act: the first seat still to pick in a pass phase, else the seat on turn. */
const actorOf = (s: State): number => (s.phase === 'pass' ? s.round.passes.findIndex((p, i) => p === null && s.hands[i]!.length > 0) : s.turn.seat);

function apply(s: State, seat: number, a: BotAction, rng: Rng): State | null {
  const r = a.kind === 'move' ? applyMove(s, seat, a.move, rng) : a.kind === 'discard' ? discard(s, seat, a.cardId, rng) : pass(s, seat, a.cardId, rng);
  return r.ok ? r.state : null;
}

/** Plays one game. Returns the final state, and whether it finished within `maxSteps` actions. */
function play(settings: Settings, levelOf: (seat: number) => Level, seed: number, maxSteps: number): { s: State; done: boolean } {
  const rng = createSeededRng(seed);
  let s = newGame(settings, rng);
  for (let step = 0; step < maxSteps && !s.result; step++) {
    const seat = actorOf(s);
    if (seat < 0) break;
    const a = decide(levelOf(seat), s, seat, seed);
    let next = a ? apply(s, seat, a, rng) : null;
    if (!next) {
      // C-163, as the server does: a null or refused choice never freezes the game (timeout, first move, first card).
      const t = timeout(s, seat, rng);
      if (t.ok) next = t.state;
      else {
        const m = s.phase === 'play' ? listLegalMoves(s, seat)[0] : undefined;
        const c = s.hands[seat]?.[0];
        next = m ? apply(s, seat, { kind: 'move', move: m }, rng) : c ? apply(s, seat, { kind: s.phase === 'pass' ? 'pass' : 'discard', cardId: c.id }, rng) : null;
      }
    }
    if (!next) break;
    s = next;
  }
  return { s, done: !!s.result };
}

interface Row { label: string; wins: number; unfinished: number; games: number; bar: number; fair: number }

function pairing(level: Level, vs: Level, mode: Mode): Row {
  const n = mode === '2v2' ? 4 : FFA_SEATS;
  const settings: Settings = { playerCount: n, mode, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };
  const teams = newGame(settings, createSeededRng(1)).team;
  let wins = 0, unfinished = 0;
  for (let i = 0; i < GAMES; i++) {
    // Rotate the L+1 side: a seat in FFA, a team in 2v2 (taken from the game's own team table).
    const high = new Set(mode === '2v2' ? teams.flatMap((t, seat) => (t === i % 2 ? [seat] : [])) : [i % n]);
    const seed = 1_000_000 * (LEVELS.indexOf(level) + 1) + (mode === '2v2' ? 500_000 : 0) + i;
    const { s, done } = play(settings, (seat) => (high.has(seat) ? level : vs), seed, MAX_STEPS);
    if (!done) unfinished++;
    else if ((s.result!.kind === 'seat' ? [s.result!.seat] : s.result!.seats).some((seat) => high.has(seat))) wins++;
  }
  return { label: `${level} v ${vs} ${mode === '2v2' ? '2v2' : `FFA-${n}`}`, wins, unfinished, games: GAMES, bar: mode === '2v2' ? 0.65 : FFA_BAR / n, fair: mode === '2v2' ? 0.5 : 1 / n };
}

/** 95% Wilson interval for wins out of n. */
function wilson(w: number, n: number): [number, number] {
  const z = 1.96, p = w / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [c - h, c + h];
}

const rows: Row[] = [];
const t0 = Date.now();
for (const mode of ['FFA', '2v2'] as const) {
  for (let k = 1; k < LEVELS.length; k++) {
    if (ONLY && !ONLY.has(LEVELS[k]!.toLowerCase())) continue;
    rows.push(pairing(LEVELS[k]!, LEVELS[k - 1]!, mode));
  }
}
const pct = (x: number) => `${(100 * x).toFixed(0)}`.padStart(3);
const out = [
  `bots:arena  ${GAMES} games each${DRY ? ' (DRY RUN: 5 actions each, results meaningless)' : ''}. Bars: FFA ≥ ${FFA_BAR}× fair share, 2v2 ≥ 65%, 95% interval above fair share.${ONLY ? ` Only: ${[...ONLY].join(', ')}.` : ''}`,
  'pairing                  win%  95% interval  fair  bar  unfinished  result',
];
for (const r of rows) {
  const [lo, hi] = wilson(r.wins, r.games);
  const ok = r.wins / r.games >= r.bar && lo > r.fair;
  out.push(`${r.label.padEnd(24)} ${pct(r.wins / r.games)}%   ${pct(lo)}–${pct(hi)}%    ${pct(r.fair)}%  ${pct(r.bar)}%  ${String(r.unfinished).padStart(10)}  ${ok ? 'PASS' : 'FAIL'}`);
}
out.push(`${((Date.now() - t0) / 60_000).toFixed(1)} min. A level that misses its bar goes back to its step; results go in docs/plans/bot-levels-strength.md.`);
console.log(out.join('\n'));
