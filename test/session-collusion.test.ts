// Task 6.3: 15 Chat and 17 Collusion in the local session (C-182, C-183, C-187, R-15.4; phase-3-ui Q7;
// Blake 2026-12-05: custom chat is 40 characters).
import { describe, expect, it } from 'vitest';
import type { SeatInfo } from '../src/session/local/types';
import { createCollusionDriver } from '../src/session/local/collusionDriver';
import { addChat, CHAT_EMOJI, CHAT_MAX, CHAT_PHRASES, clampChat, customChat, emojiOnly, splitEmoji } from '../src/ui/logic/chat';
import { fakeClock } from './helpers/fakeClock';
import { drive, rig, settingsOf } from './helpers/sessionDriver';

const SEATS: SeatInfo[] = [
  { seat: 0, name: 'Blake', color: 'Lime', controller: 'human', team: null },
  { seat: 1, name: 'Max', color: 'Orange', controller: 'bot', team: null },
  { seat: 2, name: 'Jo', color: 'Cyan', controller: 'bot', team: null },
  { seat: 3, name: 'Sam', color: 'Magenta', controller: 'bot', team: null },
];

describe('15 Chat (C-187)', () => {
  it('C-187: chat log keeps the last 5; bots never chat; no state change', () => {
    let log: ReturnType<typeof addChat> = [];
    for (let i = 1; i <= 7; i++) log = addChat(log, { seat: 0, text: `m${i}`, at: i });
    expect(log.map((m) => m.text)).toEqual(['m3', 'm4', 'm5', 'm6', 'm7']); // newest at the bottom
    // Bots never chat: a few rounds of a bot game send no chat at all.
    const r = rig(settingsOf(4, '2v2'), { seed: 4 });
    const heard: unknown[] = [];
    r.session.onChat((m) => heard.push(m));
    r.session.idle();
    drive(r, [0], 300);
    expect(heard).toEqual([]);
    // No state change: sending leaves the board and the action log as they were.
    const before = JSON.stringify([r.session.view(0), r.session.history(0)]);
    r.session.chat(0, 'Good game!');
    expect(JSON.stringify([r.session.view(0), r.session.history(0)])).toBe(before);
  });

  it('DESIGN-SPEC §6.F: the quick phrases and emoji; a custom message is trimmed and stops at 40 characters (Blake, 2026-12-05)', () => {
    expect(CHAT_PHRASES).toEqual(['Good game!', 'Nice move!', 'Suck it!', 'You suck!', 'F*** you!', 'Hello! 👋', 'Die! 💀', 'Hurry up 🐢']);
    expect(CHAT_EMOJI).toEqual(['👍', '😂', '😭', '🔥', '🗑️', '💩']);
    expect(CHAT_MAX).toBe(40);
    expect(customChat('  hi there  ')).toBe('hi there');
    expect(customChat('   ')).toBeNull();
    expect(customChat('x'.repeat(55))).toBe('x'.repeat(40));
  });

  it('Blake 2026-12-05: the 40-character limit counts what you see — an emoji (flags, skin tones, joined ones included) is one character', () => {
    const forty = '👍'.repeat(40);
    expect(clampChat(forty + '👍')).toBe(forty);
    expect(customChat(forty + '😂')).toBe(forty);
    expect(clampChat('🇬🇧'.repeat(41))).toBe('🇬🇧'.repeat(40));
    expect(clampChat('👋🏽'.repeat(40))).toBe('👋🏽'.repeat(40));
    expect(clampChat('👨‍👩‍👧'.repeat(41))).toBe('👨‍👩‍👧'.repeat(40));
    expect(clampChat('x'.repeat(39) + '🗑️')).toBe('x'.repeat(39) + '🗑️'); // never split in half
  });

  it('Blake 2026-12-05: an emoji-only message shows on one line with the name, the emoji bigger; mixed messages do not', () => {
    for (const e of CHAT_EMOJI) expect(emojiOnly(e)).toBe(true);
    expect(emojiOnly('👍👍')).toBe(true);
    expect(emojiOnly(' 😂 ')).toBe(true);
    expect(emojiOnly('Hello! 👋')).toBe(false);
    expect(emojiOnly('gg')).toBe(false);
    expect(emojiOnly('')).toBe(false);
  });

  it('DESIGN-SPEC §6.F: emoji in a message are picked out so they can bounce on arrival (Blake, 2026-12-05)', () => {
    expect(splitEmoji('Hello! 👋')).toEqual([{ text: 'Hello! ', emoji: false }, { text: '👋', emoji: true }]);
    expect(splitEmoji('🗑️')).toEqual([{ text: '🗑️', emoji: true }]);
    expect(splitEmoji('gg')).toEqual([{ text: 'gg', emoji: false }]);
    expect(splitEmoji('F*** you!')).toEqual([{ text: 'F*** you!', emoji: false }]);
  });
});

