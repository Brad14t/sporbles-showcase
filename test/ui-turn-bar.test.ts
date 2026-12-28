import { describe, expect, it } from 'vitest';
import { nextRoundLeader, turnOrder } from '../src/engine/index';
import type { Card } from '../src/engine/index';
import { handBox, handTitle, timerFace, turnBar } from '../src/ui/logic/turnBar';
import { due, rig, settingsOf } from './helpers/sessionDriver';

/** A 5-player FFA game a few turns in, seen by seat 0. */
function midGame(extra = {}) {
  const r = rig(settingsOf(5, 'FFA', extra), { seed: 31 });
  r.session.idle();
  for (let i = 0; i < 12; i++) r.clock.runNext();
  return r;
}

describe('09 turn bar and hand box (R-5.3, R-5.4)', () => {
  it('R-5.3: turn bar shows turnOrder(view) and the D coin from round.dealer', () => {
    const r = midGame();
    for (let step = 0; step < 40; step++) {
      const v = r.session.view(0);
      if (v.phase !== 'play') break;
      const bar = turnBar(v, r.session.seats(), 0);
      const order = turnOrder(v)!;
      expect(bar.kind).toBe('pills');
      if (bar.kind !== 'pills') return;
      expect(bar.current.seat).toBe(order.current);
      expect(bar.previous?.seat ?? null).toBe(order.previous);
      expect(bar.next?.seat ?? null).toBe(order.next);
      for (const p of [bar.previous, bar.current, bar.next]) {
        if (!p) continue;
        const s = r.session.seats()[p.seat]!;
        expect(p).toMatchObject({ name: s.name, color: s.color, dealer: p.seat === v.round.dealer, you: p.seat === 0 });
      }
      if (due(r.session, 0)) r.session.actNow(0, { kind: 'discard', cardId: (v.hands[0] as Card[])[0]!.id });
      else r.clock.runNext();
    }
  });

  it('R-5.3: outside the play phase the bar is the round strip "Round N · Dealing · [Name] starts"', () => {
    const r = rig(settingsOf(4, '2v2'), { seed: 2 });
    const v = r.session.view(0);
    expect(v.phase).toBe('pass');
    const bar = turnBar(v, r.session.seats(), 0);
    expect(bar).toMatchObject({ kind: 'strip', round: 1, starter: { seat: v.round.leader, name: r.session.seats()[v.round.leader]!.name, color: r.session.seats()[v.round.leader]!.color } });
  });

  it('R-5.3: Starting next = nextRoundLeader(view)', () => {
    const r = midGame();
    const v = r.session.view(0);
    const bar = turnBar(v, r.session.seats(), 0);
    const leader = nextRoundLeader(v)!;
    expect(bar.startingNext).toEqual({ seat: leader, name: r.session.seats()[leader]!.name, color: r.session.seats()[leader]!.color });
  });

  it('R-5.4: hand box shows only the human\'s cards unless OPEN_HANDS', () => {
    for (const openHands of [false, true]) {
      const r = midGame({ openHands });
      const v = r.session.view(0);
      expect(v.hands.filter(Array.isArray).length).toBe(openHands ? 5 : 1);
      const box = handBox(v, 0, r.session.legalMoves(0));
      expect(box.cards.map((c) => c.card)).toEqual(v.hands[0]);
      // Other hands appear only behind the 🃏 Hands button, and only when OPEN_HANDS is ON (§5).
      expect(box.handsButton).toBe(openHands);
    }
  });

  it('R-6.4.4: on your turn cards with no legal move show "can\'t play"; on others\' turns the hand waits', () => {
    const r = rig(settingsOf(3, 'FFA'), { seed: 12 });
    r.session.idle();
    for (let i = 0; i < 5_000 && !due(r.session, 0); i++) r.clock.runNext();
    const v = r.session.view(0);
    const legal = r.session.legalMoves(0);
    const box = handBox(v, 0, legal);
    // R-6.4.1: with no legal move every card is one to burn.
    for (const c of box.cards) expect(c.state).toBe(legal.length === 0 ? 'burn' : legal.some((m) => m.cardId === c.card.id) ? 'normal' : 'cantPlay');
    r.session.actNow(0, legal.length ? { kind: 'move', move: legal[0]! } : { kind: 'discard', cardId: (v.hands[0] as Card[])[0]!.id });
    const after = handBox(r.session.view(0), 0, r.session.legalMoves(0));
    // Step 3 F14: the waiting dim belongs to the hand box, not to each card.
    expect(box.waiting).toBe(false);
    expect(after.waiting).toBe(true);
    expect(after.cards.every((c) => c.state === 'normal')).toBe(true);
  });

  it('hand title "[Name] is playing" on others\' turns', () => {
    const r = midGame();
    for (let i = 0; i < 60; i++) {
      const v = r.session.view(0);
      if (v.phase !== 'play') break;
      const name = r.session.seats()[v.turn.seat]!.name;
      expect(handTitle(v, r.session.seats(), 0)).toBe(v.turn.seat === 0 ? 'Your turn · pick a card' : `${name} is playing.`);
      if (due(r.session, 0)) r.session.actNow(0, { kind: 'discard', cardId: (v.hands[0] as Card[])[0]!.id });
      else r.clock.runNext();
    }
    const pass = rig(settingsOf(4, '2v2'), { seed: 2 }).session;
    expect(handTitle(pass.view(0), pass.seats(), 0)).toBe('Dealing and trading');
    // 09 new-round frames: the freshly dealt hand is shown bright, not dimmed as waiting.
    expect(handBox(pass.view(0), 0, []).waiting).toBe(false);
  });

  it('C-163: timer face shows m:ss left and the fraction remaining', () => {
    expect(timerFace(23_000, 30_000)).toEqual({ label: '0:23', fraction: 23 / 30 });
    expect(timerFace(22_001, 30_000).label).toBe('0:23'); // counts up to the next whole second
    expect(timerFace(90_000, 120_000)).toEqual({ label: '1:30', fraction: 0.75 });
    expect(timerFace(-5, 30_000)).toEqual({ label: '0:00', fraction: 0 });
  });

  it('R-5.3: Starting next says "You" when the viewer leads the next round (Blake, 2026-12-04)', () => {
    const r = midGame();
    const v = r.session.view(0);
    const leader = nextRoundLeader(v)!;
    expect(turnBar(v, r.session.seats(), leader).startingNext).toMatchObject({ seat: leader, name: 'You' });
    expect(turnBar(v, r.session.seats(), (leader + 1) % 5).startingNext!.name).toBe(r.session.seats()[leader]!.name);
  });
});
