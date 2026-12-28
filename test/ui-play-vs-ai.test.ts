import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { PlayVsAi } from '../src/ui/screens/04-play-vs-ai/PlayVsAi';
import { botSeats } from '../src/bots/easy';
import { THEMES } from '../src/app/theme/themes';
import {
  DIFFICULTIES,
  MODES,
  countdownSteps,
  defaultConfig,
  FFA_DEFAULT,
  playerCountFor,
  seatLine,
  settingsFor,
  startAction,
  stepPlayers,
  withMode,
  type PlayVsAiConfig,
} from '../src/ui/logic/playVsAi';
import { COLORS } from '../src/session/local/types';
import { PLAY_AI_COPY } from '../src/ui/screens/copy';

describe('04 Play vs AI', () => {
  it('R-3.1: modes and their player counts (FFA 3, 5, 6, 7 or 8; 2v2 = 4, 2v2v2 = 6, 3v3 = 6)', () => {
    expect(MODES).toEqual(['2v2', '3v3', '2v2v2', 'FFA']);
    expect(playerCountFor('2v2', 7)).toBe(4);
    expect(playerCountFor('2v2v2', 3)).toBe(6);
    expect(playerCountFor('3v3', 8)).toBe(6);
    for (const n of [3, 5, 6, 7, 8]) expect(playerCountFor('FFA', n)).toBe(n);
    expect(playerCountFor('FFA', 4)).toBe(5); // 4 players is 2v2 only
  });

  it('R-3.1: the FFA stepper skips 4 and starts at 5 (Blake, 2026-12-04)', () => {
    expect(FFA_DEFAULT).toBe(5);
    expect(stepPlayers(3, -1)).toBe(3);
    expect(stepPlayers(3, +1)).toBe(5);
    expect(stepPlayers(5, -1)).toBe(3);
    expect(stepPlayers(5, +1)).toBe(6);
    expect(stepPlayers(8, +1)).toBe(8);
    const seen = new Set<number>();
    for (let n = 3, i = 0; i < 10; i++, n = stepPlayers(n, +1)) seen.add(n);
    expect([...seen]).toEqual([3, 5, 6, 7, 8]);
  });

  it('R-3.1: switching to FFA uses the stepper count; switching away uses the mode count', () => {
    const c = defaultConfig(null);
    expect(c.mode).toBe('2v2');
    expect(c.playerCount).toBe(4);
    const ffa = withMode(c, 'FFA', 6);
    expect(ffa).toMatchObject({ mode: 'FFA', playerCount: 6 });
    expect(withMode(ffa, '3v3', 6)).toMatchObject({ mode: '3v3', playerCount: 6 });
  });

  it('R-15.5 bot-levels §5: four levels, Easy by default, the last pick when the phone has one', () => {
    expect(DIFFICULTIES).toEqual(['easy', 'medium', 'hard', 'impossible']);
    expect(defaultConfig(null).difficulty).toBe('easy');
    expect(defaultConfig(null, 'hard').difficulty).toBe('hard');
  });

  it('bot-levels §5 (Q10): level names per theme, exact; no Coming soon and no hint under any level', () => {
    const names = {
      none: ['Easy', 'Medium', 'Hard', 'Impossible'],
      clean: ['Easy', 'Medium', 'Hard', 'Impossible'],
      regal: ['Squire', 'Knight', 'Baron', 'Monarch'], // handoff §4 (plan Task 6)
      retro: ['EASY', 'MEDIUM', 'HARD', 'IMPOSSIBLE'],
      christmas: ['Elf', 'Reindeer', 'Santa', 'Krampus'],
    } as const;
    for (const t of THEMES) {
      const c = PLAY_AI_COPY[t];
      expect(DIFFICULTIES.map((d) => c.difficulties[d]), t).toEqual(names[t]);
      expect('comingSoon' in c, t).toBe(false);
      expect('difficultySubs' in c, t).toBe(false);
    }
    expect([PLAY_AI_COPY.clean.difficultyHeader, PLAY_AI_COPY.clean.difficultyNote]).toEqual(['Bot level', '· all bots']);
    expect(PLAY_AI_COPY.retro.difficultyHeader).toBe('BOT LEVEL');
    expect(PLAY_AI_COPY.christmas.difficultyHeader).toBe('🧝 Bot level');
  });

  it('bot-levels §5: the row is a radiogroup of four enabled radios, the picked level checked', () => {
    for (const t of THEMES) {
      const picks: string[] = [];
      const el = createElement(PlayVsAi, { config: defaultConfig(null, 'hard'), ffaCount: 5, onConfig: (c) => picks.push(c.difficulty), onStart() {}, onBack() {} });
      const out = renderToStaticMarkup(createElement(ThemeProvider, { theme: t, applyToDocument: false, children: el }));
      const group = /<div[^>]*role="radiogroup"[^>]*>(.*?)<\/div><div class="ai-start-wrap"/s.exec(out)?.[1] ?? '';
      expect(group.match(/role="radio"/g), t).toHaveLength(4);
      expect(group.match(/aria-checked="true"/g), t).toHaveLength(1);
      expect(group, t).not.toContain('disabled');
      expect(out, t).not.toMatch(/coming soon/i);
      expect(out, t).not.toMatch(/sees|cards|cheat/i);
      for (const n of PLAY_AI_COPY[t].difficulties ? Object.values(PLAY_AI_COPY[t].difficulties) : []) expect(group, t).toContain(n);
    }
  });

  it('R-2.3: the colour defaults to the Settings colour, else Lime (as in the 04 frames)', () => {
    expect(defaultConfig('Cyan').color).toBe('Cyan');
    expect(defaultConfig(null).color).toBe('Lime');
  });

  it('§0: settingsFor turns all four settings OFF', () => {
    const c: PlayVsAiConfig = { mode: 'FFA', playerCount: 7, color: 'Red', difficulty: 'easy' };
    expect(settingsFor(c)).toEqual({
      playerCount: 7,
      mode: 'FFA',
      teammateControl: false,
      homeLock: false,
      openHands: false,
      turnTimerSeconds: null,
    });
  });

  it('R-3.2: team-mode subtitles say the opponents are bots in every theme (Blake, 2026-12-04)', () => {
    for (const t of THEMES) {
      expect(PLAY_AI_COPY[t].modes['2v2'].sub, t).toMatch(/vs 2 bots$/);
      expect(PLAY_AI_COPY[t].modes['3v3'].sub, t).toMatch(/vs 3 bots$/);
    }
  });

  it('Q15: Start asks before replacing an unfinished saved game', () => {
    expect(startAction(true)).toBe('confirm-replace');
    expect(startAction(false)).toBe('start');
  });
});

