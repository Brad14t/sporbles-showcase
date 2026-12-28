// Short seeded runs instead of full games (CLAUDE.md Testing, Blake 2026-12-05): an opening run plays a capped
// number of steps from the deal; a near-end run starts from a scenario where every seat is close to finishing
// and plays on to the result. Together they reach early, middle and end-of-game positions in a few hundred steps.
import * as engine from '../../src/engine/index';
import type { Rng, Settings, State } from '../../src/engine/index';
import { botStep } from './bot';
import { nearEnd } from '../../src/server/room/devStarts';

export { nearEnd };

/** Steps an opening run plays from the deal: several rounds, passes, kills and folds. */
export const OPENING_STEPS = 150;
/** A near-end run must reach its result within this many steps. */
export const NEAR_END_STEPS = 3_000;

/** The seat that acts next (the first seat still to pick in a pass phase). */
export const actorOf = (s: State): number => (s.phase === 'pass' ? s.round.passes.findIndex((p) => p === null) : s.turn.seat);

/** One test-bot action through the public engine API; a refusal throws. */
export function botAct(s: State, rng: Rng): State {
  const seat = actorOf(s);
  const a = botStep(s, seat, rng);
  const r =
    a.kind === 'pass' ? engine.pass(s, seat, a.cardId, rng)
    : a.kind === 'timeout' ? engine.timeout(s, seat, rng)
    : a.kind === 'discard' ? engine.discard(s, seat, a.cardId, rng)
    : engine.applyMove(s, seat, a.move, rng);
  if (!r.ok) throw new Error(`${a.kind} refused: ${r.reason}`);
  return r.state;
}

/** Yields `s`, then each state after one bot action, for at most `steps` actions or until the game is over. */
export function* run(s: State, rng: Rng, steps: number): Generator<State> {
  yield s;
  for (let i = 0; i < steps && !s.result; i++) {
    s = botAct(s, rng);
    yield s;
  }
}

/** Opening run then near-end run for each config: every state visited, in order. */
export function* shortRuns(configs: readonly Settings[], seedBase: number, opening = OPENING_STEPS): Generator<State> {
  for (const [i, settings] of configs.entries()) {
    const rng = engine.createSeededRng(seedBase + i);
    yield* run(engine.newGame(settings, rng), rng, opening);
    yield* run(nearEnd(settings, seedBase + i), engine.createSeededRng(seedBase + 500 + i), NEAR_END_STEPS);
  }
}
