// Task 2.1: the wire protocol's parser (spec §9: size cap and shape check before anything reaches a room).
import { describe, expect, it } from 'vitest';
import { MAX_MSG_BYTES, PROTOCOL_VERSION, parseClientMsg, readRematchWait, type ClientMsg } from '../src/shared/protocol';
import { addBot, join, lobbyView, newLobby } from '../src/server/room/lobby';

const rules = { teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null };
const hello = { t: 'hello', v: PROTOCOL_VERSION, playerId: '#0042', token: 'a'.repeat(32), name: 'Blake', lastSeq: null };

/** One valid example of every ClientMsg kind. */
const EXAMPLES: ClientMsg[] = [
  hello as ClientMsg,
  { t: 'lobby.mode', mode: '2v2' },
  { t: 'lobby.rules', rules },
  { t: 'lobby.swap', a: 0, b: 3 },
  { t: 'lobby.color', color: 'Lime' },
  { t: 'lobby.leave' },
  { t: 'lobby.start' },
  { t: 'fight.draw' },
  { t: 'fight.pick', color: 'Cyan' },
  { t: 'act', id: 'a1', seq: 4, action: { kind: 'move', move: { type: 'forward', cardId: 'c1', marbleId: 'm1', steps: 5 } } },
  { t: 'act', id: 'a2', seq: 4, action: { kind: 'move', move: { type: 'split7', cardId: 'c1', parts: [{ marbleId: 'm1', steps: 3 }, { marbleId: 'm2', steps: 4, goHome: true }] } } },
  { t: 'act', id: 'a3', seq: 0, action: { kind: 'discard', cardId: 'c9' } },
  { t: 'act', id: 'a4', seq: 0, action: { kind: 'pass', cardId: 'c9' } },
  { t: 'act', id: 'a5', seq: 0, action: { kind: 'timeout' } },
  { t: 'idle', seq: 7 },
  { t: 'chat', text: 'Good game!' },
  { t: 'collusion.start', accused: [1, 3] },
  { t: 'collusion.vote', yes: true },
  { t: 'rematch' },
];

describe('§9: parseClientMsg', () => {
  it('§9: a message over 8 KB is refused', () => {
    const ok = JSON.stringify({ t: 'chat', text: 'hi' });
    expect(parseClientMsg(ok)).not.toBeNull();
    // Padding with spaces keeps it valid JSON but over the cap.
    expect(parseClientMsg(ok + ' '.repeat(MAX_MSG_BYTES))).toBeNull();
    // The cap counts UTF-8 bytes, not characters (200 two-byte chars stay under it, so use a long name field instead).
    expect(parseClientMsg(JSON.stringify({ ...hello, name: 'é'.repeat(MAX_MSG_BYTES) }))).toBeNull();
  });

  it('§9: every ClientMsg kind parses; an unknown t, extra seat field or wrong type is null', () => {
    for (const m of EXAMPLES) expect(parseClientMsg(JSON.stringify(m)), m.t).toEqual(m);
    expect(new Set(EXAMPLES.map((m) => m.t)).size).toBe(15); // every kind has an example
    expect(parseClientMsg('not json')).toBeNull();
    expect(parseClientMsg('null')).toBeNull();
    expect(parseClientMsg('[]')).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'dance' }))).toBeNull();
    // No message may name a seat to act as (§5.1: the seat comes from the socket).
    expect(parseClientMsg(JSON.stringify({ t: 'act', id: 'a', seq: 1, seat: 2, action: { kind: 'timeout' } }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'chat', text: 'hi', seat: 1 }))).toBeNull();
    // Wrong types and values.
    expect(parseClientMsg(JSON.stringify({ ...hello, v: '1' }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ ...hello, lastSeq: 1.5 }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.mode', mode: '5v5' }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.color', color: 'Pink' }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.swap', a: 0, b: -1 }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.rules', rules: { ...rules, turnTimerSeconds: 'ten' } }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.rules', rules: { ...rules, extra: 1 } }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'act', id: 'a', seq: 1, action: { kind: 'move', move: { type: 'teleport', cardId: 'c' } } }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'act', id: 'a', seq: 1, action: { kind: 'discard' } }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'collusion.start', accused: [1, 'x'] }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'collusion.vote', yes: 'yes' }))).toBeNull();
  });

  it('§5.1: act needs a string id ≤ 64 chars and an integer seq', () => {
    const act = (id: unknown, seq: unknown) => JSON.stringify({ t: 'act', id, seq, action: { kind: 'timeout' } });
    expect(parseClientMsg(act('x'.repeat(64), 0))).not.toBeNull();
    expect(parseClientMsg(act('x'.repeat(65), 0))).toBeNull();
    expect(parseClientMsg(act('', 0))).toBeNull();
    expect(parseClientMsg(act(7, 0))).toBeNull();
    expect(parseClientMsg(act('a', '1'))).toBeNull();
    expect(parseClientMsg(act('a', 1.5))).toBeNull();
    expect(parseClientMsg(act('a', -1))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'act', id: 'a', action: { kind: 'timeout' } }))).toBeNull(); // no seq
  });

  it('§8.1: chat text over 200 chars is refused (Q15)', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'chat', text: 'x'.repeat(200) }))).not.toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'chat', text: 'x'.repeat(201) }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'chat', text: 5 }))).toBeNull();
  });
});

