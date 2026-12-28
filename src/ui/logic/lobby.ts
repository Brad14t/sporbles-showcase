// 05 / 06 lobby decisions, pure (R-3.1, R-3.2, C-169; DESIGN-SPEC §6.E). Phase 3 shows them with fixtures only.
import type { Mode } from '../../session/local/types';
import { FFA_COUNTS, playerCountFor } from './playVsAi';

export interface ModeTile {
  mode: Mode;
  available: boolean;
  /** How many more players the mode needs; 0 when available or when there are already too many. */
  need: number;
}

/** 05 frames: tile order within each group. */
const ORDER: readonly Mode[] = ['2v2', 'FFA', '2v2v2', '3v3'];

/** R-3.1: FFA 3 or 5–8, 2v2 = 4, 2v2v2 = 6, 3v3 = 6. Lit modes first, then the unavailable ones, each in frame order. */
export function modeTiles(players: number): ModeTile[] {
  const tiles = ORDER.map((mode) => {
    const counts = mode === 'FFA' ? FFA_COUNTS : [playerCountFor(mode, 0)];
    const available = counts.includes(players);
    // The fewest players to add to reach an allowed count (0 when there are already too many).
    const next = counts.find((c) => c > players);
    return { mode, available, need: available || next === undefined ? 0 : next - players };
  });
  return [...tiles.filter((t) => t.available), ...tiles.filter((t) => !t.available)];
}

/** C-169: the host taps one player, then another; their seats swap. Returns a new seat order. */
export function swapSeats(order: readonly number[], a: number, b: number): number[] {
  const next = [...order];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}

/** R-3.2 / DESIGN-SPEC §6.E: Team A / B alternate in 2v2 and 3v3; 2v2v2 partners sit opposite (A, B, C, A, B, C). */
export function teamTag(mode: Mode, seat: number): 'A' | 'B' | 'C' | null {
  if (mode === 'FFA') return null;
  const n = mode === '2v2v2' ? 3 : 2;
  return (['A', 'B', 'C'] as const)[seat % n]!;
}

export interface SeatingDiagram {
  /** The track as one closed outline: four corners per arm, Seat 1's arm first, clockwise. */
  outline: [number, number][];
  /** Each arm's home lane, from the arm tip inward. */
  lanes: [[number, number], [number, number]][];
  /** Where each seat's marble sits (the arm's end row) and its name label, with the label's CSS anchor. */
  seats: { x: number; y: number; lx: number; ly: number; tx: string; ty: string }[];
  stroke: number;
}

/**
 * DESIGN-SPEC §6.E "Seating": a ~150 px board-shaped diagram, one arm per seat (R-2.1), Seat 1 at the top,
 * clockwise. Sizes follow the 4-, 6- and 8-player frames: arms get thinner and longer as seats are added.
 */
export function seatingDiagram(n: number): SeatingDiagram {
  const c = 75;
  const k = n - 4;
  const w = 11.2 - 0.5 * k;
  const R = 53.7 + 0.925 * k;
  const inner = w / Math.tan(Math.PI / n) + 3.4;
  const lane = 22.4 - k;
  const pt = (ux: number, uy: number, along: number, side: number): [number, number] => [c + ux * along + uy * side, c + uy * along - ux * side];
  const outline: [number, number][] = [];
  const lanes: SeatingDiagram['lanes'] = [];
  const seats: SeatingDiagram['seats'] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    outline.push(pt(ux, uy, inner, w), pt(ux, uy, R, w), pt(ux, uy, R, -w), pt(ux, uy, inner, -w));
    lanes.push([pt(ux, uy, R, 0), pt(ux, uy, R - lane, 0)]);
    const [x, y] = pt(ux, uy, R, 0);
    const [lx, ly] = pt(ux, uy, R + 12, 0);
    const pct = (v: number) => `${Math.round((v - 1) * 50)}%`;
    seats.push({ x, y, lx, ly, tx: pct(ux), ty: pct(uy) });
  }
  return { outline, lanes, seats, stroke: 3.1 - 0.15 * k };
}

/** DESIGN-SPEC §6.E "Each player can change their own color" (Blake, 2026-12-04: the picker is on that row only). */
export function canChangeColor(viewerSeat: number, rowSeat: number): boolean {
  return viewerSeat === rowSeat;
}
