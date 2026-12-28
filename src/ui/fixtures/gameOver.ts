// The three 20 Game over frames (docs/design/screens/20-game-over), as views for the dev gallery.
import type { GameOverView } from '../logic/gameOver';

const blake = { seat: 0, name: 'Blake', color: 'Lime' } as const;
const jo = { seat: 1, name: 'Jo', color: 'Cyan' } as const;
const max = { seat: 2, name: 'Max', color: 'Orange' } as const;
const sam = { seat: 3, name: 'Sam', color: 'Magenta' } as const;

// R-12.2: the frames show 4 players in Free-for-all, which the table sizes don't allow; it is only a picture.
const ffaRows = (you: number | null): GameOverView['rows'] => [
  { ...blake, place: 1, medal: 'gold', home: 4, you: you === 0 },
  { ...jo, place: 2, medal: 'silver', home: 3, you: you === 1 },
  { ...max, place: 3, medal: 'bronze', home: 1, you: you === 2 },
  { ...sam, place: 4, medal: null, home: 0, you: you === 3 },
];
const base = { turns: 31, kills: 3, teams: null, recorded: true, notCounted: false } as const;

export const GAME_OVER_FIXTURES: Record<string, GameOverView> = {
  default: { ...base, kind: 'ffa', youWon: true, headline: 'Blake wins!', winners: [blake], yourPlace: 1, rows: ffaRows(0) },
  'everyone-else': { ...base, kind: 'ffa', youWon: false, headline: 'Blake wins!', winners: [blake], yourPlace: 3, rows: ffaRows(2) },
  'team-win': {
    kind: 'team', youWon: true, headline: 'Team A wins!', winners: [blake, jo], turns: 38, kills: 5, yourPlace: null, rows: null, recorded: true, notCounted: false,
    teams: [
      { team: 0, label: 'Team A', place: 1, medal: 'gold', members: [{ ...blake, home: 4 }, { ...jo, home: 4 }], total: 8, of: 8, you: true },
    ],
  },
};
