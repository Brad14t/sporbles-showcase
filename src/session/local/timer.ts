// The turn timer's length (phase-3-ui §3.4; C-163, C-174, C-175). Who is due lives in src/shared/due.ts (the server uses it too).
import type { Settings } from '../../engine/index';

export { dueSeats, type Due, type DueShape } from '../../shared/due';

/** TURN_TIMER in ms, or null when OFF (RULES §0). */
export function timerMs(settings: Settings): number | null {
  return settings.turnTimerSeconds === null ? null : settings.turnTimerSeconds * 1000;
}
