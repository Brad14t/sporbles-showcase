// Pure state updates shared by listing (7 splits) and applying moves.
import type { BoardView, Location } from './types';

export function setLocation<S extends BoardView>(s: S, marbleId: string, loc: Location): S {
  return { ...s, marbles: s.marbles.map((m) => (m.id === marbleId ? { ...m, loc } : m)) };
}

/** R-7.7: a killed marble goes back to its owner's base. */
export function kill<S extends BoardView>(s: S, marbleId: string): S {
  return setLocation(s, marbleId, { kind: 'base' });
}

/** Structural equality for plain JSON values (moves sent by clients may order keys differently). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    // Arrays compare entry by entry; an undefined entry is a real entry, not an absent key.
    return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  }
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
