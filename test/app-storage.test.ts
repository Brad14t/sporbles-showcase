import { describe, expect, it } from 'vitest';
import { KEYS, load, save } from '../src/app/storage';

/** In-memory Storage fake. */
function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

type Game = { seed: number };
const parseGame = (x: unknown): Game | null =>
  typeof x === 'object' && x !== null && typeof (x as Game).seed === 'number' ? { seed: (x as Game).seed } : null;

describe('versioned local storage (phase-3-ui §3.5)', () => {
  it('storage: round-trip', () => {
    const store = memoryStore();
    save(store, KEYS.savedGame, 1, { seed: 42 });
    expect(JSON.parse(store.getItem('sporbles.savedGame')!)).toEqual({ version: 1, value: { seed: 42 } });
    expect(load(store, KEYS.savedGame, 1, parseGame)).toEqual({ seed: 42 });
    expect(KEYS).toEqual({ profile: 'sporbles.profile', settings: 'sporbles.settings', savedGame: 'sporbles.savedGame', onlineGame: 'sporbles.onlineGame', updating: 'sporbles.updating', leaderboard: 'sporbles.leaderboard', botLevel: 'sporbles.botLevel' }); // bot-levels §5: the last Play vs AI level
  });

  it('storage: an unparseable or wrong-version saved game loads as null', () => {
    const store = memoryStore();
    expect(load(store, KEYS.savedGame, 1, parseGame)).toBeNull(); // missing
    for (const raw of ['{not json', 'null', '42', '[]', '{"value":{"seed":1}}', '{"version":2,"value":{"seed":1}}', '{"version":"1","value":{"seed":1}}']) {
      store.setItem(KEYS.savedGame, raw);
      expect(load(store, KEYS.savedGame, 1, parseGame), raw).toBeNull();
    }
  });

  it('storage: a parse that returns null loads as null', () => {
    const store = memoryStore();
    store.setItem(KEYS.savedGame, '{"version":1,"value":{"seed":"x"}}');
    expect(load(store, KEYS.savedGame, 1, parseGame)).toBeNull();
    expect(load(store, KEYS.savedGame, 1, () => { throw new Error('bad'); })).toBeNull();
  });

  it('storage: a store that throws never crashes load or save', () => {
    const broken = { ...memoryStore(), getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } } as Storage;
    expect(load(broken, KEYS.profile, 1, parseGame)).toBeNull();
    expect(() => save(broken, KEYS.profile, 1, { seed: 1 })).not.toThrow();
  });
});
