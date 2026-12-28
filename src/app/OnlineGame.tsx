// An online room on screen (phase-4-online §4, §5, §7): the lobby (05, 06, 07), the 08 countdown and the board (09), all
// driven by one socket. The screens are the Phase 3 ones; this wires them to the lobby client and the NetworkSession.
import { Notice } from '../ui/components/Notice/Notice';
import { NOTICE_WORDS } from '../ui/components/Notice/words';
import type { LeaderboardBody } from '../shared/protocol';
import { RematchWaiting } from '../ui/components/Notice/RematchWaiting';
import { rematchRemainingMs, rematchRows, showsRematchWait } from '../ui/logic/rematch';
import { endedText } from './endedText';
import { useEffect, useReducer, useRef, useState } from 'react';
import { GameBoard } from '../ui/screens/09-game-board/GameBoard';
import { GameStarting } from '../ui/screens/08-game-starting/GameStarting';
import { LobbyWaiting } from '../ui/screens/05-lobby-waiting/LobbyWaiting';
import { LobbyMode } from '../ui/screens/06-lobby-mode/LobbyMode';
import { ColorCardPick } from '../ui/screens/07-color-card-pick/ColorCardPick';
import { inviteSms } from '../ui/logic/joinLanding';
import { startingNotCounted } from '../ui/logic/online';
import { joinErrorText } from '../ui/logic/joinErrors';
import { botLevelTap, fightLive, followStage, isHost, modeView, onlineScreen, swapTap, timerParts, timerSeconds, toggled, waitingView, type RuleKey } from '../ui/logic/lobbyLive';
import type { Clock, Color, Mode } from '../session/local/types';
import type { NetworkSession } from '../session/network/session';
import type { LobbyStage } from '../shared/protocol';
import type { AppSettings } from './settings';
import type { ScreenId } from './screens';
import type { OnlineRoom } from './online';

export type ExitKind = 'left-lobby' | 'left-game' | 'cancelled' | 'ended';

export interface OnlineGameProps {
  room: OnlineRoom;
  settings: AppSettings;
  clock: Clock;
  /** The screen showing now (the router id, the update gate and the fixed-screen CSS follow it). */
  onScreen(id: ScreenId): void;
  /** The lobby's mode changed (the Rejoin slot keeps it). */
  onMode(mode: Mode | null): void;
  onExit(kind: ExitKind): void;
  onGameOver(session: NetworkSession): void;
  /** §7.6: the server answered "update required". */
  onUpdateRequired(): void;
  /** Leaderboard Q9: the saved board, for the flair on the lobby chips (null = none saved). */
  board: LeaderboardBody | null;
}

