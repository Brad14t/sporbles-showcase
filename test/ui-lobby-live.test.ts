// Task 9.4: the live lobby screens' decisions and handlers (phase-4-online §4; R-3.1, R-2.3, C-169, C-176, C-177).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { createLobbyClient } from '../src/session/network/lobbyClient';
import type { Transport } from '../src/session/network/session';
import type { ServerMsg, LobbyView, FightView } from '../src/shared/protocol';
import { inviteSms, joinLanding } from '../src/ui/logic/joinLanding';
import { JOIN_ERROR_TEXT, joinErrorKey, joinErrorText } from '../src/ui/logic/joinErrors';
import { countdown, fightLive, hasClash, modeView, swapTap, timerParts, timerSeconds, toggled, waitingView } from '../src/ui/logic/lobbyLive';
import { createAction, endedNotice, inviteRoute, rejoinOnline } from '../src/ui/logic/online';
import { JOIN_COPY } from '../src/ui/screens/copy';
import { LobbyWaiting } from '../src/ui/screens/05-lobby-waiting/LobbyWaiting';
import { ColorCardPick, deckDraw } from '../src/ui/screens/07-color-card-pick/ColorCardPick';

const lobby = (over: Partial<LobbyView> = {}): LobbyView => ({
  code: 'KQWZ',
  host: '#0001',
  seats: [
    { seat: 0, playerId: '#0001', name: 'Ann', color: 'Lime', online: true },
    { seat: 1, playerId: '#0002', name: 'Bo', color: 'Cyan', online: true },
    { seat: 2, playerId: '#0003', name: 'Cy', color: 'Lime', online: true },
    { seat: 3, playerId: '#0004', name: 'Di', color: 'Red', online: true },
  ],
  mode: '2v2',
  stage: 'waiting',
  rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true },
  phase: 'lobby',
  ...over,
});

const html = (n: React.ReactElement) => renderToStaticMarkup(createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: n }));

describe('§4.2: join answers', () => {
  it('§4.2: each JoinError shows its exact text', () => {
    expect(joinErrorText('unknown')).toBe('No game with that code');
    expect(joinErrorText('full')).toContain('Game is full'); // the design frame adds "(8 of 8 players)"
    expect(joinErrorText('started')).toBe('Game already started');
    expect(joinErrorText('closed')).toBe('This lobby closed');
    expect(joinErrorText('rateLimited')).toBe('Try again in a minute');
    // The 02 screen draws the same words (clean theme) for every answer the server can give.
    for (const e of ['unknown', 'full', 'started', 'closed', 'rateLimited', 'otherGame', 'badToken'] as const) {
      expect(JOIN_COPY.clean.errors[joinErrorKey(e)], e).toBe(JOIN_ERROR_TEXT[joinErrorKey(e)]);
      expect(joinErrorText(e).length).toBeGreaterThan(5);
    }
  });
});

describe('§4.1: Create while in a game (Q12) and the Rejoin box (§7.3)', () => {
  it('§4.1: Create while in a game asks first (Q12)', () => {
    expect(createAction(null)).toBe('create');
    expect(createAction({ code: 'KQWZ', mode: null, phase: 'lobby' })).toBe('ask');
    expect(createAction({ code: 'KQWZ', mode: '2v2', phase: 'game' })).toBe('ask');
    expect(createAction({ code: 'KQWZ', mode: null, phase: 'ended' })).toBe('create'); // a notice, not a game
  });

  it('§7.3: the Rejoin box shows "Rejoin game · 2v2 · Code KQWZ" and the ended notice names the game', () => {
    expect(rejoinOnline({ code: 'KQWZ', mode: '2v2', phase: 'game' })).toEqual({ line: '2v2 · Code KQWZ' });
    expect(rejoinOnline({ code: 'KQWZ', mode: 'FFA', phase: 'lobby' })).toEqual({ line: 'Free-for-all · Code KQWZ' });
    expect(rejoinOnline({ code: 'KQWZ', mode: null, phase: 'lobby' })).toEqual({ line: 'Lobby · Code KQWZ' });
    expect(rejoinOnline({ code: 'KQWZ', mode: '2v2', phase: 'ended' })).toBeNull();
    expect(endedNotice({ code: 'KQWZ', mode: null, phase: 'ended' })).toBe('Game #KQWZ ended while you were away');
    expect(endedNotice({ code: 'KQWZ', mode: null, phase: 'game' })).toBeNull();
  });
});

