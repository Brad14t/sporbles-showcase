// Task 8.1: chat on the server (phase-4-online §8.1; R-15.6, C-187, Q15, §9). Short setups only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyChat, postChat } from '../src/server/room/chat';
import { GAME_KEY, logKey } from '../src/server/room/persist';
import { roomRig } from './helpers/roomRig';
import { started } from './helpers/startedRoom';

afterEach(() => vi.restoreAllMocks());

const chats = (r: ReturnType<typeof roomRig>, sock: string) => r.to(sock).filter((m) => m.t === 'chat');
const gameBytes = (r: ReturnType<typeof roomRig>) => JSON.stringify([r.store.get(GAME_KEY), r.store.list('log:').map((k) => r.store.get(k))]);

describe('C-187: chat', () => {
  it("C-187: chat is relayed to every seat with the sender's seat from the socket", () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[1]!, { t: 'chat', text: '  hello there  ' });
    for (const s of socks) expect(chats(r, s)).toEqual([{ t: 'chat', m: { seat: 1, text: 'hello there', at: r.clock.now() } }]);
    // A message that names a seat is not a chat message at all (§5.1, §9): nothing is relayed.
    r.sayRaw(socks[2]!, JSON.stringify({ t: 'chat', text: 'i am seat 0', seat: 0 }));
    expect(chats(r, socks[0]!)).toHaveLength(1);
  });

  it('C-187: the stored game snapshot is byte-identical before and after chat', () => {
    const { r, socks } = started(3, 'FFA');
    const before = gameBytes(r);
    for (let i = 0; i < 7; i++) {
      r.say(socks[i % 3]!, { t: 'chat', text: `hi ${i}` });
      r.advance(1_000);
    }
    expect(gameBytes(r)).toBe(before);
    expect(r.store.list('log:')).toEqual([]);
    expect(logKey(0)).toBe('log:000000');
  });

  it('Q15: a 6th message in one second is dropped silently', () => {
    const { r, socks } = started(3, 'FFA');
    for (let i = 0; i < 6; i++) r.say(socks[0]!, { t: 'chat', text: `m${i}` });
    expect(chats(r, socks[1]!).map((m) => (m.t === 'chat' ? m.m.text : ''))).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    expect(chats(r, socks[0]!)).toHaveLength(5); // the sender got nothing extra, not even a refusal
    expect(r.to(socks[0]!).filter((m) => m.t === 'actResult')).toEqual([]);
    // Another seat has its own bucket; and one second later the first seat may speak again.
    r.say(socks[2]!, { t: 'chat', text: 'me too' });
    expect(chats(r, socks[1]!)).toHaveLength(6);
    r.advance(1_000);
    r.say(socks[0]!, { t: 'chat', text: 'again' });
    expect(chats(r, socks[1]!)).toHaveLength(7);
  });

  it('Q15: empty, blank and over-200-character text is dropped, 200 exactly is relayed', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'chat', text: '   ' });
    r.say(socks[0]!, { t: 'chat', text: 'x'.repeat(201) });
    expect(chats(r, socks[1]!)).toEqual([]);
    r.say(socks[0]!, { t: 'chat', text: 'x'.repeat(200) });
    expect(chats(r, socks[1]!)).toHaveLength(1);
  });

  it('§8.1: a rejoin snapshot carries the last 5 messages, also after a restart', () => {
    const { r, socks } = started(3, 'FFA');
    for (let i = 0; i < 7; i++) {
      r.say(socks[i % 2]!, { t: 'chat', text: `line ${i}` });
      r.advance(1_000);
    }
    r.drop(socks[2]!);
    r.restart();
    const back = r.join('#0003');
    const snap = r.last(back, 'snapshot')!.snap;
    expect(snap.chat.map((m) => m.text)).toEqual(['line 2', 'line 3', 'line 4', 'line 5', 'line 6']);
    expect(snap.chat.map((m) => m.seat)).toEqual([0, 1, 0, 1, 0]);
  });

  it('§8.1: chat from someone without a seat, or before the game, is ignored', () => {
    const { r, socks } = started(3, 'FFA');
    const stranger = r.open(); // never said hello
    r.say(stranger, { t: 'chat', text: 'hi' });
    expect(r.to(socks[0]!).filter((m) => m.t === 'chat')).toEqual([]);
    const lobby = roomRig();
    const a = lobby.join('#0001');
    lobby.say(a, { t: 'chat', text: 'hi lobby' });
    expect(chats(lobby, a)).toEqual([]);
  });

  it('§9: chat text never reaches the log sink', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'chat', text: 'very private words' });
    r.say(socks[0]!, { t: 'chat', text: 'x'.repeat(300) }); // dropped by the parser
    for (let i = 0; i < 8; i++) r.say(socks[1]!, { t: 'chat', text: 'very private words too' }); // rate limited
    r.restart();
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain('private');
  });
});

describe('Q15: the bucket, pure', () => {
  it('Q15: refills one a second, never above 5, and a dropped message costs nothing', () => {
    let c = emptyChat();
    for (let i = 0; i < 5; i++) c = postChat(c, 0, 'a', 0).c;
    expect(postChat(c, 0, 'a', 0).relay).toBeNull();
    expect(postChat(c, 0, 'a', 999).relay).toBeNull();
    expect(postChat(c, 0, 'a', 1_000).relay).not.toBeNull();
    const idle = postChat(c, 0, 'a', 3_600_000).c;
    expect(idle.buckets[0]!.tokens).toBe(4); // capped at 5 before this message
  });
});
