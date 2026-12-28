// Fixture data for the gallery-only screens 05, 06 and 07 (phase-3-ui §1, §3.6). Values match the design frames.
import type { BotLevel, Color, Mode } from '../../session/local/types';

export interface LobbySeat {
  name: string;
  color: Color;
  /** online-bots §3.2: a bot seat (🤖 after the name, ✕ for the host). */
  bot?: boolean;
  /** The seat's Player ID, so ✕ can name the bot to remove. Fixtures leave it out. */
  id?: string;
  /** bot-levels §5: a bot seat's level; none = this phone isn't told (older server) and shows no level. */
  level?: BotLevel;
}

const FOUR: readonly LobbySeat[] = [
  { name: 'Blake', color: 'Lime' },
  { name: 'Sam', color: 'Magenta' },
  { name: 'Jo', color: 'Cyan' },
  { name: 'Max', color: 'Orange' },
];

export const LOBBY_CODE = 'KQWZ';

export interface WaitingFixture {
  players: readonly LobbySeat[];
  /** false = a guest's view: modes can't be tapped, "Waiting for host…" shows. */
  host: boolean;
  selected: Mode | null;
  /** C-169: the seat the host tapped first, waiting for the second tap. */
  swapFrom: number | null;
  fire: number | null;
  poop: number | null;
  /** online-bots §6.E: bots are seated (or the host's Add a bot shows in a gallery frame): "Easy". */
  botLevel?: BotLevel | null;
}

const BASE: WaitingFixture = { players: FOUR, host: true, selected: null, swapFrom: null, fire: null, poop: null };

/** One entry per 05 state in docs/design/INDEX.md. */
export const WAITING_STATES: Record<string, WaitingFixture> = {
  default: BASE,
  'three-players': { ...BASE, players: FOUR.slice(0, 3) },
  'mode-selected': { ...BASE, selected: '2v2' },
  guest: { ...BASE, host: false },
  'first-place': { ...BASE, fire: 0 },
  'last-place': { ...BASE, poop: 3 },
  'swap-seats': { ...BASE, swapFrom: 1 },
};

export interface ModeFixture {
  mode: Mode;
  players: readonly LobbySeat[];
  /** The frames show the timer ON at 60 s and the other three settings OFF. */
  timerSeconds: number;
  /** Whose phone this is: only their row has a colour picker (Blake, 2026-12-04). The frames are the host's view. */
  viewer: number;
  /** online-bots: a bot is seated (the leaderboard row locks off), and how many people are seated (Start needs 2, R-15.5). */
  bots?: boolean;
  people?: number;
}

const SIX: readonly LobbySeat[] = [...FOUR, { name: 'Ava', color: 'Red' }, { name: 'Leo', color: 'Royal' }];

/** One entry per 06 state. */
export const MODE_STATES: Record<string, ModeFixture> = {
  default: { mode: '2v2', players: FOUR, timerSeconds: 60, viewer: 0 },
  'mode-2v2v2': { mode: '2v2v2', players: SIX, timerSeconds: 60, viewer: 0 },
  'free-for-all-8': { mode: 'FFA', players: [...SIX, { name: 'Mia', color: 'Lemon' }, { name: 'Kai', color: 'Brown' }], timerSeconds: 60, viewer: 0 },
  'long-names': {
    mode: '3v3',
    players: [
      { name: 'Christopher', color: 'Lime' },
      { name: 'Alexandria', color: 'Magenta' },
      { name: 'Bartholomew', color: 'Cyan' },
      { name: 'Maximilian', color: 'Orange' },
      { name: 'Anastasia', color: 'Red' },
      { name: 'Jo', color: 'Royal' },
    ],
    timerSeconds: 60,
    viewer: 0,
  },
  'color-conflict': { mode: '2v2', players: [FOUR[0]!, FOUR[1]!, { name: 'Jo', color: 'Lime' }, FOUR[3]!], timerSeconds: 60, viewer: 0 },
};

/**
 * 07 (C-176, C-177): the real runColorFight with seed 395 on the color-conflict lobby draws Blake 9, Jo 4,
 * exactly the frames. test/ui-lobby-fixtures.test.ts checks these values against the real function.
 */
export const COLOR_FIGHT = {
  seed: 395,
  players: [
    { id: 'blake', color: 'Lime' },
    { id: 'sam', color: 'Magenta' },
    { id: 'jo', color: 'Lime' },
    { id: 'max', color: 'Orange' },
  ] as const satisfies readonly { id: string; color: Color }[],
  names: { blake: 'Blake', sam: 'Sam', jo: 'Jo', max: 'Max' } as Record<string, string>,
  color: 'Lime' as Color,
  draws: [
    { playerId: 'blake', rank: 9 },
    { playerId: 'jo', rank: 4 },
  ] as const,
  keeper: 'blake',
  mustRepick: ['jo'],
  /** Colours the repicker may choose; the rest show crossed out. */
  free: ['Red', 'Lemon', 'Cyan', 'Royal', 'Brown'] as Color[],
};
