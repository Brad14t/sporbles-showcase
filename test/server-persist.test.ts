// Task 7.4: room snapshots, the per-entry log and State migrations (phase-4-online §7.4; R-15.3, C-168). Short setups only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { viewFor } from '../src/engine/index';
import { newGame } from '../src/engine/setup';
import { createSeededRng } from '../src/engine/rng';
import type { StoredGame } from '../src/server/room/game';
import { GAME_KEY, loadRoom, logKey, migrateState, saveAction, SCHEMA_VERSION, writeGame } from '../src/server/room/persist';
import { act, logLen, next, started, stored } from './helpers/startedRoom';
import { MemoryStore } from './helpers/roomRig';

afterEach(() => vi.restoreAllMocks());

let uid = 0;
const play = (r: ReturnType<typeof started>['r'], socks: string[], n: number) => {
  for (let i = 0; i < n; i++) {
    const { seat, action } = next(r);
    act(r, socks[seat]!, `p${uid++}`, action);
  }
};
const phaseOf = (r: ReturnType<typeof started>['r']) => r.store.get<{ phase: string }>('room')!.phase;
const calls = (r: ReturnType<typeof started>['r'], fn: string) => r.directoryCalls.filter((c) => c.fn === fn);

describe('§7.4: saving and loading', () => {
  it('§7.4: a room saved mid-game loads to the same views and next deal', () => {
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 3);
    const before = stored(r);
    r.restart();
    const after = stored(r);
    for (let seat = 0; seat < 3; seat++) expect(viewFor(after.state, seat)).toEqual(viewFor(before.state, seat));
    expect(after.draws).toBe(before.draws);
    expect(after.log).toEqual(before.log);
    // The next action lands the same as it would have without the restart.
    const twin = started(3, 'FFA');
    play(twin.r, twin.socks, 3);
    play(r, socks, 2);
    play(twin.r, twin.socks, 2);
    expect(JSON.stringify(stored(r).state)).toBe(JSON.stringify(stored(twin.r).state));
  });

  it('§7.4: the log is one key per entry and the room key holds none of it', () => {
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 3);
    expect(r.store.list('log:')).toEqual([logKey(0), logKey(1), logKey(2)]);
    expect(Object.keys(r.store.get<object>('room')!)).not.toContain('game');
    expect(r.store.get<{ schemaVersion: number; logLength: number }>(GAME_KEY)).toMatchObject({ schemaVersion: SCHEMA_VERSION, logLength: 3 });
    // An accepted action writes one new entry, not the whole log again.
    const logPuts: string[] = [];
    const put = r.store.put.bind(r.store);
    r.store.put = (k, v) => (k.startsWith('log:') && logPuts.push(k), put(k, v));
    play(r, socks, 1);
    expect(logPuts).toEqual([logKey(3)]);
  });

  it('§7.4: with 2,000 synthetic log entries every stored value is under 128 KiB and the snapshot round-trips', () => {
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 2);
    const g = stored(r);
    const entry = g.log[0]!;
    const big: StoredGame = { ...g, log: Array.from({ length: 2000 }, (_, i) => ({ ...entry, seq: i })) };
    const store = new MemoryStore();
    store.put('room', r.store.get('room'));
    writeGame(store, big);
    for (const [k, v] of store.data) expect(v.length, k).toBeLessThan(128 * 1024);
    expect(store.list('log:')).toHaveLength(2000);
    const back = loadRoom(store);
    expect(back.ok && back.game).toEqual(big);
  });

  it('§7.4: one accepted action is one transaction (a throw mid-save leaves the old snapshot)', () => {
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 2);
    const before = [...r.store.data];
    const put = r.store.put.bind(r.store);
    r.store.put = (k, v) => {
      if (k === logKey(2)) throw new Error('storage failed'); // after 'room' and 'game' were already written
      put(k, v);
    };
    expect(() => play(r, socks, 1)).toThrow('storage failed');
    r.store.put = put;
    expect([...r.store.data]).toEqual(before);
    r.restart();
    expect(logLen(r)).toBe(2);
    play(r, socks, 1); // the room still works
    expect(logLen(r)).toBe(3);
  });
});

