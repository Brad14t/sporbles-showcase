// online-bots Task 2.1 / 2.2: bots in the Waiting and Mode stages (DESIGN-SPEC §6.E; R-3.3, R-15.5, R-12.5, R-2.3, C-169, C-176).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import type { ThemeId } from '../src/app/theme/themes';
import type { FightView, LobbyView } from '../src/shared/protocol';
import { fightLive, modeView, waitingView } from '../src/ui/logic/lobbyLive';
import { LobbyWaiting } from '../src/ui/screens/05-lobby-waiting/LobbyWaiting';
import { LobbyMode } from '../src/ui/screens/06-lobby-mode/LobbyMode';

const lobby = (over: Partial<LobbyView> = {}): LobbyView => ({
  code: 'KQWZ',
  host: '#0001',
  seats: [
    { seat: 0, playerId: '#0001', name: 'Ann', color: 'Lime', online: true },
    { seat: 1, playerId: '#0002', name: 'Bo', color: 'Cyan', online: true },
    { seat: 2, playerId: 'bot:1', name: 'Pip', color: 'Red', online: true, bot: true },
    { seat: 3, playerId: 'bot:2', name: 'Dot', color: 'Orange', online: true, bot: true },
  ],
  mode: '2v2',
  stage: 'waiting',
  rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true },
  phase: 'lobby',
  botLevel: 'easy',
  ...over,
});

const html = (n: React.ReactElement, theme: ThemeId = 'clean') => renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: n }));
const noop = () => {};
const live = { onInvite: noop, onChip: noop, onMode: noop, onNext: noop, onLeave: noop, onAddBot: noop, onRemoveBot: noop };
const waiting = (l: LobbyView, you: string, theme?: ThemeId) => html(createElement(LobbyWaiting, { ...waitingView(l, you, null), code: l.code, live }), theme);

describe('bots §6.E: the Waiting stage', () => {
  it('bots §6.E: the host sees Add a bot 🤖 with Easy under fewer than 8 seats, none at 8', () => {
    const h = waiting(lobby(), '#0001');
    expect(h).toContain('Add a bot 🤖');
    expect(h).toContain('Easy');
    const eight = lobby({ seats: Array.from({ length: 8 }, (_, i) => ({ seat: i, playerId: i < 2 ? `#000${i + 1}` : `bot:${i - 1}`, name: `N${i}`, color: 'Lime', online: true, ...(i >= 2 ? { bot: true } : {}) })) });
    expect(waiting(eight, '#0001')).not.toContain('Add a bot');
    expect(waiting(lobby(), '#0002')).not.toContain('Add a bot'); // a guest never sees it
  });

  it('bots §6.E: bot rows show 🤖 and never ⌛; ✕ only for the host, ≥ 44 pt', () => {
    const h = waiting(lobby(), '#0001');
    expect(h.match(/🤖/g)!.length).toBeGreaterThanOrEqual(3); // two rows + the button
    expect(h).not.toContain('⌛');
    expect(h.match(/class="lw-remove"/g)).toHaveLength(2);
    expect(waiting(lobby(), '#0002')).not.toContain('lw-remove');
    const css = readFileSync('src/ui/screens/05-lobby-waiting/lobby-waiting.css', 'utf8') as string;
    expect(css).toMatch(/\.lw-remove\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px/);
  });

  it('bots R-2.3: modeView passes the bot flag so the Mode stage never counts a bot in a colour clash', () => {
    expect(modeView(lobby(), '#0001')!.players.map((p) => p.bot === true)).toEqual([false, false, true, true]);
  });

  it('bots Q5: waitingView keeps the bot flag and id so ✕ and swap can address the row', () => {
    const w = waitingView(lobby(), '#0001', null);
    expect(w.players.map((p) => p.bot === true)).toEqual([false, false, true, true]);
    expect(w.players[2]!.id).toBe('bot:1');
  });

  it('bots C-169: bot rows swap like any row', () => {
    const w = waitingView(lobby(), '#0001', 2);
    expect(w.swapFrom).toBe(2);
    expect(html(createElement(LobbyWaiting, { ...w, code: 'KQWZ', live }))).toContain('Pip');
  });

  it('bots §16 §16b: Retro "ADD BOT" / Christmas "Add an elf 🤖"', () => {
    expect(waiting(lobby(), '#0001', 'retro')).toContain('ADD BOT');
    expect(waiting(lobby(), '#0001', 'retro')).toContain('EASY');
    expect(waiting(lobby(), '#0001', 'christmas')).toContain('Add an elf 🤖');
  });

  it('bots §6.E: a lobby with no bots looks as before (no ✕, no 🤖 on rows)', () => {
    const l = lobby({ seats: lobby().seats.slice(0, 2).map((s) => ({ ...s })), botLevel: null });
    const h = waiting(l, '#0001');
    expect(h).not.toContain('lw-remove');
    expect(h).not.toContain('lw-bot');
  });
});

describe('bots Q1 Q5: the Mode stage', () => {
  const mode = (l: LobbyView, you: string, theme?: ThemeId) => html(createElement(LobbyMode, { ...modeView(l, you)!, code: l.code, live: { host: you === l.host, rules: l.rules, swapFrom: null, onBack: noop, onSeat: noop, onColor: noop, onToggle: noop, onTimerValue: noop, onTimerUnit: noop, onStart: noop} }), theme);

  it('bots Q1: with a bot the leaderboard row is off, greyed, untappable, with the bots line', () => {
    const h = mode(lobby({ stage: 'mode' }), '#0001');
    expect(h).toContain("Games with bots don&#x27;t count on the leaderboard.");
    expect(h).toMatch(/aria-labelledby="lm-counts"[^>]*aria-checked="false"|aria-checked="false"[^>]*aria-labelledby="lm-counts"/);
    expect(h).toMatch(/<button[^>]*aria-labelledby="lm-counts"[^>]*disabled/);
    expect(mode(lobby({ stage: 'mode' }), '#0001', 'christmas')).toContain('Nice list.');
  });

  it('bots Q5: Start is disabled with "Invite at least one more person." under it when only 1 person is seated', () => {
    const one = lobby({ stage: 'mode', seats: [lobby().seats[0]!, lobby().seats[2]!, lobby().seats[3]!] });
    const h = mode(one, '#0001');
    expect(h).toContain('Invite at least one more person.');
    expect(h).toMatch(/<button[^>]*class="ai-start"[^>]*disabled/);
    expect(mode(lobby({ stage: 'mode' }), '#0001')).not.toContain('Invite at least one more person.');
    expect(mode(one, '#0001', 'retro')).toContain('INVITE AT LEAST ONE MORE PERSON');
  });
});

describe('bots R-2.3 C-176: colours and the fight', () => {
  it('bots R-2.3: a colour held only by a bot is free in the fight picker; the fight never lists a bot', () => {
    const l = lobby({ phase: 'fight' });
    const f: FightView = { fights: [{ color: 'Lime', shown: [[{ playerId: '#0001', rank: null }, { playerId: '#0002', rank: null }]], keeper: null }], picking: null, pickDeadline: null, drawDeadline: 1, taken: ['Lime'] };
    const v = fightLive(f, l, '#0001', 0)!;
    expect(v.pick.draws.map((d) => d.name)).toEqual(['Ann', 'Bo']);
    expect(JSON.stringify(v.pick)).not.toContain('Pip');
  });
});
