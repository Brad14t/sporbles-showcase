import { Notice } from '../ui/components/Notice/Notice';
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createLocalSession, tryResumeLocalSession } from '../session/local/session';
import type { Clock, LocalSession, Mode } from '../session/local/types';
import { botSeats } from '../session/local/types';
import { Confirm } from '../ui/components/Modal/Modal';
import { nearEndState } from '../ui/dev/nearEnd';
import { parseNewGame } from '../ui/logic/newGameRoute';
import { boardMode, devSeats, playVsAiSeats, shownName } from '../ui/logic/seats';
import { GameBoard, type BoardMode } from '../ui/screens/09-game-board/GameBoard';
import { joinCodeInput, menuFlair, rejoinBox, type JoinError } from '../ui/logic/menu';
import { createAction, endedNotice, inviteRoute, rejoinOnline } from '../ui/logic/online';
import { joinErrorKey, joinErrorText } from '../ui/logic/joinErrors';
import { CreateChoice } from '../ui/components/Modal/CreateChoice';
import { COLORS } from '../session/local/types';
import { getMe, postCreate, type MeGame } from './api';
import { OnlineGame, type ExitKind } from './OnlineGame';
import { openRoom, type OnlineRoom } from './online';
import { applyUpdateNow } from './pwa/register';
import type { NetworkSession } from '../session/network/session';
import { configFromGame, defaultConfig, FFA_DEFAULT, settingsFor, startAction, type PlayVsAiConfig } from '../ui/logic/playVsAi';
import { MainMenu } from '../ui/screens/01-main-menu/MainMenu';
import { JoinGame } from '../ui/screens/02-join-game/JoinGame';
import { Settings, type SettingsPanel } from '../ui/screens/03-settings/Settings';
import { PlayVsAi } from '../ui/screens/04-play-vs-ai/PlayVsAi';
import { GameStarting } from '../ui/screens/08-game-starting/GameStarting';
import { NotBuilt } from '../ui/screens/NotBuilt';
import { joinLanding } from '../ui/logic/joinLanding';
import { JoinLanding } from '../ui/screens/02b-join-landing/JoinLanding';
import { finishGame, gameOverView, type GameOverView } from '../ui/logic/gameOver';
import { cachedLeaderboard, getAdminGames, getAdminPlayers, loadLeaderboard, postAdmin, type LbLoad } from './leaderboardClient';
import { adminListKey } from './adminFetch';
import { latestGate } from './latestGate';
import { AdminSheet } from '../ui/screens/21-leaderboard/AdminSheet';
import { GameOver } from '../ui/screens/20-game-over/GameOver';
import { OnlineGameOver } from './OnlineGameOver';
import { Leaderboard } from '../ui/screens/21-leaderboard/Leaderboard';
import './app.css';
import { ErrorBoundary } from './ErrorBoundary';
import { helloSync, listenForResume } from './identity';
import { loadOrCreateProfile, setName } from './profile';
import { botLevelSlot, onlineGameSlot, savedGameSlot, setUpdatingRoom, takeUpdatingRoom } from './storage';
import { notifyScreen } from './pwa/register';
import { hashFromRoute, routeFromHash, routerReduce, type Route } from './router';
import type { ScreenId } from './screens';
import { setFixedScreen } from './noScroll';
import { loadSettings, saveSettings } from './settings';
import { ThemeProvider } from './theme/ThemeProvider';

// Dev builds only: production builds drop this import (phase-3-ui §2.4).
const Gallery = import.meta.env.DEV ? lazy(() => import('../ui/gallery/Gallery')) : null;
const SevenBench = import.meta.env.DEV ? lazy(() => import('../ui/dev/SevenBenchScreen')) : null;

const MAIN_MENU: Route = { screen: '01-main-menu', params: {} };

function initialStack(): Route[] {
  // The URL hash mirrors the screen in dev builds only (phase-3-ui §2.2).
  if (import.meta.env.DEV) {
    const r = routeFromHash(window.location.hash);
    if (r && r.screen !== MAIN_MENU.screen) return [MAIN_MENU, r];
  }
  return [MAIN_MENU];
}

