// Hand-made result records for the leaderboard tests (leaderboard spec §8: no games are played).
import type { Color } from '../../src/lobby/colorFight';
import type { Mode } from '../../src/engine/index';
import type { ResultRecord } from '../../src/shared/results';

export interface P {
  id: string;
  name?: string;
  team?: number | null;
  color?: Color;
  won?: boolean;
  kills?: number;
  eliminations?: number;
  deaths?: number;
}

let n = 0;
/** One finished, counted game. `endedAt` defaults to an increasing clock so "latest" is well defined. */
export function rec(mode: Mode, players: P[], endedAt = ++n * 1000, gameId = `g${n}`): ResultRecord {
  return {
    gameId,
    endedAt,
    mode,
    playerCount: players.length,
    players: players.map((p, seat) => ({
      playerId: p.id,
      name: p.name ?? `N${p.id}`,
      seat,
      team: p.team ?? null,
      color: p.color ?? 'Red',
      won: p.won ?? false,
      home: 0,
      kills: p.kills ?? 0,
      eliminations: p.eliminations ?? 0,
      deaths: p.deaths ?? 0,
    })),
  };
}

/** A 2v2 game: `a` (team 0) against `b` (team 1); `aWon` decides the winner. */
export function duo(a: [string, string], b: [string, string], aWon: boolean, extra: Partial<Record<string, Partial<P>>> = {}): ResultRecord {
  const p = (id: string, team: number, won: boolean): P => ({ id, team, won, ...extra[id] });
  return rec('2v2', [p(a[0], 0, aWon), p(b[0], 1, !aWon), p(a[1], 0, aWon), p(b[1], 1, !aWon)]);
}

/** An FFA game won by `winner`. */
export function ffa(ids: string[], winner: string): ResultRecord {
  return rec('FFA', ids.map((id) => ({ id, won: id === winner })));
}

export const times = <T>(k: number, f: (i: number) => T): T[] => Array.from({ length: k }, (_, i) => f(i));
