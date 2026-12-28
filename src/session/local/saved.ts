// Shape check for a saved local game (phase-3-ui §3.5; plan Review Focus 5). Pure.
// Anything that isn't exactly a SavedGame gives null; the engine still judges each action on replay.
import type { Settings } from '../../engine/index';
import { isBotLevel } from '../../bots/decide';
import { COLORS } from '../../lobby/colorFight';
import type { SavedGame, SeatInfo, SessionAction } from './types';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const isStr = (x: unknown): x is string => typeof x === 'string';

const MODES: readonly string[] = ['FFA', '2v2', '2v2v2', '3v3'];

function isSettings(x: unknown): x is Settings {
  return (
    isObj(x) &&
    isInt(x.playerCount) &&
    isStr(x.mode) &&
    MODES.includes(x.mode) &&
    typeof x.teammateControl === 'boolean' &&
    typeof x.homeLock === 'boolean' &&
    typeof x.openHands === 'boolean' &&
    (x.turnTimerSeconds === null || isInt(x.turnTimerSeconds))
  );
}

function isSeat(x: unknown, i: number): x is SeatInfo {
  return (
    isObj(x) &&
    x.seat === i &&
    isStr(x.name) &&
    isStr(x.color) &&
    (COLORS as readonly string[]).includes(x.color) &&
    (x.controller === 'human' || x.controller === 'bot') &&
    (x.team === null || isInt(x.team))
  );
}

function isAction(x: unknown): x is SessionAction {
  if (!isObj(x)) return false;
  switch (x.kind) {
    case 'move':
      return isObj(x.move) && isStr(x.move.type) && isStr(x.move.cardId);
    case 'discard':
    case 'pass':
      return isStr(x.cardId);
    case 'timeout':
      return true;
    default:
      return false;
  }
}

/** `dev: false` (a production build) reads any saved open table as off, so a hand-edited save can't show other hands (R-5.4). */
export function parseSavedGame(x: unknown, opts: { dev: boolean } = { dev: true }): SavedGame | null {
  if (!isObj(x) || x.version !== 1 || !isSettings(x.settings)) return null;
  if (!isInt(x.seed) || !isInt(x.botSeed) || typeof x.bot !== 'boolean' || typeof x.open !== 'boolean' || typeof x.dev !== 'boolean') return null;
  const { seats, actions } = x;
  if (!Array.isArray(seats) || seats.length !== x.settings.playerCount || !seats.every(isSeat)) return null;
  if (!Array.isArray(actions)) return null;
  const n = seats.length;
  const ok = actions.every((a: unknown) => isObj(a) && isInt(a.seat) && a.seat >= 0 && a.seat < n && isAction(a.action));
  if (!ok) return null;
  // C-182 (2026-12-05): saves from before the collusion record have none; a bad one is dropped, not the game.
  const c = x.collusion;
  const collusion = isObj(c) && isInt(c.round) && Array.isArray(c.started) && c.started.every((s: unknown) => isInt(s) && (s as number) >= 0 && (s as number) < n) ? { round: c.round as number, started: c.started as number[] } : null;
  // bot-levels §5: saves from before levels have none, and an unknown level (a newer build's) plays Easy.
  const botLevel = isBotLevel(x.botLevel) ? x.botLevel : 'easy';
  return { ...(x as unknown as SavedGame), open: opts.dev ? (x.open as boolean) : false, collusion, botLevel };
}
