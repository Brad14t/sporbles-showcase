import { describe, expect, it } from 'vitest';
import { SCREEN_IDS, type ScreenId } from '../src/app/screens';
import { createUpdateGate, isGameScreen } from '../src/app/pwa/updateGate';

const GAME: ScreenId[] = [
  '09-game-board', '10-card-choices', '11-seven-split', '12-kills-and-home', '13-discard-and-fold',
  '14-pass-phase', '15-chat', '16-game-info', '17-collusion', '18-eliminations',
];

describe('app updates wait until no game is on screen (phase-3-ui §2.3)', () => {
  it('pwa: screens 09–18 are game screens and no others are', () => {
    expect(SCREEN_IDS.filter(isGameScreen)).toEqual(GAME);
  });

  it('pwa: a waiting update is applied at once when no game screen is showing', () => {
    let applied = 0;
    const gate = createUpdateGate(() => applied++, '01-main-menu');
    gate.updateReady();
    expect(applied).toBe(1);
  });

  it('pwa: a waiting update is held during a game and applied once on leaving it', () => {
    let applied = 0;
    const gate = createUpdateGate(() => applied++, '01-main-menu');
    gate.screenChanged('09-game-board');
    gate.updateReady();
    gate.screenChanged('16-game-info'); // still in the game
    gate.screenChanged('12-kills-and-home');
    expect(applied).toBe(0);
    gate.screenChanged('20-game-over');
    expect(applied).toBe(1);
    gate.screenChanged('01-main-menu');
    expect(applied).toBe(1); // only once
  });

  it('pwa: with no update waiting, screen changes apply nothing', () => {
    let applied = 0;
    const gate = createUpdateGate(() => applied++, '09-game-board');
    gate.screenChanged('01-main-menu');
    expect(applied).toBe(0);
  });
});
