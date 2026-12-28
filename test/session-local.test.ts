import { describe, expect, it } from 'vitest';
import type { Card, Settings } from '../src/engine/index';
import { createLocalSession, resumeLocalSession, tryResumeLocalSession } from '../src/session/local/session';
import type { Clock, LocalSession, SavedGame, SeatInfo, SessionAction } from '../src/session/local/types';
import { KEYS, save, savedGameSlot } from '../src/app/storage';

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

const clock: Clock = { now: () => 0, setTimeout: () => 0, clearTimeout: () => {} };

const settings: Settings = { playerCount: 4, mode: '2v2', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null };
const seats: SeatInfo[] = [
  { seat: 0, name: 'You', color: 'Red', controller: 'human', team: 0 },
  { seat: 1, name: 'Bot A', color: 'Orange', controller: 'bot', team: 1 },
  { seat: 2, name: 'Bot B', color: 'Lemon', controller: 'bot', team: 0 },
  { seat: 3, name: 'Bot C', color: 'Lime', controller: 'bot', team: 1 },
];

function start(seed = 11, s: Settings = settings): { session: LocalSession; store: Storage } {
  const store = memoryStore();
  return { session: createLocalSession({ settings: s, seed, botSeed: 5, seats, open: false, dev: false }, { clock, slot: savedGameSlot(store) }), store };
}

/** A deterministic test driver that uses only the session's public API. */
function nextAction(s: LocalSession, k: number): { seat: number; action: SessionAction } | null {
  const v = s.view(0);
  if (v.phase === 'over') return null;
  if (v.phase === 'pass') {
    const seat = v.round.passLocked.findIndex((locked, i) => !locked && !v.round.folded[i]);
    const hand = s.view(seat).hands[seat] as Card[];
    return { seat, action: { kind: 'pass', cardId: hand[k % hand.length]!.id } };
  }
  const seat = v.turn.seat;
  const moves = s.legalMoves(seat);
  if (moves.length > 0) return { seat, action: { kind: 'move', move: moves[k % moves.length]! } };
  const hand = s.view(seat).hands[seat] as Card[];
  return { seat, action: { kind: 'discard', cardId: hand[0]!.id } };
}

function play(s: LocalSession, steps: number, from = 0): void {
  for (let k = from; k < from + steps; k++) {
    const a = nextAction(s, k);
    if (!a) return;
    const r = s.actNow(a.seat, a.action);
    if (!r.ok) throw new Error(`step ${k}: ${r.reason}`);
  }
}

const views = (s: LocalSession) => [0, 1, 2, 3].map((i) => s.view(i));

