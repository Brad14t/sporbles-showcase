// Dev gallery: renders a built screen in a given state from fixtures (phase-3-ui §2.4). Unbuilt screens give null.
import type { ReactNode } from 'react';
import type { ThemeId } from '../../app/theme/themes';
import { JOIN_STATES, MAIN_MENU_STATES, SAMPLE_PROFILE, settingsState } from '../fixtures/menu';
import { MainMenu } from '../screens/01-main-menu/MainMenu';
import { JoinGame } from '../screens/02-join-game/JoinGame';
import { Settings } from '../screens/03-settings/Settings';
import { PlayVsAi } from '../screens/04-play-vs-ai/PlayVsAi';
import { GameStarting } from '../screens/08-game-starting/GameStarting';
import { LobbyWaiting } from '../screens/05-lobby-waiting/LobbyWaiting';
import { COLOR_FIGHT, LOBBY_CODE, MODE_STATES, WAITING_STATES } from '../fixtures/lobby';
import { ColorCardPick } from '../screens/07-color-card-pick/ColorCardPick';
import { LobbyMode } from '../screens/06-lobby-mode/LobbyMode';
import { defaultConfig, FFA_DEFAULT, withMode } from '../logic/playVsAi';
import { CrashScreen } from '../../app/ErrorBoundary';
import { STARTING_SEATS } from '../fixtures/menu';
import { galleryBoard } from './board';
import { GalleryElimination } from './eliminations';
import { GalleryGameInfo } from './gameInfo';
import { GalleryExtras } from './extras';
import { GalleryConnection } from './connection';
import { GameOver } from '../screens/20-game-over/GameOver';
import { Leaderboard } from '../screens/21-leaderboard/Leaderboard';
import { leaderboardSample } from '../logic/leaderboard';
import { GAME_OVER_FIXTURES } from '../fixtures/gameOver';
import { galleryPatch2 } from './patch2';

const noop = () => {};
const menuActions = { onName: noop, onCreate: noop, onJoin: noop, onPlayAi: noop, onLeaderboard: noop, onSettings: noop, onRejoin: noop };

export function galleryScreen(screen: string, state: string, theme: ThemeId): ReactNode {
  // Patch-2: screen 23 and the Clean-only states.
  const p2 = galleryPatch2(screen, state, theme);
  if (p2 !== null) return p2;
  switch (screen) {
    case '01-main-menu': {
      const f = MAIN_MENU_STATES[state];
      return f ? <MainMenu {...f} {...menuActions} /> : null;
    }
    case '02-join-game': {
      const j = JOIN_STATES[state];
      if (!j) return null;
      return (
        <MainMenu {...MAIN_MENU_STATES['default']!} rejoin={null} {...menuActions}>
          <JoinGame code={j.code} error={j.error} onCode={noop} onJoin={noop} onClose={noop} />
        </MainMenu>
      );
    }
    case '03-settings': {
      const { settings, open } = settingsState(state, theme);
      return <Settings settings={settings} profile={SAMPLE_PROFILE} open={open} onOpen={noop} onChange={noop} onBack={noop} />;
    }
    case '04-play-vs-ai':
      if (state === 'default') return <PlayVsAi config={defaultConfig(null)} ffaCount={FFA_DEFAULT} onConfig={noop} onStart={noop} onBack={noop} />;
      // patch-1: Free-for-All picked, the Players stepper at its default of 5.
      if (state === 'free-for-all') return <PlayVsAi config={withMode(defaultConfig(null), 'FFA', FFA_DEFAULT)} ffaCount={FFA_DEFAULT} onConfig={noop} onStart={noop} onBack={noop} />;
      // bot-levels §5 (CHANGES-patch-2 §7): the frame has Hard picked.
      if (state === 'bot-level') return <PlayVsAi config={defaultConfig(null, 'hard')} ffaCount={FFA_DEFAULT} onConfig={noop} onStart={noop} onBack={noop} />;
      return null;
    case '05-lobby-waiting': {
      const w = WAITING_STATES[state];
      return w ? <LobbyWaiting {...w} code={LOBBY_CODE} /> : null;
    }
    case '06-lobby-mode': {
      const m = MODE_STATES[state];
      return m ? <LobbyMode {...m} code={LOBBY_CODE} /> : null;
    }
    case '07-color-card-pick': {
      // C-176 / C-177: the draws come from the real runColorFight (fixture checked in test/ui-lobby-fixtures.test.ts).
      const f = COLOR_FIGHT;
      const name = (id: string) => f.names[id]!;
      if (state === 'default') {
        return <ColorCardPick color={f.color} draws={[{ name: name(f.draws[0].playerId), rank: f.draws[0].rank }, { name: name(f.draws[1].playerId), rank: null }]} result={null} />;
      }
      if (state === 'result') {
        return (
          <ColorCardPick
            color={f.color}
            draws={f.draws.map((d) => ({ name: name(d.playerId), rank: d.rank }))}
            result={{ keeper: name(f.keeper), repick: name(f.mustRepick[0]!), free: f.free }}
          />
        );
      }
      return null;
    }
    case '08-game-starting':
      // The frames show the first number, "3".
      return state === 'default' ? <GameStarting mode="2v2" seats={STARTING_SEATS} step={0} /> : null;
    case '09-game-board':
      return galleryBoard(state, theme);
    case '10-card-choices':
    case '11-seven-split':
    case '12-kills-and-home':
    case '13-discard-and-fold':
    case '14-pass-phase':
      return galleryBoard(`${screen}/${state}`, theme);
    case '15-chat':
    case '17-collusion':
      return <GalleryExtras screen={screen} state={state} theme={theme} />;
    case '16-game-info':
      return <GalleryGameInfo state={state} theme={theme} />;
    case '18-eliminations':
      return <GalleryElimination state={state} theme={theme} />;
    case '19-connection':
      return <GalleryConnection state={state} theme={theme} />;
    case '20-game-over': {
      const v = GAME_OVER_FIXTURES[state];
      return v ? <GameOver view={v} local={false} onRematch={noop} onMenu={noop} /> : null;
    }
    case '21-leaderboard':
      return state === 'default' ? <Leaderboard body={leaderboardSample()} viewerId={null} onBack={noop} /> : null;
    case '22-crash':
      return state === 'default' ? <CrashScreen onRestart={noop} /> : null;
    default:
      return null;
  }
}
