// Task 5.6: 14 Pass phase (R-6.2.1–R-6.2.6, C-013, C-174; DESIGN-SPEC §6.F "Card pass", §20; 14 frames).
import { describe, expect, it } from 'vitest';
import { viewFor, type GameEvent, type Mode } from '../src/engine/index';
import { passTarget } from '../src/engine/pass';
import { readFileSync } from 'node:fs';
import { passButton, passNote, passPrompt, passReceived, passReceiver, passTitle } from '../src/ui/logic/passPhase';
import { rig, settingsOf } from './helpers/sessionDriver';
import { scenario } from './helpers/scenario';

describe('14 pass phase', () => {
  it('R-6.2.1: tap → "Pass [card] to [Name]" → act(pass) → "Dealing and trading"', () => {
    const r = rig(settingsOf(4, '2v2'), { seed: 5 });
    const seats = r.session.seats();
    const v = r.session.view(0);
    expect(v.phase).toBe('pass');
    const to = passReceiver(v, 0);
    expect(passTitle(v, 0, seats, false)).toBe(`Pass a card to ${seats[to]!.name}`);
    const card = (v.hands[0] as { id: string; rank: string }[])[0]!;
    expect(passButton(card.rank as 'K', seats[to]!)).toEqual({ label: `Pass ${card.rank === 'JOKER' ? 'Joker' : card.rank} to`, to: seats[to]! });
    const res = r.session.actNow(0, { kind: 'pass', cardId: card.id });
    expect(res.ok).toBe(true);
    const after = r.session.view(0);
    if (after.phase === 'pass') expect(passTitle(after, 0, seats, false)).toBe('Dealing and trading');
  });

  it('C-013 / R-6.2.1: the pass receiver the UI names is the engine\'s, in every team mode and round', () => {
    const modes: [number, Mode][] = [[4, '2v2'], [6, '2v2v2'], [6, '3v3']];
    for (const [n, mode] of modes) {
      for (const round of [1, 2, 3, 4]) {
        const s = scenario({ n, mode, phase: 'pass' });
        const st = { ...s, round: { ...s.round, number: round } };
        for (let seat = 0; seat < n; seat++) expect(passReceiver(viewFor(st, seat), seat), `${mode} round ${round} seat ${seat}`).toBe(passTarget(st, seat));
      }
    }
  });

  it('R-6.2.1: received card shown in the sender\'s colour with "Passed you a K" from passReceived', () => {
    const seats = rig(settingsOf(4, '2v2'), { seed: 5 }).session.seats();
    const events: GameEvent[] = [
      { type: 'passesResolved' },
      { type: 'passSent', seat: 0, to: 2, cardId: 'a', timeout: false },
      { type: 'passReceived', seat: 0, from: 2, cardId: 'k1' },
    ];
    const got = passReceived(events, 0, seats, () => 'K');
    expect(got).toEqual({ cardId: 'k1', from: 2, color: seats[2]!.color, bubble: { seat: 2, name: seats[2]!.name, color: seats[2]!.color, text: 'Passed you a K', icon: '', kind: 'pass' } });
    // Only the viewer's own receipt counts.
    expect(passReceived([{ type: 'passReceived', seat: 1, from: 3, cardId: 'x' }], 0, seats, () => 'K')).toBeNull();
  });

  it('C-174: "Time\'s up · your 9 was passed to Jo" from passSent.timeout, human only', () => {
    const seats = rig(settingsOf(4, '2v2'), { seed: 5 }).session.seats();
    const sent = (seat: number, timeout: boolean): GameEvent => ({ type: 'passSent', seat, to: (seat + 2) % 4, cardId: 'n9', timeout });
    expect(passNote([sent(0, true)], 0, seats, () => '9')).toBe(`Time's up · your 9 was passed to ${seats[2]!.name}`);
    expect(passNote([sent(0, false)], 0, seats, () => '9')).toBeNull();
    // Another seat's timeout is never shown to the viewer.
    expect(passNote([sent(1, true)], 0, seats, () => '9')).toBeNull();
    // Before the trade lands, the timed-out hand reads "Time's up · a random card was passed".
    const r = rig(settingsOf(4, '2v2'), { seed: 5 });
    r.session.actNow(0, { kind: 'pass', cardId: (r.session.view(0).hands[0] as { id: string }[])[0]!.id });
    expect(passTitle(r.session.view(0), 0, r.session.seats(), true)).toBe("Time's up · a random card was passed");
  });

  it('R-6.2.6: no pass phase in FFA', () => {
    const r = rig(settingsOf(5, 'FFA'), { seed: 5 });
    const v = r.session.view(0);
    expect(v.phase).toBe('play');
    expect(passTitle(v, 0, r.session.seats(), false)).toBeNull();
  });
});

