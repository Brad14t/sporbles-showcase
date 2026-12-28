// 09 Game board, drawn from props only (DESIGN-SPEC §6.D–F). GameBoard feeds it from the session; the dev
// gallery feeds it from fixtures taken from the 09 frames.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ScreenId } from '../../../app/screens';
import type { ThemeId } from '../../../app/theme/themes';
import type { Card as EngineCard, Color, SeatInfo, SeatView } from '../../../session/local/types';
import { Board } from '../../components/Board/Board';
import { BOARD_ART } from '../../components/Board/art';
import { HandBox } from '../../components/HandBox/HandBox';
import { Dot } from '../../components/Marble/Marble';
import { Confirm } from '../../components/Modal/Modal';
import { TurnBar } from '../../components/TurnBar/TurnBar';
import type { BaseSlot, TrailSpot } from '../../logic/boardLayout';
import type { HandBox as Box, SeatTag, TurnBar as Bar } from '../../logic/turnBar';
import type { PlayOverlay } from '../../logic/cardChoices';
import { PlayLayer, type CalloutCopy } from '../10-card-choices/PlayLayer';
import { ElimLayer, type ElimDraw } from '../18-eliminations/ElimLayer';
import { SevenPanel } from '../11-seven-split/SevenPanel';
import { BoardEffects, Bubbles, GiftRain, type BurstDraw, type GlowDraw, type MarkerDraw, type WordDraw } from '../12-kills-and-home/Effects';
import type { Bubble } from '../../logic/killMarkers';
import { boardScale, HOLE_SIZE } from '../../logic/boardLayout';
import { PassButton, PassNote } from '../14-pass-phase/PassParts';
import { NotBuilt } from '../NotBuilt';
import { NewRoundBanner } from './NewRoundBanner';
import './game-board.css';

export type BoardMode = 'human' | 'open' | 'autoplay';

export interface GameBoardViewProps {
  mode: BoardMode;
  theme: ThemeId;
  n: number;
  viewer: number;
  seats: readonly SeatInfo[];
  marbles: SeatView['marbles'];
  slots: Readonly<Record<string, BaseSlot>>;
  trail: readonly TrailSpot[];
  centre: { card: Pick<EngineCard, 'rank'>; color: Color } | null;
  bar: Bar;
  pillTimer: { label: string; fraction: number } | null;
  startingNext: SeatTag | null;
  title: string;
  /** 13: burn / blockaded / fold title style. */
  titleKind?: 'normal' | 'burn' | 'blocked' | 'fold';
  /** 13: cards being folded (§14.3). */
  folding?: readonly EngineCard[] | null;
  /** 14 pass phase: the pick, the button, received-card colours and the private note. */
  pass?: {
    selected: string | null;
    /** Null outside the pick, so card taps fall through to card choices. */
    onCard: ((cardId: string) => void) | null;
    button: { label: string; to: SeatInfo; onPass(): void } | null;
    colorOf(cardId: string): Color | null;
    hidden: ReadonlySet<string>;
    /** The card a timeout passed (shown greyed, tagged "Passed"). */
    passed?: string | null;
    /** Pass phase, nothing picked: the heading flashes (spec pass-heading.md). */
    flash?: boolean;
    note: string | null;
  } | null;
  /** 13: tapping a card burns it (status discard). */
  onBurn?: ((cardId: string) => void) | null;
  box: Box;
  handTimer: number | null;
  leaving: boolean;
  placeholder: ScreenId | null;
  onBoardTap?(at: { x: number; y: number }): void;
  /** Marbles drawn somewhere else while they animate (a 7's walk, the fly-back arc). */
  walk?: Readonly<Record<string, { x: number; y: number }>>;
  /** 18: eliminations playing now, and the board marbles they stand in for. */
  elims?: readonly ElimDraw[];
  hidden?: ReadonlySet<string>;
  /** 09 new-round banner (Retro and Christmas): the round being dealt, or null. */
  banner?: number | null;
  /** 12 Kills & home effects. */
  fx?: BoardFx | null;
  /** The viewer's own turn: 10 Card choices (null while watching). */
  play?: PlayInput | null;
  onMenu(): void;
  onLeave(): void;
  onStay(): void;
  onPlaceholder(s: ScreenId | null): void;
  /** 15–17: the 💀, Chat, Moves, 🃏 Hands and 🚨 buttons; the open sheet is drawn over the board. */
  onSheet?(kind: SheetKind): void;
  sheet?: ReactNode;
  /** C-182: 🚨 greyed out once used this round. */
  alarmUsed?: boolean;
  /** 17 (gallery): the vote banner in the hand box, a passed-vote message in the bubble row, the red edge pulse. */
  vote?: { title: ReactNode; buttons: ReactNode } | null;
  bubbleExtra?: ReactNode;
  overlayExtra?: ReactNode;
}

