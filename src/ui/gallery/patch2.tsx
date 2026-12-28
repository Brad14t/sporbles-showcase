// Patch-2 gallery frames (docs/design/CHANGES-patch-2.md): screen 23 Notice, and the build states drawn in Clean only.
// Fixtures only: nothing here plays a game, calls a server or reads storage.
import { useEffect, useRef, type ReactNode } from 'react';
import type { ThemeId } from '../../app/theme/themes';
import { useTheme } from '../../app/theme/ThemeProvider';
import { LB_API_VERSION, rebuildSummary } from '../../shared/leaderboard';
import type { AdminGame, LeaderboardBody } from '../../shared/protocol';
import { Confirm } from '../components/Modal/Modal';
import { Notice } from '../components/Notice/Notice';
import { RematchWaitingView } from '../components/Notice/RematchWaiting';
import { NOTICE_WORDS } from '../components/Notice/words';
import { GAME_OVER_FIXTURES } from '../fixtures/gameOver';
import { LOBBY_CODE, type LobbySeat, type ModeFixture, type WaitingFixture } from '../fixtures/lobby';
import { STARTING_SEATS } from '../fixtures/menu';
import { ADMIN_START } from '../logic/lbAdmin';
import { defaultConfig } from '../logic/playVsAi';
import { rematchRows } from '../logic/rematch';
import { GameStarting } from '../screens/08-game-starting/GameStarting';
import { GameOver } from '../screens/20-game-over/GameOver';
import { AdminSheet } from '../screens/21-leaderboard/AdminSheet';
import { Leaderboard } from '../screens/21-leaderboard/Leaderboard';
import { LobbyMode } from '../screens/06-lobby-mode/LobbyMode';
import { LobbyWaiting } from '../screens/05-lobby-waiting/LobbyWaiting';
import { PlayVsAi } from '../screens/04-play-vs-ai/PlayVsAi';
import { FFA_DEFAULT } from '../logic/playVsAi';
import { leaderboardSample } from '../logic/leaderboard';

const noop = () => {};
const P = (name: string, color: LobbySeat['color'], i: number): LobbySeat => ({ name, color, id: `#000${i}` });
const B = (name: string, color: LobbySeat['color'], i: number): LobbySeat => ({ name, color, bot: true, id: `bot:${i}` });
const RULES = { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true };
const live = (countsOnLeaderboard: boolean) => ({ host: true, rules: { ...RULES, countsOnLeaderboard }, swapFrom: null, onBack: noop, onSeat: noop, onColor: noop, onToggle: noop, onTimerValue: noop, onTimerUnit: noop, onStart: noop });
const three = [P('Blake', 'Lime', 1), P('Sam', 'Magenta', 2), P('Jo', 'Cyan', 3)];
const fixture = (players: readonly LobbySeat[]): ModeFixture => ({ mode: 'FFA', players, timerSeconds: 60, viewer: 0, bots: players.some((p) => p.bot), people: players.filter((p) => !p.bot).length });
const withBots: WaitingFixture = { players: [P('Blake', 'Lime', 1), P('Sam', 'Magenta', 2), B('Pip', 'Red', 1), B('Dot', 'Orange', 2)], host: true, selected: null, swapFrom: null, fire: null, poop: null, botLevel: 'easy' };

const NOW = Date.UTC(2026, 11, 10, 15, 0, 0);
const PLAYERS = [{ playerId: '#0001', name: 'Blake' }, { playerId: '#0002', name: 'Sam' }, { playerId: '#0003', name: 'Jo' }, { playerId: '#0004', name: 'Max' }];
const game = (i: number, why: AdminGame['why'] = null): AdminGame => ({
  gameId: `g${i}`,
  endedAt: NOW - i * 3_600_000,
  mode: 'FFA',
  playerCount: 4,
  players: PLAYERS.map((p, k) => ({ playerId: p.playerId, team: null, won: k === i % 4 })),
  counts: why === null,
  why,
});
const RECENT: Record<string, { games: AdminGame[]; more: boolean }> = {
  'admin-list': { games: [game(1), game(2), game(3)], more: false },
  'admin-removed': { games: [game(1), game(2, 'admin'), game(3)], more: false },
  'admin-empty': { games: [], more: false },
  'admin-error': { games: [game(1), game(2), game(3)], more: true },
  'admin-show-more': { games: Array.from({ length: 10 }, (_, i) => game(i + 1)), more: true },
};

const emptyBoard = (): LeaderboardBody => ({
  v: LB_API_VERSION,
  summary: rebuildSummary({ overrides: {}, results: [], legacy: [], links: {}, aliases: {} }),
  aliases: {},
  names: {},
  colors: {},
  imported: true,
});

