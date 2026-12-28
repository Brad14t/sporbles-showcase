// When Easy bots act (bots-easy §6, phase-3-ui §3.3). Pure: the session owns the clock.
import type { Settings } from '../../engine/index';
import { timerMs } from './timer';

/** bots-easy §6: long enough to watch a bot's move. */
export const BOT_DELAY_MS = 800;
/** bots-easy Q4: pass picks lock in one by one. */
export const PASS_STAGGER_MS = 250;

/** bots-easy Q5: min(800 ms, timer / 4) with TURN_TIMER ON, so a bot never times out. */
export function botDelayMs(settings: Settings): number {
  const t = timerMs(settings);
  return t === null ? BOT_DELAY_MS : Math.min(BOT_DELAY_MS, t / 4);
}

/** bots-easy §6: play turns wait the delay; pass picks add 250 ms per bot (its order among the bot seats). */
export function botWaitMs(settings: Settings, phaseCode: 0 | 1, botIndex: number): number {
  return botDelayMs(settings) + (phaseCode === 0 ? PASS_STAGGER_MS * botIndex : 0);
}
