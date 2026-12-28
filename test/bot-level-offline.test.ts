// bot-levels plan Task 7.1: the `decide` dispatch and the offline (Play vs AI) level (spec §3, §5; R-15.5, R-5.4).
// Stored positions and a few bot turns only, no games.
import { describe, expect, it } from 'vitest';
import { botLevelSlot, KEYS, savedGameSlot } from '../src/app/storage';
import { botRng, easyDecide } from '../src/bots/easy';
import { BOT_LEVELS, decide, type BotLevel } from '../src/bots/decide';
import { hardDecide } from '../src/bots/hard';
import { impossibleDecide } from '../src/bots/impossible';
import { mediumDecide } from '../src/bots/medium';
import { createSeededRng, listLegalMoves, viewFor, type State } from '../src/engine/index';
import { parseSavedGame } from '../src/session/local/saved';
import { resumeLocalSession } from '../src/session/local/session';
import type { SavedGame } from '../src/session/local/types';
import { configFromGame, defaultConfig } from '../src/ui/logic/playVsAi';
import { botPositions } from './helpers/botPositions';
import { fakeClock } from './helpers/fakeClock';
import { memoryStore, rig, seatsFor, settingsOf } from './helpers/sessionDriver';

const rng = () => createSeededRng(99);
/** A few stored play and pass positions (each level's own tests cover the rest). */
const positions = () => botPositions().filter((_, i) => i % 40 === 0);

describe('decide: one entry for every level (bot-levels §3, plan Task 7.1)', () => {
  it('R-15.5: the four levels, in picker order', () => {
    expect(BOT_LEVELS).toEqual(['easy', 'medium', 'hard', 'impossible']);
  });

  it('bot-levels §3 (F5): Easy, Medium and Hard get only their SeatView and its legal moves; Impossible gets the State', () => {
    const ps = positions();
    expect(ps.length).toBeGreaterThan(3);
    const own: Record<BotLevel, (s: State, seat: number) => unknown> = {
      easy: (s, seat) => easyDecide(viewFor(s, seat), seat, s.phase === 'play' ? listLegalMoves(viewFor(s, seat), seat) : [], rng()),
      medium: (s, seat) => mediumDecide(viewFor(s, seat), seat, s.phase === 'play' ? listLegalMoves(viewFor(s, seat), seat) : [], rng()),
      hard: (s, seat) => hardDecide(viewFor(s, seat), seat, s.phase === 'play' ? listLegalMoves(viewFor(s, seat), seat) : [], rng()),
      impossible: (s, seat) => impossibleDecide(s, seat, s.phase === 'play' ? listLegalMoves(viewFor(s, seat), seat) : [], rng()),
    };
    for (const p of ps) for (const level of BOT_LEVELS) expect(decide(level, p.state, p.seat, rng()), `${level} ${p.id}`).toEqual(own[level](p.state, p.seat));
  }, 60_000);

  it('R-5.4: below Impossible, another seat\'s hand never changes the choice', () => {
    for (const p of positions()) {
      const other = (p.seat + 1) % p.state.settings.playerCount;
      const swapped: State = { ...p.state, hands: p.state.hands.map((h, k) => (k === other ? [...h].reverse().slice(0, Math.max(0, h.length - 1)) : h)) };
      for (const level of ['easy', 'medium', 'hard'] as const) expect(decide(level, swapped, p.seat, rng()), `${level} ${p.id}`).toEqual(decide(level, p.state, p.seat, rng()));
    }
  }, 60_000);
});

describe('Play vs AI: the one level for every bot (bot-levels §5, R-15.5)', () => {
  it('R-15.5: every bot plays at the game\'s level (Hard here), through decide', () => {
    const s = settingsOf(5, 'FFA');
    const r = rig(s, { seats: seatsFor(s, 'bot'), dev: true, botLevel: 'hard' });
    const st = r.session.view(r.session.view(0).turn.seat);
    const seat = st.turn.seat;
    // The session's own State isn't public; the hard choice from the seat's view is the same (Hard reads only the view).
    const want = hardDecide(st, seat, r.session.legalMoves(seat), botRng(3, seat, st.round.number, st.turn.number, 1));
    // Easy would play something else here, so the test tells the levels apart.
    expect(easyDecide(st, seat, r.session.legalMoves(seat), botRng(3, seat, st.round.number, st.turn.number, 1))).not.toEqual(want);
    r.session.idle();
    r.clock.advance(800);
    expect(r.session.history(0)[0]).toMatchObject({ seat, action: want });
    expect(r.session.botLevel()).toBe('hard');
  });

  it('R-15.5: a session started without a level plays Easy', () => {
    const s = settingsOf(5, 'FFA');
    expect(rig(s, { seats: seatsFor(s, 'bot'), dev: true }).session.botLevel()).toBe('easy');
  });

  it('bot-levels §5: the saved game keeps the level, and a resume plays at it', () => {
    const s = settingsOf(5, 'FFA');
    const r = rig(s, { seats: seatsFor(s, 'bot'), botLevel: 'impossible' });
    r.session.idle();
    r.clock.advance(800);
    const saved = (JSON.parse(r.store.getItem(KEYS.savedGame)!) as { value: SavedGame }).value;
    expect(saved.botLevel).toBe('impossible');
    const back = resumeLocalSession(parseSavedGame(saved)!, { clock: fakeClock(9_000_000), slot: savedGameSlot(memoryStore()) });
    expect(back.botLevel()).toBe('impossible');
  });

  it('bot-levels §5: a save from before levels, or with an unknown level, plays Easy', () => {
    const s = settingsOf(5, 'FFA');
    const r = rig(s, { seats: seatsFor(s, 'bot'), botLevel: 'medium' });
    r.session.idle();
    r.clock.advance(800);
    const saved = (JSON.parse(r.store.getItem(KEYS.savedGame)!) as { value: SavedGame }).value;
    const { botLevel: _gone, ...old } = saved;
    expect(parseSavedGame(old)?.botLevel).toBe('easy');
    expect(parseSavedGame({ ...saved, botLevel: 'godlike' })?.botLevel).toBe('easy');
    expect(parseSavedGame(saved)?.botLevel).toBe('medium');
  });

  it('bot-levels §5: the phone remembers the last pick; bad or missing data reads as none', () => {
    const store = memoryStore();
    const slot = botLevelSlot(store);
    expect(slot.read()).toBeNull();
    slot.write('hard');
    expect(botLevelSlot(store).read()).toBe('hard');
    store.setItem(KEYS.botLevel, JSON.stringify({ version: 1, value: 'godlike' }));
    expect(botLevelSlot(store).read()).toBeNull();
  });

  it('bot-levels §5: 04 opens on the remembered level (Easy with none); Play again keeps the game\'s level', () => {
    expect(defaultConfig(null).difficulty).toBe('easy');
    expect(defaultConfig(null, 'impossible').difficulty).toBe('impossible');
    const s = settingsOf(4, '2v2');
    expect(configFromGame(seatsFor(s), s, 'medium').difficulty).toBe('medium');
    expect(configFromGame(seatsFor(s), s).difficulty).toBe('easy');
  });
});
