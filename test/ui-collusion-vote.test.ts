// Blake's device test, 2026-12-09: the other phones never saw the collusion vote (phase-4-online §8.2; R-15.4, C-182, C-183, Q14).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { savedGameSlot } from '../src/app/storage';
import { createLocalSession } from '../src/session/local/session';
import type { GameSession } from '../src/session/local/types';
import { GameBoard } from '../src/ui/screens/09-game-board/GameBoard';
import { VoteButtons } from '../src/ui/screens/17-collusion/Collusion';
import { defaultConfig, settingsFor } from '../src/ui/logic/playVsAi';
import { playVsAiSeats } from '../src/ui/logic/seats';
import { fakeClock } from './helpers/fakeClock';
import { canVote, initialVote, secondsLeft, showVote, voted, voteTaps } from '../src/ui/logic/collusionVote';

function memoryStore(): Storage {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
}

const open = { kind: 'open' as const, starter: 0, accused: [1, 2], deadline: 20_000 };

describe('R-15.4 §8.2: what a phone shows for the vote', () => {
  it('R-15.4: an open vote shows to every seat; the starter already voted yes, so only the others get ✓ ✗', () => {
    const ui = showVote(initialVote(), open);
    expect(ui.open).toEqual(open);
    expect(canVote(ui, 0)).toBe(false); // the starter
    expect(canVote(ui, 1)).toBe(true);
    expect(canVote(ui, 2)).toBe(true); // an accused player still votes
  });

  it('R-15.4: one vote per player, final: the buttons go after a tap', () => {
    const ui = voted(showVote(initialVote(), open));
    expect(canVote(ui, 1)).toBe(false);
    expect(ui.open).toEqual(open); // the banner stays until the vote ends
  });

  it('C-183: a closed vote clears the banner and shows nothing (no tally, no failure text)', () => {
    const ui = showVote(voted(showVote(initialVote(), open)), { kind: 'closed' });
    expect(ui).toEqual(initialVote());
  });

  it('C-183 R-15.4: a passed vote clears the banner and shows the red message with the accused', () => {
    const ui = showVote(showVote(initialVote(), open), { kind: 'passed', accused: [1, 2] });
    expect(ui.open).toBeNull();
    expect(ui.passed).toEqual([1, 2]);
  });

  it('C-182: a new vote after an ended one gives the ✓ ✗ buttons again', () => {
    let ui = voted(showVote(initialVote(), open));
    ui = showVote(ui, { kind: 'closed' });
    ui = showVote(ui, { ...open, starter: 1, deadline: 60_000 });
    expect(canVote(ui, 2)).toBe(true);
  });

  it('C-183: the countdown is whole seconds up to the 20 s deadline, never negative', () => {
    expect(secondsLeft(20_000, 0)).toBe(20);
    expect(secondsLeft(20_000, 2_500)).toBe(18);
    expect(secondsLeft(20_000, 25_000)).toBe(0);
  });
});

describe('R-15.4: the ✓ ✗ buttons', () => {
  it('R-15.4: a seat that can vote gets ✓ and ✗ with the countdown', () => {
    const out = renderToStaticMarkup(createElement(VoteButtons, { seconds: 17, onYes() {}, onNo() {} }));
    expect(out).toContain('Vote yes');
    expect(out).toContain('Vote no');
    expect(out).toContain('17');
  });

  it('R-15.4: the starter, or a seat that already voted, sees the countdown only', () => {
    const out = renderToStaticMarkup(createElement(VoteButtons, { seconds: 9, onYes: null, onNo: null }));
    expect(out).not.toContain('<button');
    expect(out).toContain('9');
  });
});

// Backlog (later.md): no screen-level test of the GameBoard vote wiring. No DOM here: the real GameBoard is rendered once
// (server render) over a local session whose vote getters are set, which is how a reconnecting phone gets the open vote (§8.2).
describe('R-15.4 §8.2: the GameBoard shows the vote a reconnecting phone is given', () => {
  // The dev-only first render reads window.location.search (GameBoard.tsx, bubbles); node has no window.
  beforeAll(() => void vi.stubGlobal('window', { location: { search: '' } }));
  afterAll(() => void vi.unstubAllGlobals());
  const clock = fakeClock();
  function board(extra: Partial<GameSession>, viewerSeat = 0): string {
    const settings = settingsFor(defaultConfig('Lime'));
    const local = createLocalSession({ settings, seed: 7, botSeed: 8, seats: playVsAiSeats('Ann', 'Lime', settings), open: false, dev: false }, { clock, slot: savedGameSlot(memoryStore()) });
    const session: GameSession = Object.assign(Object.create(local) as GameSession, extra);
    const node = createElement(GameBoard, { session, mode: 'human', lastMove: false, clock, onLeave() {}, onGameOver() {}, viewerSeat });
    return renderToStaticMarkup(createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: node }));
  }
  const pending = { kind: 'open' as const, starter: 1, accused: [2], deadline: clock.now() + 17_000 };

  it('R-15.4 §8.2: an open vote the session reports shows the banner and ✓ ✗ to a seat that has not voted', () => {
    const h = board({ openCollusion: () => pending, collusionVoted: () => false });
    expect(h).toContain('Vote yes');
    expect(h).toContain('Vote no');
  });

  it('R-15.4: a phone that already voted (even before a reconnect) gets the countdown only, no buttons', () => {
    const h = board({ openCollusion: () => pending, collusionVoted: () => true });
    expect(h).not.toContain('Vote yes');
    expect(h).toContain('cv-banner');
    expect(h).toMatch(/aria-label="17 seconds left"/);
  });

  it('R-15.4: the seat that started the vote gets the countdown only; with no open vote there is no banner at all', () => {
    expect(board({ openCollusion: () => ({ ...pending, starter: 0, accused: [2] }), collusionVoted: () => false })).not.toContain('Vote yes');
    const none = board({ openCollusion: () => null });
    expect(none).not.toContain('Vote yes');
    expect(none).not.toContain('cv-banner');
  });
});

describe('R-15.4: tapping ✓ or ✗ (the GameBoard wiring)', () => {
  it('R-15.4: a tap marks the phone as voted first, then sends the vote with the right answer', () => {
    const calls: string[] = [];
    const taps = voteTaps(showVote(initialVote(), open), 1, (yes) => void calls.push(`send ${yes}`), () => void calls.push('voted'));
    taps.onYes!();
    taps.onNo!();
    expect(calls).toEqual(['voted', 'send true', 'voted', 'send false']);
  });

  it('R-15.4: no taps for the starter, or for a seat that already voted', () => {
    const none = { onYes: null, onNo: null };
    expect(voteTaps(showVote(initialVote(), open), 0, () => {}, () => {})).toEqual(none);
    expect(voteTaps(voted(showVote(initialVote(), open)), 1, () => {}, () => {})).toEqual(none);
  });
});
