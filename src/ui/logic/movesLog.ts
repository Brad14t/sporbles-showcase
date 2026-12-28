// 16 Game info: Kills / Deaths (R-15.3, DESIGN-SPEC §14.6), the Moves log "Recent plays" (§6.F) and Open hands
// (R-5.4). Copy: the 16 frames plus Blake's approved wording (2026-12-05); ties share a place (Blake, 2026-12-05).
// Pure: reads only the session's history(viewer), view.stats and the seat's own view.
import type { Card, Color, GameEvent, MoveLogEntry, SeatInfo, SeatView } from '../../session/local/types';
import { ELIMINATIONS } from './eliminationTiming';

type Kill = Extract<GameEvent, { type: 'kill' }>;

export interface RankRow {
  seat: number;
  name: string;
  color: Color;
  /** 1st, 2nd…; tied counts share a place. */
  place: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  count: number;
  /** Kills tab: how many of those were eliminations (`💀 3 · 1 ⚡`). */
  eliminations: number;
  /** Tied for 1st: highlighted. */
  leader: boolean;
}

const MEDALS = ['gold', 'silver', 'bronze'] as const;

/** §14.6: the 💀 This game tabs, most first; ties share the place and medal, in seat order (Blake, 2026-12-05). */
export function killRanking(stats: readonly { kills: number; eliminations: number; deaths: number }[], seats: readonly SeatInfo[], tab: 'kills' | 'deaths'): RankRow[] {
  const count = (i: number) => (tab === 'kills' ? stats[i]!.kills : stats[i]!.deaths);
  const order = stats.map((_, i) => i).sort((a, b) => count(b) - count(a) || a - b);
  const top = order.length ? count(order[0]!) : 0;
  return order.map((seat) => {
    const place = 1 + order.findIndex((s) => count(s) === count(seat));
    return {
      seat,
      name: seats[seat]!.name,
      color: seats[seat]!.color,
      place,
      medal: MEDALS[place - 1] ?? null,
      count: count(seat),
      eliminations: tab === 'kills' ? stats[seat]!.eliminations : 0,
      leader: count(seat) === top,
    };
  });
}

export interface MoveRow {
  key: string;
  seat: number;
  name: string;
  color: Color;
  /** The card on the mini card ('Joker' for a Joker); null for a fold. */
  rank: string | null;
  text: string;
  tags: ('KILL' | 'ELIMINATION' | 'HOME' | 'BURN')[];
  /** The round it was played in (Blake, 2026-12-05: Recent plays has a header per round). */
  round: number;
}

/** A card id carries its rank: "0-9H", "1-10S", "0-JOKER-1" (engine deck). */
export const rankOfId = (id: string): string => {
  const r = id.split('-')[1] ?? '';
  return r === 'JOKER' ? 'Joker' : r.slice(0, -1);
};
const ownerOf = (marbleId: string) => Number(/^m(\d+)-/.exec(marbleId)?.[1] ?? -1);
const list = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** What a move did to other marbles: "· sent Max home", "· sent Max and Jo home", "· zapped Blake". */
function killText(kills: Kill[], seats: readonly SeatInfo[]): string {
  const plain = kills.filter((k) => !k.eliminated);
  const parts: string[] = [];
  const own = plain.filter((k) => k.victimSeat === k.attackerSeat);
  const others = plain.filter((k) => k.victimSeat !== k.attackerSeat).map((k) => seats[k.victimSeat]!.name);
  if (others.length) parts.push(`sent ${list(others)} home`);
  if (own.length) parts.push(own.length === 1 ? 'sent own marble home' : `sent ${own.length} own marbles home`);
  for (const k of kills) if (k.eliminated && k.eliminationType !== null) parts.push(ELIMINATIONS[k.eliminationType].moves(seats[k.victimSeat]!.name));
  return parts.map((p) => ` · ${p}`).join('');
}

