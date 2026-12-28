// 05 Lobby · waiting: the per-bot level chip (bot-levels §5, Q7, Q10; R-15.5 v1.7; design CHANGES-patch-2 §7).
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { THEMES, type ThemeId } from '../src/app/theme/themes';
import type { LobbyView } from '../src/shared/protocol';
import { waitingView } from '../src/ui/logic/lobbyLive';
import { LobbyWaiting } from '../src/ui/screens/05-lobby-waiting/LobbyWaiting';
import { WAITING_COPY } from '../src/ui/screens/copy';

const lobby = (over: Partial<LobbyView> = {}): LobbyView => ({
  code: 'KQWZ',
  host: '#0001',
  seats: [
    { seat: 0, playerId: '#0001', name: 'Blake', color: 'Lime', online: true },
    { seat: 1, playerId: '#0002', name: 'Sam', color: 'Magenta', online: true },
    { seat: 2, playerId: 'bot:1', name: 'Pip', color: 'Red', online: true, bot: true, botLevel: 'medium' },
    { seat: 3, playerId: 'bot:2', name: 'Dot', color: 'Orange', online: true, bot: true, botLevel: 'impossible' },
  ],
  mode: '2v2',
  stage: 'waiting',
  rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true },
  phase: 'lobby',
  botLevel: 'medium',
  ...over,
});

const sent: { id: string; level: string }[] = [];
const live = { onInvite() {}, onChip() {}, onMode() {}, onNext() {}, onLeave() {}, onAddBot() {}, onRemoveBot() {}, onBotLevel: (id: string, level: string) => void sent.push({ id, level }) };
const render = (l: LobbyView, you: string, theme: ThemeId = 'clean', swapFrom: number | null = null) =>
  renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: createElement(LobbyWaiting, { ...waitingView(l, you, swapFrom), code: l.code, live }) })).replaceAll('&#x27;', "'");

describe('R-15.5 v1.7 bot-levels §5 Q10: level words per theme, exact', () => {
  it('Q10: No theme and Clean Easy…Impossible, Retro capitals, Christmas Elf / Reindeer / Santa / Krampus', () => {
    const w = (t: ThemeId) => ['easy', 'medium', 'hard', 'impossible'].map((l) => WAITING_COPY[t].botLevels[l as 'easy']);
    expect(w('none')).toEqual(['Easy', 'Medium', 'Hard', 'Impossible']);
    expect(w('clean')).toEqual(['Easy', 'Medium', 'Hard', 'Impossible']);
    expect(w('retro')).toEqual(['EASY', 'MEDIUM', 'HARD', 'IMPOSSIBLE']);
    expect(w('christmas')).toEqual(['Elf', 'Reindeer', 'Santa', 'Krampus']);
    for (const t of THEMES) expect(WAITING_COPY[t].botLevel, t).toBe(WAITING_COPY[t].botLevels.easy); // "Add a bot 🤖 · <Easy>"
  });
});

