// One entry for every bot level (bot-levels spec §3, §5; RULES.md R-15.5). Offline (LocalSession) and online (the
// Room's botDecision) both call it, so the two paths list a bot's moves the same way (review F5).
import { listLegalMoves, viewFor, type Move, type Rng, type SeatView, type State } from '../engine/index';
import { easyDecide, type BotAction } from './easy';
import { hardDecide } from './hard';
import { impossibleDecide } from './impossible';
import { mediumDecide } from './medium';

/** R-15.5: the four levels, in picker order (04 row, 05 chip cycle). */
export const BOT_LEVELS = ['easy', 'medium', 'hard', 'impossible'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export const isBotLevel = (x: unknown): x is BotLevel => (BOT_LEVELS as readonly unknown[]).includes(x);

/**
 * bot-levels §3: the bot at `seat` decides at `level`. Its legal moves always come from its own SeatView (none in the
 * pass phase). Easy, Medium and Hard get only that view (R-5.4); Impossible alone gets the full State (R-15.5, §2.3).
 * The State goes nowhere else from here.
 */
export function decide(level: BotLevel, state: State, seat: number, rng: Rng): BotAction | null {
  const view = viewFor(state, seat);
  const moves = state.phase === 'play' ? listLegalMoves(view, seat) : [];
  if (level === 'easy') return easyDecide(view, seat, moves, rng);
  // later.md / device-test T4: a level that throws must never stall a game (server alarm or offline). Log it and play
  // Easy's choice for this bot instead (R-15.5); a refused choice still goes to the callers' C-163 fallback.
  try {
    return decideAt(level, state, view, seat, moves, rng);
  } catch (e) {
    console.error(`bot ${level} at seat ${seat} threw; playing Easy instead`, e);
    return easyDecide(view, seat, moves, rng);
  }
}

function decideAt(level: Exclude<BotLevel, 'easy'>, state: State, view: SeatView, seat: number, moves: Move[], rng: Rng): BotAction | null {
  switch (level) {
    case 'medium':
      return mediumDecide(view, seat, moves, rng);
    case 'hard':
      return hardDecide(view, seat, moves, rng);
    case 'impossible':
      return impossibleDecide(state, seat, moves, rng);
  }
}
