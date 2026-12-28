// Where each piece of the 09 board is drawn (DESIGN-SPEC §6.D; board-geometry-3-to-8.json). Pure.
import type { Move, MovePreview, SeatView } from '../../session/local/types';
import { basePoint, homePoint, spacePoint, type Point } from './boardGeometry';

/** Space, home slot and marble diameter per player count (the 09 frames). */
export const HOLE_SIZE: Record<number, number> = { 3: 15, 4: 14, 5: 13.2, 6: 12.2, 7: 11.4, 8: 10.6 };

type MarbleLike = SeatView['marbles'][number];
export type BaseSlot = 0 | 1 | 2 | 3;

/**
 * §6: base slots fill TL → TR → BL → BR. A marble keeps its slot while it stays in base, so the others
 * never slide; a marble coming back takes its seat's first free slot.
 */
export function baseSlots(prev: Readonly<Record<string, BaseSlot>>, marbles: readonly MarbleLike[]): Record<string, BaseSlot> {
  const next: Record<string, BaseSlot> = {};
  const inBase = marbles.filter((m) => m.loc.kind === 'base');
  for (const m of inBase) if (prev[m.id] !== undefined) next[m.id] = prev[m.id]!;
  for (const m of inBase) {
    if (next[m.id] !== undefined) continue;
    const used = new Set(inBase.filter((o) => o.owner === m.owner && next[o.id] !== undefined).map((o) => next[o.id]));
    next[m.id] = ([0, 1, 2, 3] as const).find((s) => !used.has(s))!;
  }
  return next;
}

/** Every marble's centre, drawn from `viewer`'s side. */
export function marblePoints(v: Pick<SeatView, 'settings' | 'marbles'>, viewer: number, slots: Readonly<Record<string, BaseSlot>>): Map<string, Point> {
  const n = v.settings.playerCount;
  return new Map(
    v.marbles.map((m) => {
      const p =
        m.loc.kind === 'track'
          ? spacePoint(n, m.loc.index, viewer)
          : m.loc.kind === 'home'
            ? homePoint(n, m.owner, m.loc.slot, viewer)
            : basePoint(n, m.owner, slots[m.id] ?? 0, viewer);
      return [m.id, p];
    }),
  );
}

/** Each seat's base box: centred on its 4 slots, 3 spaces wide, turned k·360/n with its drawn position k. */
export function baseBoxes(n: number, viewer: number): { seat: number; x: number; y: number; size: number; angle: number }[] {
  return Array.from({ length: n }, (_, seat) => {
    const pts = ([0, 1, 2, 3] as const).map((s) => basePoint(n, seat, s, viewer));
    const k = (((seat - viewer) % n) + n) % n;
    return {
      seat,
      x: pts.reduce((a, p) => a + p.x, 0) / 4,
      y: pts.reduce((a, p) => a + p.y, 0) / 4,
      size: 3 * HOLE_SIZE[n]!,
      angle: (k * 360) / n,
    };
  });
}

export type TrailSpot = { kind: 'track'; index: number; owner: number } | { kind: 'home'; slot: number; owner: number };

/**
 * "Highlight last move" (DESIGN-SPEC §6.C; 09 after-move): the space each moving marble left and every
 * space it then stepped through, in order. Starts and Jack switches walk no spaces, so they leave none.
 */
export function trailSpots(p: MovePreview | null, move?: Pick<Move, 'type'>): TrailSpot[] {
  if (!p || move?.type === 'switch') return [];
  return p.marbles.flatMap((m) => {
    if (m.from.kind === 'base') return [];
    const owner = Number(/^m(\d+)-/.exec(m.marbleId)?.[1] ?? -1);
    return [m.from, ...m.path].map((l): TrailSpot => (l.kind === 'home' ? { kind: 'home', slot: l.slot, owner } : { kind: 'track', index: (l as { index: number }).index, owner }));
  });
}

/** The board's 385 pt never grows; on a short screen it scales down to the room left, never below 70 %
 *  (Blake, 2026-12-05: the message bubbles keep their full row instead). */
export function boardScale(room: number): number {
  return Math.min(1, Math.max(0.7, room / 385));
}
