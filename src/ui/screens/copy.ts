// Per-theme words for screens 01–08, taken from the design frames (docs/design/screens/). Pure.
import type { ThemeId } from '../../app/theme/themes';
import type { BotLevel, Mode } from '../../session/local/types';
import type { JoinError } from '../logic/menu';
import type { Difficulty } from '../logic/playVsAi';

export interface MenuCopy {
  title: string;
  tagline: string | null;
  nameLabel: string;
  placeholder: string;
  noNameHint: string;
  rejoinTitle: string;
  create: string;
  join: string;
  playAi: string;
  leaderboard: string;
  settings: string;
  firstBadge: string | null;
  lastBadge: string | null;
}

const PLAIN: MenuCopy = {
  title: 'Sporbles',
  tagline: null,
  nameLabel: 'Enter name',
  placeholder: 'Your name',
  noNameHint: 'Enter a name to create or join',
  rejoinTitle: 'Rejoin game',
  create: 'Create a game',
  join: 'Join a game',
  playAi: 'Play vs AI',
  leaderboard: 'Leaderboard',
  settings: 'Settings',
  firstBadge: null,
  lastBadge: null,
};

export const MENU_COPY: Record<ThemeId, MenuCopy> = {
  none: PLAIN,
  clean: PLAIN,
  regal: { ...PLAIN, leaderboard: 'Hall of Fame', settings: '⚙ Settings' },
  retro: {
    title: 'SPORBLES',
    tagline: '3–8 PLAYERS · ONLINE',
    nameLabel: 'PLAYER NAME',
    placeholder: 'Your name',
    noNameHint: 'ENTER A NAME TO PLAY',
    rejoinTitle: '▶ REJOIN GAME',
    create: 'CREATE A GAME',
    join: 'JOIN A GAME',
    playAi: 'PLAY VS AI',
    leaderboard: 'HIGH SCORES',
    settings: '⚙ SETTINGS',
    firstBadge: '1ST · WIN RATE',
    lastBadge: 'LAST PLACE',
  },
  christmas: {
    title: 'Sporbles',
    tagline: '3–8 players · online · ho ho ho!',
    nameLabel: 'Player name',
    placeholder: 'Your name',
    noNameHint: '✏️ Write your name on the list to play!',
    rejoinTitle: '🎁 Rejoin game',
    create: 'Create a game',
    join: 'Join a game',
    playAi: 'Play vs AI',
    leaderboard: 'Nice list',
    settings: '⚙️ Settings',
    firstBadge: null,
    lastBadge: null,
  },
};

export interface JoinCopy {
  title: string;
  codeLabel: string;
  join: string;
  cancel: string | null;
  /** Retro and Christmas give "not found" its own heading. */
  notFoundTitle: string | null;
  /** Phase 3 heading for 'coming-soon', when the theme has one. */
  comingSoonTitle: string | null;
  errors: Record<JoinError, string>;
}

const JOIN_ERRORS: Record<JoinError, string> = {
  'not-found': 'No game with that code',
  full: 'Game is full (8 of 8 players)',
  started: 'Game already started',
  closed: 'This lobby closed',
  // §4.2 (not in the design frames): the rate limit, Q12 and a failed device check.
  'rate-limited': 'Try again in a minute',
  'other-game': "You're already in a game. Rejoin it from the main menu.",
  'bad-token': "This device couldn't be checked. Try again.",
  offline: "Can't reach the server. Check your connection.",
  // Phase 3 only: there is no server yet (Blake, 2026-12-03).
  'coming-soon': 'Online games come in a later update. For now, try Play vs AI.',
};

export const JOIN_COPY: Record<ThemeId, JoinCopy> = {
  none: { title: 'Join a game', codeLabel: 'Game code', join: 'Join', cancel: null, notFoundTitle: null, comingSoonTitle: null, errors: JOIN_ERRORS },
  clean: { title: 'Join a game', codeLabel: 'Game code', join: 'Join', cancel: null, notFoundTitle: null, comingSoonTitle: null, errors: JOIN_ERRORS },
  regal: { title: 'Join a game', codeLabel: 'Game code', join: 'Join', cancel: null, notFoundTitle: null, comingSoonTitle: null, errors: JOIN_ERRORS }, // Regal's Join uses Clean's words (docs/themes/regal.md)
  retro: {
    title: 'JOIN A GAME',
    codeLabel: 'GAME CODE',
    join: 'JOIN',
    cancel: 'CANCEL',
    notFoundTitle: 'GAME NOT FOUND',
    comingSoonTitle: 'ONLINE PLAY COMING SOON',
    errors: { ...JOIN_ERRORS, 'not-found': 'No game with that code. Check the code and try again.', 'coming-soon': 'For now, try Play vs AI.' },
  },
  christmas: {
    title: 'Join a game',
    codeLabel: 'Game code',
    join: 'Join',
    cancel: 'Cancel',
    notFoundTitle: 'Game not found',
    comingSoonTitle: null,
    errors: {
      ...JOIN_ERRORS,
      'not-found': "Maybe it's at the North Pole? 🧭 Check the code and try again.",
      'coming-soon': "Online games are still in Santa's workshop 🎁 For now, try Play vs AI.",
    },
  },
};

