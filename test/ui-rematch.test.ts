// Task 10.2, client side: Game over for the host and for everyone else (Q17, Q17a 3-4; DESIGN-SPEC §8), the lobby client
// keeping the rematch code and the host, and the "Rematch started" Rejoin line. No game is played: a scenario position.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { GameOver } from '../src/ui/screens/20-game-over/GameOver';
import { viewFor } from '../src/engine/index';
import { gameOverView } from '../src/ui/logic/gameOver';
import { rejoinOnline } from '../src/ui/logic/online';
import { createLobbyClient } from '../src/session/network/lobbyClient';
import { getMe } from '../src/app/api';
import type { SeatInfo } from '../src/session/local/types';
import type { ServerMsg } from '../src/shared/protocol';
import { scenario } from './helpers/scenario';

const seats: SeatInfo[] = ['Blake', 'Jo', 'Max'].map((name, seat) => ({ seat, name, color: (['Lime', 'Cyan', 'Orange'] as const)[seat]!, controller: 'human', team: null }));
const H = ['H1', 'H2', 'H3', 'H4'] as const;
const over = () => {
  const s = scenario({ n: 3, mode: 'FFA', marbles: { 0: [...H] } });
  return { ...s, phase: 'over' as const, result: { kind: 'seat' as const, seat: 0 }, stats: [0, 1, 2].map(() => ({ kills: 0, eliminations: 0, deaths: 0 })) };
};
const view = () => gameOverView(viewFor(over(), 0), seats, 0, { bot: false, dev: false })!;
const html = (online: { host: boolean } | undefined) =>
  renderToStaticMarkup(createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: createElement(GameOver, { view: view(), local: online === undefined, online, onRematch: () => {}, onMenu: () => {} }) }));

describe('Q17, Q17a (4): the Game over screen online', () => {
  it('Q17: the host sees Rematch and Back to main menu', () => {
    const out = html({ host: true });
    expect(out).toContain('Rematch');
    expect(out).toContain('Back to main menu');
    expect(out).not.toContain('Waiting for the host to start a rematch');
  });
  it('DESIGN-SPEC §8: everyone else sees no Rematch button, and a line under Back to main menu', () => {
    const out = html({ host: false });
    expect(out).not.toContain('go-primary');
    expect(out).toContain('Back to main menu');
    expect(out).toContain('Waiting for the host to start a rematch…');
    expect(out.indexOf('Back to main menu')).toBeLessThan(out.indexOf('Waiting for the host'));
  });
  it('Q17: Play vs AI keeps its Play again button', () => {
    const out = html(undefined);
    expect(out).toContain('Play again');
    expect(out).not.toContain('Waiting for the host');
  });
});

describe('Q17: the lobby client keeps the rematch code and the host', () => {
  function link() {
    const handlers = new Set<(m: ServerMsg) => void>();
    const t = { send: () => {}, onMessage: (fn: (m: ServerMsg) => void) => (handlers.add(fn), () => void handlers.delete(fn)), onState: () => () => {}, reconnect() {}, close() {} };
    return { t, say: (m: ServerMsg) => handlers.forEach((h) => h(m)) };
  }
  it('Q17: a rematch message gives the new code; none before', () => {
    const { t, say } = link();
    const c = createLobbyClient(t);
    expect(c.rematch()).toBeNull();
    let changes = 0;
    c.on(() => changes++);
    say({ t: 'rematch', code: 'NEWC' });
    expect(c.rematch()).toBe('NEWC');
    expect(changes).toBe(1);
  });
  it('Q17b: the lobby client reads the rematch wait from a starting lobby; null when the fields are missing or wrong', () => {
    const { t, say } = link();
    const c = createLobbyClient(t);
    expect(c.rematchWait()).toBeNull();
    say({ t: 'lobby', lobby: { phase: 'lobby', seats: [] } as never, you: 'p1' } as never);
    expect(c.rematchWait()).toBeNull();
    say({ t: 'lobby', lobby: { phase: 'starting', seats: [], back: ['p1'], waitEndsAt: 31_000, serverNow: 1_000 } as never, you: 'p1' } as never);
    expect(c.rematchWait()).toEqual({ back: ['p1'], waitEndsAt: 31_000, serverNow: 1_000 });
  });
  it('Q17a (3): the host seat comes from the snapshot and follows a host message', () => {
    const { t, say } = link();
    const c = createLobbyClient(t);
    expect(c.host()).toBeNull();
    say({ t: 'snapshot', snap: { seq: 9, host: 0 } as never });
    expect(c.host()).toBe(0);
    say({ t: 'host', seat: 2 });
    expect(c.host()).toBe(2);
  });
});

describe('Q17: the Rejoin box says a rematch started', () => {
  it('Q17: "Rematch started · 2v2 · Code KQWZ" until it begins', () => {
    expect(rejoinOnline({ code: 'KQWZ', mode: '2v2', phase: 'game', rematch: true })).toEqual({ line: 'Rematch started · 2v2 · Code KQWZ' });
    expect(rejoinOnline({ code: 'KQWZ', mode: '2v2', phase: 'game' })).toEqual({ line: '2v2 · Code KQWZ' });
  });
  it('Q17: /api/me passes the flag on, and ignores anything else', async () => {
    const ok = (game: unknown) => (async () => ({ json: async () => ({ ok: true, game }) })) as unknown as typeof fetch;
    const who = { playerId: '#0001', token: 'a'.repeat(32) };
    expect((await getMe(ok({ code: 'NEWC', mode: 'FFA', phase: 'game', rematch: true }), who))!.game).toEqual({ code: 'NEWC', mode: 'FFA', phase: 'game', rematch: true });
    expect((await getMe(ok({ code: 'NEWC', mode: 'FFA', phase: 'game', rematch: 'yes' }), who))!.game).toEqual({ code: 'NEWC', mode: 'FFA', phase: 'game' });
  });
});

