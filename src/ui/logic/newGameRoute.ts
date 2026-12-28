// Dev-only new-game route (phase-3-ui §3.2): #/new?n=6&mode=3v3&timer=30&homeLock=1&seed=42&open=1.
// Pure. Every §0 setting, the seed, open table and autoplay; anything else is an error, never a guess.
import type { Mode, Settings } from '../../session/local/types';

/** R-3.1: the modes each player count may play (the engine's table; a test keeps them equal). */
export const MODES_BY_COUNT: Record<number, readonly Mode[]> = {
  3: ['FFA'],
  4: ['2v2'],
  5: ['FFA'],
  6: ['2v2v2', '3v3', 'FFA'],
  7: ['FFA'],
  8: ['FFA'],
};

export interface NewGame {
  settings: Settings;
  /** null: none given, the caller draws one. */
  seed: number | null;
  /** One tester plays every seat (§3.3). */
  open: boolean;
  /** Every seat an Easy bot (Task 4.5). */
  autoplay: boolean;
  /** The human is one or two moves from winning, to reach Game over quickly (R4). Never saved. */
  nearEnd: boolean;
}

const KEYS = ['n', 'mode', 'timer', 'teammateControl', 'homeLock', 'openHands', 'seed', 'open', 'autoplay', 'nearEnd'];

export function parseNewGame(query: string): NewGame | { error: string } {
  const q = new URLSearchParams(query.replace(/^\?/, ''));
  for (const k of q.keys()) if (!KEYS.includes(k)) return { error: `unknown option "${k}"` };

  const n = Number(q.get('n'));
  if (!q.has('n') || !Number.isInteger(n) || !MODES_BY_COUNT[n]) return { error: 'n must be 3–8' };
  const allowed = MODES_BY_COUNT[n]!;
  const mode = (q.get('mode') ?? allowed[0]!) as Mode;
  if (!allowed.includes(mode)) return { error: `mode ${mode} is not allowed for ${n} players (R-3.1)` };

  const flag = (k: string): boolean | null => {
    const v = q.get(k);
    return v === null || v === '0' ? false : v === '1' ? true : null;
  };
  const flags = { teammateControl: flag('teammateControl'), homeLock: flag('homeLock'), openHands: flag('openHands'), open: flag('open'), autoplay: flag('autoplay'), nearEnd: flag('nearEnd') };
  for (const [k, v] of Object.entries(flags)) if (v === null) return { error: `${k} must be 0 or 1` };

  let turnTimerSeconds: number | null = null;
  if (q.has('timer')) {
    const t = Number(q.get('timer'));
    // Blake, 2026-12-04: at least 5 s, so Easy bots (min(800 ms, timer / 4) + pass stagger) never time out.
    if (!Number.isInteger(t) || t < 5) return { error: 'timer must be a whole number of seconds, 5 or more' };
    turnTimerSeconds = t;
  }

  let seed: number | null = null;
  if (q.has('seed')) {
    const s = Number(q.get('seed'));
    if (!Number.isInteger(s) || s < 0 || s > 0xffffffff) return { error: 'seed must be a whole number' };
    seed = s;
  }
  if (flags.nearEnd && flags.autoplay) return { error: 'nearEnd and autoplay can’t both be on' };
  if (flags.open && flags.autoplay) return { error: 'open and autoplay can’t both be on' };

  return {
    settings: { playerCount: n, mode, teammateControl: !!flags.teammateControl, homeLock: !!flags.homeLock, openHands: !!flags.openHands, turnTimerSeconds },
    seed,
    open: !!flags.open,
    autoplay: !!flags.autoplay,
    nearEnd: !!flags.nearEnd,
  };
}
