// 12 Kills & home: kill markers (C-185, DESIGN-SPEC §14.1), the bubbles kills and home entries put in the
// top message area (DESIGN-SPEC §6.F), and each theme's celebration words (12 frames). Pure.
import type { Color, GameEvent, LoggedAction, SeatInfo, SeatView } from '../../session/local/types';
import type { ThemeId } from '../../app/theme/themes';
import { ELIMINATIONS } from './eliminationTiming';

/** A kill marker: a gravestone (a present in Christmas) in the victim's colour. */
export interface KillMarkerSpot {
  victim: number;
  /** Track index where the victim died. */
  index: number;
  /** §14.1: just outside the track when the attacker landed there; on the space when a 7 passed over it. */
  outside: boolean;
}

type KillEvent = Extract<GameEvent, { type: 'kill' }>;
const isKill = (e: GameEvent): e is KillEvent => e.type === 'kill';

/** C-185: markers stay until the next player plays a card (a move, a burn or a timeout burn), then the new kills show. */
export function markersAfter(prev: readonly KillMarkerSpot[], batch: { action: LoggedAction; events: readonly GameEvent[] }): KillMarkerSpot[] {
  const playsCard = batch.action.kind === 'move' || batch.action.kind === 'discard' || batch.action.kind === 'timeout';
  const kills = batch.events.filter(isKill).map((k) => ({ victim: k.victimSeat, index: k.index, outside: k.attackerOnSpace }));
  if (!playsCard) return kills.length ? [...prev, ...kills] : [...prev];
  return kills;
}

/** One message in the top message area (dot + name, message). Chat uses the same bubble (Step 6). */
export interface Bubble {
  seat: number;
  name: string;
  color: Color;
  text: string;
  icon: string;
  kind: 'kill' | 'home' | 'chat' | 'pass';
}

const ownerOf = (marbleId: string) => Number(/^m(\d+)-/.exec(marbleId)?.[1] ?? -1);

/**
 * The bubbles one batch adds (§6.F): "Killed [Name]'s marble 💀" per kill, or one "Killed N marbles with a 7"
 * for a 7 that kills several (12 seven-double-kill), and "Got a marble home! n / 4 🏠" per marble home.
 * `marbles` is the board after the batch (home counts).
 */
export function batchBubbles(
  batch: { seat: number; action: LoggedAction; events: readonly GameEvent[] },
  seats: readonly SeatInfo[],
  marbles: SeatView['marbles'] | readonly { id: string; owner: number; loc: { kind: string } }[],
): Bubble[] {
  const tag = (seat: number) => ({ seat, name: seats[seat]!.name, color: seats[seat]!.color });
  const out: Bubble[] = [];
  // §6.F: an elimination has its own bubble in place of "Killed …"; Blake 2026-12-05: on a 7 each elimination
  // keeps its own, and the "Killed N marbles with a 7" summary counts plain kills only.
  for (const k of batch.events.filter(isKill)) {
    if (!k.eliminated || k.eliminationType === null) continue;
    const e = ELIMINATIONS[k.eliminationType];
    out.push({ ...tag(k.attackerSeat), text: e.say(seats[k.victimSeat]!.name), icon: e.emoji, kind: 'kill' });
  }
  const kills = batch.events.filter(isKill).filter((k) => !k.eliminated);
  const seven = batch.action.kind === 'move' && batch.action.move.type === 'split7';
  if (seven && kills.length > 1) {
    out.push({ ...tag(kills[0]!.attackerSeat), text: `Killed ${kills.length} marbles with a 7`, icon: '💀', kind: 'kill' });
  } else {
    for (const k of kills) {
      const victim = k.victimSeat === k.attackerSeat ? 'their own' : `${seats[k.victimSeat]!.name}'s`;
      out.push({ ...tag(k.attackerSeat), text: `Killed ${victim} marble`, icon: '💀', kind: 'kill' });
    }
  }
  // Home counts: the board after the batch, less the entries still to come in this batch.
  const homes = batch.events.filter((e): e is Extract<GameEvent, { type: 'enterHome' }> => e.type === 'enterHome');
  homes.forEach((h, i) => {
    const owner = ownerOf(h.marbleId);
    const total = marbles.filter((m) => m.owner === owner && m.loc.kind === 'home').length;
    const later = homes.slice(i + 1).filter((x) => ownerOf(x.marbleId) === owner).length;
    out.push({ ...tag(owner), text: `Got a marble home! ${total - later} / 4`, icon: '🏠', kind: 'home' });
  });
  return out;
}

