// Task 2.2: the room scaffold, its rig and the hidden-info scan (phase-4-online §3, §5.2, §6.1, §9).
import { describe, expect, it } from 'vitest';
import { viewFor } from '../src/engine/index';
import type { ServerMsg } from '../src/shared/protocol';
import { scenario } from './helpers/scenario';
import { scanOutgoing, type ScanCtx } from './helpers/hiddenScan';
import { roomRig } from './helpers/roomRig';

describe('§6.1: alarm', () => {
  it('§6.1: an alarm with nothing due changes nothing (at-least-once)', () => {
    const r = roomRig();
    r.room.schedule({ at: r.clock.now() + 60_000, job: { kind: 'lobbyClose' } });
    const stored = JSON.stringify([...r.store.data]);
    const alarm = r.store.alarm;
    const sentBefore = r.sent.length;
    r.room.alarm();
    r.room.alarm();
    expect(JSON.stringify([...r.store.data])).toBe(stored);
    expect(r.store.alarm).toBe(alarm);
    expect(r.sent).toHaveLength(sentBefore);
  });

  it('§6.1: a due job is removed once and the alarm re-arms for the next', () => {
    const r = roomRig();
    r.join('#0001'); // the host's own socket cancels its offline/hand-off jobs (Q9, Q7)
    const now = r.clock.now();
    r.room.schedule({ at: now + 1_000, job: { kind: 'offline', playerId: '#0002' } });
    r.room.schedule({ at: now + 5_000, job: { kind: 'abandon' } });
    expect(r.store.alarm).toBe(now + 1_000);
    r.advance(1_000);
    expect(r.store.alarm).toBe(now + 5_000);
    r.restart(); // the jobs survive a woken DO
    r.advance(4_000);
    // Only the Q9 heartbeat sweep is left (the host's socket is open).
    expect(r.store.get<{ jobs: { job: { kind: string } }[] }>('room')!.jobs.map((x) => x.job.kind)).toEqual(['sweep']);
  });
});

describe('§6.1: a job that throws is not lost', () => {
  it('§6.1: a due job whose handler throws stays queued and runs on the next alarm', () => {
    const r = roomRig();
    const s = r.join('#0001');
    r.say(s, { t: 'lobby.leave' }); // empty: lobbyClose in 8 minutes
    r.failNext.freeCode = true;
    expect(() => r.advance(8 * 60_000)).toThrow();
    expect(r.store.get<{ jobs: { job: { kind: string } }[] }>('room')!.jobs.filter((x) => x.job.kind === 'lobbyClose')).toHaveLength(1);
    expect(r.store.get<{ phase: string }>('room')!.phase).toBe('lobby'); // rolled back with it
    r.advance(60_000); // the backoff (R3 finding 2)
    expect(r.store.get<{ phase: string }>('room')!.phase).toBe('closed');
    expect(r.directoryCalls.filter((c) => c.fn === 'freeCode')).toHaveLength(1);
  });
});

describe('§6.1 (R3 finding 2): a failing alarm backs off, never re-fires at once', () => {
  /** A lobby whose lobbyClose is due and whose job always throws (the Directory call fails). */
  function failing() {
    const r = roomRig();
    const s = r.join('#0001');
    r.say(s, { t: 'lobby.leave' });
    r.failNext.freeCode = true;
    return r;
  }
  const fail = (r: ReturnType<typeof roomRig>) => {
    r.failNext.freeCode = true;
    expect(() => r.room.alarm()).toThrow();
    return r.store.alarm! - r.clock.now();
  };

  it('§6.1: after a failed job the alarm is at least a minute away, not already due', () => {
    const r = failing();
    expect(() => r.advance(8 * 60_000)).toThrow();
    expect(r.store.alarm! - r.clock.now()).toBeGreaterThanOrEqual(60_000);
  });

  it('§6.1: each further failure waits longer, up to a cap', () => {
    const r = failing();
    expect(() => r.advance(8 * 60_000)).toThrow();
    const waits: number[] = [r.store.alarm! - r.clock.now()];
    for (let i = 0; i < 8; i++) {
      r.clock.jump(r.store.alarm!);
      waits.push(fail(r));
    }
    expect(waits[1]!).toBeGreaterThan(waits[0]!);
    expect(waits.at(-1)!).toBe(Math.max(...waits));
    expect(waits.at(-1)!).toBeLessThanOrEqual(30 * 60_000);
    expect(waits.at(-1)!).toBe(waits.at(-2)!); // capped
  });

  it('§6.1: a woken DO keeps the count; a success clears it so the next failure starts at a minute again', () => {
    const r = failing();
    expect(() => r.advance(8 * 60_000)).toThrow();
    r.clock.jump(r.store.alarm!);
    r.restart();
    const second = fail(r);
    expect(second).toBeGreaterThan(60_000);
    r.clock.jump(r.store.alarm!);
    r.room.alarm(); // the Directory call works now: the job runs
    expect(r.store.get('alarmFails')).toBeNull();
  });
});

