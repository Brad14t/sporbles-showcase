// Task 5.4: kill markers, kill / home bubbles and theme words (C-185, R-15.2, DESIGN-SPEC §6.F, §14.1; 12 frames).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { themeAssets } from '../src/app/theme/themes';
import { BoardEffects } from '../src/ui/screens/12-kills-and-home/Effects';
import { applyMove, createSeededRng, listLegalMoves, type GameEvent, type Move } from '../src/engine/index';
import type { LoggedAction, SeatInfo } from '../src/session/local/types';
import { baseSlots } from '../src/ui/logic/boardLayout';
import { batchBubbles, effectWords, killWordCount, markersAfter, wordKind, type KillMarkerSpot } from '../src/ui/logic/killMarkers';
import { scenario } from './helpers/scenario';
import { HAS_DESIGN, itDesign } from './helpers/designExport';

const SEATS: SeatInfo[] = [
  { seat: 0, name: 'Blake', color: 'Lime', controller: 'human', team: 0 },
  { seat: 1, name: 'Max', color: 'Orange', controller: 'bot', team: 1 },
  { seat: 2, name: 'Jo', color: 'Cyan', controller: 'bot', team: 0 },
  { seat: 3, name: 'Sam', color: 'Magenta', controller: 'bot', team: 1 },
];
const kill = (over: Partial<Extract<GameEvent, { type: 'kill' }>> = {}): GameEvent => ({
  type: 'kill', marbleId: 'm1-0', victimSeat: 1, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 12, attackerOnSpace: true, part: null, eliminated: false, eliminationType: null, ...over,
});
const move = (m: Partial<Move> = {}): LoggedAction => ({ kind: 'move', move: { type: 'forward', cardId: 'c', marbleId: 'm0-0', steps: 9, ...m } as Move });