describe('§4.3: invites', () => {
  it('§4.3: Send invite opens the sms: link', () => {
    expect(inviteSms('KQWZ')).toBe('sms:&body=' + encodeURIComponent('Join my Sporbles game! Code: KQWZ. Open Sporbles and tap Join a game.'));
    expect(decodeURIComponent(inviteSms('KQWZ'))).not.toMatch(/https?:/); // code-first, no link (Blake, 2026-12-05)
  });

  it('§4.3: /join/CODE in the app goes straight to 05 (Main Menu first if no name)', () => {
    expect(inviteRoute('/join/kqwz', true, true)).toEqual({ kind: 'join', code: 'KQWZ' });
    expect(inviteRoute('/join/KQWZ/', true, false)).toEqual({ kind: 'menu', code: 'KQWZ' });
    expect(inviteRoute('/join/KQWZ', false, true)).toBeNull(); // Safari shows the landing page instead (Q5)
    expect(joinLanding('/join/KQWZ', false)).toEqual({ code: 'KQWZ', mode: 'safari' });
    expect(inviteRoute('/', true, true)).toBeNull();
  });
});

describe('C-169, R-3.1: 05 and 06', () => {
  it('C-169: 05 renders seats from the lobby snapshot; host tap-tap sends lobby.swap', () => {
    const v = waitingView(lobby(), '#0001', null);
    expect(v.players.map((p) => p.name)).toEqual(['Ann', 'Bo', 'Cy', 'Di']);
    expect(v.host).toBe(true);
    expect(swapTap(null, 1, true)).toEqual({ swapFrom: 1, send: null });
    expect(swapTap(1, 3, true)).toEqual({ swapFrom: null, send: { a: 1, b: 3 } });
    expect(swapTap(1, 1, true)).toEqual({ swapFrom: null, send: null }); // the same player again cancels
    expect(swapTap(null, 1, false)).toEqual({ swapFrom: null, send: null }); // a guest cannot swap
    // The chips are tappable for the host only.
    const host = html(createElement(LobbyWaiting, { ...v, code: 'KQWZ', live: { onInvite() {}, onChip() {}, onMode() {}, onNext() {}, onLeave() {} } }));
    const guest = html(createElement(LobbyWaiting, { ...waitingView(lobby(), '#0002', null), code: 'KQWZ', live: { onInvite() {}, onChip() {}, onMode() {}, onNext() {}, onLeave() {} } }));
    expect(host).toContain('data-tappable="true"');
    expect(guest).not.toContain('data-tappable');
  });

  it('R-3.1: 06 lights modes from the count and only the host can tap', () => {
    const four = html(createElement(LobbyWaiting, { ...waitingView(lobby({ mode: null }), '#0001', null), code: 'KQWZ' }));
    expect(four).toContain('2v2');
    // Guests' mode tiles are disabled; the host's are not.
    const guest = html(createElement(LobbyWaiting, { ...waitingView(lobby({ mode: null }), '#0002', null), code: 'KQWZ', live: { onInvite() {}, onChip() {}, onMode() {}, onNext() {}, onLeave() {} } }));
    expect(guest).toMatch(/lw-mode"[^>]*disabled/);
    expect(modeView(lobby({ mode: null }), '#0001')).toBeNull();
    expect(modeView(lobby(), '#0002')).toMatchObject({ mode: '2v2', viewer: 1, timerSeconds: 60 });
    expect(hasClash(lobby())).toBe(true); // Ann and Cy both Lime: the fight (R-2.3)
    expect(hasClash(lobby({ seats: lobby().seats.map((s, i) => ({ ...s, color: (['Lime', 'Cyan', 'Red', 'Orange'] as const)[i]! })) }))).toBe(false);
    // The rules and the timer length (Q11: 10 s – 10 min).
    expect(toggled(lobby().rules, 'homeLock').homeLock).toBe(true);
    expect(toggled(lobby().rules, 'timer').turnTimerSeconds).toBe(60);
    expect(toggled({ ...lobby().rules, turnTimerSeconds: 30 }, 'timer').turnTimerSeconds).toBeNull();
    expect(timerParts(30)).toEqual({ value: 30, unit: 'sec' });
    expect(timerParts(120)).toEqual({ value: 2, unit: 'min' });
    expect(timerSeconds(3, 'sec')).toBe(10);
    expect(timerSeconds(99, 'min')).toBe(600);
    expect(timerSeconds(2, 'min')).toBe(120);
  });
});

describe('R-2.3, C-176, C-177: 07', () => {
  const fight = (over: Partial<FightView> = {}): FightView => ({
    fights: [{ color: 'Lime', shown: [[{ playerId: '#0001', rank: 9 }, { playerId: '#0003', rank: null }]], keeper: null }],
    picking: null,
    pickDeadline: null,
    drawDeadline: 1_015_000,
    taken: ['Cyan', 'Red'],
    ...over,
  });

  it('R-2.3: 07 shows revealed ranks, crossed-out taken colours and the 15/20 s countdowns', () => {
    const l = lobby();
    const drawing = fightLive(fight(), l, '#0003', 1_003_000)!;
    expect(drawing.pick.draws).toEqual([{ name: 'Ann', rank: 9 }, { name: 'Cy', rank: null }]); // Cy has not drawn: no rank
    expect(drawing.canDraw).toBe(true);
    expect(fightLive(fight(), l, '#0001', 1_003_000)!.canDraw).toBe(false); // Ann already drew
    expect(drawing.clock).toBe('Auto-draw in 12s');
    expect(countdown('pick', 1_020_000, 1_000_000)).toBe('Auto-pick in 20s');
    expect(countdown('pick', null, 1)).toBeNull();
    // Draws done: the keeper is named, whose pick it is, and the free colours (taken ones are crossed out).
    const picking = fightLive(
      fight({ fights: [{ color: 'Lime', shown: [[{ playerId: '#0001', rank: 9 }, { playerId: '#0003', rank: 4 }]], keeper: '#0001' }], picking: '#0003', drawDeadline: null, pickDeadline: 1_020_000 }),
      l,
      '#0003',
      1_005_000,
    )!;
    expect(picking.pick.result).toMatchObject({ keeper: 'Ann', repick: 'Cy' });
    expect(picking.pick.result!.free).not.toContain('Cyan');
    expect(picking.pick.result!.free).not.toContain('Red');
    expect(picking.canPick).toBe(true);
    expect(picking.clock).toBe('Auto-pick in 15s');
    expect(fightLive(fight({ picking: '#0003', drawDeadline: null, fights: [{ color: 'Lime', shown: [[{ playerId: '#0001', rank: 9 }, { playerId: '#0003', rank: 4 }]], keeper: '#0001' }] }), l, '#0001', 0)!.canPick).toBe(false);
    // The screen: the draw button and the colour swatches are wired (disabled for a player who may not act).
    const out = html(createElement(ColorCardPick, { ...picking.pick, live: { canDraw: false, canPick: true, clock: picking.clock, onDraw() {}, onPick() {} } }));
    expect(out).toContain('Auto-pick in 15s');
    expect(out).toContain('Cyan (taken)');
  });
});

describe('§4: the lobby client', () => {
  function link() {
    const handlers = new Set<(m: ServerMsg) => void>();
    const sent: unknown[] = [];
    const t: Transport = {
      send: (m) => void sent.push(m),
      onMessage: (fn) => (handlers.add(fn), () => void handlers.delete(fn)),
      onState: () => () => {},
      reconnect() {},
      close() {},
    };
    return { t, sent, say: (m: ServerMsg) => handlers.forEach((h) => h(m)) };
  }

  it('§4.4: the lobby client holds the last lobby, clears a fight when the lobby comes back, and reports a join error', () => {
    const { t, say, sent } = link();
    const c = createLobbyClient(t);
    let changes = 0;
    c.on(() => changes++);
    say({ t: 'lobby', lobby: lobby(), you: '#0002' });
    expect(c.lobby()!.code).toBe('KQWZ');
    expect(c.you()).toBe('#0002');
    say({ t: 'fight', fight: { fights: [], picking: null, pickDeadline: null, drawDeadline: 1, taken: [] } });
    expect(c.fight()).not.toBeNull();
    say({ t: 'lobby', lobby: lobby({ phase: 'lobby' }), you: '#0002' }); // Q19: the fight was cancelled
    expect(c.fight()).toBeNull();
    say({ t: 'joinError', error: 'full' });
    expect(c.error()).toBe('full');
    c.send({ t: 'lobby.leave' });
    expect(sent).toEqual([{ t: 'lobby.leave' }]);
    expect(changes).toBeGreaterThanOrEqual(4);
  });

  it('§4.5: the first snapshot starts the game, once, synchronously', () => {
    const { t, say } = link();
    const c = createLobbyClient(t);
    const starts: number[] = [];
    c.onStart((s) => starts.push(s.seq));
    say({ t: 'snapshot', snap: { seq: 0 } as never });
    say({ t: 'snapshot', snap: { seq: 5 } as never }); // a later one is a reconnect: the session handles it
    expect(starts).toEqual([0]);
    expect(c.snapshot()!.seq).toBe(5);
  });
});

describe('§4 lobby code (Blake, 2026-12-07)', () => {
  it('§4: the lobby shows the code without "#" ("KQWZ") on 05 and 06, in every theme', async () => {
    const { WAITING_COPY, MODE_STAGE_COPY } = await import('../src/ui/screens/copy');
    for (const t of ['none', 'clean', 'retro', 'christmas'] as const) {
      expect(WAITING_COPY[t].codePrefix, t).toBe('');
      expect(MODE_STAGE_COPY[t].codePrefix, t).toBe('');
    }
    const out = html(createElement(LobbyWaiting, { ...waitingView(lobby(), '#0001', null), code: 'KQWZ' }));
    expect(out).toContain('KQWZ');
    expect(out).not.toContain('#KQWZ');
  });
});

describe('07 colour fight: tapping the deck draws (Blake, 2026-12-07 online test; §4.5 step 3, R-2.3, C-176)', () => {
  const drawing = { color: 'Lime' as const, draws: [{ name: 'Ann', rank: null }, { name: 'Cy', rank: null }], result: null };
  it('§4.5: the deck is a draw button while you may draw, and the "Tap the deck" button stays', () => {
    let drawn = 0;
    const live = { canDraw: true, canPick: false, clock: null, onDraw: () => void drawn++, onPick() {} };
    const out = html(createElement(ColorCardPick, { ...drawing, live }));
    expect(out).toMatch(/<button type="button" class="cp-deck"[^>]*aria-label="Deck, Lime card backs. Tap to draw"/);
    expect(out).toContain('cp-draw-button');
    deckDraw({ ...drawing, live })!();
    expect(drawn).toBe(1);
  });
  it('§4.5: no draw from the deck when it is not your draw, once drawn, or in the gallery', () => {
    expect(deckDraw({ ...drawing, live: { canDraw: false, canPick: false, clock: null, onDraw() {}, onPick() {} } })).toBeNull();
    expect(deckDraw({ ...drawing, draws: [{ name: 'Ann', rank: 9 }], live: { canDraw: true, canPick: false, clock: null, onDraw() {}, onPick() {} } })).toBeNull();
    expect(deckDraw(drawing)).toBeNull();
    expect(html(createElement(ColorCardPick, drawing))).toMatch(/<div class="cp-deck" role="img"/);
  });
});
