// Leaderboard Task 2.2: GET /api/leaderboard's body, from the Directory (leaderboard spec §7.1, §7.3, §10.6; R-12.4).
// No games are played: hand-made ResultRecords.
import { describe, expect, it } from 'vitest';
import { createDirectory } from '../src/server/directory/directory';
import { addRecord, emptySummary, NO_LINKS, viewFor } from '../src/shared/leaderboard';
import { LB_API_VERSION } from '../src/shared/protocol';
import { MemoryStore } from './helpers/roomRig';
import { ffa } from './helpers/lbRecords';

const IDS = ['#0001', '#0002', '#0003'];
function setup(store = new MemoryStore()) {
  const d = createDirectory({ store, clock: { now: () => 1 }, random: () => 0 });
  for (const id of IDS) d.hello({ playerId: id, tokenHash: `secret-hash-${id}`, name: `Name${id}`, confirmed: false });
  return { store, d };
}

describe('§7.1: the leaderboard read', () => {
  it('R-12.4: the body has the summary, names and aliases', () => {
    const store = new MemoryStore();
    store.put('alias:#0009', '#0001');
    const { d } = setup(store);
    const r = ffa(IDS, '#0001');
    d.recordResult(r, []);
    const body = d.leaderboard();
    expect(body).toEqual({
      v: LB_API_VERSION,
      summary: addRecord(emptySummary(), r, NO_LINKS, {}),
      aliases: { '#0009': '#0001' },
      names: { '#0001': 'Name#0001', '#0002': 'Name#0002', '#0003': 'Name#0003' },
      colors: {},
      imported: false,
    });
  });

  it('§7.1: an empty directory gives an empty board, not an error', () => {
    const { d } = setup();
    expect(d.leaderboard()).toEqual({ v: LB_API_VERSION, summary: emptySummary(), aliases: {}, names: {}, colors: {}, imported: false });
  });

  it('§10.4: imported is true once the marker exists', () => {
    const store = new MemoryStore();
    store.put('legacy:imported', 'hash');
    const { d } = setup(store);
    expect(d.leaderboard().imported).toBe(true);
  });

  it('§7.1: no hidden data (tokens, hashes) in the body', () => {
    const { d } = setup();
    d.recordResult(ffa(IDS, '#0002'), []);
    const text = JSON.stringify(d.leaderboard());
    expect(text).not.toContain('secret-hash');
    expect(text).not.toContain('tokenHash');
    expect(text).not.toContain('confirmedAt');
  });

  it('§7.1: names cover only players on the board', () => {
    const { d } = setup();
    d.hello({ playerId: '#0042', tokenHash: 'h', name: 'Lurker', confirmed: false });
    d.recordResult(ffa(IDS, '#0002'), []);
    expect(Object.keys(d.leaderboard().names).sort()).toEqual(IDS);
  });

  it('§7.3: one store read per call', () => {
    const { store, d } = setup();
    d.recordResult(ffa(IDS, '#0002'), []);
    let reads = 0;
    const get = store.get.bind(store);
    store.get = <T,>(k: string): T | null => {
      reads++;
      return get<T>(k);
    };
    const list = store.list.bind(store);
    store.list = (p: string) => {
      reads++;
      return list(p);
    };
    d.leaderboard();
    expect(reads).toBe(1);
  });

  it('§7.2: a missing summary is rebuilt once on the first read', () => {
    const store = new MemoryStore();
    const r = ffa(IDS, '#0003');
    store.put('result:' + r.gameId, r); // written in Phase 4, before the summary existed
    const { d } = setup(store);
    expect(d.leaderboard().summary).toEqual(addRecord(emptySummary(), r, NO_LINKS, {}));
    expect(store.get('lb:summary')).toEqual(addRecord(emptySummary(), r, NO_LINKS, {}));
  });
});

describe('§6, Q12 (changed 2026-12-09): the default colour from the hello', () => {
  it('Q12: a hello with a colour puts it in the body; null clears it; a hello without one keeps it', () => {
    const { d } = setup();
    d.recordResult(ffa(IDS, '#0002'), []);
    d.hello({ playerId: '#0001', tokenHash: 'secret-hash-#0001', name: 'Ann', confirmed: true, color: 'Royal' });
    expect(d.leaderboard().colors).toEqual({ '#0001': 'Royal' });
    d.hello({ playerId: '#0001', tokenHash: 'secret-hash-#0001', name: 'Ann', confirmed: true });
    expect(d.leaderboard().colors).toEqual({ '#0001': 'Royal' });
    d.hello({ playerId: '#0001', tokenHash: 'secret-hash-#0001', name: 'Ann', confirmed: true, color: null });
    expect(d.leaderboard().colors).toEqual({});
  });

  it('Q12: colours cover only players on the board, and survive a restart (stored, not just in memory)', () => {
    const store = new MemoryStore();
    const { d } = setup(store);
    d.hello({ playerId: '#0042', tokenHash: 'h', name: 'Lurker', confirmed: false, color: 'Lime' });
    d.hello({ playerId: '#0002', tokenHash: 'secret-hash-#0002', name: 'Bo', confirmed: true, color: 'Cyan' });
    d.recordResult(ffa(IDS, '#0002'), []);
    expect(d.leaderboard().colors).toEqual({ '#0002': 'Cyan' });
    expect(createDirectory({ store, clock: { now: () => 1 }, random: () => 0 }).leaderboard().colors).toEqual({ '#0002': 'Cyan' });
  });
});

describe('§6 (Blake, 2026-12-09): a rename shows on the board right away', () => {
  it('§6 L4: a hello with a new name changes the next board read; a linked player shows the app name, #NNNN on a clash', () => {
    const store = new MemoryStore();
    store.put('link:Blake', '#0001');
    const { d } = setup(store);
    d.recordResult(ffa(IDS, '#0002'), []);
    d.hello({ playerId: '#0001', tokenHash: 'secret-hash-#0001', name: 'Blake', confirmed: true });
    const b1 = d.leaderboard();
    expect(b1.names['#0001']).toBe('Blake');
    expect(viewFor(b1.summary, 'All', b1.names).players.find((p) => p.key === '#0001')!.name).toBe('Blake');
    d.hello({ playerId: '#0002', tokenHash: 'secret-hash-#0002', name: 'blake', confirmed: true });
    const b2 = d.leaderboard();
    const shown = new Set(viewFor(b2.summary, 'All', b2.names).players.map((p) => p.name));
    expect(shown).toEqual(new Set(['Blake #0001', 'blake #0002', 'Name#0003']));
  });

  it('§6: a blank app name is never shown; the row keeps its record name', () => {
    const { d } = setup();
    d.recordResult(ffa(IDS, '#0002'), []);
    d.hello({ playerId: '#0001', tokenHash: 'secret-hash-#0001', name: '   ', confirmed: true });
    const b = d.leaderboard();
    expect(b.names).not.toHaveProperty('#0001');
    expect(viewFor(b.summary, 'All', b.names).players.find((p) => p.key === '#0001')!.name.trim()).not.toBe('');
  });
});
