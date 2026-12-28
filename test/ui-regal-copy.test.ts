// Regal plan Task 6 (docs/design/regal-theme-handoff.md §3 and §4): one test per row of the themed-words table.
// Words come from the Regal frames (docs/design/screens/*--regal.html); Clean words are the baseline.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { themeAssets } from '../src/app/theme/themes';
import { burnTitle, foldTitle } from '../src/ui/logic/burn';
import { effectWords, wordKind } from '../src/ui/logic/killMarkers';
import { countdownSteps, DIFFICULTIES } from '../src/ui/logic/playVsAi';
import type { GameOverView } from '../src/ui/logic/gameOver';
import { MENU_COPY, MODE_STAGE_COPY, PLAY_AI_COPY, SETTINGS_COPY, STARTING_COPY, WAITING_COPY } from '../src/ui/screens/copy';
import { NewRoundBanner } from '../src/ui/screens/09-game-board/NewRoundBanner';
import { PassedBubble } from '../src/ui/screens/17-collusion/Collusion';
import { CONNECTION_WORDS } from '../src/ui/screens/19-connection/ConnectionOverlay';
import { GAME_OVER_WORDS } from '../src/ui/screens/20-game-over/GameOver';
import { LEADERBOARD_WORDS } from '../src/ui/screens/21-leaderboard/Leaderboard';

const html = (node: React.ReactElement) => renderToStaticMarkup(createElement(ThemeProvider, { theme: 'regal', applyToDocument: false, children: node }));
const R = 'regal' as const;

