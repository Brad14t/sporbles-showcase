// Stored seeded positions for the bot-level tests (bot-levels plan Task 3.1). Made by `scripts/gen-bot-positions.ts`;
// tests only read the file, never play a game (CLAUDE.md Testing). The board layout is left out of the file and rebuilt
// here from the seat count (it depends on nothing else).
import { readFileSync } from 'node:fs';
import { createBoard } from '../../src/engine/board';
import type { State } from '../../src/engine/index';

/** One stored position: `seat` is the seat a bot decides for (the actor: its play turn, or a pass still to pick). */
export interface BotPosition {
  id: string;
  seat: number;
  /** What the position shows: 'pass', 'seven', 'crowded', 'opening', 'near-end', 'scenario', … */
  tags: string[];
  /** One of the positions with the most legal moves for `seat` (CPU guards, bot-levels §4). */
  worst: boolean;
  state: State;
}

interface StoredPosition extends Omit<BotPosition, 'state'> {
  state: Omit<State, 'board'>;
}

export const BOT_POSITIONS_FILE = new URL('../fixtures/bot-positions.json', import.meta.url);

let cache: BotPosition[] | null = null;

/** Every stored position, each with its own fresh State (callers may not share or change them). */
export function botPositions(): BotPosition[] {
  cache ??= (JSON.parse(readFileSync(BOT_POSITIONS_FILE, 'utf8')) as { positions: StoredPosition[] }).positions.map((p) => ({
    ...p,
    state: { ...p.state, board: createBoard(p.state.settings.playerCount) } as State,
  }));
  return cache.map((p) => ({ ...p, state: structuredClone(p.state) }));
}