export interface SettingsCopy {
  title: string;
  lookHeader: string | null;
  gameHeader: string | null;
}

export const SETTINGS_COPY: Record<ThemeId, SettingsCopy> = {
  none: { title: 'Settings', lookHeader: null, gameHeader: null },
  clean: { title: 'Settings', lookHeader: null, gameHeader: null },
  regal: { title: 'Settings', lookHeader: 'Look', gameHeader: 'Game' },
  retro: { title: 'SETTINGS', lookHeader: 'LOOK', gameHeader: 'GAME' },
  christmas: { title: 'Settings', lookHeader: '🎨 Look', gameHeader: '🎮 Game' },
};

export const THEME_NAMES: Record<ThemeId, string> = { none: 'No theme', clean: 'Clean', retro: 'Retro', christmas: 'Christmas', regal: 'Regal' };

export interface PlayAiCopy {
  title: string;
  modeHeader: string;
  colorHeader: string;
  difficultyHeader: string;
  difficultyNote: string;
  modes: Record<Mode, { title: string; sub: string }>;
  difficulties: Record<Difficulty, string>;
  /** Blake, 2026-12-03: the FFA stepper row under the mode tiles. */
  players: string;
  start: string;
  footer: string;
}

const PLAIN_AI: PlayAiCopy = {
  title: 'Play vs AI',
  modeHeader: 'Game mode',
  colorHeader: 'Your color',
  difficultyHeader: 'Bot level',
  difficultyNote: '· all bots',
  modes: {
    '2v2': { title: '2v2', sub: 'You + 1 bot vs 2 bots' },
    '3v3': { title: '3v3', sub: 'You + 2 bots vs 3 bots' },
    '2v2v2': { title: '2v2v2', sub: '3 teams of 2' },
    FFA: { title: 'Free-for-all', sub: '3 or 5–8 players' },
  },
  difficulties: { easy: 'Easy', medium: 'Medium', hard: 'Hard', impossible: 'Impossible' },
  players: 'Players',
  start: 'Start game',
  footer: "Bot games don't count toward the Leaderboard",
};

export const PLAY_AI_COPY: Record<ThemeId, PlayAiCopy> = {
  none: PLAIN_AI,
  clean: PLAIN_AI,
  regal: {
    ...PLAIN_AI,
    // handoff §4: Squire / Knight / Baron / Monarch.
    difficulties: { easy: 'Squire', medium: 'Knight', hard: 'Baron', impossible: 'Monarch' },
    footer: "Bot games don't count toward the Hall of Fame",
  },
  retro: {
    ...PLAIN_AI,
    title: 'PLAY VS AI',
    modeHeader: 'GAME MODE',
    colorHeader: 'YOUR COLOR',
    difficultyHeader: 'BOT LEVEL',
    difficultyNote: '· ALL BOTS',
    modes: {
      '2v2': { title: '2V2', sub: 'You + 1 bot vs 2 bots' },
      '3v3': { title: '3V3', sub: 'You + 2 bots vs 3 bots' },
      '2v2v2': { title: '2V2V2', sub: '3 teams of 2' },
      FFA: { title: 'FFA', sub: '3 or 5–8 players' },
    },
    difficulties: { easy: 'EASY', medium: 'MEDIUM', hard: 'HARD', impossible: 'IMPOSSIBLE' },
    players: 'PLAYERS',
    start: 'PRESS START',
    footer: "Bot games don't count toward High Scores",
  },
  christmas: {
    ...PLAIN_AI,
    modeHeader: '🎄 Game mode',
    colorHeader: '🔴 Your ornament',
    difficultyHeader: '🧝 Bot level',
    difficultyNote: '· all bots',
    modes: {
      '2v2': { title: '2v2', sub: 'You + 1 bot vs 2 bots' },
      '3v3': { title: '3v3', sub: 'You + 2 bots vs 3 bots' },
      '2v2v2': { title: '2v2v2', sub: '3 teams of 2' },
      FFA: { title: 'Free-for-all', sub: '3 or 5–8 players' },
    },
    // bot-levels §5 (Q10, Blake 2026-12-10): the level names are the Christmas theme words.
    difficulties: { easy: 'Elf', medium: 'Reindeer', hard: 'Santa', impossible: 'Krampus' },
    start: 'Start the sleigh!',
    footer: "Bot games don't count toward the Nice list",
  },
};