describe('§3, §9: sockets', () => {
  it('§9: a message that fails parseClientMsg is dropped and the socket gets nothing', () => {
    const r = roomRig();
    const s = r.join('#0002');
    const before = r.sent.length;
    r.sayRaw(s, 'not json');
    r.sayRaw(s, JSON.stringify({ t: 'act', id: 'a', seq: 1, seat: 3, action: { kind: 'timeout' } }));
    r.sayRaw(s, JSON.stringify({ t: 'chat', text: 'x'.repeat(201) }));
    expect(r.sent).toHaveLength(before);
    expect(r.closed).not.toContain(s);
  });

  it('§3: a socket that sends anything before hello is closed', () => {
    const r = roomRig();
    const a = r.open();
    r.say(a, { t: 'lobby.start' });
    expect(r.closed).toContain(a);
    const b = r.open();
    r.sayRaw(b, 'garbage');
    expect(r.closed).toContain(b);
    // A hello first keeps it open and binds its player.
    const c = r.join('#0002');
    expect(r.closed).not.toContain(c);
    expect(r.room).toBeDefined();
  });
});

describe('§5.2: the hidden-info scan', () => {
  const state = scenario({ n: 4, mode: '2v2', hands: { 0: ['A', '5'], 1: ['K', '9'], 2: ['3'], 3: ['7'] } });
  const view = viewFor(state, 0);
  const ctx: ScanCtx = { seat: 0, state, openHands: false, secrets: ['424242424', 'tok-secret-0123456789'] };
  const batch = (over: Record<string, unknown> = {}, v = view): ServerMsg =>
    ({ t: 'batch', batch: { seq: 1, seat: 1, action: { kind: 'timeout' }, events: [], noMove: null, view: v, status: 'play', deadline: null, serverNow: 5, ...over } }) as ServerMsg;

  it('§5.2: a clean batch for seat 0 passes the scan', () => {
    expect(() => scanOutgoing(batch(), ctx)).not.toThrow();
  });

  it('§5.2: the scan throws on a seed key, a token value, another seat\'s card id, a passSent for another seat', () => {
    expect(() => scanOutgoing({ t: 'lobby', lobby: { seed: 5 }, you: '#0001' } as never, ctx), 'seed key').toThrow(/forbidden key 'seed'/);
    expect(() => scanOutgoing({ t: 'chat', m: { seat: 0, text: 'tok-secret-0123456789', at: 1 } }, ctx), 'token value').toThrow(/secret/);
    expect(() => scanOutgoing({ t: 'chat', m: { seat: 0, text: 'seed is 424242424', at: 1 } }, ctx), 'seed value').toThrow(/secret/);
    const theirs = state.hands[1]![0]!.id;
    const leaky = { ...view, hands: view.hands.map((h, i) => (i === 1 ? state.hands[1]! : h)) };
    expect(() => scanOutgoing(batch({}, leaky as never), ctx), 'other hand in view').toThrow(/another seat's card/);
    expect(() => scanOutgoing(batch({ events: [{ type: 'passSent', seat: 1, to: 2, cardId: theirs, timeout: false }] }), ctx), 'passSent for another seat').toThrow(/passSent/);
    // Another seat's pass pick must be null in the action.
    expect(() => scanOutgoing(batch({ action: { kind: 'pass', cardId: theirs } }), ctx), 'pass cardId').toThrow(/pass cardId/);
    // This seat's own passSent is allowed, and so is its own pass action.
    expect(() => scanOutgoing(batch({ seat: 0, action: { kind: 'pass', cardId: state.hands[1]![0]!.id }, events: [{ type: 'passSent', seat: 0, to: 1, cardId: state.hands[1]![0]!.id, timeout: false }] }), ctx)).not.toThrow();
    // OPEN_HANDS ON shows every hand.
    expect(() => scanOutgoing(batch({}, leaky as never), { ...ctx, openHands: true })).not.toThrow();
  });

  it('R-5.4 §5.2: the scan throws on a draw-pile id and a folded-pile id (Blake, R2 item 4)', () => {
    const drawn = state.drawPile[0]!.id;
    const folded = state.drawPile[1]!;
    const withFold = { ...state, foldedPile: [folded] };
    const fctx = { ...ctx, state: withFold };
    expect(() => scanOutgoing(batch({ events: [{ type: 'discard', seat: 1, cardId: drawn, timeout: false }] }), fctx), 'draw pile in an event').toThrow(/another seat's card/);
    expect(() => scanOutgoing(batch({ events: [{ type: 'discard', seat: 1, cardId: folded.id, timeout: false }] }), fctx), 'folded pile in an event').toThrow(/another seat's card/);
    const leaky = { ...view, drawCount: 3, tail: [drawn] };
    expect(() => scanOutgoing(batch({}, leaky as never), fctx), 'draw pile in the view').toThrow(/another seat's card/);
    // A reshuffle in the same batch puts played cards back in the draw pile: those ids were public a moment ago.
    expect(() => scanOutgoing(batch({ events: [{ type: 'discard', seat: 1, cardId: drawn, timeout: false }, { type: 'reshuffle' }] }), fctx)).not.toThrow();
    // OPEN_HANDS ON shows hands, not the piles.
    expect(() => scanOutgoing(batch({ events: [{ type: 'discard', seat: 1, cardId: drawn, timeout: false }] }), { ...fctx, openHands: true })).toThrow(/another seat's card/);
  });

  it('bot-levels F3, R-5.4: the scan throws on the botSeed key by name, whatever its value', () => {
    const none = { seat: null, state: null, openHands: false, secrets: [] };
    expect(() => scanOutgoing({ t: 'lobby', lobby: { botSeed: 1 }, you: '#0001' } as never, none)).toThrow(/forbidden key 'botSeed'/);
  });

  it('§5.2, R-2.3: the scan throws on fight-result keys and on a rank that is not yet revealed', () => {
    const none = { seat: null, state: null, openHands: false, secrets: [] };
    for (const key of ['result', 'rounds', 'mustRepick']) {
      expect(() => scanOutgoing({ t: 'lobby', lobby: { [key]: [] }, you: '#0001' } as never, none), key).toThrow(/forbidden key/);
    }
    const msg = (rank: number | null) => ({ t: 'fight', fight: { fights: [{ color: 'Red', shown: [[{ playerId: '#0001', rank }, { playerId: '#0002', rank: null }]], keeper: null }], picking: null, pickDeadline: null, drawDeadline: 1, taken: [] } }) as ServerMsg;
    const fight = { revealed: ['#0001'], round: 0 };
    expect(() => scanOutgoing(msg(5), { ...none, fight })).not.toThrow();
    expect(() => scanOutgoing(msg(null), { ...none, fight })).not.toThrow();
    const leak = { t: 'fight', fight: { fights: [{ color: 'Red', shown: [[{ playerId: '#0001', rank: 5 }, { playerId: '#0002', rank: 9 }]], keeper: null }], picking: null, pickDeadline: null, drawDeadline: 1, taken: [] } } as ServerMsg;
    expect(() => scanOutgoing(leak, { ...none, fight })).toThrow(/unrevealed/);
  });

  it('§5.2: every value the server\'s random hands out is a secret to the scan (the fight seed)', () => {
    const r = roomRig({ seed: 7 });
    const s = r.join('#0001');
    const before = r.secrets.length;
    r.deps.random();
    expect(r.secrets.length).toBe(before + 1);
    expect(() => r.deps.hub.send(s, { t: 'chat', m: { seat: 0, text: r.secrets.at(-1)!, at: 1 } })).toThrow(/secret/);
  });

  it('§5.2: the deck exemption covers only an exact Card', () => {
    const none = { seat: null, state: null, openHands: false, secrets: [] };
    expect(() => scanOutgoing({ t: 'lobby', lobby: { x: { id: 'a', rank: '5', suit: 'S', deck: 0 } }, you: '' } as never, none)).not.toThrow();
    expect(() => scanOutgoing({ t: 'lobby', lobby: { x: { id: 'a', rank: '5', deck: [1, 2] } }, you: '' } as never, none)).toThrow(/forbidden key 'deck'/);
  });

  it('§5.2: the rig runs the scan on every send and a leak fails the test that caused it', () => {
    const r = roomRig({ seed: 424242424 });
    const s = r.join('#0002');
    expect(() => (r as never as { room: { deps: { hub: { send(id: string, m: ServerMsg): void } } } }).room.deps.hub.send(s, { t: 'chat', m: { seat: 0, text: 'tok-#0002-0123456789abcdef', at: 1 } })).toThrow(/secret/);
  });
});
