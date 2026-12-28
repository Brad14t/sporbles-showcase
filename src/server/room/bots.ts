// Bots in online games (online-bots §4.1, §4.2; R-15.5, R-6.2.1). Pure: no clock, storage or sockets. The Room turns
// due bot decisions into `botAct` jobs here, and one job into a SessionAction it applies through the game core, the
// same path as a person's move. A bot sees only its own SeatView (R-5.4).
import type { GameEvent, State } from '../../engine/index';
import { decide, type BotLevel } from '../../bots/decide';
import { botRng } from '../../bots/easy';
import { timerCap } from '../../shared/animation';
import type { Due } from '../../shared/due';
import type { SessionAction } from '../../session/local/types';
import { jobId, type Scheduled } from './jobs';

/** §4.2, Q9: the pause after every phone has finished its animations (Play vs AI uses 800 ms). */
export const BOT_DELAY_MS = 1_200;
/** R-6.2.1, bots-easy Q4: pass picks are 250 ms apart, by bot-seat order. */
export const BOT_PASS_STAGGER_MS = 250;

/** §4.2, bots-easy Q5: with TURN_TIMER on, min(1,200, timer ÷ 4), so a bot never times out. */
export const botDelay = (turnMs: number | null): number => (turnMs === null ? BOT_DELAY_MS : Math.min(BOT_DELAY_MS, turnMs / 4));

/**
 * §4.1, §4.2: one `botAct` per due bot decision that has none queued, at dueAt + timerCap(events) + botDelay, plus 250 ms
 * per earlier due bot seat in the pass phase. A person's decision never gets one. `now` is when the decision came due.
 */
export function botJobs(due: readonly Due[], events: readonly GameEvent[], botSeats: readonly number[], queued: readonly Scheduled[], turnMs: number | null, now: number): Scheduled[] {
  const have = new Set(queued.map((q) => jobId(q.job)));
  const base = now + timerCap(events) + botDelay(turnMs);
  const bots = due.filter((d) => botSeats.includes(d.seat)).sort((a, b) => a.seat - b.seat);
  const out: Scheduled[] = [];
  bots.forEach((d, i) => {
    const job = { kind: 'botAct' as const, key: d.key, seat: d.seat };
    if (have.has(jobId(job))) return;
    out.push({ at: base + (d.phaseCode === 0 ? BOT_PASS_STAGGER_MS * i : 0), job });
  });
  return out;
}

/**
 * §4.1: the bot's decision for `seat` at its level (bot-levels §3, R-15.5 v1.7), or null when nothing is due for it.
 * Same seed + position → same choice. Only the action leaves the Room (§3 "Never on a phone").
 */
export function botDecision(state: State, seat: number, botSeed: number, level: BotLevel = 'easy'): SessionAction | null {
  if (state.round.folded[seat]) return null;
  const phaseCode = state.phase === 'pass' ? 0 : 1;
  return decide(level, state, seat, botRng(botSeed, seat, state.round.number, state.turn.number, phaseCode));
}