describe('Q17b: the rematch wait in the lobby message', () => {
  const l0 = newLobby('KQWZ', { playerId: '#0001', name: 'A', color: 'Red' }, 0);
  const l1 = join(l0, { playerId: '#0002', name: 'B', color: 'Lime' });
  if (!l1.ok) throw new Error('join');
  const l2 = addBot(l1.l, '#0001');
  if (!l2.ok) throw new Error('addBot');
  const l = l2.l;
  const bot = l.seats.find((id) => id.startsWith('bot:'))!;
  const wait = { back: ['#0001', bot], waitEndsAt: 30_000, serverNow: 1_000 };

  it('Q17b: lobby `back` is a list of seat Player IDs, absent outside phase starting', () => {
    const v = lobbyView(l, () => true, 'starting', wait);
    expect(v.back).toEqual(['#0001', bot]);
    expect(v.waitEndsAt).toBe(30_000);
    expect(v.serverNow).toBe(1_000);
    for (const id of v.back!) expect(v.seats.map((s) => s.playerId)).toContain(id);
    for (const phase of ['lobby', 'fight'] as const) {
      const other = lobbyView(l, () => true, phase, wait);
      expect('back' in other || 'waitEndsAt' in other || 'serverNow' in other, phase).toBe(false);
    }
    // No wait given (a normal start's brief 'starting'): no fields either.
    expect('back' in lobbyView(l, () => true, 'starting')).toBe(false);
  });

  it('Q17b: readRematchWait accepts the fields and refuses non-string entries', () => {
    expect(readRematchWait({ phase: 'starting', ...wait })).toEqual(wait);
    expect(readRematchWait(JSON.parse(JSON.stringify(lobbyView(l, () => true, 'starting', wait))))).toEqual(wait);
    expect(readRematchWait({ phase: 'starting', ...wait, back: ['#0001', 7] })).toBeNull();
    expect(readRematchWait({ phase: 'starting', ...wait, back: ['#0001', ''] })).toBeNull();
    expect(readRematchWait({ phase: 'starting', ...wait, back: '#0001' })).toBeNull();
    expect(readRematchWait({ phase: 'starting', ...wait, back: Array.from({ length: 9 }, (_, i) => `#000${i}`) })).toBeNull(); // 8 seats at most
    expect(readRematchWait({ phase: 'starting', ...wait, waitEndsAt: '30000' })).toBeNull();
    expect(readRematchWait({ phase: 'starting', ...wait, serverNow: -1 })).toBeNull();
    expect(readRematchWait({ phase: 'lobby', ...wait })).toBeNull();
    expect(readRematchWait({ phase: 'starting' })).toBeNull(); // an older server, or a normal start
    expect(readRematchWait(null)).toBeNull();
  });
});
