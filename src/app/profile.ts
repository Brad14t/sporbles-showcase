// Local player profile (R-3.4, C-170–C-173; phase-3-ui Q13: Phase 3 makes the #NNNN id on the device).
import { KEYS, load, save } from './storage';

export interface Profile {
  playerId: string;
  name: string;
  /** The device's secret (R-3.4, phase-4-online §3): 128 random bits as 32 hex chars. It never shows on screen. */
  token: string;
  /** The server has confirmed this ID. Until then it is provisional and may change once (R-3.4 v1.3). */
  confirmed: boolean;
}

const VERSION = 1;
/** DESIGN 01 name input: maxlength 16. */
export const NAME_MAX = 16;

const TOKEN_RE = /^[0-9a-f]{32}$/;

/** 128 random bits as hex. */
function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** An older profile has no token or confirmed flag; it gets them in loadOrCreateProfile (token '' until then). */
function parseProfile(x: unknown): Profile | null {
  if (typeof x !== 'object' || x === null) return null;
  const { playerId, name, token, confirmed } = x as { playerId?: unknown; name?: unknown; token?: unknown; confirmed?: unknown };
  if (typeof playerId !== 'string' || !/^#\d{4}$/.test(playerId) || typeof name !== 'string') return null;
  return { playerId, name: name.slice(0, NAME_MAX), token: typeof token === 'string' && TOKEN_RE.test(token) ? token : '', confirmed: confirmed === true };
}

/** C-170: the first open makes and saves a #NNNN id with an empty name; later opens return the saved one. */
export function loadOrCreateProfile(store: Storage, rand: () => number): Profile {
  const saved = load(store, KEYS.profile, VERSION, parseProfile);
  if (saved?.token) return saved;
  // An older profile keeps its ID and name and gets a token; a missing or corrupt one starts fresh.
  const n = Math.min(9999, Math.floor(rand() * 10000));
  const profile: Profile = saved
    ? { ...saved, token: newToken() }
    : { playerId: `#${String(n).padStart(4, '0')}`, name: '', token: newToken(), confirmed: false };
  save(store, KEYS.profile, VERSION, profile);
  return profile;
}

/** The saved profile, as loadOrCreateProfile left it. Only call after it has run once. */
export function loadProfile(store: Storage): Profile {
  const p = load(store, KEYS.profile, VERSION, parseProfile);
  if (!p?.token) throw new Error('loadProfile: no profile yet');
  return p;
}

export function saveProfile(store: Storage, p: Profile): void {
  save(store, KEYS.profile, VERSION, p);
}

/** C-172: the name can change any time; the id never does (C-173). */
export function setName(store: Storage, p: Profile, name: string): Profile {
  const next: Profile = { ...p, name: name.slice(0, NAME_MAX) };
  save(store, KEYS.profile, VERSION, next);
  return next;
}

/** C-171 (RULES v1.1): Settings shows only the id line; the name lives on the Main Menu. */
export function profileFooter(p: Profile): string {
  return `Player ID ${p.playerId}`;
}