describe('LocalSession skeleton (phase-3-ui §3)', () => {
  it('C-161: no undo, act is final', () => {
    const { session } = start();
    expect(Object.keys(session).filter((k) => /undo|revert|rollback/i.test(k))).toEqual([]);
    play(session, 4); // the four passes (2v2)
    expect(session.view(0).phase).toBe('play');
    const a = nextAction(session, 4)!;
    expect(session.actNow(a.seat, a.action).ok).toBe(true);
    expect(session.actNow(a.seat, a.action).ok).toBe(false); // the played card is gone: no replay, no undo
    expect(session.history(0)).toHaveLength(5);
  });

  it('R-6.4.4: a refused act returns the engine reason and changes nothing (state, log, save)', () => {
    const { session, store } = start();
    play(session, 6);
    const before = { views: views(session), history: session.history(0), saved: store.getItem(KEYS.savedGame) };
    const a = nextAction(session, 6)!;
    const wrongSeat = (a.seat + 1) % 4;
    const r = session.actNow(wrongSeat, a.action);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason.length).toBeGreaterThan(0);
    expect(session.actNow(a.seat, { kind: 'discard', cardId: 'no-such-card' }).ok).toBe(false);
    expect({ views: views(session), history: session.history(0), saved: store.getItem(KEYS.savedGame) }).toEqual(before);
    // The game rng did not move either: play goes on exactly as in a session that saw no refusal.
    const { session: clean } = start();
    play(clean, 6);
    play(session, 20, 6);
    play(clean, 20, 6);
    expect(views(session)).toEqual(views(clean));
  });

  it('session resume: resume from seed + actions gives a deep-equal state and history', () => {
    const { session, store } = start();
    play(session, 40);
    const saved = JSON.parse(store.getItem(KEYS.savedGame)!) as { version: number; value: SavedGame };
    expect(saved.version).toBe(1);
    expect(saved.value).toMatchObject({ version: 1, settings, seed: 11, botSeed: 5, seats, open: false, dev: false, bot: true });
    expect(saved.value.actions).toHaveLength(session.history(0).length);

    const resumed = resumeLocalSession(saved.value, { clock, slot: savedGameSlot(memoryStore()) });
    expect(views(resumed)).toEqual(views(session));
    for (const seat of [0, 1, 2, 3]) expect(resumed.history(seat)).toEqual(session.history(seat));
    expect(resumed.seats()).toEqual(seats);
    // Same rng position: both continue identically.
    play(session, 30, 40);
    play(resumed, 30, 40);
    expect(views(resumed)).toEqual(views(session));
  });

  it('session: subscribe gets batches with increasing seq', () => {
    const { session } = start();
    const seqs: number[] = [];
    const unsubscribe = session.subscribe((b) => seqs.push(b.seq));
    play(session, 5);
    expect(seqs).toEqual([1, 2, 3, 4, 5]);
    unsubscribe();
    play(session, 2, 5);
    expect(seqs).toHaveLength(5);
  });

  it('session: legalMoves is empty for a seat that is not to act', () => {
    const { session } = start();
    play(session, 4); // past the pass phase
    const v = session.view(0);
    expect(v.phase).toBe('play');
    const other = (v.turn.seat + 1) % 4;
    expect(session.legalMoves(other)).toEqual([]);
    expect(session.status(v.turn.seat)).toMatch(/play|discard/);
  });

  it("R-6.2.1: history(seat) hides other seats' pass cards unless OPEN_HANDS is ON", () => {
    const { session } = start();
    play(session, 4); // the four passes (2v2)
    const passes = (seat: number) => session.history(seat).filter((e) => e.action.kind === 'pass');
    expect(passes(0)).toHaveLength(4);
    for (const e of passes(0)) {
      if (e.action.kind !== 'pass') throw new Error('unreachable');
      if (e.seat === 0) expect(e.action.cardId).toEqual(expect.any(String));
      else expect(e.action.cardId).toBeNull();
    }
    // Seat 2 sees its own pick and nobody else's.
    expect(passes(2).filter((e) => e.action.kind === 'pass' && e.action.cardId !== null).map((e) => e.seat)).toEqual([2]);

    const open = start(11, { ...settings, openHands: true }).session;
    play(open, 4);
    expect(open.history(0).every((e) => e.action.kind !== 'pass' || e.action.cardId !== null)).toBe(true);
  });

  it('R-5.4: history(seat) never carries a hidden card id for another seat across a played round', () => {
    const { session } = start();
    play(session, 40);
    const json = JSON.stringify(session.history(0));
    const v = session.view(0);
    const shown = new Set([...(v.hands[0] as Card[]).map((c) => c.id), ...v.played.map((c) => c.id)]);
    for (const e of session.history(0)) {
      if (e.action.kind === 'pass' && e.seat !== 0) expect(e.action.cardId).toBeNull();
      if (e.action.kind === 'discard' || e.action.kind === 'move') {
        const id = e.action.kind === 'move' ? e.action.move.cardId : e.action.cardId;
        expect(shown.has(id), `${id} was played face up`).toBe(true);
      }
    }
    expect(json.length).toBeGreaterThan(0);
  });

  it('storage: a saved game whose actions fail to replay is discarded', () => {
    const { session, store } = start();
    play(session, 8);
    const saved = JSON.parse(store.getItem(KEYS.savedGame)!) as { version: number; value: SavedGame };
    expect(tryResumeLocalSession({ clock, slot: savedGameSlot(store) })).not.toBeNull(); // the real save resumes

    const broken = { ...saved.value, actions: [...saved.value.actions, saved.value.actions[saved.value.actions.length - 1]!] };
    save(store, KEYS.savedGame, 1, broken); // replaying the last action twice is refused
    expect(tryResumeLocalSession({ clock, slot: savedGameSlot(store) })).toBeNull();
    expect(store.getItem(KEYS.savedGame)).toBeNull(); // discarded, so the Rejoin box hides
  });

  it('storage: a saved game with a bad shape loads as null and is removed', () => {
    const store = memoryStore();
    const good = (() => {
      const s = start();
      play(s.session, 2);
      return (JSON.parse(s.store.getItem(KEYS.savedGame)!) as { value: SavedGame }).value;
    })();
    const bad: unknown[] = [
      null,
      42,
      { ...good, seats: 'nope' },
      { ...good, seed: '11' },
      { ...good, settings: { ...good.settings, mode: 'FFA9' } },
      { ...good, actions: [{ seat: 0, action: { kind: 'move' } }] },
      { ...good, actions: [{ seat: 0, action: { kind: 'fly', cardId: 'x' } }] },
      { ...good, seats: [{ ...good.seats[0], color: 'Teal' }, ...good.seats.slice(1)] },
      { ...good, version: 2 },
    ];
    for (const value of bad) {
      save(store, KEYS.savedGame, 1, value);
      expect(tryResumeLocalSession({ clock, slot: savedGameSlot(store) }), JSON.stringify(value)).toBeNull();
      expect(store.getItem(KEYS.savedGame)).toBeNull();
    }
    store.setItem(KEYS.savedGame, '{not json');
    expect(tryResumeLocalSession({ clock, slot: savedGameSlot(store) })).toBeNull();
    expect(store.getItem(KEYS.savedGame)).toBeNull();
    expect(tryResumeLocalSession({ clock, slot: savedGameSlot(store) })).toBeNull(); // nothing saved
  });
});
