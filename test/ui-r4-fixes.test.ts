// R4 final-review fixes (Blake, 2026-12-05): Play again setup, a finished game's save, open:true saves, near-end dev start.
import { describe, expect, it } from 'vitest';
import { createSeededRng, listLegalMoves, applyMove, newGame, viewFor } from '../src/engine/index';
import { createLocalSession, saveOrClear, tryResumeLocalSession } from '../src/session/local/session';
import { parseSavedGame } from '../src/session/local/saved';
import { savedGameSlot } from '../src/app/storage';
import { configFromGame } from '../src/ui/logic/playVsAi';
import { parseNewGame } from '../src/ui/logic/newGameRoute';
import { nearEndState } from '../src/ui/dev/nearEnd';
import { fakeClock } from './helpers/fakeClock';
import { memoryStore, seatsFor, settingsOf } from './helpers/sessionDriver';
import { scenario } from './helpers/scenario';

describe('Play again uses the finished game, not the menu (R4 item 1)', () => {
  it('R-3.1: configFromGame gives the game\'s own mode, count and the human colour (so Play again after Rejoin repeats it)', () => {
    const s = settingsOf(6, '3v3');
    const seats = seatsFor(s, 'human', 'Royal');
    expect(configFromGame(seats, s)).toEqual({ mode: '3v3', playerCount: 6, color: 'Royal', difficulty: 'easy' });
    const f = settingsOf(7, 'FFA');
    expect(configFromGame(seatsFor(f, 'human', 'Lemon'), f)).toEqual({ mode: 'FFA', playerCount: 7, color: 'Lemon', difficulty: 'easy' });
  });
});

describe('a finished game leaves no save (R4 item 4, phase-3-ui §3.5)', () => {
  const slot = () => {
    const calls: string[] = [];
    return { calls, read: () => null, write: () => calls.push('write'), clear: () => calls.push('clear') };
  };
  const over = { ...scenario({ n: 3, mode: 'FFA' }), phase: 'over' as const };
  it('§3.5: the moment the engine has a result the save is cleared instead of written', () => {
    const s = slot();
    saveOrClear(over, {} as never, s);
    expect(s.calls).toEqual(['clear']);
  });
  it('§3.5: while the game is on, the save is written', () => {
    const s = slot();
    saveOrClear(scenario({ n: 3, mode: 'FFA' }), {} as never, s);
    expect(s.calls).toEqual(['write']);
  });
  it('§3.5: a dev near-end game is never saved (its start cannot be replayed from the seed)', () => {
    const store = memoryStore();
    const set = settingsOf(3, 'FFA');
    const sess = createLocalSession(
      { settings: set, seed: 5, botSeed: 5, seats: seatsFor(set), open: false, dev: true, start: (st) => ({ ...st, phase: 'over', result: { kind: 'seat', seat: 0 } }) },
      { clock: fakeClock(), slot: savedGameSlot(store) },
    );
    expect(sess.view(0).phase).toBe('over');
    expect(store.getItem('sporbles.savedGame')).toBeNull();
  });
});

describe('open:true saves outside dev builds (R4 item 5, R-5.4)', () => {
  const save = (open: boolean) => {
    const set = settingsOf(3, 'FFA');
    return { version: 1, settings: set, seed: 1, botSeed: 2, seats: seatsFor(set), actions: [], bot: true, open, dev: false, collusion: null };
  };
  it('R-5.4: a save with open:true is read as open:false when not a dev build', () => {
    expect(parseSavedGame(save(true), { dev: false })!.open).toBe(false);
  });
  it('R-5.4: dev builds keep the open table', () => {
    expect(parseSavedGame(save(true), { dev: true })!.open).toBe(true);
  });
  it('R-5.4: a resumed session in a non-dev build never shows other hands (open ignored)', () => {
    const slot = savedGameSlot(memoryStore());
    slot.write(save(true));
    const sess = tryResumeLocalSession({ clock: fakeClock(), slot }, { dev: false })!;
    const hands = sess.view(0).hands;
    expect(Array.isArray(hands[1])).toBe(false);
  });
});

describe('dev near-end start (#/new?nearEnd=1, R4 item "near-end dev start")', () => {
  it('parse: nearEnd=1 is accepted, and not together with autoplay', () => {
    const g = parseNewGame('n=4&mode=2v2&nearEnd=1');
    expect('error' in g).toBe(false);
    expect((g as { nearEnd: boolean }).nearEnd).toBe(true);
    expect(parseNewGame('n=4&mode=2v2&nearEnd=1&autoplay=1')).toEqual({ error: 'nearEnd and autoplay can’t both be on' });
  });
  it('R-12.1 / R-12.2: from the near-end start the human wins in one or two moves, in every mode and count', () => {
    const pairs = [[3, 'FFA'], [4, '2v2'], [5, 'FFA'], [6, '2v2v2'], [6, '3v3'], [6, 'FFA'], [7, 'FFA'], [8, 'FFA']] as const;
    for (const [n, mode] of pairs) {
      const set = settingsOf(n, mode);
      const rng = createSeededRng(11);
      const s0 = nearEndState(newGame(set, rng), 0);
      expect(s0.phase).toBe('play');
      expect(s0.turn.seat).toBe(0);
      let won = false;
      for (const m1 of listLegalMoves(s0, 0)) {
        const r1 = applyMove(s0, 0, m1, createSeededRng(1));
        if (!r1.ok) continue;
        if (r1.state.result) won = true;
      }
      expect(won, `${n}p ${mode}`).toBe(true);
      expect(viewFor(s0, 0).hands[0]).toBeTruthy();
    }
  });
});
