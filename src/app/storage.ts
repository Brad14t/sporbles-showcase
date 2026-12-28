import type { BotLevel } from '../session/local/types';
// Versioned local storage that never throws on bad data (phase-3-ui §3.5; plan Review Focus 5).
export const KEYS = { profile: 'sporbles.profile', settings: 'sporbles.settings', savedGame: 'sporbles.savedGame', onlineGame: 'sporbles.onlineGame', updating: 'sporbles.updating', leaderboard: 'sporbles.leaderboard', botLevel: 'sporbles.botLevel' } as const;

/** Missing, unparseable, wrong-version or rejected-by-parse data all load as null. */
export function load<T>(store: Storage, key: string, version: number, parse: (x: unknown) => T | null): T | null {
  try {
    const raw = store.getItem(key);
    if (raw === null) return null;
    const box: unknown = JSON.parse(raw);
    if (typeof box !== 'object' || box === null || (box as { version?: unknown }).version !== version) return null;
    return parse((box as { value?: unknown }).value);
  } catch {
    return null;
  }
}

/** Deletes a key; a blocked store is ignored. */
export function remove(store: Storage, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // Storage disabled: nothing to do.
  }
}

/** Writes { version, value }. A full or blocked store is ignored rather than crashing the app. */
export function save<T>(store: Storage, key: string, version: number, value: T): void {
  try {
    store.setItem(key, JSON.stringify({ version, value }));
  } catch {
    // Storage full or disabled: nothing to do.
  }
}

/** The saved local game's slot, handed to the session (R1: the session never imports app code). */
export const SAVED_GAME_VERSION = 1;
export function savedGameSlot(store: Storage): { read(): unknown; write(value: unknown): void; clear(): void } {
  return {
    read: () => load(store, KEYS.savedGame, SAVED_GAME_VERSION, (x) => x ?? null),
    write: (value) => save(store, KEYS.savedGame, SAVED_GAME_VERSION, value),
    clear: () => remove(store, KEYS.savedGame),
  };
}

/**
 * §7.4: the phone keeps only the online game's code and mode: no seed, state or actions. /api/me (the Directory) is the truth;
 * this lets the Rejoin box show at once, offline, on start-up.
 */
export const ONLINE_GAME_VERSION = 1;
export interface OnlineGameSlot {
  code: string;
  mode: string | null;
}
export function parseOnlineGame(x: unknown): OnlineGameSlot | null {
  if (typeof x !== 'object' || x === null) return null;
  const { code, mode } = x as { code?: unknown; mode?: unknown };
  if (typeof code !== 'string' || !/^[A-Z]{4}$/.test(code)) return null;
  return { code, mode: typeof mode === 'string' ? mode : null };
}
export function onlineGameSlot(store: Storage): { read(): OnlineGameSlot | null; write(v: OnlineGameSlot): void; clear(): void } {
  return {
    read: () => load(store, KEYS.onlineGame, ONLINE_GAME_VERSION, parseOnlineGame),
    // Only these two fields are ever written (§7.4), whatever the caller passes.
    write: (v) => save(store, KEYS.onlineGame, ONLINE_GAME_VERSION, { code: v.code, mode: v.mode }),
    clear: () => remove(store, KEYS.onlineGame),
  };
}

/** §7.6: set just before an "update required" reload, so the app rejoins this room when it starts again. Read once. */
export function takeUpdatingRoom(store: Storage): string | null {
  const v = load(store, KEYS.updating, 1, (x) => (typeof x === 'string' && /^[A-Z]{4}$/.test(x) ? x : null));
  remove(store, KEYS.updating);
  return v;
}
export function setUpdatingRoom(store: Storage, code: string): void {
  save(store, KEYS.updating, 1, code);
}

/** bot-levels §5: the phone remembers the last Play vs AI level. Anything but a known level reads as none. */
export const BOT_LEVEL_VERSION = 1;
const LEVELS: readonly string[] = ['easy', 'medium', 'hard', 'impossible'];
export function botLevelSlot(store: Storage): { read(): BotLevel | null; write(v: BotLevel): void } {
  return {
    read: () => load(store, KEYS.botLevel, BOT_LEVEL_VERSION, (x) => (typeof x === 'string' && LEVELS.includes(x) ? (x as BotLevel) : null)),
    write: (v) => save(store, KEYS.botLevel, BOT_LEVEL_VERSION, v),
  };
}