describe('14 pass waiting', () => {
  it('R-6.2.1: after the pick the hand waits, dimmed, until the trade lands (14 pass-waiting)', async () => {
    const { handBox } = await import('../src/ui/logic/turnBar');
    const r = rig(settingsOf(4, '2v2'), { seed: 5 });
    expect(handBox(r.session.view(0), 0, []).waiting).toBe(false);
    r.session.actNow(0, { kind: 'pass', cardId: (r.session.view(0).hands[0] as { id: string }[])[0]!.id });
    const v = r.session.view(0);
    if (v.phase === 'pass') expect(handBox(v, 0, []).waiting).toBe(true);
  });
});

// Blake, 2026-12-15: the heading reads "Pass a card to [Name]" and flashes until a card is picked (spec pass-heading.md).
describe('14 pass heading flash', () => {
  it('R-6.2.1: the heading flashes in the pass phase with nothing picked, in every team mode', () => {
    for (const [n, mode] of [[4, '2v2'], [6, '2v2v2'], [6, '3v3']] as [number, Mode][]) {
      const v = viewFor(scenario({ n, mode, phase: 'pass' }), 0);
      expect(v.phase).toBe('pass');
      expect(passPrompt(v, 0, null), mode).toBe(true);
    }
  });

  it('stops once a card is picked, and flashes again when the pick is cancelled', () => {
    const v = viewFor(scenario({ n: 4, mode: '2v2', phase: 'pass' }), 0);
    expect(passPrompt(v, 0, 'g1')).toBe(false);
    expect(passPrompt(v, 0, null)).toBe(true);
  });

  it('C-174: not after the pass is locked or timed out', () => {
    const r = rig(settingsOf(4, '2v2'), { seed: 5 });
    expect(passPrompt(r.session.view(0), 0, null)).toBe(true);
    r.session.actNow(0, { kind: 'pass', cardId: (r.session.view(0).hands[0] as { id: string }[])[0]!.id });
    expect(passPrompt(r.session.view(0), 0, null)).toBe(false);
  });

  it('R-6.2.6: never outside the pass phase, never in FFA', () => {
    const r = rig(settingsOf(5, 'FFA'), { seed: 5 });
    expect(passPrompt(r.session.view(0), 0, null)).toBe(false);
    const play = viewFor(scenario({ n: 4, mode: '2v2', phase: 'play' }), 0);
    expect(passPrompt(play, 0, null)).toBe(false);
  });

  it('Blake 2026-12-15: No theme and Clean flash the words only (a soft fade), with no background or oval behind them', () => {
    const css = readFileSync('src/ui/components/HandBox/hand-box.css', 'utf8');
    const tokens = readFileSync('src/ui/screens/screen-tokens.css', 'utf8');
    const flash = css.slice(css.indexOf('.gb-hand-title[data-flash] > .gb-hand-title-text {'));
    expect(flash.slice(0, flash.indexOf('}'))).not.toMatch(/background|box-shadow/);
    for (const theme of ['none', 'clean']) {
      const line = tokens.split('\n').find((l) => l.startsWith(`[data-theme="${theme}"] { --sp-ui-ps-head:`))!;
      expect(line, theme).toBeDefined();
      expect(line, theme).not.toContain('ps-head-bg');
    }
  });

  it('Reduce Motion: every flash is switched off and the highlight stays (hand-box.css)', () => {
    const css = readFileSync('src/ui/components/HandBox/hand-box.css', 'utf8');
    const blocks = css.split('@media (prefers-reduced-motion: reduce)').slice(1);
    expect(css).toContain('.gb-hand-title[data-flash]');
    expect(blocks.some((b) => /\.gb-hand-title\[data-flash\][^}]*animation: none/.test(b))).toBe(true);
  });
});