export function OnlineGame({ room, settings, clock, onScreen, onMode, onExit, onGameOver, onUpdateRequired, board }: OnlineGameProps) {
  const { client } = room;
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => client.on(bump), [client]);
  useEffect(() => room.onSession(bump), [room]);
  const [swapFrom, setSwapFrom] = useState<number | null>(null);
  const [stage, setStage] = useState<'waiting' | 'mode'>('waiting');
  const [now, setNow] = useState(() => clock.now());
  // A snapshot after a reconnect puts the board back as the server has it (§7.3): the board starts over from it.
  const [boardKey, setBoardKey] = useState(0);
  const [starting, setStarting] = useState(true);

  const session = room.session();
  const lobby = client.lobby();
  const you = client.you();
  const ended = client.ended();
  const error = client.error();
  const fight = client.fight();

  useEffect(() => (session ? session.onSnapshot(() => setBoardKey((k) => k + 1)) : undefined), [session]);

  // C-169: a half-made swap is dropped when the screen changes or a player leaves (the seat number would point at someone else).
  const seatCount = lobby?.seats.length ?? 0;
  useEffect(() => setSwapFrom(null), [stage, lobby?.stage, seatCount]);

  // §4.5: a new player starts with the Settings colour, when there is one.
  const colourSent = useRef(false);
  useEffect(() => {
    if (colourSent.current || !lobby || !you || !settings.color) return;
    colourSent.current = true;
    const mine = lobby.seats.find((s) => s.playerId === you);
    if (mine && mine.color !== settings.color) client.send({ t: 'lobby.color', color: settings.color });
  }, [lobby, you, settings.color, client]);

  // §4.4 (Blake, 2026-12-07): everyone moves between 05 and 06 when the host taps Next or Back, not when the host picks a mode.
  // A cleared mode (a player left) puts the lobby back on waiting for all.
  const mode = lobby?.mode ?? null;
  const lobbyStage = lobby?.stage ?? 'waiting';
  const prevStage = useRef<LobbyStage>('waiting');
  useEffect(() => {
    const next = followStage(prevStage, lobbyStage);
    if (next) setStage(next);
  }, [lobbyStage]);
  const prevMode = useRef<Mode | null>(null);
  useEffect(() => {
    if (mode === prevMode.current) return;
    prevMode.current = mode;
    onMode(mode);
  }, [mode, onMode]);

  // Q17b: the rematch wait counts down on the server's time; `waitSeen` is the phone's own clock when this message arrived.
  const wait = client.rematchWait();
  const waitKey = wait ? `${wait.serverNow}:${wait.waitEndsAt}` : null;
  const waitSeen = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  if (waitSeen.current.key !== waitKey) waitSeen.current = { key: waitKey, at: clock.now() };
  const waiting = wait !== null;
  useEffect(() => {
    if (!fight && !(session && starting) && !waiting) return;
    const id = setInterval(() => setNow(clock.now()), 250);
    return () => clearInterval(id);
  }, [fight, session, starting, waiting, clock]);

  useEffect(() => {
    if (ended?.t === 'updateRequired') onUpdateRequired();
  }, [ended, onUpdateRequired]);

  // The screen on show, for the router.
  const id: ScreenId = onlineScreen({ started: session !== null, fresh: room.fresh(), starting, fight: fight !== null, stage, mode });
  // A block body: an effect may only return a clean-up function (Blake's 2026-12-07 crash, test/app-effects).
  useEffect(() => {
    onScreen(id);
  }, [id, onScreen]);

  const leaveLobby = () => {
    client.send({ t: 'lobby.leave' });
    onExit('left-lobby');
  };

  if (ended?.t === 'updateRequired') return <Notice {...NOTICE_WORDS.updating} spinner quiet onButton={() => onExit('left-game')} />;
  if (ended?.t === 'ended') return <Notice title={NOTICE_WORDS.ended.title} text={endedText(ended)} button={NOTICE_WORDS.ended.button} onButton={() => onExit('ended')} />;
  if (error) return <Notice title={NOTICE_WORDS.cantJoin.title} text={joinErrorText(error)} button={NOTICE_WORDS.cantJoin.button} onButton={() => onExit('cancelled')} />;

  if (session) {
    const seat = session.you();
    if (room.fresh() && starting) {
      const v = session.view(seat);
      return <GameStarting mode={v.settings.mode} seats={session.seats().map((s) => ({ name: s.name, color: s.color }))} notCounted={startingNotCounted(session.meta())} onDone={() => setStarting(false)} />;
    }
    return <GameBoard key={boardKey} session={session} markBots mode="human" viewerSeat={seat} lastMove={settings.lastMove} clock={clock} onLeave={() => onExit('left-game')} onGameOver={() => onGameOver(session)} />;
  }

  if (!lobby || !you) return <Notice {...NOTICE_WORDS.connecting(room.code)} spinner quiet onButton={() => onExit('cancelled')} />;

  // Q17: a rematch waits here (the lobby says 'starting') until everyone is back or 30 s pass; then the countdown comes with the game.
  if (showsRematchWait(lobby.phase, wait)) {
    return <RematchWaiting rows={rematchRows(lobby, wait!.back)} remainingMs={rematchRemainingMs(wait!, waitSeen.current.at, now)} onLeave={() => onExit('left-game')} />;
  }
  // A normal start sends 'starting' with no wait just before the board: keep the Connecting card, not a rematch screen.
  if (lobby.phase === 'starting') return <Notice {...NOTICE_WORDS.connecting(room.code)} spinner quiet onButton={() => onExit('cancelled')} />;

  const host = isHost(lobby, you);
  if (fight) {
    const f = fightLive(fight, lobby, you, now);
    if (f) {
      return <ColorCardPick {...f.pick} live={{ canDraw: f.canDraw, canPick: f.canPick, clock: f.clock, onDraw: () => client.send({ t: 'fight.draw' }), onPick: (color: Color) => client.send({ t: 'fight.pick', color }) }} />;
    }
  }

  const mv = modeView(lobby, you);
  if (stage === 'mode' && mv) {
    return (
      <LobbyMode
        {...mv}
        code={lobby.code}
        live={{
          host,
          rules: lobby.rules,
          swapFrom,
          onSeat: (i) => {
            const r = swapTap(swapFrom, i, host);
            setSwapFrom(r.swapFrom);
            if (r.send) client.send({ t: 'lobby.swap', ...r.send });
          },
          onBack: () => (host ? client.send({ t: 'lobby.stage', stage: 'waiting' }) : setStage('waiting')),
          onColor: (color) => client.send({ t: 'lobby.color', color }),
          onToggle: (key: RuleKey) => client.send({ t: 'lobby.rules', rules: toggled(lobby.rules, key) }),
          onTimerValue: (value) => client.send({ t: 'lobby.rules', rules: { ...lobby.rules, turnTimerSeconds: timerSeconds(value, timerParts(mv.timerSeconds).unit) } }),
          onTimerUnit: (unit) => client.send({ t: 'lobby.rules', rules: { ...lobby.rules, turnTimerSeconds: timerSeconds(timerParts(mv.timerSeconds).value, unit) } }),
          onStart: () => client.send({ t: 'lobby.start' }),
        }}
      />
    );
  }

  const w = waitingView(lobby, you, swapFrom, board);
  return (
    <LobbyWaiting
      {...w}
      code={lobby.code}
      live={{
        onInvite: () => {
          window.location.href = inviteSms(lobby.code);
        },
        onChip: (i) => {
          const r = swapTap(swapFrom, i, host);
          setSwapFrom(r.swapFrom);
          if (r.send) client.send({ t: 'lobby.swap', ...r.send });
        },
        onMode: (m) => host && client.send({ t: 'lobby.mode', mode: m }),
        onNext: () => (host ? client.send({ t: 'lobby.stage', stage: 'mode' }) : setStage('mode')),
        onLeave: leaveLobby,
        onAddBot: () => host && client.send({ t: 'lobby.addBot' }),
        onRemoveBot: (id) => host && client.send({ t: 'lobby.removeBot', id }),
        onBotLevel: (id, level) => {
          const m = botLevelTap(id, level, host);
          if (m) client.send({ t: 'lobby.setBotLevel', ...m });
        },
      }}
    />
  );
}
