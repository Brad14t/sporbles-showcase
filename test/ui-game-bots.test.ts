// online-bots Task 2.3: bots in the turn bar, Game starting, Game over, Game info and Collusion (DESIGN-SPEC §6.D, §6.F; R-12.5, R-15.4, C-184).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import type { ThemeId } from '../src/app/theme/themes';
import type { SeatInfo } from '../src/session/local/types';
import { TurnBar } from '../src/ui/components/TurnBar/TurnBar';
import { markBots, type Pill } from '../src/ui/logic/turnBar';
import { startingNotCounted } from '../src/ui/logic/online';
import { botNames } from '../src/ui/logic/botLine';
import { KillsSheet } from '../src/ui/screens/16-game-info/GameInfo';
import { CallSheet } from '../src/ui/screens/17-collusion/Collusion';
import { GameStarting } from '../src/ui/screens/08-game-starting/GameStarting';
import { GameOver } from '../src/ui/screens/20-game-over/GameOver';
import { gameOverView } from '../src/ui/logic/gameOver';
import { scenario } from './helpers/scenario';

const seats: SeatInfo[] = [
  { seat: 0, name: 'Ann', color: 'Lime', controller: 'human', team: null },
  { seat: 1, name: 'Bo', color: 'Cyan', controller: 'human', team: null },
  { seat: 2, name: 'Pip', color: 'Red', controller: 'bot', team: null },
  { seat: 3, name: 'Dot', color: 'Orange', controller: 'bot', team: null },
];
const html = (n: React.ReactElement, theme: ThemeId = 'clean') => renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: n }));
const pill = (seat: number, extra: Partial<Pill> = {}): Pill => ({ seat, name: seats[seat]!.name, color: seats[seat]!.color, dealer: false, you: seat === 0, ...extra });

describe('bots §6.F: the turn bar', () => {
  it('bots §6.F: a bot pill shows 🤖 after the name and never ⌛; people have no 🤖', () => {
    const bar = { kind: 'pills' as const, previous: markBots(pill(1), seats), current: markBots(pill(2), seats)!, next: markBots(pill(3), seats) };
    for (const theme of ['none', 'clean', 'retro', 'christmas'] as const) {
      const h = html(createElement(TurnBar, { bar, timer: null }), theme);
      expect(h.match(/🤖/g)!.length, theme).toBe(2); // current and next
      expect(h).not.toContain('⌛');
    }
  });

  it('bots §6.F: markBots leaves people alone and is off for a game with no bot seat', () => {
    expect(markBots(pill(0), seats)!.bot).toBeUndefined();
    expect(markBots(null, seats)).toBeNull();
  });
});

describe('bots C-184: Game starting, Game over, Game info', () => {
  it('bots C-184: Game starting shows "Not counted on the leaderboard" whenever a bot is seated', () => {
    expect(startingNotCounted({ bot: true, dev: false })).toBe(true);
    expect(startingNotCounted({ bot: false, dev: false, counts: false })).toBe(true);
    expect(startingNotCounted({ bot: false, dev: false })).toBe(false);
    const seatTags = seats.map((s) => ({ name: s.name, color: s.color }));
    expect(html(createElement(GameStarting, { mode: 'FFA', seats: seatTags, step: 0, notCounted: true }), 'christmas')).toContain('Not counted on the Nice list');
  });

  it('bots C-184: Game over shows the bots line when bots are seated', () => {
    const five = [...seats, { seat: 4, name: 'Nova', color: 'Royal' as const, controller: 'bot' as const, team: null }];
    const s = scenario({ n: 5, mode: 'FFA', marbles: { 0: ['H1', 'H2', 'H3', 'H4'] } });
    const over = { ...s, phase: 'over' as const, result: { kind: 'seat' as const, seat: 0 } };
    const view = gameOverView(over as never, five, 0, { bot: true, dev: false })!;
    const h = html(createElement(GameOver, { view, local: false, online: { host: true }, onRematch: () => {}, onMenu: () => {} }));
    expect(h).toContain("Bot games don&#x27;t count on the leaderboard");
    expect(html(createElement(GameOver, { view, local: false, online: { host: true }, onRematch: () => {}, onMenu: () => {} }), 'christmas')).toContain('on the Nice list');
  });

  it('bots §6.D: Game info shows "🤖 Easy bots: Pip, Dot" in seat order, nothing without bots', () => {
    expect(botNames(seats)).toEqual(['Pip', 'Dot']);
    expect(botNames(seats.slice(0, 2))).toEqual([]);
    const sheet = (bots: string[]) => html(createElement(KillsSheet, { rows: [], tab: 'kills', onTab: () => {}, onClose: () => {}, bots }));
    expect(sheet(['Pip', 'Dot'])).toContain('🤖 Easy bots: Pip, Dot');
    expect(sheet([])).not.toContain('Easy bots');
  });
});

describe('bots R-15.4: Collusion', () => {
  it('bots R-15.4: the accuse list includes bots', () => {
    const h = html(createElement(CallSheet, { seats, viewer: 0, onStart: () => {}, onCancel: () => {} }));
    expect(h).toContain('Pip');
    expect(h).toContain('Dot');
  });
});
