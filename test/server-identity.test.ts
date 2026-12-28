// Task 3.1: the Directory's identity rules (R-3.4 v1.3, C-170–C-173; phase-4-online §3, §9).
import { describe, expect, it } from 'vitest';
import { ID_LIMIT, hello, helloColor, verify, type HelloReq, type PlayerRec } from '../src/server/directory/identity';
import { createDirectory } from '../src/server/directory/directory';
import { MemoryStore } from './helpers/roomRig';

const rec = (tokenHash: string, name = 'Ann', confirmedAt = 1): PlayerRec => ({ tokenHash, name, confirmedAt });
const req = (o: Partial<HelloReq> = {}): HelloReq => ({ playerId: '#0042', tokenHash: 'h-a', name: 'Ann', confirmed: false, ...o });
const none = new Map<string, PlayerRec>();
/** Always picks #0007 first, then #0008, … so a test can name the ID it expects. */
const counter = (from: number) => {
  let n = from;
  return () => n++;
};

describe('R-3.4: hello', () => {
  it('R-3.4: a free #NNNN is confirmed and stored with the hash', () => {
    const r = hello(none, req(), 500, counter(0));
    expect(r.res).toEqual({ ok: true, playerId: '#0042', changed: false });
    expect(r.put).toEqual(['#0042', { tokenHash: 'h-a', name: 'Ann', confirmedAt: 500 }]);
  });

  it('R-3.4: an unconfirmed ID owned by another token gets a new free ID (changed: true)', () => {
    const players = new Map([['#0042', rec('h-other')], ['#0007', rec('h-x')]]);
    const r = hello(players, req(), 500, counter(7)); // random() % 10000 → 7 (taken), then 8 (free)
    expect(r.res).toEqual({ ok: true, playerId: '#0008', changed: true });
    expect(r.put).toEqual(['#0008', { tokenHash: 'h-a', name: 'Ann', confirmedAt: 500 }]);
    // The new ID is never one that is already owned.
    expect(players.has('#0008')).toBe(false);
  });

  it('R-3.4: a confirmed ID with the wrong token is refused badToken and never reassigned', () => {
    const players = new Map([['#0042', rec('h-other')]]);
    const r = hello(players, req({ confirmed: true }), 500, counter(0));
    expect(r.res).toEqual({ ok: false, error: 'badToken' });
    expect(r.put).toBeNull();
  });

  it('R-3.4: the same token and ID confirm again with changed: false', () => {
    const players = new Map([['#0042', rec('h-a', 'Ann', 100)]]);
    for (const confirmed of [false, true]) {
      const r = hello(players, req({ confirmed }), 500, counter(0));
      expect(r.res).toEqual({ ok: true, playerId: '#0042', changed: false });
      expect(r.put?.[1].confirmedAt).toBe(100); // first confirmation time is kept
    }
  });

  it('§3: past 9,000 IDs a new ID is refused idSpaceFull', () => {
    const full = new Map<string, PlayerRec>();
    for (let i = 0; i < ID_LIMIT; i++) full.set(`#${String(i + 1000).padStart(4, '0')}`, rec(`h${i}`));
    expect(ID_LIMIT).toBe(9000);
    expect(full.size).toBe(9000);
    // A free ID is refused too, and so is a collision that needs a new ID.
    expect(hello(full, req({ playerId: '#0042' }), 1, counter(0)).res).toEqual({ ok: false, error: 'idSpaceFull' });
    expect(hello(full, req({ playerId: '#1000' }), 1, counter(0)).res).toEqual({ ok: false, error: 'idSpaceFull' });
    // Someone who already has an ID is still served.
    expect(hello(full, req({ playerId: '#1000', tokenHash: 'h0' }), 1, counter(0)).res).toMatchObject({ ok: true });
    // One under the limit still allows a new ID.
    full.delete('#1000');
    expect(hello(full, req({ playerId: '#0042' }), 1, counter(0)).res).toMatchObject({ ok: true });
  });

  it('C-172: hello updates the stored name', () => {
    const players = new Map([['#0042', rec('h-a', 'Ann')]]);
    const r = hello(players, req({ name: 'Annie' }), 500, counter(0));
    expect(r.put?.[1].name).toBe('Annie');
  });

  it('C-173: two IDs may share a name', () => {
    const players = new Map([['#0042', rec('h-a', 'Ann')]]);
    const r = hello(players, req({ playerId: '#0043', tokenHash: 'h-b', name: 'Ann' }), 500, counter(0));
    expect(r.res).toEqual({ ok: true, playerId: '#0043', changed: false });
  });

  it('§9: verify is false for a wrong token', () => {
    const players = new Map([['#0042', rec('h-a')]]);
    expect(verify(players, '#0042', 'h-a')).toBe(true);
    expect(verify(players, '#0042', 'h-b')).toBe(false);
    expect(verify(players, '#0042', '')).toBe(false);
    expect(verify(players, '#0099', 'h-a')).toBe(false);
  });
});

