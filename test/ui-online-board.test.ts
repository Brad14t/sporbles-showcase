// Task 9.5: the board online and the Rejoin box (phase-4-online §5.4, §7.3, §7.4; Q15, C-184).
import { describe, expect, it } from 'vitest';
import { listLegalMoves, viewFor } from '../src/engine/index';
import { getMe, postCreate } from '../src/app/api';
import { KEYS, onlineGameSlot, savedGameSlot, takeUpdatingRoom, setUpdatingRoom } from '../src/app/storage';
import { createLocalSession } from '../src/session/local/session';
import { createNetworkSession } from '../src/session/network/session';
import { playVsAiSeats } from '../src/ui/logic/seats';
import { settingsFor, defaultConfig } from '../src/ui/logic/playVsAi';
import { endedNotice, rejoinOnline } from '../src/ui/logic/online';
import { fakeClock } from './helpers/fakeClock';
import { fakeLink, firstSnapshot } from './helpers/fakeServer';
import { next, started, stored } from './helpers/startedRoom';

function memoryStore(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}

const json = (body: unknown): typeof fetch => (async () => ({ ok: true, json: async () => body })) as unknown as typeof fetch;

describe('§7.4: what the phone keeps', () => {
  it('§7.4: the phone stores only { code, mode } for an online game (no seed, state or actions)', () => {
    const store = memoryStore();
    const slot = onlineGameSlot(store);
    expect(slot.read()).toBeNull();
    // Whatever a caller passes, only the two fields reach storage.
    slot.write({ code: 'KQWZ', mode: '2v2', seed: 1, state: {}, actions: [1] } as never);
    expect(JSON.parse(store.getItem(KEYS.onlineGame)!)).toEqual({ version: 1, value: { code: 'KQWZ', mode: '2v2' } });
    expect(slot.read()).toEqual({ code: 'KQWZ', mode: '2v2' });
    slot.clear();
    expect(slot.read()).toBeNull();
    // A damaged slot loads as nothing, never an error.
    store.setItem(KEYS.onlineGame, '{"version":1,"value":{"code":"kqwz"}}');
    expect(slot.read()).toBeNull();
  });

  it('C-184: Play vs AI still uses LocalSession and the v1 save', () => {
    const store = memoryStore();
    const settings = settingsFor(defaultConfig('Lime'));
    createLocalSession({ settings, seed: 7, botSeed: 8, seats: playVsAiSeats('Ann', 'Lime', settings), open: false, dev: false }, { clock: fakeClock(), slot: savedGameSlot(store) });
    const raw = JSON.parse(store.getItem(KEYS.savedGame) ?? 'null') as { version: number } | null;
    // No action has been made yet, so there may be nothing saved; what matters is that the online slot is separate.
    expect(raw === null || raw.version === 1).toBe(true);
    expect(store.getItem(KEYS.onlineGame)).toBeNull();
    expect(KEYS.savedGame).not.toBe(KEYS.onlineGame);
  });

  it('§7.6: the room to come back to after "update required" is kept once and read once', () => {
    const store = memoryStore();
    expect(takeUpdatingRoom(store)).toBeNull();
    setUpdatingRoom(store, 'KQWZ');
    expect(takeUpdatingRoom(store)).toBe('KQWZ');
    expect(takeUpdatingRoom(store)).toBeNull();
  });
});