export interface BoardFx {
  markers: MarkerDraw[];
  bursts: BurstDraw[];
  glows: GlowDraw[];
  words: WordDraw[];
  bubbles: (Bubble & { key: string })[];
  gifts: boolean;
}

export interface PlayInput {
  overlay: PlayOverlay;
  callouts: CalloutCopy[] | null;
  onCard(cardId: string): void;
  onCancel(): void;
  onDoNothing(): void;
  onCallout(c: CalloutCopy): void;
  /** A 7 chip (11 seven-split). */
  onStep(key: string): void;
}

/** Fixed snowflakes (no randomness in render). */
const SNOW: readonly [number, number, number, number][] = [
  [17, 3, 12.8, -3.8], [232, 5, 9.7, -11], [167, 5, 11, -13.5], [61, 4, 10.4, -1.2], [298, 3, 12.1, -7.7], [121, 4, 9.2, -5.4],
  [355, 5, 11.6, -9.9], [204, 3, 10.8, -2.6], [26, 5, 9.9, -12.3], [272, 4, 12.4, -6.1], [90, 3, 11.2, -8.8], [330, 4, 10.1, -4.4],
];

/** The sheets over the board (15 Chat, 16 Game info, 17 Collusion). */
export type SheetKind = 'kills' | 'moves' | 'hands' | 'chat' | 'collusion';

