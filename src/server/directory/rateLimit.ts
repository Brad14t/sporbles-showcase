// Token buckets (phase-4-online §9): join tries per device token and per IP, lobbies per device.
// Pure: the Directory stores the buckets and passes the time in.

/** `tokens` is how many are left at time `at` (ms). A missing bucket is a full one. */
export interface Bucket {
  tokens: number;
  at: number;
}

export interface Limit {
  /** Milliseconds to earn one token back. */
  perMs: number;
  burst: number;
}

/** §9: 10 join tries a minute. */
export const JOIN_LIMIT: Limit = { perMs: 6_000, burst: 10 };
/** R3 finding 3: 20 hellos a minute per IP (a phone says hello once per launch; a private game needs little). */
export const HELLO_LIMIT: Limit = { perMs: 3_000, burst: 20 };
/** §9: 3 lobbies an hour per device. */
export const CREATE_LIMIT: Limit = { perMs: 1_200_000, burst: 3 };

export function take(b: Bucket | null, now: number, perMs: number, burst: number): { ok: boolean; b: Bucket } {
  const before = b === null ? burst : Math.min(burst, b.tokens + Math.max(0, now - b.at) / perMs);
  if (before >= 1) return { ok: true, b: { tokens: before - 1, at: now } };
  return { ok: false, b: { tokens: before, at: now } };
}

/**
 * One attempt that must pass every key's bucket (e.g. the token's and the IP's). Nothing is spent unless all pass,
 * so a refused try doesn't drain the other keys' allowance. `put` lists the buckets to store.
 */
export function takeAll(buckets: ReadonlyMap<string, Bucket>, keys: readonly string[], now: number, limit: Limit): { ok: boolean; put: [string, Bucket][] } {
  const next = keys.map((k) => [k, take(buckets.get(k) ?? null, now, limit.perMs, limit.burst)] as const);
  if (next.some(([, r]) => !r.ok)) return { ok: false, put: [] };
  return { ok: true, put: next.map(([k, r]) => [k, r.b]) };
}