describe('17 Collusion (R-15.4, C-182, C-183, Q7)', () => {
  const driver = () => {
    const clock = fakeClock(1000);
    let round = 1;
    return { clock, setRound: (r: number) => (round = r), d: createCollusionDriver({ seats: SEATS, clock, round: () => round }) };
  };

  it('C-182: 🚨 greys out once the human has started a vote this round', () => {
    const { d, setRound } = driver();
    expect(d.used(0)).toBe(false);
    expect(d.start(0, [1, 3]).ok).toBe(true);
    expect(d.used(0)).toBe(true);
    expect(d.start(0, [2]).ok).toBe(false); // once per round
    setRound(2);
    expect(d.used(0)).toBe(false); // a new round frees it
    expect(d.start(0, [2]).ok).toBe(true);
  });

  it('R-15.4 (Q7): bots vote no at once; settle fails early (C-183)', () => {
    const { d, clock } = driver();
    const r = d.start(0, [1, 3]);
    expect(r).toMatchObject({ ok: true, outcome: 'failed' });
    expect(clock.pending()).toBe(0); // nothing waits on the 20 s countdown
    expect(d.open()).toBeNull();
  });

  it('C-183: passed state only in the gallery', () => {
    // With one human, whatever is accused, a live vote never passes.
    const { d, setRound } = driver();
    const accusations = [[1], [2], [3], [1, 2], [1, 3], [2, 3], [1, 2, 3]];
    accusations.forEach((acc, i) => {
      setRound(i + 1);
      expect(d.start(0, acc).outcome).toBe('failed');
    });
  });
});

describe('17 Collusion survives leave and rejoin (C-182, Blake 2026-12-05)', () => {
  it('C-182: a vote started this round is still used after leave and rejoin; the next round frees it', async () => {
    const { resumeLocalSession } = await import('../src/session/local/session');
    const { KEYS, savedGameSlot } = await import('../src/app/storage');
    const { parseSavedGame } = await import('../src/session/local/saved');
    const r = rig(settingsOf(4, '2v2'), { seed: 9 });
    r.session.idle();
    drive(r, [0], 40); // into round 1's play
    expect(r.session.collusionUsed(0)).toBe(false);
    expect(await r.session.startCollusion(0, [1, 3])).toMatchObject({ ok: true, outcome: 'failed' });
    expect(r.session.collusionUsed(0)).toBe(true);
    const round = r.session.view(0).round.number;
    // Leave and rejoin: the saved game remembers it.
    const saved = parseSavedGame(JSON.parse(r.store.getItem(KEYS.savedGame)!).value)!;
    expect(saved.collusion).toEqual({ round, started: [0] });
    const clock = fakeClock(9_000_000);
    const back = resumeLocalSession(saved, { clock, slot: savedGameSlot(r.store) });
    expect(back.collusionUsed(0)).toBe(true);
    expect((await back.startCollusion(0, [2])).ok).toBe(false);
    // A new round frees it (a few driver steps, never a full game).
    const rb = { session: back, clock, store: r.store, batches: [] };
    back.subscribe(() => back.idle());
    back.idle();
    for (let i = 0; i < 400 && back.view(0).round.number === round; i++) drive(rb, [0], 1);
    expect(back.view(0).round.number).toBeGreaterThan(round);
    expect(back.collusionUsed(0)).toBe(false);
  });

  it('storage: a saved game from before collusion was saved loads with collusion null (not used)', async () => {
    const { parseSavedGame } = await import('../src/session/local/saved');
    const r = rig(settingsOf(4, '2v2'), { seed: 9 });
    r.session.idle();
    drive(r, [0], 10);
    const { KEYS } = await import('../src/app/storage');
    const raw = JSON.parse(r.store.getItem(KEYS.savedGame)!).value;
    delete raw.collusion;
    const saved = parseSavedGame(raw);
    expect(saved).not.toBeNull();
    expect(saved!.collusion).toBeNull();
  });
});
