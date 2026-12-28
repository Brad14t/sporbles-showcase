// Task 9.1: the Directory as the Worker uses it: create a code, check a join, the active-game index (phase-4-online §4.1, §4.2, §7.3, §9; Q12).
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import { createDirectory, type Directory } from '../src/server/directory/directory';
import { MemoryStore } from './helpers/roomRig';

function dir(now = () => 1_000_000, store = new MemoryStore()): { d: Directory; store: MemoryStore } {
  const rng = createSeededRng(7);
  return { d: createDirectory({ store, clock: { now }, random: () => Math.floor(rng.next() * 2 ** 32) }), store };
}
const reg = (d: Directory, id: string, hash = `h${id}`) => d.hello({ playerId: id, tokenHash: hash, name: id, confirmed: false });
const ip = '1.2.3.4';

describe('§4.1: creating a lobby', () => {
  it('§4.1: a verified player gets a fresh code and it is live for joins', () => {
    const { d } = dir();
    reg(d, '#0001');
    const c = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    reg(d, '#0002');
    expect(d.checkJoin({ code: c.code.toLowerCase(), playerId: '#0002', tokenHash: 'h#0002', ip })).toEqual({ ok: true, code: c.code });
  });

  it('R-3.4: a wrong token cannot create or join', () => {
    const { d } = dir();
    reg(d, '#0001');
    expect(d.create({ playerId: '#0001', tokenHash: 'nope', ip })).toEqual({ ok: false, error: 'badToken' });
    expect(d.create({ playerId: '#0099', tokenHash: 'nope', ip })).toEqual({ ok: false, error: 'badToken' });
    expect(d.checkJoin({ code: 'ABCD', playerId: '#0001', tokenHash: 'nope', ip })).toEqual({ ok: false, error: 'badToken' });
  });

  it('Q12 (Blake, 2026-12-07): Create new game is always allowed; the new lobby becomes the active game and the old one is handed back', () => {
    const { d } = dir();
    reg(d, '#0001');
    const a = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!a.ok) throw new Error('create');
    expect(a.previous).toBeNull();
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: a.code, mode: null, phase: 'lobby' } });
    d.setActive('#0001', { code: a.code, mode: '2v2', phase: 'game' }, a.code);
    const b = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!b.ok) throw new Error('second create refused');
    expect(b.previous).toEqual({ code: a.code, mode: '2v2', phase: 'game' }); // the Worker frees a lobby seat; a game keeps it (C-164)
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: b.code, mode: null, phase: 'lobby' } });
  });

  it("Q12: a room that is no longer the player's active game cannot change their record", () => {
    const { d } = dir();
    reg(d, '#0001');
    const a = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    const b = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!a.ok || !b.ok) throw new Error('create');
    // The old room says the player left, its mode changed, or it was abandoned: none of it touches the new game.
    d.setActive('#0001', null, a.code);
    d.setActive('#0001', { code: a.code, mode: 'FFA', phase: 'lobby' }, a.code);
    d.setEnded('#0001', a.code, a.code);
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: b.code, mode: null, phase: 'lobby' } });
    // The new room still can.
    d.setActive('#0001', { code: b.code, mode: 'FFA', phase: 'lobby' }, b.code);
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: b.code, mode: 'FFA', phase: 'lobby' } });
  });

  it('§9: at most 3 lobbies an hour per device', () => {
    let t = 1_000_000;
    const { d } = dir(() => t);
    reg(d, '#0001');
    for (let i = 0; i < 3; i++) expect(d.create({ playerId: '#0001', tokenHash: 'h#0001', ip }).ok).toBe(true);
    expect(d.create({ playerId: '#0001', tokenHash: 'h#0001', ip })).toEqual({ ok: false, error: 'rateLimited' });
    t += 20 * 60_000; // one token back every 20 minutes
    expect(d.create({ playerId: '#0001', tokenHash: 'h#0001', ip }).ok).toBe(true);
  });
});