describe('Q17a R-15.5: a cancelled rematch', () => {
  it('Q17a R-15.5: the notice says the rematch was cancelled', async () => {
    const { endedText } = await import('../src/app/endedText');
    expect(endedText({ t: 'ended', reason: 'noRematch', code: 'ABCD' })).toBe('The rematch was cancelled: not enough players came back.');
  });
});

// Patch-2 task 6, Q17b: the rematch waiting screen (23 rematch-waiting). Fixtures only, no game.
import { rematchRows, rematchCountdown, showsRematchWait } from '../src/ui/logic/rematch';
import { RematchWaiting, RematchWaitingView } from '../src/ui/components/Notice/RematchWaiting';
import type { LobbyView } from '../src/shared/protocol';

const wait = (back: string[]): LobbyView => ({
  code: '4821',
  host: 'p1',
  seats: [
    { seat: 0, playerId: 'p1', name: 'Blake', color: 'Lime', online: true },
    { seat: 1, playerId: 'p2', name: 'Sam', color: 'Magenta', online: true },
    { seat: 2, playerId: 'b1', name: 'Pip', color: 'Red', online: true, bot: true },
    { seat: 3, playerId: 'p4', name: 'Jo', color: 'Cyan', online: false },
  ],
  mode: 'FFA',
  stage: 'waiting',
  rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true },
  phase: 'starting',
  back,
  waitEndsAt: 31_000,
  serverNow: 1_000,
});
const wHtml = (theme: 'clean' | 'retro', back: string[], remainingMs = 24_000) =>
  renderToStaticMarkup(
    createElement(ThemeProvider, { theme, applyToDocument: false, children: createElement(RematchWaiting, { rows: rematchRows(wait(back), back), remainingMs, onLeave: () => {} }) }),
  );

describe('Q17b: the rematch waiting screen', () => {
  it('Q17b: a seat in `back` shows ✓, others "waiting..."', () => {
    const rows = rematchRows(wait(['p1', 'b1']), ['p1', 'b1']);
    expect(rows.map((r) => [r.name, r.back])).toEqual([['Blake', true], ['Sam', false], ['Pip', true], ['Jo', false]]);
    const out = wHtml('clean', ['p1', 'b1']);
    expect(out.match(/>✓</g)).toHaveLength(2);
    expect(out.match(/>waiting\.\.\.</g)).toHaveLength(2);
  });
  it('Q17b: bot seats show ✓ 🤖', () => {
    const rows = rematchRows(wait([]), []);
    expect(rows.find((r) => r.name === 'Pip')).toMatchObject({ back: true, bot: true });
    expect(wHtml('clean', [])).toContain('🤖');
  });
  it('Q17b: countdown counts down from 30 s and stops at 0:00', () => {
    const w = { back: [], waitEndsAt: 31_000, serverNow: 1_000 };
    expect(rematchCountdown(w, 500, 500)).toBe('0:30');
    expect(rematchCountdown(w, 500, 6_500)).toBe('0:24'); // 6 s on the phone's own clock since the message
    expect(rematchCountdown(w, 500, 30_499)).toBe('0:01');
    expect(rematchCountdown(w, 500, 31_500)).toBe('0:00');
    expect(rematchCountdown(w, 500, 90_000)).toBe('0:00');
  });
  it("Q17b: the countdown uses server time, not the phone's clock", () => {
    const w = { back: [], waitEndsAt: 31_000, serverNow: 1_000 };
    // The phone's clock is a day off; only the time since the message matters.
    expect(rematchCountdown(w, 86_400_000, 86_400_000 + 6_000)).toBe('0:24');
  });
  it('Q17b: the words are the frame\'s, and Leave rematch exits as before', () => {
    const out = wHtml('clean', ['p1']);
    expect(out).toContain('>Rematch</h1>');
    expect(out).toContain("Starts when everyone&#x27;s back, or after 30 seconds if at least 2 people are back.");
    expect(out).toContain('>Leave rematch</button>');
    expect(out).toContain('>0:24<');
    let left = 0;
    const el = RematchWaitingView({ rows: [], remainingMs: 1000, onLeave: () => left++, caps: false });
    (el.props as { onButton(): void }).onButton();
    expect(left).toBe(1);
  });
  it('Retro words are capitals (screen 23, rematch-waiting)', () => {
    const out = wHtml('retro', ['p1']);
    expect(out).toContain('>REMATCH</h1>');
    expect(out).toContain('>LEAVE REMATCH</button>');
    expect(out).toContain('STARTS WHEN EVERYONE&#x27;S BACK, OR AFTER 30 SECONDS IF AT LEAST 2 PEOPLE ARE BACK.');
    expect(out).toContain('>WAITING...<');
    expect(out).toContain('>Blake<'); // names keep their case
  });
});

describe('Q17b (review): the rematch screen only shows during a real rematch wait', () => {
  it("Q17b: a normal start's 'starting' lobby has no wait, so it does not show the rematch screen", () => {
    const w = { back: [], waitEndsAt: 31_000, serverNow: 1_000 };
    expect(showsRematchWait('starting', w)).toBe(true);
    expect(showsRematchWait('starting', null)).toBe(false);
    expect(showsRematchWait('lobby', w)).toBe(false);
  });
});