describe('08 Game starting', () => {
  it('countdown: retro and christmas total 4 s and end on GO! / SLEIGH!', () => {
    const total = (t: (typeof THEMES)[number]) => countdownSteps(t).reduce((s, x) => s + x.ms, 0);
    expect(total('retro')).toBe(4000);
    expect(total('christmas')).toBe(4000);
    expect(countdownSteps('retro').map((s) => s.label)).toEqual(['3', '2', '1', 'GO!']);
    expect(countdownSteps('christmas').map((s) => s.label)).toEqual(['3', '2', '1', 'SLEIGH!']);
  });

  it('countdown: clean and no theme count 3-2-1 over 3 s', () => {
    for (const t of ['clean', 'none'] as const) {
      expect(countdownSteps(t)).toEqual([
        { label: '3', ms: 1000 },
        { label: '2', ms: 1000 },
        { label: '1', ms: 1000 },
      ]);
    }
  });

  it('R-3.2: the seat line groups teams as the engine seats them (2v2: 1&3 vs 2&4)', () => {
    const seats = [{ name: 'Blake', color: 'Lime' as const }, ...botSeats(0, 'Lime', 4)];
    expect(seatLine('2v2', seats)).toEqual([
      [{ name: 'Blake', color: 'Lime' }, { name: 'Dot', color: 'Orange' }],
      [{ name: 'Pip', color: 'Red' }, { name: 'Ziggy', color: 'Lemon' }],
    ]);
  });

  it('R-3.2: 2v2v2 partners sit opposite (1&4, 2&5, 3&6); 3v3 alternates', () => {
    const seats = Array.from({ length: 6 }, (_, i) => ({ name: `S${i + 1}`, color: COLORS[i]! }));
    expect(seatLine('2v2v2', seats).map((t) => t.map((s) => s.name))).toEqual([
      ['S1', 'S4'],
      ['S2', 'S5'],
      ['S3', 'S6'],
    ]);
    expect(seatLine('3v3', seats).map((t) => t.map((s) => s.name))).toEqual([
      ['S1', 'S3', 'S5'],
      ['S2', 'S4', 'S6'],
    ]);
  });

  it('R-3.2: FFA lists every player on their own side', () => {
    const seats = Array.from({ length: 3 }, (_, i) => ({ name: `S${i + 1}`, color: COLORS[i]! }));
    expect(seatLine('FFA', seats).map((t) => t.map((s) => s.name))).toEqual([['S1'], ['S2'], ['S3']]);
  });
});

describe('Easy bot seats (bots-easy §3.6)', () => {
  it('R-2.3: bot seats take unused colours in COLORS order and fixed names by seat', () => {
    const names = ['Pip', 'Dot', 'Ziggy', 'Bingo', 'Rusty', 'Clank', 'Nova'];
    for (const human of COLORS) {
      for (let n = 3; n <= 8; n++) {
        const bots = botSeats(0, human, n);
        expect(bots.map((b) => b.seat)).toEqual(Array.from({ length: n - 1 }, (_, i) => i + 1));
        expect(bots.map((b) => b.name)).toEqual(names.slice(0, n - 1));
        const colors = bots.map((b) => b.color);
        expect(new Set(colors).size).toBe(n - 1);
        expect(colors).not.toContain(human);
        expect(colors).toEqual(COLORS.filter((c) => c !== human).slice(0, n - 1));
      }
    }
  });

  it('R-3.1: the Free-for-all tile says "3 or 5–8 players" in every theme (Blake, 2026-12-04)', () => {
    for (const t of ['none', 'clean', 'retro', 'christmas'] as const) expect(PLAY_AI_COPY[t].modes.FFA.sub, t).toBe('3 or 5–8 players');
  });
});
