// The result record for one finished, counted game (phase-4-online §1; R-12.1, R-12.4, R-15.3).
import type { Color } from '../lobby/colorFight';
import type { Mode } from '../engine/index';

export interface ResultRecord {
  gameId: string;
  endedAt: number;
  mode: Mode;
  playerCount: number;
  players: {
    playerId: string;
    name: string;
    seat: number;
    team: number | null;
    color: Color;
    won: boolean;
    home: number;
    kills: number;
    eliminations: number;
    deaths: number;
  }[];
  /** v1.1 R-12.5, spec §2: the host's lobby switch. Missing (saved before v1.1) = true. */
  counts?: boolean;
}
