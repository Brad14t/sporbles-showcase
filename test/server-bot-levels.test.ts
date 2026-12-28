// bot-levels plan Task 7.3: one level per bot online (R-15.5 v1.7; spec §5, §6.1 "Lobby", §3 "Never on a phone").
// Lobby reducer, Room messages and one bot turn per level; no game is played.
import { describe, expect, it } from 'vitest';
import { BOT_LEVELS as BOTS_LEVELS, decide, type BotLevel as BotsLevel } from '../src/bots/decide';
import { botRng } from '../src/bots/easy';
import type { State } from '../src/engine/index';
import { botDecision } from '../src/server/room/bots';
import { scenario } from '../src/server/room/devScenario';
import { levelOfSeat, type StoredGame } from '../src/server/room/game';
import { addBot, botLevelOf, join, lobbyView, newLobby, removeBot, setBotLevel, setStage, setMode, type LobbyResult, type LobbyState } from '../src/server/room/lobby';
import { rematchLobby, rematchSpecOf } from '../src/server/room/rematch';
import { BOT_LEVELS, nextBotLevel, parseClientMsg, type BotLevel, type LobbyView } from '../src/shared/protocol';
import { stored, tamper } from './helpers/startedRoom';
import { roomRig, type RoomRig } from './helpers/roomRig';

const H = '#0001';
const G = '#0002';
const ok = (r: LobbyResult): LobbyState => {
  if (!r.ok) throw new Error(`refused: ${r.error}`);
  return r.l;
};
/** Host + one guest + `n` bots. */
function lobby(n: number): LobbyState {
  let l = ok(join(newLobby('KQWZ', { playerId: H, name: 'Host', color: 'Red' }, 0), { playerId: G, name: 'Sam', color: null }));
  for (let i = 0; i < n; i++) l = ok(addBot(l, H));
  return l;
}

describe('bot levels: protocol (bot-levels §5)', () => {
  it('R-15.5: BotLevel has the four levels, the same on the phone and in the bots', () => {
    expect(BOT_LEVELS).toEqual(['easy', 'medium', 'hard', 'impossible']);
    expect(BOT_LEVELS).toEqual(BOTS_LEVELS);
    const a: BotLevel = 'impossible' as BotsLevel;
    const b: BotsLevel = a;
    expect(b).toBe('impossible');
  });

  it('bot-levels §5: the chip cycles Easy → Medium → Hard → Impossible → Easy', () => {
    expect(['easy', 'medium', 'hard', 'impossible'].map((l) => nextBotLevel(l as BotLevel))).toEqual(['medium', 'hard', 'impossible', 'easy']);
  });

  it('bot-levels §5: setBotLevel { botId, level } parses only in its exact shape, with a known level', () => {
    const msg = { t: 'lobby.setBotLevel', botId: 'bot:1', level: 'hard' };
    expect(parseClientMsg(JSON.stringify(msg))).toEqual(msg);
    expect(parseClientMsg(JSON.stringify({ ...msg, level: 'godlike' }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ ...msg, botId: 3 }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ ...msg, extra: 1 }))).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'lobby.setBotLevel', botId: 'bot:1' }))).toBeNull();
  });
});

describe('bot levels: the lobby reducer (R-15.5 v1.7)', () => {
  it('R-15.5: a new bot starts on Easy; a removed and re-added bot starts on Easy again', () => {
    let l = lobby(2);
    expect(botLevelOf(l, 'bot:1')).toBe('easy');
    l = ok(setBotLevel(l, H, 'bot:1', 'hard'));
    l = ok(removeBot(l, H, 'bot:1'));
    l = ok(addBot(l, H)); // takes bot:1 again
    expect(l.seats).toContain('bot:1');
    expect(botLevelOf(l, 'bot:1')).toBe('easy');
  });

  it('R-15.5: the host sets each bot\'s level separately', () => {
    let l = lobby(2);
    l = ok(setBotLevel(l, H, 'bot:2', 'impossible'));
    expect(botLevelOf(l, 'bot:1')).toBe('easy');
    expect(botLevelOf(l, 'bot:2')).toBe('impossible');
  });

  it('R-15.5: host only, Waiting stage only, bot seats only', () => {
    const l = lobby(1);
    expect(setBotLevel(l, G, 'bot:1', 'hard')).toEqual({ ok: false, error: 'notHost' });
    expect(setBotLevel(l, H, G, 'hard')).toEqual({ ok: false, error: 'notBot' });
    expect(setBotLevel(l, H, 'bot:5', 'hard')).toEqual({ ok: false, error: 'notBot' }); // not seated
    const inMode = ok(setStage(ok(setMode(l, H, 'FFA')), H, 'mode'));
    expect(setBotLevel(inMode, H, 'bot:1', 'hard')).toEqual({ ok: false, error: 'notWaiting' });
  });

  it('R-15.5: the level is public: every LobbyView shows each bot seat\'s level, and no person seat has one', () => {
    const l = ok(setBotLevel(lobby(2), H, 'bot:2', 'medium'));
    const v = lobbyView(l, () => true);
    expect(v.seats.map((s) => s.botLevel)).toEqual([undefined, undefined, 'easy', 'medium']);
    // Old builds read the top-level field only to know a bot is seated (review F6).
    expect(v.botLevel).toBe('easy');
    expect(lobbyView(lobby(0), () => true).botLevel).toBeNull();
  });

  it('R-15.5: an old stored lobby (one level for all, or none) gives Easy for every bot', () => {
    const old = { ...lobby(1), botLevel: 'easy' } as LobbyState;
    expect(botLevelOf(old, 'bot:1')).toBe('easy');
  });

  it('R-15.5: the rematch keeps each bot\'s level', () => {
    const l = ok(setBotLevel(lobby(2), H, 'bot:2', 'hard'));
    const g = {
      seats: l.seats.map((id, seat) => ({ seat, name: l.players[id]!.name, color: l.players[id]!.color, controller: id.startsWith('bot:') ? ('bot' as const) : ('human' as const), team: null })),
      players: [...l.seats],
      settings: { playerCount: 4, mode: '2v2' as const, teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null },
      meta: { bot: true, dev: false, counts: false },
      botLevels: { 2: 'easy', 3: 'hard' } as Record<number, BotLevel>,
    };
    const back = rematchLobby('NEWC', rematchSpecOf(g, l), 0);
    expect(botLevelOf(back, 'bot:1')).toBe('easy');
    expect(botLevelOf(back, 'bot:2')).toBe('hard');
  });
});