export function GameBoardView(p: GameBoardViewProps) {
  const { theme, seats, viewer } = p;
  const next = p.startingNext;
  const play = p.play ?? null;
  const sheetOr = (kind: SheetKind, fallback: ScreenId) => (p.onSheet ? p.onSheet(kind) : p.onPlaceholder(fallback));
  // Blake, 2026-12-05: on a short screen the board scales down to the room left, so the message row keeps its
  // full height between the turn bar and the board (boardScale).
  const wrapRef = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fit = () => setK(boardScale(el.clientHeight));
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="sp-screen gb" data-mode={p.mode}>
      {theme === 'christmas' ? (
        <>
          <div className="gb-art-layer" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasLights }} />
          <div className="gb-art-layer" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasTrees.join('') }} />
          <div className="gb-snow" aria-hidden="true">
            {SNOW.map(([x, r, dur, delay], i) => (
              <span key={i} style={{ left: x, width: r, height: r, animationDuration: `${dur}s`, animationDelay: `${delay}s` } as CSSProperties} />
            ))}
          </div>
        </>
      ) : null}

      <header className="gb-head">
        <button type="button" className="gb-menu" aria-label="Menu" onClick={p.onMenu}>
          <span className="gb-menu-chev" aria-hidden="true" />
          <span className="gb-menu-text">Menu</span>
        </button>
        {theme === 'retro' ? (
          <span className="gb-logo gb-logo-retro" aria-hidden="true">
            <span dangerouslySetInnerHTML={{ __html: BOARD_ART.retroMarquee }} />
            <span className="gb-logo-text">SPORBLES</span>
          </span>
        ) : theme === 'christmas' ? (
          <span className="gb-logo gb-logo-xmas" aria-hidden="true">
            <span dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasHat }} />
            Sporbles
          </span>
        ) : theme === 'regal' ? (
          <span className="gb-logo gb-logo-regal" aria-hidden="true">
            Sporbles
          </span>
        ) : null}
        {/* Blake, 2026-12-04: local games have no join code, so the top right stays empty. */}
        <span className="gb-code" />
      </header>

      <TurnBar bar={p.bar} timer={p.pillTimer} />
      <div className="gb-bubbles" aria-live="polite">
        {p.fx ? <Bubbles items={p.fx.bubbles} /> : null}
        {p.pass?.note ? <PassNote text={p.pass.note} /> : null}
        {p.bubbleExtra ?? null}
      </div>

      <div className="gb-board-wrap" ref={wrapRef} style={{ '--gb-k': k } as CSSProperties}>
        <Board
          view={{ settings: { playerCount: p.n } as SeatView['settings'], marbles: p.marbles }}
          viewer={viewer}
          seats={seats}
          slots={p.slots}
          trail={p.trail}
          centre={p.centre}
          onTap={p.onBoardTap}
          rings={play ? new Set(play.overlay.rings) : undefined}
          picked={play?.overlay.picked ?? null}
          walk={p.walk}
          hidden={p.hidden}
          overlay={
            <>
              {p.fx ? <BoardEffects h={HOLE_SIZE[p.n]!} markers={p.fx.markers} bursts={p.fx.bursts} glows={p.fx.glows} words={p.fx.words} /> : null}
              {p.elims?.length ? <ElimLayer items={p.elims} /> : null}
              {play ? <PlayLayer n={p.n} viewer={viewer} targets={play.overlay.targets} callouts={play.callouts} onCallout={play.onCallout} path={play.overlay.sevenPath} /> : null}
            </>
          }
        />
      </div>

      <div className="gb-row">
        <button type="button" className="gb-round gb-kills" aria-label="Kills this game" onClick={() => sheetOr('kills', '16-game-info')}>
          <span className="gb-round-face">💀</span>
          <span className="gb-round-cap" aria-hidden="true" />
        </button>
        <div className="gb-next">
          <span className="gb-snowcap gb-next-cap" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasSnowCap }} />
          <span className="gb-next-label">Starting next</span>
          {next ? (
            <>
              <Dot color={next.color} size={theme === 'christmas' ? 14 : theme === 'retro' ? 13 : 10} />
              <span className="gb-next-name">{next.name}</span>
            </>
          ) : null}
        </div>
        <button type="button" className="gb-round gb-chat" aria-label="Chat" onClick={() => sheetOr('chat', '15-chat')}>
          <span className="gb-round-face">
            <span className="gb-word">Chat </span>💬
          </span>
          <span className="gb-round-cap" aria-hidden="true" />
        </button>
        <button type="button" className="gb-round gb-moves" aria-label="Recent plays" onClick={() => sheetOr('moves', '16-game-info')}>
          <span className="gb-round-face">
            <span className="gb-word">Moves </span>
            <span className="gb-moves-icon" dangerouslySetInnerHTML={{ __html: theme === 'christmas' ? BOARD_ART.xmasMoves : theme === 'retro' ? BOARD_ART.retroMoves : theme === 'none' ? BOARD_ART.noneMoves : BOARD_ART.cleanMoves }} />
          </span>
          <span className="gb-round-cap" aria-hidden="true" />
        </button>
      </div>

      <HandBox
        title={play?.overlay.title ?? p.title}
        subtitle={play?.overlay.subtitle ?? null}
        box={p.box}
        color={seats[viewer]!.color}
        timer={p.handTimer}
        onCollusion={() => sheetOr('collusion', '17-collusion')}
        onHands={p.box.handsButton ? () => sheetOr('hands', '16-game-info') : null}
        alarmUsed={p.alarmUsed ?? false}
        vote={p.vote ?? null}
        selected={p.pass?.selected ?? play?.overlay.selectedCard ?? null}
        onCard={p.onBurn ?? p.pass?.onCard ?? (play ? play.onCard : null)}
        colorOf={p.pass?.colorOf ?? null}
        hidden={p.pass?.hidden ?? null}
        passed={p.pass?.passed ?? null}
        titleKind={p.titleKind ?? 'normal'}
        titleFlash={p.pass?.flash ?? false}
        folding={p.folding ?? null}
        onCancel={play?.overlay.cancel ? play.onCancel : null}
        onDoNothing={play?.overlay.doNothing ? play.onDoNothing : null}
      />

      {p.banner ? <NewRoundBanner theme={theme} round={p.banner} /> : null}
      {p.fx?.gifts ? <GiftRain theme={theme} /> : null}
      {p.pass?.button ? <PassButton label={p.pass.button.label} to={p.pass.button.to} onPass={p.pass.button.onPass} /> : null}
      {play?.overlay.panel ? <SevenPanel left={play.overlay.panel.left} keep={play.overlay.panel.keep} home={play.overlay.panel.home} onChip={play.onStep} /> : null}
      {p.leaving ? <Confirm title="Leave game?" danger="Leave game" safe="Stay" onDanger={p.onLeave} onSafe={p.onStay} /> : null}
      {p.sheet ?? null}
      {p.overlayExtra ?? null}
      {/* Blake, 2026-12-04: Step 6 screens open the placeholder over the running board. */}
      {p.placeholder ? (
        <div className="gb-placeholder">
          <NotBuilt screen={p.placeholder} onBack={() => p.onPlaceholder(null)} />
        </div>
      ) : null}
    </div>
  );
}