export interface StartingCopy {
  /** Above the countdown (08 frames). */
  title: string;
  modes: Record<Mode, string>;
  /** Shown for the human when they have no name yet. */
  you: string;
  /** v1.1 Q5: one small muted line when the host switched Counts on leaderboard off. */
  notCounted: string;
}

const STARTING_MODES: Record<Mode, string> = { '2v2': '2v2', '3v3': '3v3', '2v2v2': '2v2v2', FFA: 'Free-for-all' };

export const STARTING_COPY: Record<ThemeId, StartingCopy> = {
  none: { title: 'GAME STARTING', modes: STARTING_MODES, you: 'You', notCounted: 'Not counted on the leaderboard' },
  clean: { title: 'GAME STARTING', modes: STARTING_MODES, you: 'You', notCounted: 'Not counted on the leaderboard' },
  regal: { title: 'Hear ye!', modes: STARTING_MODES, you: 'You', notCounted: 'Not counted in the Hall of Fame' },
  retro: { title: 'PLAYER 1 READY', modes: STARTING_MODES, you: 'You', notCounted: 'NOT COUNTED ON THE LEADERBOARD' },
  christmas: { title: 'Here we go!', modes: STARTING_MODES, you: 'You', notCounted: 'Not counted on the Nice list' },
};

export interface WaitingCopy {
  invite(next: number): string;
  codeLabel: string;
  /** Clean shows the code with a leading '#'. */
  codePrefix: string;
  players(n: number): string;
  /** Retro / Christmas put the count on the right of the header. */
  count(n: number): string | null;
  host: string;
  waitingSlot: string | null;
  modesHeader(host: boolean): string;
  unavailableHeader: string | null;
  modeSub: Record<Mode, string>;
  modeTitle: Record<Mode, string>;
  need(n: number): string;
  guestWaiting: string;
  swapHeading(name: string): string;
  swapTag: string;
  /** online-bots §6.E (§16, §16b): the host's button, its small level label, the ✕ label. */
  addBot: string;
  /** The "Add a bot" label's level (the Easy word). */
  botLevel: string;
  /** bot-levels §5 (Q10, Blake 2026-12-10): the level words per theme. */
  botLevels: Record<BotLevel, string>;
  /** The chip's aria-label (CHANGES-patch-2 §7). */
  levelChip(name: string, level: string): string;
  removeBot(name: string): string;
  next(mode: string): string;
  leave: string;
}

const MODE_NAMES: Record<Mode, string> = { '2v2': '2v2', '3v3': '3v3', '2v2v2': '2v2v2', FFA: 'Free-for-all' };
const MODE_SUBS: Record<Mode, string> = { '2v2': '4 players', '3v3': '6 players', '2v2v2': '6 players', FFA: '3 or 5–8 players' };

const PLAIN_WAITING: WaitingCopy = {
  invite: () => 'Send invite',
  codeLabel: 'Game code',
  codePrefix: '',
  players: (n) => `Players · ${n} of 8`,
  count: () => null,
  host: 'HOST',
  waitingSlot: null,
  modesHeader: () => 'Game mode:',
  unavailableHeader: 'Currently Unavailable',
  modeSub: MODE_SUBS,
  modeTitle: MODE_NAMES,
  need: (n) => `Need ${n} more`,
  guestWaiting: 'Waiting for host to pick a mode',
  swapHeading: (name) => `Tap a player to swap seats with ${name}`,
  swapTag: 'Swap',
  addBot: 'Add a bot 🤖',
  botLevel: 'Easy',
  botLevels: { easy: 'Easy', medium: 'Medium', hard: 'Hard', impossible: 'Impossible' },
  levelChip: (name, level) => `${name}'s level: ${level}. Tap for the next level.`,
  removeBot: (name) => `Remove ${name}`,
  next: (m) => `Next · ${m}`,
  leave: 'Leave lobby',
};

