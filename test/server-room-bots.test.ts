// online-bots Task 1.2: Room messages, identity guard and host (R-3.3, R-15.5, C-176; spec §3.1, §3.2, Q5, Q6).
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, parseClientMsg, type LobbyView } from '../src/shared/protocol';
import { LOBBY_EMPTY_CLOSE_MS } from '../src/server/room/room';
import { roomRig, type RoomRig } from './helpers/roomRig';

const H = '#0001';
const view = (r: RoomRig, socket: string): LobbyView => r.last(socket, 'lobby')!.lobby;
const stored = (r: RoomRig) => r.store.get<{ phase: string; lobby: { seats: string[]; host: string }; fight: { result: { fights: { color: string; rounds: { playerId: string }[][] }[] } } | null }>('room')!;

/** The host and `people - 1` guests, then `bots` bots added by the host. */
function lobbyOf(people: number, bots: number): { r: RoomRig; s: string[] } {
  const r = roomRig();
  const s = Array.from({ length: people }, (_, i) => r.join(`#000${i + 1}`, i === 0 ? 'Host' : `P${i + 1}`));
  for (let i = 0; i < bots; i++) r.say(s[0]!, { t: 'lobby.addBot' });
  return { r, s };
}

describe('bots: the Room lobby', () => {
  it('bots §3.2: a bot: ID can\'t say hello, join or bind a socket', () => {
    const { r, s } = lobbyOf(2, 1);
    const hello = (playerId: string) => ({ t: 'hello' as const, v: PROTOCOL_VERSION, playerId, token: 'tok-0123456789abcdef', name: 'X', lastSeq: null });
    // A socket the Worker did not bind, claiming the seated bot (a rejoin) or a new bot ID (a join).
    const a = r.open();
    r.say(a, hello('bot:1'));
    const b = r.open();
    r.say(b, hello('bot:2'));
    // A socket bound to a bot: ID at the upgrade.
    const c = r.open('bot:1');
    r.say(c, hello('bot:1'));
    expect(r.closed).toEqual(expect.arrayContaining([a, b, c]));
    for (const sock of [a, b, c]) expect(r.to(sock).some((m) => m.t === 'lobby')).toBe(false);
    expect(stored(r).lobby.seats).toEqual([H, '#0002', 'bot:1']);
    // Bots get no Rejoin record.
    expect(r.directoryCalls.some((c) => (c.args[0] as string).startsWith('bot:'))).toBe(false);
    expect(view(r, s[1]!).seats[2]!.online).toBe(true);
  });

  it('bots R-3.3: the host adds and removes bots; a guest can\'t', () => {
    const { r, s } = lobbyOf(2, 2);
    expect(view(r, s[1]!).seats.map((x) => x.playerId)).toEqual([H, '#0002', 'bot:1', 'bot:2']);
    r.say(s[1]!, { t: 'lobby.addBot' });
    r.say(s[1]!, { t: 'lobby.removeBot', id: 'bot:1' });
    expect(stored(r).lobby.seats).toEqual([H, '#0002', 'bot:1', 'bot:2']);
    r.say(s[0]!, { t: 'lobby.removeBot', id: 'bot:1' });
    expect(view(r, s[1]!).seats.map((x) => x.playerId)).toEqual([H, '#0002', 'bot:2']);
  });

  it('bots Review 2: add and remove are refused in the fight phase; seats, colours and the fight list are unchanged', () => {
    const { r, s } = lobbyOf(2, 1);
    r.say(s[1]!, { t: 'lobby.color', color: 'Red' }); // both people on Red: a fight
    r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    r.say(s[0]!, { t: 'lobby.stage', stage: 'mode' });
    r.say(s[0]!, { t: 'lobby.start' });
    const before = stored(r);
    expect(before.phase).toBe('fight');
    // C-176: the fight is among people only.
    const fighters = before.fight!.result.fights.flatMap((f) => f.rounds.flat().map((d) => d.playerId));
    expect(fighters.some((id) => id.startsWith('bot:'))).toBe(false);
    r.say(s[0]!, { t: 'lobby.addBot' });
    r.say(s[0]!, { t: 'lobby.removeBot', id: 'bot:1' });
    expect(stored(r)).toEqual(before);
  });

  it('bots R-15.5 Q5: the Room refuses start with 1 person + bots', () => {
    const { r, s } = lobbyOf(1, 2);
    r.say(s[0]!, { t: 'lobby.mode', mode: 'FFA' });
    r.say(s[0]!, { t: 'lobby.stage', stage: 'mode' });
    r.say(s[0]!, { t: 'lobby.start' });
    expect(stored(r).phase).toBe('lobby');
  });

  it('bots R-3.3 Q6: the host leaves → host passes to the next person, never a bot', () => {
    const { r, s } = lobbyOf(2, 2);
    r.say(s[0]!, { t: 'lobby.swap', a: 1, b: 3 }); // seats: host, bot:2, bot:1, #0002
    r.say(s[0]!, { t: 'lobby.leave' });
    expect(view(r, s[1]!).host).toBe('#0002');
  });

  it('bots Q6: the last person leaves a lobby of bots → it closes', () => {
    const { r, s } = lobbyOf(1, 3);
    r.say(s[0]!, { t: 'lobby.leave' });
    expect(stored(r).lobby.seats).toEqual([]);
    r.advance(LOBBY_EMPTY_CLOSE_MS + 1);
    expect(stored(r).phase).toBe('closed');
  });

  it('bots §3.2: every LobbyView marks bots and shows them online', () => {
    const { r, s } = lobbyOf(2, 1);
    r.drop(s[1]!);
    r.advance(60_000); // the person's grace has run out; the bot never goes offline
    const v = view(r, s[0]!);
    expect(v.seats.map((x) => [x.playerId, x.bot, x.online])).toEqual([
      [H, false, true],
      ['#0002', false, false],
      ['bot:1', true, true],
    ]);
    expect(v.botLevel).toBe('easy');
    const { r: r2, s: s2 } = lobbyOf(2, 0);
    expect(view(r2, s2[0]!).botLevel).toBeNull();
  });

  it('bots Review 5: the LobbyView still matches the old shape plus the new optional fields; an unknown message from an old build is refused cleanly', () => {
    const { r, s } = lobbyOf(2, 1);
    const v = view(r, s[1]!);
    expect(Object.keys(v).sort()).toEqual(['botLevel', 'code', 'host', 'mode', 'phase', 'rules', 'seats', 'stage']);
    expect(Object.keys(v.seats[2]!).sort()).toEqual(['bot', 'botLevel', 'color', 'name', 'online', 'playerId', 'seat']); // + R-15.5 v1.7 botLevel
    expect(Object.keys(v.seats[0]!).sort()).toEqual(['bot', 'color', 'name', 'online', 'playerId', 'seat']);
    // The two new messages parse only in their exact shape; anything else is dropped as before.
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.addBot' }))).toEqual({ t: 'lobby.addBot' });
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.removeBot', id: 'bot:1' }))).toEqual({ t: 'lobby.removeBot', id: 'bot:1' });
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.addBot', level: 'hard' }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.removeBot', id: 7 }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.kickBot' }))).toBeNull();
    const n = r.to(s[1]!).length;
    r.sayRaw(s[1]!, JSON.stringify({ t: 'lobby.kickBot' }));
    expect(stored(r).lobby.seats).toHaveLength(3);
    expect(r.closed).not.toContain(s[1]);
    expect(r.to(s[1]!).length).toBeGreaterThanOrEqual(n);
  });
});