describe('12 kills and home (C-185, R-15.2)', () => {
  it('C-185: a marker per kill in the victim\'s colour; outside the track when attackerOnSpace, on the space otherwise; cleared when the next player plays a card', () => {
    const after = markersAfter([], { action: move(), events: [kill()] });
    expect(after).toEqual<KillMarkerSpot[]>([{ victim: 1, index: 12, outside: true }]);
    // A 7 passing over a marble leaves the marker on the space.
    expect(markersAfter([], { action: move({ type: 'split7' } as Partial<Move>), events: [kill({ attackerOnSpace: false, part: 0 })] })).toEqual([{ victim: 1, index: 12, outside: false }]);
    // The next card played (a move, a burn or a timeout burn) clears it; a pass pick doesn't.
    expect(markersAfter(after, { action: move(), events: [] })).toEqual([]);
    expect(markersAfter(after, { action: { kind: 'discard', cardId: 'c' }, events: [] })).toEqual([]);
    expect(markersAfter(after, { action: { kind: 'timeout' }, events: [] })).toEqual([]);
    expect(markersAfter(after, { action: { kind: 'pass', cardId: null }, events: [] })).toEqual(after);
  });

  it('R-15.2: a 7 with two kills shows two markers', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5], 3: [8] }, hands: { 0: ['7'] } });
    const card = s.hands[0]![0]!.id;
    const m = listLegalMoves(s, 0).find((x) => x.type === 'split7' && x.parts.length === 1 && x.parts[0]!.steps === 7)!;
    const r = applyMove(s, 0, m, createSeededRng(3));
    if (!r.ok) throw new Error(r.reason);
    const marks = markersAfter([], { action: { kind: 'move', move: m }, events: r.events });
    expect(marks.map((x) => x.victim).sort()).toEqual([1, 3]);
    expect(marks.every((x) => !x.outside)).toBe(true);
    expect(card).toBe(m.cardId);
  });

  it('DESIGN-SPEC §6.F: base slot fill order TL → TR → BL → BR for a marble killed back to base', () => {
    const base = (id: string, owner: number) => ({ id, owner, loc: { kind: 'base' as const } });
    const track = (id: string, owner: number, index: number) => ({ id, owner, loc: { kind: 'track' as const, index } });
    // Seat 1 has TL and BL taken (its 2nd marble left TR free): the killed marble takes TR, the first free.
    const before = baseSlots({ 'm1-0': 0, 'm1-2': 2 }, [base('m1-0', 1), track('m1-1', 1, 20), base('m1-2', 1), track('m1-3', 1, 30)]);
    expect(before).toEqual({ 'm1-0': 0, 'm1-2': 2 });
    const after = baseSlots(before, [base('m1-0', 1), base('m1-1', 1), base('m1-2', 1), track('m1-3', 1, 30)]);
    expect(after['m1-1']).toBe(1);
    const last = baseSlots(after, [base('m1-0', 1), base('m1-1', 1), base('m1-2', 1), base('m1-3', 1)]);
    expect(last['m1-3']).toBe(3);
  });

  it('DESIGN-SPEC §6.F: enterHome bubble "Got a marble home! n / 4 🏠"', () => {
    const inHome = (seat: number, n: number) => Array.from({ length: 4 }, (_, k) => ({ id: `m${seat}-${k}`, owner: seat, loc: k < n ? { kind: 'home' as const, slot: (k + 1) as 1 } : { kind: 'base' as const } }));
    const b = batchBubbles({ seat: 0, action: move(), events: [{ type: 'enterHome', marbleId: 'm0-1' }] }, SEATS, inHome(0, 2));
    expect(b).toEqual([{ seat: 0, name: 'Blake', color: 'Lime', text: 'Got a marble home! 2 / 4', icon: '🏠', kind: 'home' }]);
    // Two marbles home in one 7: 3 / 4, then 4 / 4.
    const two = batchBubbles({ seat: 0, action: move(), events: [{ type: 'enterHome', marbleId: 'm0-2' }, { type: 'enterHome', marbleId: 'm0-3' }] }, SEATS, inHome(0, 4));
    expect(two.map((x) => x.text)).toEqual(['Got a marble home! 3 / 4', 'Got a marble home! 4 / 4']);
  });

  it('DESIGN-SPEC §6.F: kill bubble "[Name] · Killed [Name]\'s marble 💀"; a 7 with two kills is one bubble', () => {
    expect(batchBubbles({ seat: 1, action: move(), events: [kill({ attackerSeat: 1, victimSeat: 0, marbleId: 'm0-0' })] }, SEATS, [])).toEqual([
      { seat: 1, name: 'Max', color: 'Orange', text: "Killed Blake's marble", icon: '💀', kind: 'kill' },
    ]);
    const seven = batchBubbles({ seat: 0, action: move({ type: 'split7' } as Partial<Move>), events: [kill({ part: 0 }), kill({ marbleId: 'm3-0', victimSeat: 3, part: 0 })] }, SEATS, []);
    expect(seven).toEqual([{ seat: 0, name: 'Blake', color: 'Lime', text: 'Killed 2 marbles with a 7', icon: '💀', kind: 'kill' }]);
    // A kill by a teammate-controlled marble names the seat that played the card.
    expect(batchBubbles({ seat: 2, action: move(), events: [kill({ attackerSeat: 2, victimSeat: 3, marbleId: 'm3-1' })] }, SEATS, [])[0]!.text).toBe("Killed Sam's marble");
  });

  it('12 frames: theme words — Retro K.O.! / DOUBLE K.O.! / +1 HOME / STAGE CLEAR!; Christmas NAUGHTY! / Double NAUGHTY! / NICE! / HO HO HOME!; none in Clean and No theme', () => {
    expect(effectWords('retro', { kills: 1, homes: 0, allHome: false })).toEqual(['K.O.!']);
    expect(effectWords('retro', { kills: 2, homes: 0, allHome: false })).toEqual(['DOUBLE K.O.!']);
    expect(effectWords('retro', { kills: 0, homes: 1, allHome: false })).toEqual(['+1 HOME']);
    expect(effectWords('retro', { kills: 0, homes: 1, allHome: true })).toEqual(['STAGE CLEAR! 4 / 4 HOME']);
    expect(effectWords('christmas', { kills: 1, homes: 0, allHome: false })).toEqual(['NAUGHTY!']);
    expect(effectWords('christmas', { kills: 2, homes: 0, allHome: false })).toEqual(['Double NAUGHTY!']);
    expect(effectWords('christmas', { kills: 0, homes: 1, allHome: false })).toEqual(['NICE!']);
    expect(effectWords('christmas', { kills: 0, homes: 1, allHome: true })).toEqual(['HO HO HOME!']);
    for (const t of ['clean', 'none'] as const) expect(effectWords(t, { kills: 2, homes: 1, allHome: true })).toEqual([]);
    expect(['K.O.!', 'DOUBLE K.O.!', 'Double NAUGHTY!', '+1 HOME', 'NICE!', 'STAGE CLEAR! 4 / 4 HOME', 'HO HO HOME!'].map(wordKind)).toEqual(['kill', 'double', 'double', 'home', 'home', 'allhome', 'allhome']);
  });

  it('DESIGN-SPEC §6.F: an elimination has its own bubble ("Zapped Blake ⚡") in place of "Killed …"', () => {
    const el = (type: 1 | 2 | 3 | 4 | 5 | 6) => batchBubbles({ seat: 1, action: move(), events: [kill({ attackerSeat: 1, victimSeat: 0, marbleId: 'm0-0', eliminated: true, eliminationType: type })] }, SEATS, []);
    expect(el(1)).toEqual([{ seat: 1, name: 'Max', color: 'Orange', text: 'Zapped Blake', icon: '⚡', kind: 'kill' }]);
    expect(el(4)).toEqual([{ seat: 1, name: 'Max', color: 'Orange', text: 'Dropped an anvil on Blake', icon: '', kind: 'kill' }]);
    expect([2, 3, 5, 6].map((t) => el(t as 2 | 3 | 5 | 6)[0]!.text + ' ' + el(t as 2 | 3 | 5 | 6)[0]!.icon)).toEqual(['Blew up Blake 🧨', 'Torched Blake 🔥', 'Sliced Blake in half ⚔️', 'Sent Blake into the void 🌀']);
  });

  it('Blake 2026-12-05: a 7 with eliminations: each elimination its own bubble; plain kills keep the summary among themselves', () => {
    const seven = move({ type: 'split7' } as Partial<Move>);
    const zap = kill({ part: 0, eliminated: true, eliminationType: 1 });
    const one = batchBubbles({ seat: 0, action: seven, events: [zap, kill({ marbleId: 'm3-0', victimSeat: 3, part: 1 })] }, SEATS, []);
    expect(one.map((b) => b.text)).toEqual(['Zapped Max', "Killed Sam's marble"]);
    const two = batchBubbles({ seat: 0, action: seven, events: [zap, kill({ marbleId: 'm3-0', victimSeat: 3, part: 1 }), kill({ marbleId: 'm3-1', victimSeat: 3, part: 1 })] }, SEATS, []);
    expect(two.map((b) => b.text)).toEqual(['Zapped Max', 'Killed 2 marbles with a 7']);
    // K.O. / NAUGHTY and DOUBLE count plain kills only; an elimination shows its own comic word instead.
    expect(killWordCount([zap, kill({ part: 1 })])).toBe(1);
    expect(killWordCount([zap, kill({ part: 1, eliminated: true, eliminationType: 4 })])).toBe(0);
  });
});