describe('bot levels: the game (R-15.5)', () => {
  it('R-15.5: an old stored game (one level for all, or none) plays every bot on Easy', () => {
    expect(levelOfSeat({ botLevel: 'easy' } as unknown as StoredGame, 2)).toBe('easy');
    expect(levelOfSeat({} as StoredGame, 2)).toBe('easy');
    expect(levelOfSeat({ botLevels: { 2: 'hard' } } as unknown as StoredGame, 2)).toBe('hard');
  });

  it('bot-levels §3: botDecision picks by the seat\'s level (decide, with the same botRng)', () => {
    const s = scenario({ n: 3, marbles: { 0: [5], 1: [36], 2: [20] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['8', '9', 'Q'] }, turn: 2 });
    for (const level of BOT_LEVELS) expect(botDecision(s, 2, 42, level), level).toEqual(decide(level, s, 2, botRng(42, 2, s.round.number, s.turn.number, 1)));
  });
});

// ---- The Room ------------------------------------------------------------------------------------------------

const view = (r: RoomRig, socket: string): LobbyView => r.last(socket, 'lobby')!.lobby;
const storedLobby = (r: RoomRig) => r.store.get<{ lobby: LobbyState }>('room')!.lobby;

function room(bots: number) {
  const r = roomRig();
  const socks = [H, G].map((id) => r.join(id));
  for (let i = 0; i < bots; i++) r.say(socks[0]!, { t: 'lobby.addBot' });
  return { r, socks };
}

/** Seat 2 (the bot) to play in a 3-seat FFA: Hard kills seat 0's marble at 25 with the 5; Easy doesn't (checked below). */
const botTurn = (): State => scenario({ n: 3, marbles: { 0: [25], 1: [36], 2: [20] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['5', '2', 'K'] }, turn: 2 });

function playOneBotTurn(level: BotLevel) {
  const { r, socks } = room(1);
  if (level !== 'easy') r.say(socks[0]!, { t: 'lobby.setBotLevel', botId: 'bot:1', level });
  r.say(socks[0]!, { t: 'lobby.mode', mode: 'FFA' });
  r.say(socks[0]!, { t: 'lobby.start' });
  tamper(r, (g) => {
    g.state = botTurn();
  });
  r.advance(60_000);
  return { r, socks };
}

describe('bot levels: the Room (R-15.5 v1.7)', () => {
  it('R-15.5: the host\'s setBotLevel reaches every phone; a guest\'s is refused', () => {
    const { r, socks } = room(1);
    r.say(socks[1]!, { t: 'lobby.setBotLevel', botId: 'bot:1', level: 'hard' });
    expect(botLevelOf(storedLobby(r), 'bot:1')).toBe('easy');
    r.say(socks[0]!, { t: 'lobby.setBotLevel', botId: 'bot:1', level: 'hard' });
    expect(view(r, socks[1]!).seats[2]!.botLevel).toBe('hard');
    expect(view(r, socks[0]!).seats[2]!.botLevel).toBe('hard');
  });

  it('R-15.5: the started game keeps each bot seat\'s level, and the bot plays at it', () => {
    const s = botTurn();
    const { r } = playOneBotTurn('hard');
    const g = stored(r) as unknown as StoredGame;
    expect(botDecision(s, 2, g.botSeed!, 'hard')).not.toEqual(botDecision(s, 2, g.botSeed!, 'easy')); // the position tells them apart
    expect(g.botLevels).toEqual({ 2: 'hard' });
    const last = stored(r).log.at(-1)!;
    expect(last.seat).toBe(2);
    expect(last.action).toEqual(botDecision(s, 2, g.botSeed!, 'hard'));
  });

  it.each(BOT_LEVELS)('R-5.4: at %s, no message carries the bot\'s hand, botSeed, its level\'s search or score', (level) => {
    const { r } = playOneBotTurn(level);
    expect(stored(r).log.at(-1)!.seat).toBe(2);
    const seed = (stored(r) as unknown as StoredGame).botSeed!;
    for (const { msg } of r.sent) {
      const text = JSON.stringify(msg);
      for (const bad of ['botSeed', String(seed), 'options', 'nodes', 'score', 'depth']) expect(text, `${level} ${msg.t}`).not.toContain(bad);
      // R-5.4: the bot's hand goes out only as a count.
      if (msg.t === 'batch') expect(Array.isArray(msg.batch.view.hands[2])).toBe(false);
      if (msg.t === 'snapshot') expect(Array.isArray(msg.snap.view.hands[2])).toBe(false);
    }
  });
});