describe('Regal words, handoff §3 (R = Regal)', () => {
  it('kill pop: BANISHED! (theme word + one kill word per plain kill)', () => {
    expect(themeAssets(R).killWord).toBe('BANISHED!');
    expect(effectWords(R, { kills: 1, homes: 0, allHome: false })).toEqual(['BANISHED!']);
  });
  it('7 double kill: ROYAL DECREE!', () => {
    expect(effectWords(R, { kills: 2, homes: 0, allHome: false })).toEqual(['ROYAL DECREE!']);
    expect(wordKind('ROYAL DECREE!')).toBe('double');
  });
  it('marble home: SAFE IN THE KEEP!', () => {
    expect(effectWords(R, { kills: 0, homes: 1, allHome: false })).toEqual(['SAFE IN THE KEEP!']);
    expect(wordKind('SAFE IN THE KEEP!')).toBe('home');
  });
  it('all home: ALL HAIL! (and not also the single-home word)', () => {
    expect(effectWords(R, { kills: 0, homes: 1, allHome: true })).toEqual(['ALL HAIL!']);
    expect(wordKind('ALL HAIL!')).toBe('allhome');
  });
  it('kill and home in one move show both words', () => {
    expect(effectWords(R, { kills: 1, homes: 1, allHome: false })).toEqual(['BANISHED!', 'SAFE IN THE KEEP!']);
  });
  it('fold: Abdicated · try again next round', () => expect(foldTitle(R)).toBe('Abdicated · try again next round'));
  it('blockaded: 🏰 BESIEGED! 🏰 (a burn for another reason keeps the burn title)', () => {
    expect(burnTitle(R, 'blockaded')).toBe('🏰 BESIEGED! 🏰');
    expect(burnTitle(R, 'other')).toBe('Pick a card to burn 🔥');
  });
  it('game start: Hear ye! · 3 · 2 · 1 · CHARGE! (4 s)', () => {
    expect(STARTING_COPY[R].title).toBe('Hear ye!');
    expect(themeAssets(R).startWord).toBe('CHARGE!');
    expect(countdownSteps(R)).toEqual([{ label: '3', ms: 1000 }, { label: '2', ms: 1000 }, { label: '1', ms: 1000 }, { label: 'CHARGE!', ms: 1000 }]);
  });
  it('new round card: Round 2 · By royal decree', () => {
    const out = html(createElement(NewRoundBanner, { theme: R, round: 2 }));
    expect(out).toContain('Round 2');
    expect(out).toContain('By royal decree');
  });
  const winner = { seat: 0, name: 'Blake', color: 'Lime' as const };
  const ffa = (over: Partial<GameOverView>): GameOverView => ({ kind: 'ffa', youWon: true, headline: 'Blake wins!', winners: [winner], turns: 31, kills: 3, yourPlace: 3, rows: [], teams: null, recorded: true, notCounted: false, ...over });
  it('win: Long may Blake reign! (team: Long may Team A reign!)', () => {
    const w = GAME_OVER_WORDS[R];
    expect(w.title(ffa({}))).toBe('Long may Blake reign!');
    expect(w.title(ffa({ kind: 'team', headline: 'Team A wins!', yourPlace: null }))).toBe('Long may Team A reign!');
  });
  it('lose (everyone else): Dethroned. · Good game! Blake takes the crown · you placed 3rd', () => {
    const w = GAME_OVER_WORDS[R];
    expect(w.title(ffa({ youWon: false }))).toBe('Dethroned.');
    expect(w.sub(ffa({ youWon: false }))).toBe('Good game! Blake takes the crown · you placed 3rd · 31 turns');
  });
  it('lose in a team game has no place: Good game! Team A takes the crown', () => {
    expect(GAME_OVER_WORDS[R].sub(ffa({ youWon: false, kind: 'team', headline: 'Team A wins!', yourPlace: null }))).toBe('Good game! Team A takes the crown · 31 turns');
  });
  it('game over saved lines say Hall of Fame', () => {
    const w = GAME_OVER_WORDS[R];
    expect([w.savedWin, w.savedResult, w.savedTeam('Blake and Jo'), w.bots, w.notCounted]).toEqual([
      'Win saved to the Hall of Fame',
      'Result saved to the Hall of Fame',
      'Win saved to the Hall of Fame for Blake and Jo',
      "Bot games don't count in the Hall of Fame",
      'Not counted in the Hall of Fame',
    ]);
  });
  it('leaderboard name: Hall of Fame (screen, menu tile, Play vs AI footer)', () => {
    expect(LEADERBOARD_WORDS[R].title).toBe('Hall of Fame');
    expect(MENU_COPY[R].leaderboard).toBe('Hall of Fame');
    expect(PLAY_AI_COPY[R].footer).toBe("Bot games don't count toward the Hall of Fame");
  });
  it('counts on leaderboard: on, off, locked and "Not counted" lines say Hall of Fame', () => {
    const m = MODE_STAGE_COPY[R];
    expect(m.rows.counts).toEqual(['Counts in the Hall of Fame', "This game's result goes in the Hall of Fame.", "Just for fun. This game won't change the Hall of Fame."]);
    expect(m.botsLocked).toBe("Games with bots don't count in the Hall of Fame.");
    expect(STARTING_COPY[R].notCounted).toBe('Not counted in the Hall of Fame');
  });
  it('no server: The messenger is lost; reconnecting: Riding back to court…', () => {
    expect(CONNECTION_WORDS[R].noServer).toBe('The messenger is lost');
    expect(CONNECTION_WORDS[R].reconnecting).toBe('Riding back to court…');
  });
  it('join errors, notices and crash keep the Clean words', () => {
    expect(CONNECTION_WORDS[R].retry).toBe(CONNECTION_WORDS.clean.retry);
    expect(CONNECTION_WORDS[R].menu).toBe(CONNECTION_WORDS.clean.menu);
  });
  it('waiting room: Awaiting the court · host picks a mode', () => expect(WAITING_COPY[R].guestWaiting).toBe('Awaiting the court · host picks a mode'));
  it('bot add button: Summon a knight 🤖 · Squire', () => {
    expect(WAITING_COPY[R].addBot).toBe('Summon a knight 🤖');
    expect(WAITING_COPY[R].botLevel).toBe('Squire');
  });
  it('collusion passed: TREASON!', () => {
    const seats = [{ seat: 0, name: 'Blake', color: 'Lime' as const, controller: 'human' as const, team: 0 }, { seat: 2, name: 'Jo', color: 'Cyan' as const, controller: 'human' as const, team: 0 }];
    const out = html(createElement(PassedBubble, { seats: [seats[0]!, seats[0]!, seats[1]!], accused: [0, 2] }));
    expect(out).toContain('TREASON!');
    expect(out).not.toContain('COLLUSION');
  });
  it('main menu and settings: ⚙ Settings, Look and Game headers (Regal frames)', () => {
    expect(MENU_COPY[R].settings).toBe('⚙ Settings');
    expect(SETTINGS_COPY[R]).toMatchObject({ lookHeader: 'Look', gameHeader: 'Game' });
  });
});

describe('Regal bot level names, handoff §4: Squire / Knight / Baron / Monarch', () => {
  it('04 Play vs AI difficulty list and 05 lobby bot chips', () => {
    const names = { easy: 'Squire', medium: 'Knight', hard: 'Baron', impossible: 'Monarch' };
    expect(PLAY_AI_COPY[R].difficulties).toEqual(names);
    expect(WAITING_COPY[R].botLevels).toEqual(names);
    expect(DIFFICULTIES.map((d) => PLAY_AI_COPY[R].difficulties[d])).toEqual(['Squire', 'Knight', 'Baron', 'Monarch']);
  });
});