export const WAITING_COPY: Record<ThemeId, WaitingCopy> = {
  none: PLAIN_WAITING,
  clean: PLAIN_WAITING,
  regal: {
    ...PLAIN_WAITING,
    guestWaiting: 'Awaiting the court · host picks a mode',
    addBot: 'Summon a knight 🤖',
    botLevel: 'Squire',
    botLevels: { easy: 'Squire', medium: 'Knight', hard: 'Baron', impossible: 'Monarch' },
  },
  retro: {
    ...PLAIN_WAITING,
    invite: (n) => `INVITE PLAYER ${n}`,
    codeLabel: 'ROOM CODE',
    codePrefix: '',
    players: () => 'PLAYER SELECT',
    count: (n) => `${n}/8`,
    waitingSlot: 'WAITING…',
    modesHeader: (host) => (host ? 'SELECT MODE' : 'MODES'),
    unavailableHeader: null,
    modeTitle: { '2v2': '2V2', '3v3': '3V3', '2v2v2': '2V2V2', FFA: 'FFA' },
    guestWaiting: 'WAITING FOR HOST TO PICK A MODE',
    swapHeading: (name) => `SWAP WITH ${name.toUpperCase()}?`,
    swapTag: 'SWAP',
    addBot: 'ADD BOT',
    botLevel: 'EASY',
    botLevels: { easy: 'EASY', medium: 'MEDIUM', hard: 'HARD', impossible: 'IMPOSSIBLE' },
    next: (m) => `NEXT · ${m} ▶`,
    leave: '◀ LEAVE LOBBY',
  },
  christmas: {
    ...PLAIN_WAITING,
    invite: (n) => `Invite player ${n}`,
    codeLabel: 'To: your friends · Room code',
    codePrefix: '',
    players: () => '🧦 Players',
    count: (n) => `${n}/8`,
    host: '⭐',
    waitingSlot: 'Waiting…',
    modesHeader: (host) => (host ? '🎄 Pick a mode' : '🎄 Modes'),
    unavailableHeader: null,
    guestWaiting: 'Waiting for the host to pick a mode…',
    swapHeading: (name) => `🧦 Tap a stocking to swap with ${name}`,
    addBot: 'Add an elf 🤖',
    botLevel: 'Elf',
    botLevels: { easy: 'Elf', medium: 'Reindeer', hard: 'Santa', impossible: 'Krampus' },
  },
};

export interface ModeStageCopy {
  title: Record<Mode, string>;
  codePrefix: string;
  conflictTitle: string | null;
  conflict(a: string, b: string, color: string): string;
  fight: string;
  rowConflict: string;
  /** Retro / Christmas FFA line under the diagram. */
  ffaLine: string | null;
  teamLabel(t: string): string;
  vs: string;
  seats: string;
  host: string;
  rules: string;
  rows: { counts: [string, string, string]; homeLock: [string, string]; teammate: [string, string]; openHands: [string, string]; timer: [string, string] };
  turnLength: string;
  sec: string;
  min: string;
  fightFirst: string;
  start: string;
  /** online-bots §6.E: the locked leaderboard row, and the line under a disabled Start (R-15.5). */
  botsLocked: string;
  needPeople: string;
}

const PLAIN_MODE: ModeStageCopy = {
  title: { '2v2': '2v2', '3v3': '3v3', '2v2v2': '2v2v2', FFA: 'Free-for-all' },
  codePrefix: '',
  conflictTitle: null,
  conflict: (a, b, c) => `${a} and ${b} both have ${c}. Fight to decide who keeps it.`,
  fight: 'Fight',
  rowConflict: 'Same color',
  ffaLine: null,
  teamLabel: (t) => `Team ${t}`,
  vs: 'VS',
  seats: 'Seats · clockwise',
  host: '· Host',
  rules: 'Game rules · host',
  // The frames' words for each row, as shown (06 frames).
  rows: {
    // v1.1 §3.2: [title, description when on, description when off]
    counts: ['Counts on leaderboard', "This game's result goes on the leaderboard.", "Just for fun. This game won't change the leaderboard."],
    homeLock: ['Home lock', 'A marble can never pass its Home Entry. Moves must fit exactly'],
    teammate: ['Teammate control', 'You move only your own marbles until all 4 are home'],
    openHands: ['Open hands', 'Each player sees only their own hand'],
    timer: ['Turn timer', 'The host sets a per-turn limit. On timeout, a random card is discarded'],
  },
  turnLength: 'Turn length',
  sec: 'sec',
  min: 'min',
  fightFirst: 'Matching colors will fight first',
  start: 'Start game',
  botsLocked: "Games with bots don't count on the leaderboard.",
  needPeople: 'Invite at least one more person.',
};