describe('§4.2: joining', () => {
  it('§4.2: an unknown or malformed code is "unknown"', () => {
    const { d } = dir();
    reg(d, '#0001');
    for (const code of ['ZZZZ', 'AB', '12345', '']) expect(d.checkJoin({ code, playerId: '#0001', tokenHash: 'h#0001', ip })).toEqual({ ok: false, error: 'unknown' });
  });

  it('Q12: joining a second room while seated in another gets otherGame', () => {
    const { d } = dir();
    reg(d, '#0001');
    reg(d, '#0002');
    const a = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    const b = d.create({ playerId: '#0002', tokenHash: 'h#0002', ip });
    if (!a.ok || !b.ok) throw new Error('create');
    d.setActive('#0001', { code: a.code, mode: null, phase: 'lobby' });
    expect(d.checkJoin({ code: b.code, playerId: '#0001', tokenHash: 'h#0001', ip })).toEqual({ ok: false, error: 'otherGame' });
    // The same room is a rejoin, not another game.
    expect(d.checkJoin({ code: a.code, playerId: '#0001', tokenHash: 'h#0001', ip })).toEqual({ ok: true, code: a.code });
  });

  it('§9: 10 tries a minute per token and per IP; a refused try spends nothing from the other key', () => {
    const { d } = dir();
    reg(d, '#0001');
    reg(d, '#0002');
    for (let i = 0; i < 10; i++) expect(d.checkJoin({ code: 'ZZZZ', playerId: '#0001', tokenHash: 'h#0001', ip: '9.9.9.9' }).ok).toBe(false);
    expect(d.checkJoin({ code: 'ZZZZ', playerId: '#0001', tokenHash: 'h#0001', ip: '9.9.9.9' })).toEqual({ ok: false, error: 'rateLimited' });
    // Another device on another network is not limited by that.
    expect(d.checkJoin({ code: 'ZZZZ', playerId: '#0002', tokenHash: 'h#0002', ip: '8.8.8.8' })).toEqual({ ok: false, error: 'unknown' });
  });

  it('§9: a seat holder reconnecting to their own room is not counted against the join limit', () => {
    const { d } = dir();
    reg(d, '#0001');
    const c = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!c.ok) throw new Error('create');
    d.setActive('#0001', { code: c.code, mode: null, phase: 'lobby' });
    for (let i = 0; i < 30; i++) expect(d.checkJoin({ code: c.code, playerId: '#0001', tokenHash: 'h#0001', ip }).ok).toBe(true);
  });

  it('§4.6: a freed code is unknown again', () => {
    const { d } = dir();
    reg(d, '#0001');
    const c = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!c.ok) throw new Error('create');
    d.freeCode(c.code);
    expect(d.checkJoin({ code: c.code, playerId: '#0001', tokenHash: 'h#0001', ip })).toEqual({ ok: false, error: 'unknown' });
  });
});

describe('§7.3: the active-game index', () => {
  it('§7.3: me() returns the open game, then the ended notice once, then nothing', () => {
    const { d } = dir();
    reg(d, '#0001');
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: null });
    d.setActive('#0001', { code: 'KQWZ', mode: '2v2', phase: 'game' });
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: 'KQWZ', mode: '2v2', phase: 'game' } });
    d.setEnded('#0001', 'KQWZ');
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: 'KQWZ', mode: null, phase: 'ended' } });
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: null });
    d.setActive('#0001', { code: 'KQWZ', mode: null, phase: 'lobby' });
    d.setActive('#0001', null);
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: null });
  });

  it('R-3.4: me() needs the right token', () => {
    const { d } = dir();
    reg(d, '#0001');
    expect(d.me({ playerId: '#0001', tokenHash: 'bad' })).toEqual({ ok: false, error: 'badToken' });
  });

  it('§7.4: the index, live codes and buckets survive a restart of the Directory', () => {
    const { d, store } = dir();
    reg(d, '#0001');
    const c = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!c.ok) throw new Error('create');
    d.setActive('#0001', { code: c.code, mode: null, phase: 'lobby' });
    const d2 = createDirectory({ store, clock: { now: () => 1_000_000 }, random: () => 5 });
    expect(d2.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: c.code, mode: null, phase: 'lobby' } });
    expect(d2.checkJoin({ code: c.code, playerId: '#0001', tokenHash: 'h#0001', ip }).ok).toBe(true);
  });
});

describe('R3 finding 3, §9: /api/hello is limited per IP', () => {
  it('§9: one IP gets a burst of hellos, then rateLimited; another IP is not affected', () => {
    let now = 1_000_000;
    const { d } = dir(() => now);
    const hi = (from: string) => d.hello({ playerId: '#0001', tokenHash: 'h1', name: 'A', confirmed: false, ip: from });
    for (let i = 0; i < 20; i++) expect(hi('9.9.9.9').ok).toBe(true);
    expect(hi('9.9.9.9')).toEqual({ ok: false, error: 'rateLimited' });
    expect(hi('8.8.8.8').ok).toBe(true);
    now += 10_000;
    expect(hi('9.9.9.9').ok).toBe(true); // tokens come back with time
  });

  it('§9: a limited hello changes nothing (no player is made)', () => {
    const { d } = dir();
    for (let i = 0; i < 20; i++) d.hello({ playerId: `#${1000 + i}`, tokenHash: `h${i}`, name: 'A', confirmed: false, ip: '7.7.7.7' });
    expect(d.hello({ playerId: '#4000', tokenHash: 'hx', name: 'A', confirmed: false, ip: '7.7.7.7' })).toEqual({ ok: false, error: 'rateLimited' });
    expect(d.verify('#4000', 'hx')).toBe(false);
  });
});