describe('§7.3: the Rejoin box and the ended notice come from /api/me', () => {
  const who = { playerId: '#0001', token: 'a'.repeat(32) };

  it('§7.3: the Rejoin box shows "Rejoin game · 2v2 · Code KQWZ" from /api/me', async () => {
    const me = await getMe(json({ ok: true, game: { code: 'KQWZ', mode: '2v2', phase: 'game' } }), who);
    expect(me).toEqual({ game: { code: 'KQWZ', mode: '2v2', phase: 'game' } });
    expect(rejoinOnline(me!.game)).toEqual({ line: '2v2 · Code KQWZ' });
    expect(await getMe(json({ ok: true, game: null }), who)).toEqual({ game: null });
  });

  it('§7.3: an ended game shows "🏁 Game #KQWZ ended while you were away"', async () => {
    const me = await getMe(json({ ok: true, game: { code: 'KQWZ', mode: null, phase: 'ended' } }), who);
    expect(endedNotice(me!.game)).toBe('Game #KQWZ ended while you were away');
    expect(rejoinOnline(me!.game)).toBeNull(); // not offered as a game to rejoin
  });

  it('§7.3: an offline phone, a bad answer or the static host\'s HTML are "no answer", never a crash', async () => {
    expect(await getMe((async () => { throw new Error('offline'); }) as unknown as typeof fetch, who)).toBeNull();
    expect(await getMe(json({ ok: false, error: 'badToken' }), who)).toBeNull();
    expect(await getMe(json({ ok: true, game: { code: 'nope', phase: 'game' } }), who)).toBeNull();
    expect(await getMe((async () => ({ ok: true, json: async () => { throw new Error('<html>'); } })) as unknown as typeof fetch, who)).toBeNull();
    expect(await postCreate(json({ ok: true, code: 'KQWZ' }), { ...who, name: 'A', color: 'Lime' })).toEqual({ ok: true, code: 'KQWZ' });
    expect(await postCreate(json({ ok: false, error: 'otherGame' }), { ...who, name: 'A', color: 'Lime' })).toEqual({ ok: false, error: 'otherGame' });
    expect(await postCreate(json({ ok: false, error: 'weird' }), { ...who, name: 'A', color: 'Lime' })).toBeNull();
  });
});

describe('Q15 §7.3: Leave game keeps the seat', () => {
  it('Q15 §7.3: Leave game keeps the seat', () => {
    const { r, socks, ids } = started(3, 'FFA');
    const link = fakeLink(r, ids[1]!, socks[1]!);
    const session = createNetworkSession(link, firstSnapshot(r, socks[1]!), { now: () => r.clock.now() });
    const seat = session.you();
    // Leaving the board = the socket closes. There is no "leave" message for a game at all (§7.3).
    link.close();
    r.advance(60_000); // well past the 10 s grace
    expect(stored(r).players).toContain(ids[1]);
    // The same player comes back (a Rejoin) and sits in the same seat with the game as it is now.
    const again = fakeLink(r, ids[1]!, r.open(ids[1]!));
    again.reconnect();
    const snap = r.last(again.socket(), 'snapshot')!.snap;
    expect(snap.you).toBe(seat);
    expect(link.sent.some((m) => m.t === 'lobby.leave')).toBe(false);
  });
});

describe('§5.4: the board\'s session contract on a NetworkSession', () => {
  it('§5.4: GameBoard runs on a NetworkSession over fakeServer for 10 actions (capped)', async () => {
    const { r, socks, ids } = started(3, 'FFA');
    const links = ids.map((id, i) => fakeLink(r, id, socks[i]!));
    const sessions = ids.map((_, i) => createNetworkSession(links[i]!, firstSnapshot(r, socks[i]!), { now: () => r.clock.now() }));
    const seen = sessions.map(() => [] as number[]);
    sessions.forEach((s, i) => s.subscribe((b) => seen[i]!.push(b.seq)));
    for (let n = 1; n <= 10; n++) {
      const { seat, action } = next(r);
      const s = sessions[seat]!;
      // What the board reads before it taps: its own legal moves and status, on the view it was sent.
      expect(s.legalMoves(seat)).toEqual(listLegalMoves(stored(r).state === null ? s.view(seat) : viewFor(stored(r).state, seat), seat));
      expect((await s.act(seat, action)).ok).toBe(true);
      for (const t of sessions) t.idle(); // every board's queue drains
      sessions.forEach((t) => expect(t.view(t.you())).toEqual(viewFor(stored(r).state, t.you())));
    }
    // Every phone heard every batch, once, in order.
    for (const list of seen) expect(list).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(stored(r).log.length).toBe(10);
  });
});
