// Task 4.1: lobby codes, join rate limits and one active game per player (phase-4-online §4.1, §4.2, §9; Q6, Q12).
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import * as activeMod from '../src/server/directory/active';
import { canCreate, type ActiveGame } from '../src/server/directory/active';
import * as codesMod from '../src/server/directory/codes';
import { CODE_ALPHABET, allocateCode, normalizeCode, resolveJoin } from '../src/server/directory/codes';
import * as directoryMod from '../src/server/directory/directory';
import * as identityMod from '../src/server/directory/identity';
import { CREATE_LIMIT, JOIN_LIMIT, take, takeAll, type Bucket } from '../src/server/directory/rateLimit';
import * as rateLimitMod from '../src/server/directory/rateLimit';
import { createDirectory } from '../src/server/directory/directory';
import { MemoryStore } from './helpers/roomRig';

/** A deterministic uint32 source. */
const seq = (...n: number[]) => {
  let i = 0;
  return () => n[i++ % n.length]!;
};

describe('Q6: codes', () => {
  it('Q6: allocated codes use only the 24 letters and never a taken code', () => {
    expect(CODE_ALPHABET).toBe('ABCDEFGHJKLMNPQRSTUVWXYZ');
    expect(CODE_ALPHABET).toHaveLength(24);
    expect(CODE_ALPHABET).not.toMatch(/[IO]/);
    const rng = createSeededRng(12345);
    const random = () => Math.floor(rng.next() * 2 ** 32);
    const taken = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const c = allocateCode(taken, random);
      expect(c).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
      expect(taken.has(c)).toBe(false);
      taken.add(c);
    }
    // The first draw is taken, so the next draw is used: random()%24 → A,A,A,A then B,B,B,B.
    expect(allocateCode(new Set(['AAAA']), seq(0, 0, 0, 0, 1, 1, 1, 1))).toBe('BBBB');
    // A value near 2^32 isn't biased toward the first letters: it is redrawn, not wrapped.
    expect(allocateCode(new Set(), seq(0xffffffff, 24, 24, 24, 24))).toBe('AAAA');
    // Nothing free → an error, not a loop.
    expect(() => allocateCode({ has: () => true } as unknown as ReadonlySet<string>, seq(0))).toThrow();
  });

  it('Q6: normalizeCode accepts i and o and uppercases', () => {
    expect(normalizeCode('kqwz')).toBe('KQWZ');
    expect(normalizeCode(' KqWz ')).toBe('KQWZ');
    expect(normalizeCode('ioio')).toBe('IOIO');
    expect(normalizeCode('KQW')).toBeNull();
    expect(normalizeCode('KQWZZ')).toBeNull();
    expect(normalizeCode('KQW1')).toBeNull();
    expect(normalizeCode('')).toBeNull();
  });

  it('§4.2: unknown code gives unknown', () => {
    const live = new Set(['KQWZ']);
    expect(resolveJoin('kqwz', live)).toEqual({ ok: true, code: 'KQWZ' });
    expect(resolveJoin('ABCD', live)).toEqual({ ok: false, error: 'unknown' });
    expect(resolveJoin('12', live)).toEqual({ ok: false, error: 'unknown' });
  });
});

describe('§9: rate limits', () => {
  it('§9: the 11th join in a minute is rateLimited per token and per IP', () => {
    // One bucket, 10 joins at once, the 11th refused, and one more allowed 6 s later.
    let b: Bucket | null = null;
    for (let i = 1; i <= 10; i++) {
      const r = take(b, 1_000, JOIN_LIMIT.perMs, JOIN_LIMIT.burst);
      expect(r.ok, `join ${i}`).toBe(true);
      b = r.b;
    }
    expect(take(b, 1_000, JOIN_LIMIT.perMs, JOIN_LIMIT.burst).ok).toBe(false);
    expect(take(b, 1_000 + 5_999, JOIN_LIMIT.perMs, JOIN_LIMIT.burst).ok).toBe(false);
    expect(take(b, 1_000 + 6_000, JOIN_LIMIT.perMs, JOIN_LIMIT.burst).ok).toBe(true);
    // Both keys are checked: many tokens from one IP, and one token from many IPs, both run dry.
    let buckets = new Map<string, Bucket>();
    const join = (token: string, ip: string, now: number) => {
      const r = takeAll(buckets, [`join:t:${token}`, `join:ip:${ip}`], now, JOIN_LIMIT);
      for (const [k, v] of r.put) buckets = new Map(buckets).set(k, v);
      return r.ok;
    };
    for (let i = 0; i < 10; i++) expect(join(`t${i}`, '1.1.1.1', 0)).toBe(true); // 10 tokens, one IP
    expect(join('t99', '1.1.1.1', 0)).toBe(false); // IP is dry
    expect(join('t99', '2.2.2.2', 0)).toBe(true); // a fresh token and IP are fine
    for (let i = 0; i < 9; i++) expect(join('t99', `9.9.9.${i}`, 0)).toBe(true); // 10 tries on one token
    expect(join('t99', '8.8.8.8', 0)).toBe(false); // token is dry
    // A refused attempt doesn't spend the other key's allowance.
    expect(buckets.get('join:ip:8.8.8.8')).toBeUndefined();
  });

  it('§9: the 4th lobby in an hour is rateLimited', () => {
    let b: Bucket | null = null;
    for (let i = 0; i < 3; i++) {
      const r = take(b, i * 60_000, CREATE_LIMIT.perMs, CREATE_LIMIT.burst);
      expect(r.ok).toBe(true);
      b = r.b;
    }
    expect(take(b, 3 * 60_000, CREATE_LIMIT.perMs, CREATE_LIMIT.burst).ok).toBe(false);
    expect(take(b, 59 * 60_000, CREATE_LIMIT.perMs, CREATE_LIMIT.burst).ok).toBe(true); // refilled by then
  });
});

describe('Q12: one active game', () => {
  it('Q12: create while in an active game returns otherGame', () => {
    const lobby: ActiveGame = { code: 'KQWZ', mode: null, phase: 'lobby' };
    const game: ActiveGame = { code: 'KQWZ', mode: '2v2', phase: 'game' };
    const ended: ActiveGame = { code: 'KQWZ', mode: '2v2', phase: 'ended' };
    expect(canCreate(null)).toBe('ok');
    expect(canCreate(lobby)).toBe('otherGame');
    expect(canCreate(game)).toBe('otherGame');
    expect(canCreate(ended)).toBe('ok'); // an ended game is only a notice (§7.3)
  });
});

describe('§9: no listing', () => {
  it('§9: there is no function or route that lists codes (Directory exports checked)', () => {
    const names = [codesMod, activeMod, rateLimitMod, identityMod, directoryMod].flatMap((m) => Object.keys(m));
    expect(names.filter((n) => /^(list|enumerate|every|getAll)|^all(Codes|Games|Rooms)|Codes$|Games$/i.test(n))).toEqual([]);
    // The Directory object itself has none either.
    const d = createDirectory({ store: new MemoryStore(), clock: { now: () => 0 }, random: () => 0 });
    expect(Object.keys(d).filter((n) => /list|all|codes|games/i.test(n))).toEqual([]);
  });
});