describe('R3 finding 5, Q12: a lobby whose room could not start is taken back', () => {
  it('R3 finding 5: cancelCreate frees the code and clears the active record, so the player is not stuck on a dead code', () => {
    const { d } = dir();
    reg(d, '#0001');
    const c = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!c.ok) throw new Error('create');
    d.cancelCreate('#0001', c.code, c.previous);
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: null });
    reg(d, '#0002');
    expect(d.checkJoin({ code: c.code, playerId: '#0002', tokenHash: 'h#0002', ip })).toEqual({ ok: false, error: 'unknown' });
  });

  it('Q12: the game the player was in before is put back', () => {
    const { d } = dir();
    reg(d, '#0001');
    const a = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!a.ok) throw new Error('create');
    d.setActive('#0001', { code: a.code, mode: 'FFA', phase: 'game' });
    const b = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!b.ok) throw new Error('create');
    expect(b.previous?.code).toBe(a.code);
    d.cancelCreate('#0001', b.code, b.previous);
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: a.code, mode: 'FFA', phase: 'game' } });
  });

  it('R3 finding 5: a record that has since moved on is left alone', () => {
    const { d } = dir();
    reg(d, '#0001');
    const c = d.create({ playerId: '#0001', tokenHash: 'h#0001', ip });
    if (!c.ok) throw new Error('create');
    d.setActive('#0001', { code: 'ZZZZ', mode: null, phase: 'lobby' });
    d.cancelCreate('#0001', c.code, c.previous);
    expect(d.me({ playerId: '#0001', tokenHash: 'h#0001' })).toEqual({ ok: true, game: { code: 'ZZZZ', mode: null, phase: 'lobby' } });
  });
});

describe('§11.1 (Approved 2026-12-10): admin includes moved-phone aliases', () => {
  const ADMIN = '#0001';
  /** The admin re-links a new phone's ID to a row (§10.6), using the admin's own phone. */
  function aliased(newId: string, targetId: string) {
    const { d, store } = dir();
    for (const id of ['#0001', '#0002', '#0003', '#0004']) reg(d, id);
    expect(d.admin({ playerId: ADMIN, tokenHash: `h${ADMIN}`, adminId: ADMIN }, { op: 'alias', newId, targetId })).toEqual({ ok: true });
    return { d, store };
  }
  const players = (d: Directory, playerId: string, adminId: string | null, tokenHash = `h${playerId}`) => d.admin({ playerId, tokenHash, adminId }, { op: 'players' });

  it('§11.1: an ID aliased to ADMIN_PLAYER_ID is admin', () => {
    const { d } = aliased('#0003', ADMIN);
    expect(players(d, '#0003', ADMIN).ok).toBe(true);
    expect(players(d, '#0003', ' 0001 ').ok).toBe(true); // the secret's "#"-or-not rule still holds (Blake, 2026-12-08)
  });

  it('§11.1: an ID aliased to someone else is refused', () => {
    const { d } = aliased('#0003', '#0002');
    expect(players(d, '#0003', ADMIN)).toEqual({ ok: false, error: 'notAdmin', reason: null });
    expect(players(d, '#0004', ADMIN)).toEqual({ ok: false, error: 'notAdmin', reason: null }); // no alias at all
  });

  it('§11.1: a bad token is refused before the alias is read', () => {
    const { d } = aliased('#0003', ADMIN);
    expect(players(d, '#0003', ADMIN, 'wrong')).toEqual({ ok: false, error: 'badToken', reason: null });
    expect(players(d, '#0099', ADMIN, 'wrong')).toEqual({ ok: false, error: 'badToken', reason: null }); // unknown ID too
  });

  it('§11.1: unset ADMIN_PLAYER_ID refuses everyone, aliases included', () => {
    const { d } = aliased('#0003', ADMIN);
    for (const secret of [null, '', '  ', '#']) {
      expect(players(d, '#0003', secret)).toEqual({ ok: false, error: 'notAdmin', reason: null });
      expect(players(d, ADMIN, secret)).toEqual({ ok: false, error: 'notAdmin', reason: null });
    }
  });
});
