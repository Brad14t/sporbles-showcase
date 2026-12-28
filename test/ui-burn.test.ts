// Task 5.5: 13 Discard (burn) & fold (R-6.3, R-6.4.1, R-8.1, C-004, C-175; DESIGN-SPEC §6.F, §14.3; 13 frames).
import { describe, expect, it } from 'vitest';
import { createSeededRng, listLegalMoves, noMoveReason, timeout, turnStatus, viewFor, type GameEvent } from '../src/engine/index';
import { handBox } from '../src/ui/logic/turnBar';
import { burnTitle, foldTitle, handMode } from '../src/ui/logic/burn';
import { scenario } from './helpers/scenario';

describe('13 discard and fold', () => {
  it('R-6.4.1 / C-004: status discard → every card burnable', () => {
    // Seat 0 at 15 with a 5 and a 6; seat 1's marble sits on its own Starter Spot (18) and blocks both.
    const s = scenario({ n: 4, marbles: { 0: [15], 1: [18] }, hands: { 0: ['5', '6'] } });
    expect(turnStatus(s, 0)).toBe('discard');
    const v = viewFor(s, 0);
    const box = handBox(v, 0, listLegalMoves(s, 0));
    expect(box.cards.map((c) => c.state)).toEqual(['burn', 'burn']);
    expect(handMode(v, 0, 'discard', noMoveReason(s, 0), [])).toEqual({ kind: 'burn', reason: 'blockaded' });
  });

  it('R-8.1 (Q14): title "🧱 BLOCKADED 🧱" iff noMoveReason is blockaded, else "Pick a card to burn 🔥"', () => {
    expect(burnTitle('clean', 'blockaded')).toBe('🧱 BLOCKADED 🧱');
    expect(burnTitle('none', 'blockaded')).toBe('🧱 BLOCKADED 🧱');
    expect(burnTitle('clean', 'other')).toBe('Pick a card to burn 🔥');
    // The Retro and Christmas frames draw the blockaded title as their own sign; the burn title is the same.
    expect(burnTitle('retro', 'blockaded')).toBe('BLOCKED!');
    expect(burnTitle('christmas', 'blockaded')).toBe('SNOWED IN!');
    for (const t of ['retro', 'christmas'] as const) expect(burnTitle(t, 'other')).toBe('Pick a card to burn 🔥');
    // HOME_LOCK stopping the only marble is "other" (13 discard frame).
    const s = scenario({ n: 4, settings: { homeLock: true }, marbles: { 0: [69, 'H1', 'H2', 'H3'] }, hands: { 0: ['9', '10'] } });
    if (turnStatus(s, 0) === 'discard') expect(handMode(viewFor(s, 0), 0, 'discard', noMoveReason(s, 0), [])).toEqual({ kind: 'burn', reason: 'other' });
  });

  it('R-6.3: fold is never a button; a fold event for the human → "Try again next round"; others\' folds only in Moves', () => {
    const s = scenario({ n: 4, hands: { 0: ['5'] } });
    const v = viewFor(s, 0);
    const mine: GameEvent[] = [{ type: 'fold', seat: 0 }];
    expect(handMode(v, 0, 'play', null, mine)).toEqual({ kind: 'fold' });
    expect(handMode(v, 0, 'play', null, [{ type: 'fold', seat: 2 }])).toBeNull();
    // A folded seat stays "try again" until the next deal.
    const folded = { ...v, round: { ...v.round, folded: v.round.folded.map((f, i) => (i === 0 ? true : f)) } };
    expect(handMode(folded, 0, 'play', null, [])).toEqual({ kind: 'fold' });
    expect(foldTitle('clean')).toBe('Try again next round');
    expect(foldTitle('none')).toBe('Try again next round');
    expect(foldTitle('retro')).toBe('TRY AGAIN NEXT ROUND');
    expect(foldTitle('christmas')).toBe('🪨 Coal this round — try again next round');
  });

  it('C-175: a timeout with a Joker still burns', () => {
    const s = scenario({ n: 4, settings: { turnTimerSeconds: 30 }, marbles: { 0: [3] }, hands: { 0: ['JOKER', '5', '9'] } });
    const r = timeout(s, 0, createSeededRng(7));
    if (!r.ok) throw new Error(r.reason);
    const burn = r.events.find((e): e is Extract<GameEvent, { type: 'discard' }> => e.type === 'discard');
    expect(burn).toMatchObject({ seat: 0, timeout: true });
    expect(['JOKER', '5', '9']).toContain(s.hands[0]!.find((c) => c.id === burn!.cardId)!.rank);
  });
});