/** Kills the theme's K.O. / NAUGHTY words count: plain kills only (an elimination shows its own comic word;
 *  Blake, 2026-12-05). */
export function killWordCount(events: readonly GameEvent[]): number {
  return events.filter(isKill).filter((k) => !k.eliminated).length;
}

/** The big words a theme shows over the board (12 frames): Retro, Christmas and Regal only. */
export function effectWords(theme: ThemeId, e: { kills: number; homes: number; allHome: boolean }): string[] {
  const words: string[] = [];
  if (theme === 'retro') {
    if (e.kills > 1) words.push('DOUBLE K.O.!');
    else if (e.kills === 1) words.push('K.O.!');
    if (e.allHome) words.push('STAGE CLEAR! 4 / 4 HOME');
    else if (e.homes > 0) words.push('+1 HOME');
  } else if (theme === 'regal') {
    // Regal (handoff §3): BANISHED!, and ROYAL DECREE! for a 7 that kills two or more; SAFE IN THE KEEP!, and ALL HAIL! for the last marble.
    if (e.kills > 1) words.push('ROYAL DECREE!');
    else if (e.kills === 1) words.push('BANISHED!');
    if (e.allHome) words.push('ALL HAIL!');
    else if (e.homes > 0) words.push('SAFE IN THE KEEP!');
  } else if (theme === 'christmas') {
    if (e.kills > 1) words.push('Double NAUGHTY!');
    else if (e.kills === 1) words.push('NAUGHTY!');
    if (e.allHome) words.push('HO HO HOME!');
    else if (e.homes > 0) words.push('NICE!');
  }
  return words;
}

/** How a theme word is drawn (12 frames): a kill word, the smaller DOUBLE, a home word in the player's colour, the all-home banner. */
export function wordKind(text: string): 'kill' | 'double' | 'home' | 'allhome' {
  if (/^double|ROYAL DECREE/i.test(text)) return 'double';
  if (/STAGE CLEAR|HO HO|ALL HAIL/.test(text)) return 'allhome';
  if (/HOME|NICE|KEEP/.test(text)) return 'home';
  return 'kill';
}

/** How long a theme word stays on the board before it is removed. Regal (handoff §8): kill and 7 double kill 3 s, all home 4 s;
 *  home 2.2 s plays inside the common 2.4 s; the other themes keep 2.4 s. */
export function wordDuration(theme: ThemeId, kind: 'kill' | 'double' | 'home' | 'allhome'): number {
  if (theme !== 'regal') return 2400;
  return kind === 'allhome' ? 4000 : kind === 'home' ? 2400 : 3000;
}

/** How long the all-home celebration (Christmas presents, Regal coins) keeps falling. Regal: "celebration 5 s then off". */
export function rainDuration(theme: ThemeId): number {
  return theme === 'regal' ? 5000 : 3800;
}

/**
 * §6.F message row (Blake, 2026-12-05): how many of the newest bubbles fit side by side at their natural widths
 * (oldest → newest), at most 3; the newest always shows. The rest are pushed off early instead of squeezing.
 */
export function bubblesThatFit(widths: readonly number[], row: number, gap: number, taken = 0): number {
  // `taken`: other things already in the row (the pass note), with their gap.
  let used = taken > 0 ? taken + gap : 0;
  const first = used;
  let n = 0;
  for (let i = widths.length - 1; i >= 0 && n < 3; i--) {
    const next = used + (used > first || n ? gap : 0) + widths[i]!;
    if (n > 0 && next > row) break;
    used = next;
    n++;
  }
  return n;
}