export const MODE_STAGE_COPY: Record<ThemeId, ModeStageCopy> = {
  none: PLAIN_MODE,
  clean: PLAIN_MODE,
  regal: {
    ...PLAIN_MODE,
    rows: { ...PLAIN_MODE.rows, counts: ['Counts in the Hall of Fame', "This game's result goes in the Hall of Fame.", "Just for fun. This game won't change the Hall of Fame."] },
    botsLocked: "Games with bots don't count in the Hall of Fame.",
  },
  retro: {
    ...PLAIN_MODE,
    title: { '2v2': '2V2', '3v3': '3V3', '2v2v2': '2V2V2', FFA: 'FREE-FOR-ALL' },
    codePrefix: '',
    conflictTitle: 'COLOR CLASH!',
    fight: 'FIGHT',
    rowConflict: 'COLOR CLASH!',
    ffaLine: 'EVERY MARBLE FOR ITSELF',
    teamLabel: (t) => `TEAM ${t}`,
    seats: 'SEATS · CLOCKWISE',
    rules: 'DIP SWITCHES · HOST',
    sec: 'SEC',
    min: 'MIN',
    fightFirst: 'MATCHING COLORS FIGHT FIRST',
    start: 'PRESS START',
    needPeople: 'INVITE AT LEAST ONE MORE PERSON',
  },
  christmas: {
    ...PLAIN_MODE,
    codePrefix: '',
    conflictTitle: 'Same ornament!',
    conflict: (a, b, c) => `${a} and ${b} both picked ${c}. Highest card keeps it.`,
    fight: 'Draw cards',
    rowConflict: 'Same ornament!',
    ffaLine: 'Every elf for themselves! 🧝',
    teamLabel: (t) => `🎁 Team ${t}`,
    seats: '🪑 Seats · clockwise',
    host: '· Host ⭐',
    rules: '📜 House rules · host',
    rows: {
      ...PLAIN_MODE.rows,
      counts: ['Counts on the Nice list', "This game's result goes on the Nice list.", "Just for fun. This game won't change the Nice list."],
    },
    fightFirst: 'Matching ornaments draw cards first',
    start: 'Let it snow!',
    botsLocked: "Games with bots don't count on the Nice list.",
  },
};

export interface FightCopy {
  title: string;
  /** Second line under the title (Retro / Christmas). */
  sub: string | null;
  emptySlot(name: string): string;
  draw: string;
  footer: string;
  winner: string | null;
  keeps(name: string, color: string): string;
  repick(name: string): string;
}

const PLAIN_FIGHT: FightCopy = {
  title: 'Fight ·',
  sub: null,
  emptySlot: () => 'Tap deck',
  draw: 'Tap the deck to draw',
  footer: 'Cards 2–10 · highest keeps the color · ties draw again',
  winner: null,
  keeps: (n, c) => `${n} keeps ${c}`,
  repick: (n) => `${n}, choose a new color`,
};

export const FIGHT_COPY: Record<ThemeId, FightCopy> = {
  none: PLAIN_FIGHT,
  clean: PLAIN_FIGHT,
  regal: PLAIN_FIGHT,
  retro: {
    ...PLAIN_FIGHT,
    title: 'COLOR CLASH ·',
    sub: 'HIGH CARD WINS',
    emptySlot: () => 'TAP DECK',
    draw: 'TAP THE DECK TO DRAW',
    winner: 'WINNER!',
    keeps: (n, c) => `${n} keeps ${c}`.toUpperCase(),
    repick: (n) => `Nice try, ${n}. Choose a new color`,
  },
  christmas: {
    ...PLAIN_FIGHT,
    title: 'Same ornament!',
    sub: 'Highest card wins the color',
    emptySlot: (n) => `${n} is drawing…`,
    footer: 'Cards 2–10 · highest keeps the ornament · ties draw again',
    winner: 'Winner!',
    keeps: (n, c) => `${n} keeps ${c} 🎄`,
    repick: (n) => `Nice try, ${n}. Pick a new ornament`,
  },
};
