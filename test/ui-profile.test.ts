import { describe, expect, it } from 'vitest';
import { KEYS } from '../src/app/storage';
import { loadOrCreateProfile, profileFooter, setName } from '../src/app/profile';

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

const fixed = (x: number) => () => x;

describe('local profile (R-3.4, phase-3-ui Q13)', () => {
  it('C-170: first open creates and saves a #NNNN id; second open keeps it', () => {
    const store = memoryStore();
    const first = loadOrCreateProfile(store, fixed(0.4821));
    expect(first).toMatchObject({ playerId: '#4821', name: '' });
    expect(store.getItem(KEYS.profile)).not.toBeNull();
    const second = loadOrCreateProfile(store, fixed(0.1234));
    expect(second).toEqual(first);
  });

  it('C-170: ids are always 4 digits, padded with zeros', () => {
    expect(loadOrCreateProfile(memoryStore(), fixed(0)).playerId).toBe('#0000');
    expect(loadOrCreateProfile(memoryStore(), fixed(0.0007)).playerId).toBe('#0007');
    expect(loadOrCreateProfile(memoryStore(), fixed(0.99999)).playerId).toBe('#9999');
  });

  it('C-170: a corrupt saved profile is replaced by a new one', () => {
    const store = memoryStore();
    for (const raw of ['{bad', '{"version":1,"value":{"playerId":"4821","name":""}}', '{"version":1,"value":{"playerId":"#4821","name":3}}']) {
      store.setItem(KEYS.profile, raw);
      expect(loadOrCreateProfile(store, fixed(0.5)), raw).toMatchObject({ playerId: '#5000', name: '' });
    }
  });

  it('C-171: Settings shows only the Player ID line; the name stays on the Main Menu', () => {
    const store = memoryStore();
    setName(store, loadOrCreateProfile(store, fixed(0.4821)), 'Blake');
    const footer = profileFooter(loadOrCreateProfile(store, fixed(0)));
    expect(footer).toBe('Player ID #4821');
    expect(footer).not.toContain('Blake');
  });

  it('C-172: a name change is saved and returned', () => {
    const store = memoryStore();
    const p = loadOrCreateProfile(store, fixed(0.1));
    const renamed = setName(store, p, 'Jo');
    expect(renamed).toMatchObject({ playerId: '#1000', name: 'Jo' });
    expect(loadOrCreateProfile(store, fixed(0.9))).toEqual(renamed);
    expect(setName(store, renamed, 'Josephine')).toMatchObject({ playerId: '#1000', name: 'Josephine' });
    expect(loadOrCreateProfile(store, fixed(0.9)).name).toBe('Josephine');
  });

  it('C-172: names are capped at 16 characters (DESIGN 01 maxlength)', () => {
    const store = memoryStore();
    const p = setName(store, loadOrCreateProfile(store, fixed(0.1)), 'abcdefghijklmnopqrstu');
    expect(p.name).toBe('abcdefghijklmnop');
  });

  it('C-173: two profiles with the same name keep different ids', () => {
    const a = memoryStore();
    const b = memoryStore();
    const pa = setName(a, loadOrCreateProfile(a, fixed(0.1111)), 'Sam');
    const pb = setName(b, loadOrCreateProfile(b, fixed(0.2222)), 'Sam');
    expect(pa.name).toBe(pb.name);
    expect(pa.playerId).not.toBe(pb.playerId);
  });
});