describe('R-15.3: migrations', () => {
  it('R-15.3: a stored State without stats loads with zero stats for every seat', () => {
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 2);
    const head = r.store.get<{ schemaVersion?: number; state: { stats?: unknown } }>(GAME_KEY)!;
    delete head.state.stats;
    delete head.schemaVersion; // layout 0
    r.store.put(GAME_KEY, head);
    r.restart();
    expect(stored(r).state.stats).toEqual([0, 1, 2].map(() => ({ kills: 0, eliminations: 0, deaths: 0 })));
    expect(phaseOf(r)).toBe('game');
    expect(logLen(r)).toBe(2);
  });

  it('R-15.3: migrateState keeps stats it has, zeros a missing set, and refuses a shape it cannot use', () => {
    const state = newGame({ playerCount: 3, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null } as never, createSeededRng(3));
    const withStats = { ...state, stats: [{ kills: 2, eliminations: 1, deaths: 0 }, { kills: 0, eliminations: 0, deaths: 1 }, { kills: 0, eliminations: 0, deaths: 0 }] };
    expect(migrateState(withStats)).toEqual(withStats);
    const { stats: _s, ...old } = state;
    expect(migrateState(old)!.stats).toHaveLength(3);
    expect(migrateState({ ...old, stats: [{ kills: 0 }] })).toBeNull();
    expect(migrateState({ ...old, hands: 'x' })).toBeNull();
    expect(migrateState(null)).toBeNull();
    expect(migrateState([])).toBeNull();
  });
});

describe('C-168: an unreadable snapshot', () => {
  const breakIt = (r: ReturnType<typeof started>['r'], how: (head: Record<string, unknown>) => void) => {
    const head = r.store.get<Record<string, unknown>>(GAME_KEY)!;
    how(head);
    r.store.put(GAME_KEY, head);
  };

  it('C-168: a snapshot that fails its shape check closes the game as abandoned, unrecorded, and is logged without names or chat', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 1);
    r.say(socks[0]!, { t: 'chat', text: 'secret chat words' });
    breakIt(r, (h) => (h.state = { hands: 'broken' }));
    r.restart();
    expect(phaseOf(r)).toBe('abandoned');
    expect(calls(r, 'recordResult')).toEqual([]);
    expect(calls(r, 'setEnded').map((c) => c.args[0])).toEqual(['#0001', '#0002', '#0003']);
    const back = r.join('#0002');
    expect(r.to(back)).toEqual([{ t: 'ended', reason: 'abandoned', code: 'KQWZ' }]);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain('KQWZ');
    for (const secret of ['secret chat words', '#0001', 'tok-']) expect(logged).not.toContain(secret);
    // Its saved record is purged in 30 days like any abandoned game.
    r.advance(30 * 24 * 3_600_000);
    expect(r.store.get(GAME_KEY)).toBeNull();
  });

  it('C-168: a schema version from the future, a gap in the log and a lost game head all close it as abandoned', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const cases: [string, (r: ReturnType<typeof started>['r']) => void][] = [
      ['version', (r) => breakIt(r, (h) => (h.schemaVersion = SCHEMA_VERSION + 1))],
      ['gap', (r) => r.store.delete(logKey(0))],
      ['head', (r) => r.store.delete(GAME_KEY)],
    ];
    for (const [name, wreck] of cases) {
      const { r, socks } = started(3, 'FFA');
      play(r, socks, 1);
      wreck(r);
      r.restart();
      expect(phaseOf(r), name).toBe('abandoned');
    }
  });

  it('C-168: an unreadable room record closes the code instead of crashing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r } = started(3, 'FFA');
    r.store.put('room', { phase: 'nonsense' });
    r.restart();
    expect(r.last(r.join('#0001'), 'joinError')).toEqual({ t: 'joinError', error: 'closed' });
  });
});

describe('§7.4: saveAction on its own', () => {
  it('§7.4: a game replaced by a shorter one leaves no stale log keys, and a purge deletes the head and every entry', () => {
    const { r, socks } = started(3, 'FFA');
    play(r, socks, 3);
    const g = stored(r);
    const meta = { ...r.store.get<object>('room')!, game: g } as never;
    const store = new MemoryStore();
    saveAction(store, meta, { game: null, logLength: 0 });
    expect(store.list('log:')).toHaveLength(3);
    const shorter = { ...g, log: g.log.slice(0, 1) };
    saveAction(store, { ...(meta as object), game: shorter } as never, { game: g, logLength: 3 });
    expect(store.list('log:')).toEqual([logKey(0)]);
    saveAction(store, { ...(meta as object), game: null } as never, { game: shorter, logLength: 1 });
    expect(store.get(GAME_KEY)).toBeNull();
    expect(store.list('log:')).toEqual([]);
  });
});