/** §6.F Moves: newest first; passes are never listed (R-5.4); another seat's fold is ("Folded"). */
export function movesLog(history: readonly MoveLogEntry[], seats: readonly SeatInfo[], viewer: number): MoveRow[] {
  const rows: MoveRow[] = [];
  // R-4: a game starts in round 1; the play that ends a round carries the next round's roundStart.
  let round = 1;
  for (const e of history) {
    const tag = (seat: number) => ({ seat, name: seats[seat]!.name, color: seats[seat]!.color });
    const a = e.action;
    const kills = e.events.filter((x): x is Kill => x.type === 'kill');
    const tags: MoveRow['tags'] = [];
    if (kills.some((k) => !k.eliminated)) tags.push('KILL');
    if (kills.some((k) => k.eliminated)) tags.push('ELIMINATION');
    if (e.events.some((x) => x.type === 'enterHome')) tags.push('HOME');
    const burn = e.events.find((x): x is Extract<GameEvent, { type: 'discard' }> => x.type === 'discard');
    if (a.kind === 'move') {
      const m = a.move;
      const text =
        m.type === 'start' ? 'Started a marble'
        : m.type === 'forward' ? `Moved ${m.steps}`
        : m.type === 'back4' ? 'Moved 4 back'
        : m.type === 'switch' ? `Switched with ${seats[ownerOf(m.targetId)]!.name}`
        : m.type === 'split7' ? (m.parts.length === 1 ? 'Moved 7' : `Split 7 · ${m.parts.map((p) => p.steps).join(' + ')}`)
        : 'Joker · did nothing';
      rows.push({ key: `${e.seq}`, ...tag(e.seat), rank: rankOfId(m.cardId), text: text + killText(kills, seats), tags, round });
    } else if (burn) {
      // R-6.4.1 / R-8.1 / C-175: a burn, by choice or when time ran out.
      const text = burn.timeout ? "Time's up" : e.noMove === 'blockaded' ? 'Blockaded' : 'No legal move';
      rows.push({ key: `${e.seq}`, ...tag(burn.seat), rank: rankOfId(burn.cardId), text, tags: ['BURN'], round });
    }
    // R-6.3: folds happen to other seats as a result; the viewer's own fold isn't listed (13: its own screen).
    for (const f of e.events) {
      if (f.type === 'fold' && f.seat !== viewer) rows.push({ key: `${e.seq}f${f.seat}`, ...tag(f.seat), rank: null, text: 'Folded', tags: [], round });
    }
    for (const ev of e.events) if (ev.type === 'roundStart') round = ev.number;
  }
  return rows.reverse();
}

/** Blake, 2026-12-05: Recent plays (newest first) with a "Round N" header above each round's plays, newest round on top. */
export function withRoundHeaders(rows: readonly MoveRow[]): ({ kind: 'round'; round: number } | { kind: 'play'; row: MoveRow })[] {
  const out: ({ kind: 'round'; round: number } | { kind: 'play'; row: MoveRow })[] = [];
  let last: number | null = null;
  for (const row of rows) {
    if (row.round !== last) out.push({ kind: 'round', round: (last = row.round) });
    out.push({ kind: 'play', row });
  }
  return out;
}

export interface HandsRow {
  seat: number;
  name: string;
  color: Color;
  cards: Card[];
}

/** R-5.4 / §6.F Open hands: everyone else's cards, in play order from the next player (the 16 frame); null when
 *  OPEN_HANDS is OFF. */
export function handsRows(v: Pick<SeatView, 'settings' | 'hands'>, seats: readonly SeatInfo[], viewer: number): HandsRow[] | null {
  if (!v.settings.openHands) return null;
  const n = v.hands.length;
  return Array.from({ length: n - 1 }, (_, k) => (viewer + 1 + k) % n).flatMap((seat) => {
    const h = v.hands[seat];
    return Array.isArray(h) ? [{ seat, name: seats[seat]!.name, color: seats[seat]!.color, cards: h }] : [];
  });
}
