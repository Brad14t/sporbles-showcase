// 20 Game over: what the screen shows, from the final SeatView (R-12.1, R-12.2, C-145, C-146) and the game's
// meta (R-12.5, C-184). Pure. Frames: docs/design/screens/20-game-over.
import type { Color, GameMeta, SaveSlot, SeatInfo, SeatView } from '../../session/local/types';

type Medal = 'gold' | 'silver' | 'bronze';
const MEDALS: readonly Medal[] = ['gold', 'silver', 'bronze'];

export interface SeatTag {
  seat: number;
  name: string;
  color: Color;
}

export interface StandingRow extends SeatTag {
  place: number;
  medal: Medal | null;
  /** Marbles home, 0–4. */
  home: number;
  /** The viewer's own row (the "You" tag in the everyone-else view). */
  you: boolean;
}

export interface TeamRow {
  team: number;
  label: string;
  place: number;
  medal: Medal | null;
  members: (SeatTag & { home: number })[];
  total: number;
  of: number;
  you: boolean;
}

export interface GameOverView {
  kind: 'ffa' | 'team';
  /** The viewer is on the winning side (R-12.1: every teammate sees the team win). */
  youWon: boolean;
  /** "Blake wins!" / "Team A wins!" */
  headline: string;
  winners: SeatTag[];
  /** Turns played, and the winning side's kills. */
  turns: number;
  kills: number;
  /** The viewer's place in Free-for-All; null in team modes, which have no 2nd place (R-12.1, C-146). */
  yourPlace: number | null;
  rows: StandingRow[] | null;
  teams: TeamRow[] | null;
  /** R-12.5 / C-184: false for bot and dev games, which never reach the leaderboard. */
  recorded: boolean;
  /** v1.1 Q5: a game that would count, but the host switched Counts on leaderboard off (shown instead of the saved line). */
  notCounted: boolean;
}

export const ordinal = (n: number): string => {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
};

type Over = Pick<SeatView, 'phase' | 'result' | 'marbles' | 'stats' | 'turn' | 'team'>;

const homeOf = (v: Over, seat: number) => v.marbles.filter((m) => m.owner === seat && m.loc.kind === 'home').length;
const tag = (seats: readonly SeatInfo[], seat: number): SeatTag => ({ seat, name: seats[seat]!.name, color: seats[seat]!.color });

/** Competition ranking: the winner is 1st, the rest rank by home count and ties share a place (Blake, 2026-12-05 for Kills). */
function placed<T>(winner: T, rest: T[], score: (x: T) => number): { item: T; place: number }[] {
  const sorted = [...rest].sort((a, b) => score(b) - score(a));
  return [{ item: winner, place: 1 }, ...sorted.map((item) => ({ item, place: 2 + sorted.findIndex((o) => score(o) === score(item)) }))];
}

export function gameOverView(v: Over, seats: readonly SeatInfo[], viewer: number, meta: GameMeta): GameOverView | null {
  const result = v.result;
  if (v.phase !== 'over' || !result) return null;
  const recorded = !meta.bot && !meta.dev;
  const notCounted = recorded && meta.counts === false;
  const turns = v.turn.number;
  if (result.kind === 'seat') {
    const others = seats.map((s) => s.seat).filter((s) => s !== result.seat);
    const rows = placed(result.seat, others, (s) => homeOf(v, s)).map(({ item, place }) => ({
      ...tag(seats, item),
      place,
      medal: MEDALS[place - 1] ?? null,
      home: homeOf(v, item),
      you: item === viewer,
    }));
    return {
      kind: 'ffa',
      youWon: result.seat === viewer,
      headline: `${seats[result.seat]!.name} wins!`,
      winners: [tag(seats, result.seat)],
      turns,
      kills: v.stats[result.seat]?.kills ?? 0,
      yourPlace: rows.find((r) => r.you)!.place,
      rows,
      teams: null,
      recorded,
      notCounted,
    };
  }
  const teamIds = [...new Set(v.team.filter((t): t is number => t !== null))].sort((a, b) => a - b);
  const members = (team: number) => seats.filter((s) => v.team[s.seat] === team).map((s) => ({ ...tag(seats, s.seat), home: homeOf(v, s.seat) }));
  const total = (team: number) => members(team).reduce((n, m) => n + m.home, 0);
  // R-12.1 / C-146: no 2nd place, so a team game lists only the winning team (Blake, 2026-12-05).
  const teams: TeamRow[] = [{ team: result.team, label: `Team ${String.fromCharCode(65 + result.team)}`, place: 1, medal: 'gold', members: members(result.team), total: total(result.team), of: members(result.team).length * 4, you: v.team[viewer] === result.team }];
  return {
    kind: 'team',
    youWon: v.team[viewer] === result.team,
    headline: `Team ${String.fromCharCode(65 + result.team)} wins!`,
    winners: result.seats.map((s) => tag(seats, s)),
    turns,
    kills: result.seats.reduce((n, s) => n + (v.stats[s]?.kills ?? 0), 0),
    yourPlace: null,
    rows: null,
    teams,
    recorded,
    notCounted,
  };
}

/**
 * The game has ended: nothing is left to rejoin, so the saved game goes (phase-3-ui §3.5), and the result is
 * not recorded for bot or dev games (R-12.5, C-184, Q8). Recording for real games is Phase 4.
 */
export function finishGame(meta: GameMeta, slot: Pick<SaveSlot, 'clear'>): { recorded: boolean } {
  slot.clear();
  return { recorded: !meta.bot && !meta.dev };
}
