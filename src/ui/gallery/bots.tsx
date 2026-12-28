// online-bots Task 2.4: dev-only frames for the bot states (not in the design catalog: they have no design file yet).
// `#/gallery?bots=<state>/<theme>` shows one at 393×852. Fixtures only: nothing here plays a game.
import type { ReactNode } from 'react';
import type { ThemeId } from '../../app/theme/themes';
import type { SeatInfo } from '../../session/local/types';
import { BOARD_FIXTURES } from '../fixtures/board';
import { GAME_OVER_FIXTURES } from '../fixtures/gameOver';
import { LOBBY_CODE, type LobbySeat, type ModeFixture, type WaitingFixture } from '../fixtures/lobby';
import { botNames } from '../logic/botLine';
import { killRanking } from '../logic/movesLog';
import { markBots, type Pill } from '../logic/turnBar';
import { KillsSheet } from '../screens/16-game-info/GameInfo';
import { GameOver } from '../screens/20-game-over/GameOver';
import { LobbyMode } from '../screens/06-lobby-mode/LobbyMode';
import { LobbyWaiting } from '../screens/05-lobby-waiting/LobbyWaiting';
import { galleryBoard } from './board';

const noop = () => {};
const P = (name: string, color: LobbySeat['color'], i: number): LobbySeat => ({ name, color, id: `#000${i}` });
const B = (name: string, color: LobbySeat['color'], i: number): LobbySeat => ({ name, color, bot: true, id: `bot:${i}` });
const TWO_TWO = [P('Blake', 'Lime', 1), P('Sam', 'Magenta', 2), B('Pip', 'Red', 1), B('Dot', 'Orange', 2)];
const FULL = [P('Blake', 'Lime', 1), P('Sam', 'Magenta', 2), P('Jo', 'Cyan', 3), B('Pip', 'Red', 1), B('Dot', 'Orange', 2), B('Ziggy', 'Royal', 3), B('Bingo', 'Lemon', 4), B('Rusty', 'Brown', 5)];
const wait = (over: Partial<WaitingFixture>): WaitingFixture => ({ players: TWO_TWO, host: true, selected: null, swapFrom: null, fire: null, poop: null, botLevel: 'easy', ...over });
const mode = (players: readonly LobbySeat[], m: ModeFixture['mode']): ModeFixture => ({ mode: m, players, timerSeconds: 60, viewer: 0, bots: players.some((p) => p.bot), people: players.filter((p) => !p.bot).length });

const BOARD = BOARD_FIXTURES['default']!;
const SEATS: SeatInfo[] = BOARD.seats.map((s, i) => ({ ...s, controller: i >= 2 ? 'bot' : 'human', team: null }));
const pill = (seat: number, over: Partial<Pill> = {}): Pill => ({ seat, name: SEATS[seat]!.name, color: SEATS[seat]!.color, dealer: false, you: seat === 0, ...over });
const STATS = [{ kills: 3, eliminations: 1, deaths: 1 }, { kills: 0, eliminations: 0, deaths: 3 }, { kills: 1, eliminations: 0, deaths: 2 }, { kills: 2, eliminations: 1, deaths: 0 }];

export const BOT_FRAMES = ['waiting-host', 'waiting-guest', 'waiting-full', 'start-disabled', 'mode-locked', 'board-bot-turn', 'game-over', 'game-info', 'waiting-long-names'] as const;

export function galleryBots(state: string, theme: ThemeId): ReactNode {
  switch (state) {
    case 'waiting-host':
      return <LobbyWaiting {...wait({ selected: '2v2' })} code={LOBBY_CODE} />;
    case 'waiting-guest':
      return <LobbyWaiting {...wait({ host: false })} code={LOBBY_CODE} />;
    case 'waiting-full':
      return <LobbyWaiting {...wait({ players: FULL, selected: 'FFA' })} code={LOBBY_CODE} />;
    case 'waiting-long-names':
      return <LobbyWaiting {...wait({ players: [P('Bartholomew', 'Lime', 1), P('Maximilian-Jo', 'Magenta', 2), B('Pip', 'Red', 1), B('Ziggy', 'Royal', 3)], selected: '2v2' })} code={LOBBY_CODE} />;
    case 'start-disabled':
      return <LobbyMode {...mode([P('Blake', 'Lime', 1), B('Pip', 'Red', 1), B('Dot', 'Orange', 2)], 'FFA')} code={LOBBY_CODE} live={{ host: true, rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true }, swapFrom: null, onBack: noop, onSeat: noop, onColor: noop, onToggle: noop, onTimerValue: noop, onTimerUnit: noop, onStart: noop }} />;
    case 'mode-locked':
      return <LobbyMode {...mode(TWO_TWO, '2v2')} code={LOBBY_CODE} live={{ host: true, rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true }, swapFrom: null, onBack: noop, onSeat: noop, onColor: noop, onToggle: noop, onTimerValue: noop, onTimerUnit: noop, onStart: noop }} />;
    case 'board-bot-turn':
      return galleryBoard('default', theme, { bar: { kind: 'pills', previous: pill(1), current: markBots(pill(2), SEATS)!, next: markBots(pill(3, { dealer: true }), SEATS) }, title: `${SEATS[2]!.name} is playing.` }, BOARD);
    case 'game-over':
      return <GameOver view={{ ...GAME_OVER_FIXTURES['default']!, recorded: false, notCounted: false }} local={false} online={{ host: true }} onRematch={noop} onMenu={noop} />;
    case 'game-info':
      return galleryBoard('default', theme, { sheet: <KillsSheet rows={killRanking(STATS, SEATS, 'kills')} tab="kills" onTab={noop} onClose={noop} bots={botNames(SEATS)} />, onSheet: noop }, null);
    default:
      return null;
  }
}