describe('12 kill marker, Regal (plan Task 9): a cracked gold crown with a gem in the victim colour', () => {
  const draw = () => renderToStaticMarkup(createElement(BoardEffects, { h: 14, markers: [{ key: 'm', at: { x: 100, y: 100 }, color: 'Magenta' }], bursts: [], glows: [], words: [] }));
  const svg = !HAS_DESIGN ? '' : readFileSync(join(__dirname, '..', 'docs', 'design', 'assets', 'icons', 'cracked-crown--regal.svg'), 'utf8');
  it('the theme names it: killMarker "crown"', () => expect(themeAssets('regal').killMarker).toBe('crown'));
  itDesign('the marker markup has the crown shapes from cracked-crown--regal.svg; the gem takes the victim colour (--m)', () => {
    const out = draw();
    expect(out).toContain('km-crown');
    // The crown body, band, crack and gem are the asset paths, in the same order.
    for (const d of ['M2 21 L2 9 L6.5 14 L10 6 L13.5 14 L18 9 L18 21 Z', 'M11 6.5 L9 11 L11.5 13 L9.5 18']) {
      expect(svg).toContain(d);
      expect(out).toContain(d);
    }
    expect(out).toContain('class="km-gem"');
    expect(out).toContain('--m:var(--sp-marble-magenta)');
  });
  it('only Regal draws it: CSS shows the crown art in Regal and hides it in the other themes', () => {
    const css = readFileSync(join(__dirname, '..', 'src', 'ui', 'screens', '12-kills-and-home', 'kills-and-home.css'), 'utf8').split('\r\n').join('\n');
    expect(css).toMatch(/\[data-theme="regal"\] \.km-crown\s*\{\s*display:\s*block/);
    expect(css).toMatch(/\[data-theme="regal"\] \.km-stone[^{]*\{\s*display:\s*none/);
    expect(css).toMatch(/\.km-gem\s*\{[^}]*fill:\s*var\(--m\)/);
  });
});