/** The admin frames show the sheet scrolled to its end (Recent games), like the design. */
function ScrolledToEnd({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector('.sh-scroll');
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  return <div ref={box} style={{ display: 'contents' }}>{children}</div>;
}

/** Screen 23: the five notices. The theme comes from the frame (the same words in every theme). */
function GalleryNotice({ state }: { state: string }) {
  const { theme } = useTheme();
  switch (state) {
    case 'rematch-cancelled':
      return <Notice title={NOTICE_WORDS.ended.title} text="The rematch was cancelled: not enough players came back." button={NOTICE_WORDS.ended.button} onButton={noop} />;
    case 'updating':
      return <Notice {...NOTICE_WORDS.updating} spinner quiet onButton={noop} />;
    case 'cant-join':
      return <Notice title={NOTICE_WORDS.cantJoin.title} text="No game with that code" button={NOTICE_WORDS.cantJoin.button} onButton={noop} />;
    case 'connecting':
      return <Notice {...NOTICE_WORDS.connecting('4821')} spinner quiet onButton={noop} />;
    case 'rematch-waiting': {
      // The frame: Blake and Sam back, a bot, Jo and Max still to come; 0:24 left.
      const seats = [P('Blake', 'Lime', 1), P('Sam', 'Magenta', 2), B('Pip', 'Red', 1), P('Jo', 'Cyan', 3), P('Max', 'Orange', 4)];
      const lobbySeats = seats.map((s, seat) => ({ seat, playerId: s.id ?? '', name: s.name, color: s.color, online: true, bot: s.bot }));
      return <RematchWaitingView rows={rematchRows({ seats: lobbySeats }, ['#0001', '#0002', 'bot:1'])} remainingMs={24_000} onLeave={noop} caps={theme === 'retro'} />;
    }
    default:
      return null;
  }
}

export function galleryPatch2(screen: string, state: string, theme: ThemeId): ReactNode {
  switch (`${screen}/${state}`) {
    case '23-notice/rematch-cancelled':
    case '23-notice/updating':
    case '23-notice/cant-join':
    case '23-notice/connecting':
    case '23-notice/rematch-waiting':
      return <GalleryNotice state={state} />;
    case '04-play-vs-ai/replace-confirm':
      return (
        <>
          <PlayVsAi config={defaultConfig(null)} ffaCount={FFA_DEFAULT} onConfig={noop} onStart={noop} onBack={noop} />
          <Confirm title="Replace your saved game?" danger="Start new game" safe="Keep it" onDanger={noop} onSafe={noop} />
        </>
      );
    case '05-lobby-waiting/bots':
      return <LobbyWaiting {...withBots} code={LOBBY_CODE} />;
    case '05-lobby-waiting/bot-levels': // bot-levels §5: host view, Pip Medium, Dot Impossible (CHANGES-patch-2 §7)
      return <LobbyWaiting {...withBots} players={[withBots.players[0]!, withBots.players[1]!, { ...withBots.players[2]!, level: 'medium' }, { ...withBots.players[3]!, level: 'impossible' }]} code={LOBBY_CODE} />;
    case '06-lobby-mode/counts-on':
      return <LobbyMode {...fixture(three)} code={LOBBY_CODE} live={live(true)} />;
    case '06-lobby-mode/counts-off':
      return <LobbyMode {...fixture(three)} code={LOBBY_CODE} live={live(false)} />;
    case '06-lobby-mode/counts-locked':
      return <LobbyMode {...fixture([P('Blake', 'Lime', 1), B('Pip', 'Red', 1), B('Dot', 'Orange', 2)])} code={LOBBY_CODE} live={live(true)} />;
    case '08-game-starting/not-counted':
      return <GameStarting mode="FFA" seats={STARTING_SEATS} step={0} notCounted />;
    case '20-game-over/not-counted':
      return <GameOver view={{ ...GAME_OVER_FIXTURES['default']!, recorded: true, notCounted: true }} local={false} online={{ host: true }} onRematch={noop} onMenu={noop} />;
    case '21-leaderboard/empty':
      return <Leaderboard body={emptyBoard()} viewerId={null} onBack={noop} />;
    case '21-leaderboard/admin-list':
    case '21-leaderboard/admin-removed':
    case '21-leaderboard/admin-empty':
    case '21-leaderboard/admin-error':
    case '21-leaderboard/admin-show-more': {
      const recent = RECENT[state]!;
      return (
        <ScrolledToEnd>
          <Leaderboard body={leaderboardSample()} viewerId={null} onBack={noop} onAdmin={noop} />
          <AdminSheet
            body={leaderboardSample()}
            players={PLAYERS}
            recent={recent}
            now={NOW}
            initial={state === 'admin-error' ? { ...ADMIN_START, error: 'games' } : ADMIN_START}
            onCall={async () => null}
            onGames={async () => null}
            onClose={noop}
          />
        </ScrolledToEnd>
      );
    }
    default:
      return null;
  }
}
