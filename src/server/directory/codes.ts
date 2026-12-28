// Lobby codes (phase-4-online §4.1, §4.2; Q6). 4 letters, A–Z without I and O: 24⁴ ≈ 330,000 codes.
import type { JoinError } from '../../shared/protocol';

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LEN = 4;
const LIMIT = Math.floor(2 ** 32 / CODE_ALPHABET.length) * CODE_ALPHABET.length; // redraw above this: no modulo bias

/** A fresh code that isn't in `taken`. `random` is a uint32 source (injected, never the global random). */
export function allocateCode(taken: ReadonlySet<string>, random: () => number): string {
  const letter = (): string => {
    let r = random();
    while (r >= LIMIT) r = random();
    return CODE_ALPHABET[r % CODE_ALPHABET.length]!;
  };
  for (let attempt = 0; attempt < 1000; attempt++) {
    let code = '';
    for (let i = 0; i < LEN; i++) code += letter();
    if (!taken.has(code)) return code;
  }
  throw new Error('allocateCode: no free code');
}

/** What a player may type: any 4 letters in any case, `I` and `O` included (Q6). Anything else is null. */
export function normalizeCode(input: string): string | null {
  const s = input.trim().toUpperCase();
  return /^[A-Z]{4}$/.test(s) ? s : null;
}

/** §4.2: a code that isn't well-formed or isn't live is "unknown". Whether the room is full, started or closed is the room's call. */
export function resolveJoin(input: string, live: ReadonlySet<string>): { ok: true; code: string } | { ok: false; error: JoinError } {
  const code = normalizeCode(input);
  return code !== null && live.has(code) ? { ok: true, code } : { ok: false, error: 'unknown' };
}
