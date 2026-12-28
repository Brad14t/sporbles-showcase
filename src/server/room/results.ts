// The result record for a finished, counted game (phase-4-online §1; R-12.1, R-12.2, R-12.4, R-12.5, R-15.3, C-168, C-184, C-186).
// Public facts only: no seed, deck, hands, tokens or log.
import type { RoomGame } from './game';
import type { ResultRecord } from '../../shared/results';

/** null when the game does not count (R-12.5, C-184: bot or dev/near-end) or has no winner yet (C-168: ended early). */
export function buildResult(g: Pick<RoomGame, 'core' | 'seats' | 'players' | 'meta' | 'gameId' | 'settings'>, endedAt: number): ResultRecord | null {
  const s = g.core.state();
  if (g.meta.bot || g.meta.dev || !s.result) return null;
  const winners = s.result.kind === 'seat' ? [s.result.seat] : s.result.seats; // R-12.1: every winning teammate wins
  return {
    gameId: g.gameId,
    endedAt,
    mode: g.settings.mode,
    playerCount: g.seats.length,
    players: g.seats.map((seat) => ({
      playerId: g.players[seat.seat]!,
      name: seat.name,
      seat: seat.seat,
      team: seat.team,
      color: seat.color,
      won: winners.includes(seat.seat),
      home: s.marbles.filter((m) => m.owner === seat.seat && m.loc.kind === 'home').length, // R-12.2
      kills: s.stats[seat.seat]!.kills,
      eliminations: s.stats[seat.seat]!.eliminations,
      deaths: s.stats[seat.seat]!.deaths,
    })),
    counts: g.meta.counts !== false, // v1.1 R-12.4, R-12.5: still saved; missing (started before v1.1) = counts
  };
}
