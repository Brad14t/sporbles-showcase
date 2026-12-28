// Who sits where in a local game (phase-3-ui §3.2, bots-easy §3.6). Pure.
import { botSeats, type Color, type Mode, type SeatInfo, type Settings } from '../../session/local/types';

/** R-3.2 team seating: 2v2 and 3v3 alternate; 2v2v2 pairs seats across (1 & 4, 2 & 5, 3 & 6); FFA has none. */
export function teamOf(mode: Mode, seat: number): number | null {
  switch (mode) {
    case 'FFA':
      return null;
    case '2v2':
    case '3v3':
      return seat % 2;
    case '2v2v2':
      return seat % 3;
  }
}

/** Play vs AI: the human is seat 0 at the bottom; Easy bots fill every other seat, teammates included. */
export function playVsAiSeats(name: string, color: Color, settings: Settings): SeatInfo[] {
  return [
    { seat: 0, name, color, controller: 'human', team: teamOf(settings.mode, 0) },
    ...botSeats(0, color, settings.playerCount).map((b) => ({ ...b, controller: 'bot' as const, team: teamOf(settings.mode, b.seat) })),
  ];
}

/** Dev new-game route (§3.2, §3.3): open table = one tester plays every seat; autoplay = every seat an Easy bot. */
export function devSeats(g: { open: boolean; autoplay: boolean }, name: string, color: Color, settings: Settings): SeatInfo[] {
  const seats = playVsAiSeats(name, color, settings);
  if (g.open) return seats.map((s) => ({ ...s, controller: 'human' }));
  if (g.autoplay) return seats.map((s) => ({ ...s, controller: 'bot' }));
  return seats;
}

/** How a (resumed) game is shown: the open table turns to the acting seat; autoplay only watches. */
export function boardMode(seats: readonly SeatInfo[], open: boolean): 'human' | 'open' | 'autoplay' {
  if (!import.meta.env.DEV) return 'human'; // dev-only modes (R4 item 6)
  if (open) return 'open';
  return seats.every((s) => s.controller === 'bot') ? 'autoplay' : 'human';
}

/** R-3.4: before the player sets a name, a default is shown: "You" (Blake, 2026-12-04). */
export function shownName(name: string): string {
  return name.trim() || 'You';
}
