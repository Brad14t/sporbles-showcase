// v1.1 Q5 (Leaderboard v1.1): "Not counted" lines on Game starting and Game over (R-12.5, C-184). No full games: scenario positions only.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import type { ThemeId } from '../src/app/theme/themes';
import { viewFor, type State } from '../src/engine/index';
import type { GameMeta, SeatInfo } from '../src/session/local/types';
import { gameOverView } from '../src/ui/logic/gameOver';
import { GameOver } from '../src/ui/screens/20-game-over/GameOver';
import { GameStarting } from '../src/ui/screens/08-game-starting/GameStarting';
import { scenario } from './helpers/scenario';

const seats: SeatInfo[] = [0, 1, 2, 3].map((seat) => ({ seat, name: ['Blake', 'Jo', 'Max', 'Sam'][seat]!, color: (['Lime', 'Cyan', 'Orange', 'Magenta'] as const)[seat]!, controller: 'human', team: seat % 2 }));
const kim: SeatInfo = { seat: 4, name: 'Kim', color: 'Royal', controller: 'human', team: null };
const ffaSeats: SeatInfo[] = [...seats, kim].map((s) => ({ ...s, team: null }));
const H = ['H1', 'H2', 'H3', 'H4'] as const;
const ffaOver = (): State => ({ ...scenario({ n: 5, mode: 'FFA', marbles: { 0: [...H] } }), phase: 'over', result: { kind: 'seat', seat: 0 } });
const teamOver = (): State => ({ ...scenario({ n: 4, mode: '2v2', marbles: { 0: [...H], 2: [...H] } }), phase: 'over', result: { kind: 'team', team: 0, seats: [0, 2] } });

const OFF: GameMeta = { bot: false, dev: false, counts: false };
const ON: GameMeta = { bot: false, dev: false };
const BOT: GameMeta = { bot: true, dev: false, counts: false };

const html = (theme: ThemeId, n: React.ReactElement) => renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: n }));
const over = (theme: ThemeId, s: State, st: SeatInfo[], m: GameMeta) => html(theme, createElement(GameOver, { view: gameOverView(viewFor(s, 0), st, 0, m)!, local: false, online: { host: true }, onRematch() {}, onMenu() {} }));
const starting = (theme: ThemeId, notCounted: boolean) => html(theme, createElement(GameStarting, { mode: '2v2', seats: seats.map((s) => ({ name: s.name, color: s.color })), step: 0, notCounted }));

describe('v1.1 Q5: Game starting', () => {
  it('v1.1 Q5: Game starting shows the line only when the switch is off', () => {
    expect(starting('clean', true)).toContain('Not counted on the leaderboard');
    expect(starting('retro', true)).toContain('NOT COUNTED ON THE LEADERBOARD');
    expect(starting('christmas', true)).toContain('Not counted on the Nice list');
    for (const t of ['none', 'clean', 'retro', 'christmas'] as const) expect(starting(t, false).toLowerCase(), t).not.toContain('not counted');
  });
});

describe('v1.1 Q5: Game starting font', () => {
  it('v1.1 Q5: Retro Game starting line is in the pixel font', () => {
    const css = readFileSync('src/ui/screens/08-game-starting/game-starting.css', 'utf8');
    expect(css).toMatch(/\[data-theme="retro"\] \.gs-notcounted\s*\{[^}]*var\(--sp-font-display\)/);
  });
});

describe('v1.1 Q5: Game over', () => {
  it('v1.1 Q5: Game over replaces the saved line in FFA and team games', () => {
    for (const [s, st] of [[ffaOver(), ffaSeats], [teamOver(), seats]] as const) {
      const off = over('clean', s, st, OFF);
      expect(off).toContain('Not counted on the leaderboard');
      expect(off).not.toContain('saved to the leaderboard');
      expect(over('christmas', s, st, OFF)).toContain('Not counted on the Nice list');
      expect(over('clean', s, st, ON)).toContain('saved to the leaderboard');
      expect(over('clean', s, st, ON)).not.toContain('Not counted');
    }
  });

  it('v1.1 C-184: a bot game still shows the bots line', () => {
    const out = over('clean', ffaOver(), ffaSeats, BOT);
    expect(out).toContain("Bot games don&#x27;t count on the leaderboard");
    expect(out).not.toContain('Not counted');
  });

  it('v1.1 Q6: Game info is unchanged', () => {
    expect(readFileSync('src/ui/screens/16-game-info/GameInfo.tsx', 'utf8').toLowerCase()).not.toMatch(/not counted|notcounted/);
  });
});
