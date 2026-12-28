// Dev-only 7-picker speed bench (Task 5.3, addendum Q6/Q7). Finds the 7 with the most legal splits in a
// seeded set of autoplay games, replays to that position, and times what one tap of the 7 picker computes:
// the prefix filter over legalMoves (nextParts) plus each first marble's step options (sevenSteps).
import { createLocalSession } from '../../session/local/session';
import type { LocalSession, Move, SaveSlot, Settings } from '../../session/local/types';
import { buildMoveIndex } from '../logic/moveIndex';
import { nextParts, sevenSteps } from '../logic/sevenPicker';
import { autoplaySeats, connect, virtualClock } from './autoplay';

/** A position: replay `actions` accepted actions of the seeded autoplay game; then `seat` is to play its 7. */
export interface SevenCase {
  settings: Settings;
  seed: number;
  botSeed: number;
  actions: number;
  seat: number;
  splits: number;
}

const nullSlot: SaveSlot = { read: () => null, write: () => {}, clear: () => {} };

/** Plays the seeded autoplay game, calling `at` whenever a seat is to play with a 7 in hand. Stops when `at` returns true. */
async function walk(settings: Settings, seed: number, botSeed: number, at: (s: LocalSession, seat: number, actions: number) => boolean) {
  const clock = virtualClock();
  const session = createLocalSession({ settings, seed, botSeed, seats: autoplaySeats(settings), open: false, dev: true }, { clock, slot: nullSlot });
  const { queue } = connect(session, async () => {});
  session.idle();
  let actions = 0;
  const off = session.subscribe(() => void actions++);
  for (let guard = 0; guard < 100_000; guard++) {
    while (queue.busy()) await Promise.resolve();
    const v = session.view(0);
    if (v.phase === 'play' && !v.result) {
      const seat = v.turn.seat;
      const hand = session.view(seat).hands[seat];
      if (Array.isArray(hand) && hand.some((c) => c.rank === '7') && at(session, seat, actions)) break;
    }
    if (!clock.runNext()) break;
  }
  off();
  session.stop();
  return session;
}

/** The 7 with the most legal splits over `games` seeded autoplay games (seeds from `firstSeed`). */
export async function findWorstSeven(settings: Settings, games: number, firstSeed: number): Promise<SevenCase> {
  let best: SevenCase | null = null;
  for (let g = 0; g < games; g++) {
    const seed = firstSeed + g;
    const botSeed = seed * 7 + 1;
    let last = -1;
    await walk(settings, seed, botSeed, (s, seat, actions) => {
      if (actions === last) return false;
      last = actions;
      const splits = s.legalMoves(seat).filter((m) => m.type === 'split7').length;
      if (!best || splits > best.splits) best = { settings, seed, botSeed, actions, seat, splits };
      return false;
    });
  }
  if (!best) throw new Error('no 7 was ever played');
  return best;
}

/** Replays to the case's position. */
export async function reachCase(c: SevenCase): Promise<LocalSession> {
  let found: LocalSession | null = null;
  await walk(c.settings, c.seed, c.botSeed, (s, _seat, actions) => {
    if (actions !== c.actions) return false;
    found = s;
    return true;
  });
  if (!found) throw new Error('case not reached');
  return found;
}

export interface SevenTiming {
  splits: number;
  /** listLegalMoves through the session (the engine's own cost; not the picker's). */
  legalMs: number;
  /** One picker tap: nextParts over the splits, then each first marble's sevenSteps (the Q7 measure). */
  pickerMs: number;
}

/** Times one 7-picker tap at the case's position. `now` is performance.now in the app. */
export function timeSeven(session: LocalSession, seat: number, now: () => number): SevenTiming {
  const t0 = now();
  const legal: Move[] = session.legalMoves(seat);
  const t1 = now();
  const seven = legal.find((m) => m.type === 'split7')!;
  const ix = buildMoveIndex(legal, (m) => session.preview(seat, m));
  const t2 = now();
  const first = nextParts(legal, seven.cardId, []);
  for (const marble of new Set(first.map((p) => p.marbleId))) sevenSteps(legal, seven.cardId, [], ix.preview).filter((x) => x.marbleId === marble);
  const t3 = now();
  return { splits: legal.filter((m) => m.type === 'split7').length, legalMs: t1 - t0, pickerMs: t3 - t2 };
}

/** Median of the picker time over `runs` runs (Q7: median of 5). */
export function medianSeven(session: LocalSession, seat: number, now: () => number, runs = 5): SevenTiming & { runs: number[] } {
  const all = Array.from({ length: runs }, () => timeSeven(session, seat, now));
  const ms = all.map((t) => t.pickerMs).sort((a, b) => a - b);
  const legal = all.map((t) => t.legalMs).sort((a, b) => a - b);
  return { splits: all[0]!.splits, legalMs: legal[Math.floor(runs / 2)]!, pickerMs: ms[Math.floor(runs / 2)]!, runs: all.map((t) => t.pickerMs) };
}
