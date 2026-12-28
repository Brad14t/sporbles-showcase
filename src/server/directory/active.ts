// The active-game index (phase-4-online §4.1, §7.3; Q12): one active online lobby or game per player.
import type { Mode } from '../../engine/index';

export interface ActiveGame {
  code: string;
  mode: Mode | null;
  /** 'lobby' and 'game' are the player's open seat; 'ended' is only the "ended while you were away" notice (§7.5). */
  phase: 'lobby' | 'game' | 'ended';
  /** Q17: a rematch was made and has not begun: the Rejoin box says "Rematch started". */
  rematch?: true;
}

/** Q12: creating while in a lobby or a game is refused (the app asks first). An ended game is only a notice. */
export function canCreate(active: ActiveGame | null): 'ok' | 'otherGame' {
  return active !== null && active.phase !== 'ended' ? 'otherGame' : 'ok';
}