/** Safari can refuse localStorage outright; a throwing store still loads defaults (storage.ts never throws). */
function deviceStore(): Storage {
  try {
    return window.localStorage;
  } catch {
    const m = new Map<string, string>();
    return {
      get length() {
        return m.size;
      },
      clear: () => m.clear(),
      getItem: (k) => m.get(k) ?? null,
      key: (i) => [...m.keys()][i] ?? null,
      removeItem: (k) => void m.delete(k),
      setItem: (k, v) => void m.set(k, String(v)),
    };
  }
}

/** A fresh 32-bit seed from the device (phase-3-ui §3.2, bots-easy §5). */
function newSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
};

/** Spec §4.3, Q5: the installed app (home-screen launch) versus a Safari tab. */
function isStandalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

export function App() {
  // Q5: an SMS invite (/join/CODE) opens Safari; the landing shows the code until the player goes on to the menu.
  const [landing, setLanding] = useState(() => joinLanding(window.location.pathname, isStandalone()));
  const [stack, go] = useReducer(routerReduce, undefined, initialStack);
  const top = stack[stack.length - 1]!;
  const store = useMemo(deviceStore, []);

  // Start-up: profile (C-170), settings, then the saved local game for Rejoin (phase-3-ui §2.2, §3.2).
  const [profile, setProfile] = useState(() => loadOrCreateProfile(store, Math.random));
  const [settings, setSettings] = useState(() => loadSettings(store));
  // R-3.4: confirm the Player ID with the server, silently. Offline or no server leaves it provisional.
  // Leaderboard §6, Q12 (Blake, 2026-12-09): the same hello also runs when the app comes back to the foreground, and
  // shortly after the name or default colour changes, so the board shows them right away.
  const sync = useRef<ReturnType<typeof helloSync> | null>(null);
  useEffect(() => {
    const s = helloSync(store, (...a) => fetch(...a), (p) =>
      setProfile((cur) => (cur.playerId === p.playerId && cur.confirmed === p.confirmed ? cur : { ...cur, playerId: p.playerId, confirmed: p.confirmed })),
    );
    sync.current = s;
    s.now();
    // §6 (Approved 2026-12-10): also when the connection returns, so a rename made offline reaches the board.
    const off = listenForResume(window, document, s);
    return () => {
      off();
      s.stop();
      sync.current = null;
    };
  }, [store]);
  // R5 finding 2: compare with the last values seen, so a StrictMode re-run of this effect sends nothing.
  const synced = useRef({ name: profile.name, color: settings.color });
  useEffect(() => {
    if (synced.current.name === profile.name && synced.current.color === settings.color) return;
    synced.current = { name: profile.name, color: settings.color };
    sync.current?.changed();
  }, [profile.name, settings.color]);
  const slot = useMemo(() => savedGameSlot(store), [store]);
  /** The saved local game (§3.5), rebuilt from seed + actions each time; a bad save is discarded here. */
  const resume = (): { session: LocalSession; mode: BoardMode } | null => {
    const session = tryResumeLocalSession({ clock: realClock, slot }, { dev: import.meta.env.DEV });
    if (!session) return null;
    const seats = session.seats();
    // Only the dev open table has every seat human (devSeats).
    return { session, mode: boardMode(seats, session.meta().dev && seats.every((s) => s.controller === 'human')) };
  };
  const rejoinOf = () => {
    const g = resume();
    if (!g) return null;
    g.session.stop();
    const seat = g.session.seats().find((s) => s.controller === 'human')?.seat ?? 0;
    const view = g.session.view(seat);
    return rejoinBox({ phase: view.phase, mode: view.settings.mode });
  };
  const [rejoin, setRejoin] = useState(rejoinOf);
  /** The finished game shown on 20 Game over, and whether it was a Play vs AI game (Play again). */
  const [over, setOver] = useState<{ view: GameOverView; again: PlayVsAiConfig | null; online?: boolean; mode?: Mode } | null>(null);
  /** The game on screen (09, or the dev #/new route). */
  const [game, setGame] = useState<{ session: LocalSession; mode: BoardMode } | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  // ---- Online play (phase-4-online). The room is the one socket + lobby client + game for the open lobby or game.
  const [online, setOnline] = useState<OnlineRoom | null>(null);
  const onlineSlot = useMemo(() => onlineGameSlot(store), [store]);
  /** The player's open online game: the phone's slot first (instant, offline), then /api/me (the truth, §7.3). */
  const [meGame, setMeGame] = useState<MeGame | null>(() => {
    const s = onlineSlot.read();
    return s ? { code: s.code, mode: (s.mode as MeGame['mode']) ?? null, phase: 'game' } : null;
  });
  const [onlineMessage, setOnlineMessage] = useState<string | null>(null);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  /** §7.5: "Game #KQWZ ended while you were away", read once from /api/me and shown until the player starts something. */
  const [notice, setNotice] = useState<string | null>(null);
  const [newGameError, setNewGameError] = useState<string | null>(null);
  const [openPanel, setOpenPanel] = useState<SettingsPanel>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<JoinError | null>(null);
  const [aiConfig, setAiConfig] = useState<PlayVsAiConfig>(() => defaultConfig(settings.color, botLevelSlot(store).read()));
  const [ffaCount, setFfaCount] = useState(FFA_DEFAULT);

  useEffect(() => {
    if (import.meta.env.DEV) window.history.replaceState(null, '', hashFromRoute(top));
  }, [top]);

  // Dev builds only: #/new starts a game from its query (phase-3-ui §3.2). A given seed fixes the bots too.
  // nearEnd=1 starts one or two moves from a win, to reach Game over quickly.
  useEffect(() => {
    if (!import.meta.env.DEV || top.screen !== 'new' || game) return;
    const g = parseNewGame(new URLSearchParams(top.params).toString());
    if ('error' in g) return setNewGameError(g.error);
    const seed = g.seed ?? newSeed();
    const session = createLocalSession(
      { settings: g.settings, seed, botSeed: g.seed === null ? newSeed() : (seed + 1) >>> 0, seats: devSeats(g, shownName(profile.name), settings.color ?? 'Lime', g.settings), open: g.open, dev: true, start: g.nearEnd ? (st) => nearEndState(st, 0) : undefined },
      { clock: realClock, slot },
    );
    setGame({ session, mode: g.open ? 'open' : g.autoplay ? 'autoplay' : 'human' });
  }, [top, game, profile.name, settings.color, slot]);

  // A waiting app update is applied only off the game screens (phase-3-ui §2.3).
  useEffect(() => notifyScreen(top.screen), [top.screen]);
  // Game screens 09–18 never scroll or bounce (Blake, 2026-12-05).
  useEffect(() => setFixedScreen(document.documentElement, top.screen), [top.screen]);

  // ---- Online: the Directory knows the player's open game (§7.3). ----
  const fetcher: typeof fetch = (...a) => fetch(...a);
  // Leaderboard §5: fetched each time screen 21 opens; the saved copy shows at once and stays when offline.
  const [lbLoad, setLbLoad] = useState<LbLoad | null>(null);
  // Fetches that can answer out of order (screen open, Try again, after a save): only the newest answer is shown (later.md).
  const lbGate = useRef(latestGate()).current;
  const refreshLb = () => {
    const current = lbGate.begin();
    return loadLeaderboard(fetcher, store, Date.now).then((r) => (current() ? setLbLoad(r) : undefined));
  };
  // §3.3, §5: the Main Menu and the lobby chips use the saved board; it is refreshed once when the app starts.
  const [lbBoard, setLbBoard] = useState(() => cachedLeaderboard(store)?.body ?? null);
  useEffect(() => {
    let live = true;
    void loadLeaderboard(fetcher, store, Date.now).then((r) => live && r.state === 'live' && setLbBoard(r.body));
    return () => {
      live = false;
    };
  }, [store]);
  useEffect(() => {
    if (lbLoad && lbLoad.state === 'live') setLbBoard(lbLoad.body);
  }, [lbLoad]);
  useEffect(() => {
    if (top.screen !== '21-leaderboard') return;
    // §11.2: the saved board shows at once (no offline line while the fetch is under way); nothing saved = Loading.
    const saved = cachedLeaderboard(store);
    setLbLoad(saved ? { state: 'live', ...saved } : null);
    void refreshLb();
    return () => {
      lbGate.cancel();
      setAdminOpen(false);
    };
  }, [top.screen, store]);
  // L1, §11.1: only the admin's phone gets the players list; every other phone is refused and sees no button.
  // Keyed on the confirmed ID too, so an ID confirmed while the board is open fetches then (later.md).
  const adminKey = adminListKey(top.screen, profile);
  useEffect(() => {
    if (adminKey === null) {
      setAdminPlayers(null); // the Admin button goes with the confirmed ID or the screen
      return;
    }
    let live = true;
    void getAdminPlayers(fetcher, profile).then((p) => live && setAdminPlayers(p));
    return () => {
      live = false;
    };
  }, [adminKey]);
  const [adminPlayers, setAdminPlayers] = useState<{ playerId: string; name: string }[] | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const syncMe = async () => {
    const r = await getMe(fetcher, profile);
    if (!r) return; // offline or not confirmed yet: what the slot says stands
    if (r.game === null) {
      onlineSlot.clear();
      setMeGame(null);
    } else if (r.game.phase === 'ended') {
      onlineSlot.clear();
      setMeGame(null);
      setNotice(endedNotice(r.game));
    } else {
      onlineSlot.write({ code: r.game.code, mode: r.game.mode });
      setMeGame(r.game);
    }
  };
  useEffect(() => {
    if (profile.confirmed) void syncMe();
  }, [profile.confirmed, profile.playerId]);

  const enterRoom = (code: string) => {
    online?.close();
    setOnline(openRoom(code, profile, realClock));
    setNotice(null);
    go({ type: 'push', route: { screen: '05-lobby-waiting', params: {} } });
  };

  const createOnline = async (asked = false) => {
    if (busy) return;
    // Q12 (Blake, 2026-12-07): creating while in a lobby or game asks first (Rejoin or Create new); Create new is always allowed.
    if (!asked && createAction(meGame) === 'ask') return setConfirmCreate(true);
    setBusy(true);
    setOnlineMessage(null);
    const res = await postCreate(fetcher, { playerId: profile.playerId, token: profile.token, name: shownName(profile.name), color: settings.color ?? COLORS[0] });
    setBusy(false);
    if (!res) return setOnlineMessage("Can't reach the server. Check your connection and try again.");
    if (!res.ok) return setOnlineMessage(joinErrorText(res.error));
    online?.close();
    setOnline(null);
    onlineSlot.write({ code: res.code, mode: null });
    setMeGame({ code: res.code, mode: null, phase: 'lobby' });
    enterRoom(res.code);
  };

  /** §4.2: opens the socket; the server answers with the lobby, or with why not (shown in the Join modal). */
  const joinOnline = (raw: string) => {
    const code = joinCodeInput(raw).code;
    if (busy || code.length !== 4) return;
    setBusy(true);
    setJoinError(null);
    const room = openRoom(code, profile, realClock);
    let done = false;
    const fail = (e: JoinError) => {
      if (done) return;
      done = true;
      off();
      window.clearTimeout(giveUp);
      room.close();
      setBusy(false);
      setJoinCode(code);
      setJoinError(e);
      if (top.screen !== '02-join-game') go({ type: 'push', route: { screen: '02-join-game', params: {} } });
    };
    const off = room.client.on(() => {
      const err = room.client.error();
      if (err) return fail(joinErrorKey(err));
      if (room.client.lobby() || room.client.snapshot()) {
        if (done) return;
        done = true;
        off();
        window.clearTimeout(giveUp);
        setBusy(false);
        setJoinCode('');
        setJoinError(null);
        onlineSlot.write({ code, mode: null });
        setMeGame({ code, mode: null, phase: 'lobby' });
        setNotice(null);
        setOnline(room);
        go({ type: 'push', route: { screen: '05-lobby-waiting', params: {} } });
      }
    });
    // Nothing answered (offline): say so rather than spin.
    const giveUp = window.setTimeout(() => fail('offline'), 10_000);
  };

  /** Leaving the room's screens. A lobby is left for good; a game keeps the seat (Q15, §7.3). */
  const exitOnline = (kind: ExitKind) => {
    online?.close();
    setOnline(null);
    if (kind === 'left-lobby' || kind === 'ended') {
      onlineSlot.clear();
      setMeGame(null);
    }
    setRejoin(rejoinOf());
    go({ type: 'reset', route: MAIN_MENU });
    if (kind !== 'left-lobby') void syncMe();
  };

  const onlineGameOver = (session: NetworkSession) => {
    const seats = session.seats();
    const viewer = session.you();
    const view = gameOverView(session.view(viewer), seats, viewer, session.meta());
    // Q17: the room stays open on Game over (the socket is how a rematch's code arrives and how the host is known).
    onlineSlot.clear();
    setMeGame(null);
    setOver(view ? { view, again: null, online: true, mode: session.view(viewer).settings.mode } : null);
    go({ type: 'replace', route: { screen: '20-game-over', params: {} } });
  };

  /** Q17: the host started the rematch; its room is where everyone on Game over goes (it counts down once all are back). */
  const enterRematch = (code: string, mode: Mode | undefined) => {
    online?.close();
    setOnline(openRoom(code, profile, realClock));
    onlineSlot.write({ code, mode: mode ?? null });
    setMeGame({ code, mode: mode ?? null, phase: 'game', rematch: true });
    go({ type: 'reset', route: { screen: '05-lobby-waiting', params: {} } });
  };
  const leaveOver = () => {
    online?.close();
    setOnline(null);
    toMenu();
  };

  // §7.6: after "update required" the app reloads and comes back to its room by itself.
  useEffect(() => {
    const code = takeUpdatingRoom(store);
    if (code) enterRoom(code);
    // §4.3, Q5: /join/CODE in the installed app goes straight to the lobby (the Main Menu first with no name).
    const invite = inviteRoute(window.location.pathname, isStandalone(), profile.name.trim() !== '');
    if (invite) {
      window.history.replaceState(null, '', '/');
      if (invite.kind === 'join') joinOnline(invite.code);
      else {
        setJoinCode(invite.code);
        push('02-join-game');
      }
    }
    // Once, at start-up.
  }, []);

  const push = (screen: ScreenId) => go({ type: 'push', route: { screen, params: {} } });
  const back = () => go({ type: 'back' });
  const closeJoin = () => {
    setJoinCode('');
    setJoinError(null);
    back();
  };

  const menu = (modal: boolean) => (
    <MainMenu
      name={profile.name}
      onName={(n) => setProfile(setName(store, profile, n))}
      rejoin={rejoinOnline(meGame) ?? rejoin}
      notice={notice}
      error={onlineMessage}
      // Leaderboard §3.3: flair by win rate from the saved board (§5); none until the ID is confirmed.
      flair={menuFlair(lbBoard, profile.confirmed ? profile.playerId : null)}
      sample={false}
      onCreate={() => void createOnline()}
      onJoin={() => push('02-join-game')}
      onPlayAi={() => {
        setAiConfig(defaultConfig(settings.color, botLevelSlot(store).read()));
        setFfaCount(FFA_DEFAULT);
        push('04-play-vs-ai');
      }}
      onLeaderboard={() => push('21-leaderboard')}
      onSettings={() => {
        setOpenPanel(null);
        push('03-settings');
      }}
      onRejoin={() => {
        // Q12: the online game, when there is one, is the Rejoin box.
        if (meGame && meGame.phase !== 'ended') return enterRoom(meGame.code);
        const g = resume();
        if (!g) return setRejoin(null);
        setGame(g);
        push('09-game-board');
      }}
    >
      {modal ? (
        <JoinGame
          code={joinCode}
          error={joinError}
          onCode={(c) => {
            setJoinCode(c);
            setJoinError(null);
          }}
          onJoin={() => joinCodeInput(joinCode).canJoin && joinOnline(joinCode)}
          onClose={closeJoin}
        />
      ) : null}
    </MainMenu>
  );

  const toMenu = () => {
    setGame(null);
    setRejoin(rejoinOf());
    go({ type: 'reset', route: MAIN_MENU });
  };
  const leaveGame = toMenu; // Q15: the save stays, so the Rejoin box shows
  const gameOver = () => {
    const finished = game;
    setGame(null);
    if (finished) {
      const { session } = finished;
      const seats = session.seats();
      const viewer = seats.find((s) => s.controller === 'human')?.seat ?? 0;
      const meta = session.meta();
      // R-12.5 / C-184: bot and dev games are not recorded; a finished game leaves no save, so no Rejoin box (§3.5).
      finishGame(meta, slot);
      const view = gameOverView(session.view(viewer), seats, viewer, meta);
      setOver(view ? { view, again: meta.bot && !meta.dev ? configFromGame(seats, session.view(viewer).settings, session.botLevel()) : null } : null);
    }
    setRejoin(null);
    go({ type: 'replace', route: { screen: '20-game-over', params: {} } });
  };
  function startPlayVsAi(config: PlayVsAiConfig = aiConfig) {
    const s = settingsFor(config);
    slot.clear(); // Q15: the old save is replaced
    botLevelSlot(store).write(config.difficulty); // bot-levels §5: the phone remembers the last pick
    const session = createLocalSession(
      { settings: s, seed: newSeed(), botSeed: newSeed(), seats: playVsAiSeats(shownName(profile.name), config.color, s), open: false, dev: false, botLevel: config.difficulty },
      { clock: realClock, slot },
    );
    setRejoin(null);
    setGame({ session, mode: 'human' });
    go({ type: 'replace', route: { screen: '08-game-starting', params: {} } });
  }

  // Play again: the finished game's own setup, also after a Rejoin when the menu's config is still the default (R4 item 1).
  function playAgain(config: PlayVsAiConfig) {
    setAiConfig(config);
    setFfaCount(config.playerCount);
    startPlayVsAi(config);
  }

  const ONLINE_SCREENS: readonly ScreenId[] = ['05-lobby-waiting', '06-lobby-mode', '07-color-card-pick', '08-game-starting', '09-game-board'];
  let screen;
  if (online && ONLINE_SCREENS.includes(top.screen)) {
    screen = (
      <OnlineGame
        room={online}
        settings={settings}
        board={lbBoard}
        clock={realClock}
        // The router follows the screen the room is showing (update gate, fixed-screen CSS, dev hash).
        onScreen={(id) => {
          if (id !== top.screen) go({ type: 'replace', route: { screen: id, params: {} } });
        }}
        onMode={(mode) => {
          const s = onlineSlot.read();
          if (s) onlineSlot.write({ code: s.code, mode });
          setMeGame((g) => (g ? { ...g, mode } : g));
        }}
        onExit={exitOnline}
        onGameOver={onlineGameOver}
        onUpdateRequired={() => {
          setUpdatingRoom(store, online.code);
          applyUpdateNow();
        }}
      />
    );
  } else
  switch (top.screen) {
    case '01-main-menu':
      screen = menu(false);
      break;
    case '02-join-game':
      screen = menu(true);
      break;
    case '03-settings':
      screen = (
        <Settings
          settings={settings}
          profile={profile}
          open={openPanel}
          onOpen={setOpenPanel}
          onChange={(next) => {
            setSettings(next);
            saveSettings(store, next);
          }}
          onBack={back}
        />
      );
      break;
    case '04-play-vs-ai':
      screen = (
        <PlayVsAi
          config={aiConfig}
          ffaCount={ffaCount}
          onConfig={(c, n) => {
            setAiConfig(c);
            setFfaCount(n);
          }}
          // Q15: starting a new game asks before replacing an unfinished saved one.
          onStart={() => (startAction(rejoin !== null) === 'confirm-replace' ? setConfirmReplace(true) : startPlayVsAi())}
          onBack={back}
        />
      );
      if (confirmReplace) {
        screen = (
          <>
            {screen}
            <Confirm
              title="Replace your saved game?"
              danger="Start new game"
              safe="Keep it"
              onDanger={() => {
                setConfirmReplace(false);
                startPlayVsAi();
              }}
              onSafe={() => setConfirmReplace(false)}
            />
          </>
        );
      }
      break;
    case '08-game-starting':
      screen = (
        <GameStarting
          mode={aiConfig.mode}
          seats={[{ name: shownName(profile.name), color: aiConfig.color }, ...botSeats(0, aiConfig.color, aiConfig.playerCount)]}
          onDone={() => go({ type: 'replace', route: { screen: '09-game-board', params: {} } })}
        />
      );
      break;
    case '09-game-board':
      screen = game ? (
        <GameBoard
          session={game.session}
          mode={game.mode}
          lastMove={settings.lastMove}
          clock={realClock}
          onLeave={leaveGame}
          onGameOver={gameOver}
        />
      ) : (
        <NotBuilt screen={top.screen} onBack={toMenu} />
      );
      break;
    case '20-game-over':
      screen = over?.online && online ? (
        <OnlineGameOver room={online} view={over.view} onRematchCode={(code) => enterRematch(code, over.mode)} onMenu={leaveOver} />
      ) : over ? (
        <GameOver
          view={over.view}
          local={!over.online}
          // Play again: the same setup and colours, new deal (Blake, 2026-12-05). Dev games have no setup to repeat.
          onRematch={over.again ? () => playAgain(over.again!) : toMenu}
          onMenu={toMenu}
        />
      ) : (
        <Notice title="Game over" text="That game has finished." button="Back to main menu" onButton={toMenu} />
      );
      break;
    case '21-leaderboard':
      {
        const lbBody = lbLoad && lbLoad.state !== 'error' ? lbLoad.body : null;
        const status = lbLoad === null ? { k: 'loading' as const } : lbLoad.state === 'error' ? { k: 'error' as const } : lbLoad.state === 'offline' ? { k: 'offline' as const, at: lbLoad.at, now: Date.now() } : { k: 'live' as const };
        screen = (
          <>
            <Leaderboard
              body={lbBody}
              status={status}
              onRetry={() => {
                setLbLoad(null);
                void refreshLb();
              }}
              viewerId={profile.confirmed ? profile.playerId : null}
              onBack={back}
              onAdmin={adminPlayers ? () => setAdminOpen(true) : null}
            />
            {adminOpen && adminPlayers && lbBody ? (
              <AdminSheet
                body={lbBody}
                players={adminPlayers}
                onClose={() => setAdminOpen(false)}
                onGames={(before) => getAdminGames(fetcher, profile, before)}
                onCall={async (op) => {
                  const r = await postAdmin(fetcher, profile, op);
                  // §11.1: after each change the board behind the sheet refreshes.
                  if (r?.ok) {
                    await refreshLb();
                    setAdminPlayers((await getAdminPlayers(fetcher, profile)) ?? adminPlayers);
                  }
                  return r;
                }}
              />
            ) : null}
          </>
        );
      }
      break;
    case 'new':
      // Dev builds only (phase-3-ui §3.2): #/new?n=6&mode=3v3&timer=30&homeLock=1&seed=42&open=1 (or autoplay=1).
      // The whole branch is behind import.meta.env.DEV, so production builds drop it (R4 item 6).
      screen = !import.meta.env.DEV ? null : game ? (
        <GameBoard session={game.session} mode={game.mode} lastMove={settings.lastMove} clock={realClock} onLeave={leaveGame} onGameOver={gameOver} />
      ) : (
        <Notice title="New game" text={newGameError ?? 'Not available'} button="Back" onButton={toMenu} />
      );
      break;
    case 'seven-bench':
      screen = SevenBench ? (
        <Suspense fallback={null}>
          <SevenBench />
        </Suspense>
      ) : null;
      break;
    case 'gallery':
      screen = Gallery ? (
        <Suspense fallback={null}>
          <Gallery params={top.params} />
        </Suspense>
      ) : null;
      break;
    default:
      screen = <NotBuilt screen={top.screen} onBack={back} />;
  }

  // Q12 (Blake, 2026-12-07): Rejoin game, or Create new game (the old one is left); ✕ or a tap outside stays on the Main Menu.
  if (confirmCreate && meGame) {
    screen = (
      <>
        {screen}
        <CreateChoice
          code={meGame.code}
          onRejoin={() => {
            setConfirmCreate(false);
            enterRoom(meGame.code);
          }}
          onCreate={() => {
            setConfirmCreate(false);
            void createOnline(true);
          }}
          onClose={() => setConfirmCreate(false)}
        />
      </>
    );
  }

  if (landing) {
    screen = (
      <JoinLanding
        {...landing}
        onMenu={() => {
          window.history.replaceState(null, '', '/');
          setLanding(null);
        }}
      />
    );
  }

  return (
    <ThemeProvider theme={settings.theme}>
      <ErrorBoundary>
        <main className="app" data-screen={landing ? '02b-join-landing' : top.screen}>
          {screen}
        </main>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
