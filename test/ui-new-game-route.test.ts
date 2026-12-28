import { describe, expect, it } from 'vitest';
import { MODES_BY_COUNT as ENGINE_MODES } from '../src/engine/setup';
import { MODES_BY_COUNT, parseNewGame } from '../src/ui/logic/newGameRoute';

describe('dev new-game route (phase-3-ui §3.2)', () => {
  it('newGame route: #/new?n=6&mode=3v3&timer=30&homeLock=1&seed=42&open=1 parses; bad combinations give an error', () => {
    expect(parseNewGame('n=6&mode=3v3&timer=30&homeLock=1&seed=42&open=1')).toEqual({
      settings: { playerCount: 6, mode: '3v3', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: 30 },
      seed: 42,
      open: true,
      autoplay: false,
      nearEnd: false,
    });
    // Every §0 setting, and autoplay (Task 4.5).
    expect(parseNewGame('n=4&mode=2v2&teammateControl=1&openHands=1&seed=7&autoplay=1')).toEqual({
      settings: { playerCount: 4, mode: '2v2', teammateControl: true, homeLock: false, openHands: true, turnTimerSeconds: null },
      seed: 7,
      open: false,
      autoplay: true,
      nearEnd: false,
    });
    // Defaults: FFA for 3, 5, 7, 8; the mode for 4.
    expect(parseNewGame('n=5&seed=1')).toMatchObject({ settings: { playerCount: 5, mode: 'FFA' } });
    expect(parseNewGame('n=4&seed=1')).toMatchObject({ settings: { mode: '2v2' } });

    const bad = [
      'n=4&mode=FFA&seed=1', // R-3.1
      'n=5&mode=2v2&seed=1',
      'n=8&mode=3v3&seed=1',
      'n=2&seed=1',
      'n=9&seed=1',
      'n=six&seed=1',
      'n=6&mode=4v4&seed=1',
      'n=6&mode=3v3&timer=0&seed=1',
      'n=6&mode=3v3&timer=-5&seed=1',
      'n=6&mode=3v3&timer=abc&seed=1',
      'n=6&mode=3v3&homeLock=yes&seed=1',
      'n=6&mode=3v3&seed=1.5',
      'n=6&mode=3v3&seed=x',
      'n=6&mode=3v3&open=1&autoplay=1&seed=1', // one tester or none, not both
      'mode=3v3&seed=1',
      'n=6&mode=3v3&seed=1&color=Red', // unknown key
    ];
    for (const q of bad) expect(parseNewGame(q), q).toEqual({ error: expect.any(String) });
  });

  it('newGame route: a missing seed is null (the caller draws one)', () => {
    expect(parseNewGame('n=3')).toMatchObject({ seed: null });
  });
});

describe('dev new-game route: R-3.1 table', () => {
  it('R-3.1: the route uses the engine\'s mode table', () => {
    expect(MODES_BY_COUNT).toEqual(ENGINE_MODES);
  });

  it('newGame route: the dev timer is at least 5 s, so Easy bots never time out (Blake, 2026-12-04)', () => {
    expect(parseNewGame('n=6&mode=3v3&timer=4')).toEqual({ error: expect.any(String) });
    expect(parseNewGame('n=6&mode=3v3&timer=5')).toMatchObject({ settings: { turnTimerSeconds: 5 } });
  });
});
