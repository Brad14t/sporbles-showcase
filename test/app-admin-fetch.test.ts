// Backlog (later.md): the admin list was not fetched when the ID was confirmed while the board was already open.
// No DOM here, so the decision "fetch for which phone, when" is a pure key; the effect depends on it (L1, v1.1 §11.1).
import { describe, expect, it } from 'vitest';
import { adminListKey } from '../src/app/adminFetch';

const who = { playerId: '#0042', name: 'A', token: 'a'.repeat(32), confirmed: true };

describe('admin list fetch key (leaderboard L1 §11.1)', () => {
  it('lb L1: no key off the Leaderboard screen, or while the ID is not confirmed', () => {
    expect(adminListKey('01-main-menu', who)).toBeNull();
    expect(adminListKey('21-leaderboard', { ...who, confirmed: false })).toBeNull();
  });

  it('lb L1: an open board gets a new key when the ID is confirmed, so the list is fetched then', () => {
    const before = adminListKey('21-leaderboard', { ...who, confirmed: false });
    const after = adminListKey('21-leaderboard', who);
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
  });

  it('lb L1: the key follows the player id, so a changed ID fetches again, and an unchanged one does not', () => {
    const a = adminListKey('21-leaderboard', who);
    expect(adminListKey('21-leaderboard', { ...who, name: 'Renamed' })).toBe(a);
    expect(adminListKey('21-leaderboard', { ...who, playerId: '#0043' })).not.toBe(a);
  });
});