describe('R-3.4: the Directory over a store', () => {
  it('R-3.4: hello persists across a restart, and a new ID is kept in the store', () => {
    const store = new MemoryStore();
    const d1 = createDirectory({ store, clock: { now: () => 10 }, random: counter(7) });
    expect(d1.hello(req({ playerId: '#0042', tokenHash: 'h-owner' }))).toEqual({ ok: true, playerId: '#0042', changed: false });
    // A woken Directory sees the same players.
    const d2 = createDirectory({ store, clock: { now: () => 20 }, random: counter(7) });
    expect(d2.verify('#0042', 'h-owner')).toBe(true);
    expect(d2.hello(req({ playerId: '#0042', tokenHash: 'h-new' }))).toEqual({ ok: true, playerId: '#0007', changed: true });
    expect(d2.verify('#0007', 'h-new')).toBe(true);
    expect(d2.verify('#0042', 'h-new')).toBe(false);
    // The stored record holds a hash, never a raw token.
    expect(JSON.stringify([...store.data])).not.toMatch(/token":/);
  });
});

describe('Q12 (leaderboard, changed 2026-12-09): the hello colour', () => {
  it('Q12: missing → keep, null → clear, a known colour → that colour, anything else → bad request', () => {
    expect(helloColor(undefined)).toEqual({ ok: true, color: undefined });
    expect(helloColor(null)).toEqual({ ok: true, color: null });
    expect(helloColor('Royal')).toEqual({ ok: true, color: 'Royal' });
    expect(helloColor('Blue')).toEqual({ ok: false });
    expect(helloColor(3)).toEqual({ ok: false });
  });

  it('Q12: hello stores the colour on the owner’s record, keeps it when none is sent, and clears it on null', () => {
    const own: PlayerRec = { tokenHash: 'h', name: 'A', confirmedAt: 1, color: 'Lime' };
    const players = new Map([['#0001', own]]);
    const base = { playerId: '#0001', tokenHash: 'h', name: 'A', confirmed: true };
    expect(hello(players, base, 2, () => 0).put![1].color).toBe('Lime');
    expect(hello(players, { ...base, color: 'Cyan' }, 2, () => 0).put![1].color).toBe('Cyan');
    expect(hello(players, { ...base, color: null }, 2, () => 0).put![1]).not.toHaveProperty('color');
    expect(hello(new Map(), { ...base, color: 'Red' }, 2, () => 0).put![1].color).toBe('Red');
  });

  it('R-3.4, Q12: a clash that gets a new ID keeps the colour sent with it', () => {
    const players = new Map<string, PlayerRec>([['#0001', { tokenHash: 'other', name: 'X', confirmedAt: 1 }]]);
    const r = hello(players, { playerId: '#0001', tokenHash: 'h', name: 'A', confirmed: false, color: 'Brown' }, 2, () => 5);
    expect(r.put![0]).not.toBe('#0001');
    expect(r.put![1]).toMatchObject({ tokenHash: 'h', color: 'Brown' });
  });
});