describe('bot-levels §5: the 05 bot-row level chip', () => {
  it('waitingView carries each bot seat\'s level; a person has none', () => {
    expect(waitingView(lobby(), '#0001', null).players.map((p) => p.level ?? null)).toEqual([null, null, 'medium', 'impossible']);
  });

  it('host: each bot row has one chip button naming the level and the next-level tap; ✕ stays; no chip on people', () => {
    for (const t of THEMES) {
      const h = render(lobby(), '#0001', t);
      const c = WAITING_COPY[t].botLevels;
      expect(h, t).toContain(`aria-label="Pip's level: ${c.medium}. Tap for the next level."`);
      expect(h, t).toContain(`aria-label="Dot's level: ${c.impossible}. Tap for the next level."`);
      expect(h.match(/class="lw-level"/g), t).toHaveLength(2);
      expect(h.match(/class="lw-remove"/g), t).toHaveLength(2);
    }
  });

  it('guest: the level is plain text, no chip button and no ✕', () => {
    for (const t of THEMES) {
      const g = render(lobby(), '#0002', t);
      expect(g, t).not.toContain('lw-level"');
      expect(g, t).not.toContain('lw-remove');
      expect(g, t).not.toContain('Tap for the next level');
      expect(g.match(/class="lw-level-text"/g), t).toHaveLength(2);
      expect(g, t).toContain(WAITING_COPY[t].botLevels.medium);
      expect(g, t).toContain(WAITING_COPY[t].botLevels.impossible);
    }
  });

  it('a phone that is told no level (older server) shows the bot row with no level and no chip', () => {
    const l = lobby();
    for (const s of l.seats) delete s.botLevel;
    const h = render(l, '#0001');
    expect(h).not.toContain('lw-level');
    expect(h).toContain('lw-remove');
  });

  it('while the host is swapping seats the chip is not offered (✕ is not either)', () => {
    const h = render(lobby(), '#0001', 'clean', 0);
    expect(h).not.toContain('class="lw-level"');
  });

  it('one row per player when a bot is seated; the 2-column grid with people only', () => {
    expect(render(lobby(), '#0001')).toContain('class="lw-players" data-bots="true"');
    const people = lobby({ seats: lobby().seats.slice(0, 2), botLevel: null });
    expect(render(people, '#0001')).not.toContain('data-bots');
  });

  it('a tap sends setBotLevel for that bot with the next level in the cycle (Easy → Medium → Hard → Impossible → Easy)', async () => {
    const { botLevelTap } = await import('../src/ui/logic/lobbyLive');
    expect(botLevelTap('bot:1', 'easy', true)).toEqual({ botId: 'bot:1', level: 'medium' });
    expect(botLevelTap('bot:1', 'medium', true)).toEqual({ botId: 'bot:1', level: 'hard' });
    expect(botLevelTap('bot:1', 'hard', true)).toEqual({ botId: 'bot:1', level: 'impossible' });
    expect(botLevelTap('bot:1', 'impossible', true)).toEqual({ botId: 'bot:1', level: 'easy' });
    expect(botLevelTap('bot:1', 'easy', false)).toBeNull(); // only the host
  });

  it('nothing in the lobby copy says Impossible sees cards', () => {
    expect(JSON.stringify(WAITING_COPY['clean'].botLevels)).not.toMatch(/card|sees|cheat/i);
    expect(render(lobby(), '#0001')).not.toMatch(/sees|cheat/i);
  });

  it('CHANGES-patch-2 §7: the chip and ✕ keep 44 pt hit areas; Retro hides its WAITING… rows once a bot is seated', () => {
    const css = readFileSync('src/ui/screens/05-lobby-waiting/lobby-waiting.css', 'utf8');
    expect(css).toMatch(/\.lw-level\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.lw-players\[data-bots\] \.lw-remove\s*\{[^}]*width:\s*44px;\s*height:\s*44px/);
    expect(css).toMatch(/\[data-theme="retro"\] \.lw-players\[data-bots\] \.lw-chip\[data-empty\]\s*\{\s*display:\s*none/);
  });
});

describe('review F1 (R-15.5 v1.7): an unknown level string plays and shows as Easy / no level', () => {
  it('server: botLevelOf and levelOfSeat fall back to Easy for a level this build does not know', async () => {
    const { botLevelOf } = await import('../src/server/room/lobby');
    const { levelOfSeat } = await import('../src/server/room/game');
    expect(botLevelOf({ botLevels: { 'bot:1': 'expert' } } as never, 'bot:1')).toBe('easy');
    expect(levelOfSeat({ botLevels: { 2: 'expert' } } as never, 2)).toBe('easy');
  });

  it('phone: a seat with an unknown level shows no level and no chip', () => {
    const l = lobby();
    (l.seats[2] as { botLevel?: string }).botLevel = 'expert';
    expect(waitingView(l, '#0001', null).players[2]!.level).toBeUndefined();
    const h = render(l, '#0001');
    expect(h).not.toContain('undefined');
    expect(h.match(/class="lw-level"/g)).toHaveLength(1); // Dot only
  });
});

describe('review F2: a key on the chip or ✕ inside a row must not start a seat swap', () => {
  it('C-169: rowKeySwaps is true only for Enter/Space pressed on the row itself', async () => {
    const { rowKeySwaps } = await import('../src/ui/logic/lobbyLive');
    const row = {}, chip = {};
    expect(rowKeySwaps('Enter', row, row)).toBe(true);
    expect(rowKeySwaps(' ', row, row)).toBe(true);
    expect(rowKeySwaps('Enter', chip, row)).toBe(false); // from the level chip or ✕ inside the row
    expect(rowKeySwaps('a', row, row)).toBe(false);
  });
});
