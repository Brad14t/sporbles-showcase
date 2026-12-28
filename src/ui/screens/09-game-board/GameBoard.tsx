// 09 Game board (DESIGN-SPEC §6.D–F; phase-3-ui §3.3, §6). Every decision lives in ui/logic; this screen
// wires the session to the event queue and draws. Input arrives in Step 5; Step 4 watches bots play.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ScreenId } from '../../../app/screens';
import { useTheme } from '../../../app/theme/ThemeProvider';
import type { Card, ChatMessage, Clock, Color, Connection, EventBatch, GameEvent, GameSession, MovePreview, SeatView } from '../../../session/local/types';
import { connectionBanner, markOffline, offlineNote } from '../../logic/connection';
import { ConnectionOverlay, OfflineNote } from '../19-connection/ConnectionOverlay';

type GameLocation = MovePreview['marbles'][number]['to'];
import { baseSlots, HOLE_SIZE, marblePoints, trailSpots, type BaseSlot, type TrailSpot } from '../../logic/boardLayout';
import { playOverlay } from '../../logic/cardChoices';
import { calloutPoints, resolveTap, type Hit } from '../../logic/crowdedPicker';
import { buildMoveIndex, type MoveIndex } from '../../logic/moveIndex';
import { sevenBoard } from '../../logic/sevenPicker';
import { killsPlayed, sevenWalkPlan } from '../../logic/sevenWalk';
import { eliminationSpeed, eliminationTiming } from '../../logic/eliminationTiming';
import { buildElimination } from '../18-eliminations/animation';
import type { ElimDraw } from '../18-eliminations/ElimLayer';
import { basePoint, BOARD_SIZE, homePoint, spacePoint, type Point } from '../../logic/boardGeometry';
import { batchBubbles, effectWords, killWordCount, markersAfter, rainDuration, wordDuration, wordKind, type Bubble, type KillMarkerSpot } from '../../logic/killMarkers';
import type { BurstDraw, GlowDraw, WordDraw } from '../12-kills-and-home/Effects';
import { forcedBubbles } from '../../../app/insets';
import { initialTap, litMarbles, tap, type TapEvent, type TapState } from '../../logic/tapMachine';
import { burnTitle, foldTitle, handMode } from '../../logic/burn';
import { passButton, passNote, passPrompt, passReceived, passReceiver, passTitle } from '../../logic/passPhase';
import { targetPoint, type CalloutCopy } from '../10-card-choices/PlayLayer';
import { FLY_MS, FLYBACK_MS, FOLD_MS, KILL_PAUSE_MS, REDUCED_MS, STRIP_MS, WALK_MS } from '../../../shared/animation';
import { createEventQueue, inOrder } from '../../logic/eventQueue';
import { botNames } from '../../logic/botLine';
import { handBox, handTitle, markBots, timerFace, turnBar, type Pill } from '../../logic/turnBar';
import { GameBoardView, type BoardMode, type SheetKind } from './GameBoardView';
import { HandsSheet, KillsSheet, MovesSheet } from '../16-game-info/GameInfo';
import { ChatSheet } from '../15-chat/Chat';
import { CallSheet, PassedBubble, RedPulse, VoteBanner, VoteButtons } from '../17-collusion/Collusion';
import { initialVote, secondsLeft, showVote, voted, voteTaps, type VoteUi } from '../../logic/collusionVote';
import { addChat } from '../../logic/chat';
import { handsRows, killRanking, movesLog } from '../../logic/movesLog';

export type { BoardMode };


export interface GameBoardProps {
  session: GameSession;
  mode: BoardMode;
  /** Settings "Highlight last move" (DESIGN-SPEC §6.C). */
  lastMove: boolean;
  clock: Clock;
  /** online-bots §6.F, §6.D: an online game marks bot seats (🤖 on the pill, the Game info line). Local games leave it out. */
  markBots?: boolean;
  /** "Leave game" confirmed: the save stays for Rejoin (Q15). */
  onLeave(): void;
  /** Blake, 2026-12-04: until Step 7 builds 20, a finished game goes to the placeholder. */
  onGameOver(): void;
  /** Online (phase-4-online §5.4): the seat this phone plays. Local games leave it out (the one human seat). */
  viewerSeat?: number;
}


/** Who must act now: the open table turns the board to them (§3.3). */
function actingSeat(v: SeatView): number {
  if (v.phase === 'play') return v.turn.seat;
  if (v.phase === 'pass') {
    const s = v.round.passLocked.findIndex((locked, i) => !locked && !v.round.folded[i]);
    return s < 0 ? 0 : s;
  }
  return 0;
}

const ARC_STEPS = 12;
/** §6.F: bubbles 4.5 s; home effects stop after 5 s. */
const BUBBLE_MS = 4500;
const HOME_FX_MS = 5000;
/** Kill effects a 7 has shown mid-walk so far (count of kills, and the bubbles and words on screen for them). */
interface WalkFx {
  count: number;
  /** The kills shown so far, in walk order (final review I1). */
  played: unknown[];
  bubbles: (Bubble & { key: string })[];
  words: WordDraw[];
}
/** Dev geometry checks: the widest bubbles the board shows (a kill, a home, the longest custom chat). */
function sampleBubbles(count: number, seats: readonly { name: string; color: Color }[]): (Bubble & { key: string })[] {
  const lines: Pick<Bubble, 'text' | 'icon' | 'kind'>[] = [
    { text: "Killed Pip's marble", icon: '💀', kind: 'kill' },
    { text: 'Got a marble home! 2 / 4', icon: '🏠', kind: 'home' },
    // The longest custom chat (40 characters, Blake 2026-12-05): it wraps into the space kept above the bubbles.
    { text: 'That was a lucky 7 and you know it, Max!', icon: '', kind: 'chat' },
  ];
  return lines.slice(0, count).map((l, i) => ({ ...l, seat: i % seats.length, name: seats[i % seats.length]!.name, color: seats[i % seats.length]!.color, key: `dev${i}` }));
}
/** A marble colour's hex (the engine mixes colours); marble colours are the same in every theme. */
const marbleHex = (c: Color) =>
  (typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(`--sp-marble-${c.toLowerCase()}`).trim()) || '#888888';
const ownerOf = (marbleId: string) => Number(/^m(\d+)-/.exec(marbleId)?.[1] ?? 0);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** A point on the fly-back arc: a quadratic curve bowed away from the board's centre. */
function arcPoint(a: Point, b: Point, t: number): Point {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const c = BOARD_SIZE / 2;
  const d = Math.hypot(mx - c, my - c) || 1;
  const lift = Math.hypot(b.x - a.x, b.y - a.y) * 0.35;
  const cx = mx + ((mx - c) / d) * lift;
  const cy = my + ((my - c) / d) * lift;
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y };
}

const wait = (ms: number, skipped: Promise<void>) => Promise.race([new Promise<void>((r) => setTimeout(r, ms)), skipped]);
const moved = (a: SeatView, b: SeatView) => a.marbles.some((m, i) => JSON.stringify(m.loc) !== JSON.stringify(b.marbles[i]?.loc));

export function GameBoard({ session, mode: requested, lastMove, clock, onLeave, onGameOver, viewerSeat, markBots: showBots = false }: GameBoardProps) {
  // The open table and autoplay are dev-only (phase-3-ui §3.3); a production build is always the human's board, and
  // the dev modes are folded away at build time (R4 item 6).
  const mode: BoardMode = import.meta.env.DEV ? requested : 'human';
  const { theme } = useTheme();
  const seats = useMemo(() => session.seats(), [session]);
  const humanSeat = viewerSeat ?? seats.find((s) => s.controller === 'human')?.seat ?? 0;
  const viewerOf = (v: SeatView) => (mode === 'open' ? actingSeat(v) : humanSeat);

  const [shown, setShown] = useState(() => {
    const viewer = viewerOf(session.view(humanSeat));
    return { view: session.view(viewer), viewer };
  });
  const [slots, setSlots] = useState<Record<string, BaseSlot>>(() => baseSlots({}, shown.view.marbles));
  const [trail, setTrail] = useState<TrailSpot[]>([]);
  const [strip, setStrip] = useState<{ round: number; seat: number } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [placeholder, setPlaceholder] = useState<ScreenId | null>(null);
  // 15–17 sheets over the running board; the Moves log lists only plays the board has shown.
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [killsTab, setKillsTab] = useState<'kills' | 'deaths'>('kills');
  // A resumed game has shown everything before it (rejoin).
  const [shownSeq, setShownSeq] = useState(() => session.history(0).length);
  // 15 Chat (C-187): the last 5 messages; a message pops up as a bubble too (§6.F). Bots never chat.
  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  // 17 Collusion lives in the session (C-182: 🚨 used this round survives leave + rejoin).
  const [now, setNow] = useState(() => clock.now());
  // 19 Connection (§7.3): how long the link has been down. Local games never fire onConnection.
  const [link, setLink] = useState<{ c: Connection; since: number }>({ c: 'connected', since: 0 });
  useEffect(() => session.onConnection((c) => setLink((prev) => (c === 'connected' ? { c, since: 0 } : prev.c !== 'connected' ? { c, since: prev.since } : { c, since: clock.now() }))), [session, clock]);
  // Q9, §7.1 (Blake, 2026-12-07 online test): a seat going offline or coming back redraws its ⌛ pill.
  const [, setPresenceTick] = useState(0);
  useEffect(() => session.onPresence(() => setPresenceTick((n) => n + 1)), [session]);
  /** The event queue has drained: the shown board is the session's (input is blocked until then, §6). */
  const [idle, setIdle] = useState(true);
  const [tapState, setTapState] = useState<TapState>(initialTap);
  const [callouts, setCallouts] = useState<CalloutCopy[] | null>(null);
  // 12 Kills & home and the 7's walk (§6, §14.1, §14.4).
  const [walk, setWalk] = useState<Record<string, Point>>({});
  // 18: eliminations playing now, and the board marbles they stand in for.
  const [elims, setElims] = useState<ElimDraw[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [markers, setMarkers] = useState<KillMarkerSpot[]>([]);
  // Dev only: `?bubbles=3` shows three long sample bubbles that stay up (layout geometry checks).
  const [bubbles, setBubbles] = useState<(Bubble & { key: string })[]>(() => (import.meta.env.DEV ? sampleBubbles(forcedBubbles(window.location.search), seats) : []));
  /** A message bubble outside the event queue (chat, a collusion vote): newest right, at most 3, 4.5 s (§6.F). */
  const bubbleId = useRef(0);
  const pushBubble = useCallback((b: Bubble) => {
    const bb = { ...b, key: `m${++bubbleId.current}` };
    setBubbles((q) => [...q, bb].slice(-3));
    setTimeout(() => setBubbles((q) => q.filter((x) => x !== bb)), BUBBLE_MS);
  }, []);
  useEffect(
    () =>
      session.onChat((m) => {
        setChatLog((l) => addChat(l, m));
        pushBubble({ seat: m.seat, name: seats[m.seat]!.name, color: seats[m.seat]!.color, text: m.text, icon: '', kind: 'chat' });
      }),
    [session, seats, pushBubble],
  );
  // 17 Collusion vote (R-15.4, §8.2): every phone shows the open vote; a phone that reconnected asks the session for it.
  const [vote, setVote] = useState<VoteUi>(() => {
    const o = session.openCollusion?.() ?? null;
    const u = o ? showVote(initialVote(), o) : initialVote();
    return o && session.collusionVoted?.() ? voted(u) : u;
  });
  useEffect(
    () =>
      session.onCollusion((c) => {
        setVote((u) => showVote(u, c));
        if (c.kind === 'open' && c.starter !== humanSeat) pushBubble({ seat: c.starter, name: seats[c.starter]!.name, color: seats[c.starter]!.color, text: 'Started a collusion vote', icon: '🚨', kind: 'chat' });
      }),
    [session, seats, humanSeat, pushBubble],
  );
  // C-183: the red message stays up for as long as a bubble does.
  useEffect(() => {
    if (vote.passed === null) return;
    const id = setTimeout(() => setVote(initialVote()), BUBBLE_MS);
    return () => clearTimeout(id);
  }, [vote.passed]);
  const [bursts, setBursts] = useState<BurstDraw[]>([]);
  const [glows, setGlows] = useState<GlowDraw[]>([]);
  const [words, setWords] = useState<WordDraw[]>([]);
  const [gifts, setGifts] = useState(false);
  /** §14.3: the viewer's hand while it folds. */
  const [folding, setFolding] = useState<Card[] | null>(null);
  // 14 pass phase: the viewer's pick, the card it received (sender's colour), a timed-out pick, the private note.
  const [passPick, setPassPick] = useState<string | null>(null);
  const [received, setReceived] = useState<{ cardId: string; color: Color } | null>(null);
  const [passTimedOut, setPassTimedOut] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const queueRef = useRef<ReturnType<typeof createEventQueue> | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    /** Each batch's board, taken when the session sent it (the session moves on while animations play). */
    // What the board shows, tracked here as each batch plays (React state lags a render behind; Final review I1).
    let current = shown;
    let currentSlots = slots;
    let markersRef: KillMarkerSpot[] = [];
    let fxId = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const snaps = new Map<number, { view: SeatView; viewer: number }>();

    const play = async (e: GameEvent, skipped: Promise<void>) => {
      if (e.type === 'roundStart') {
        setReceived(null);
        setPassTimedOut(false);
        setStrip({ round: e.number, seat: current.view.round.leader });
        await wait(STRIP_MS, skipped);
        setStrip(null);
      }
      // Kills, home, burn, fold and pass effects arrive in Step 5 (12–14); they play instantly for now.
    };

    const onBatch = async (b: EventBatch, skipped: Promise<void>) => {
      const snap = snaps.get(b.seq);
      snaps.delete(b.seq);
      if (!snap) return;
      let skip = false;
      void skipped.then(() => (skip = true));
      const before = current.view;
      const n = before.settings.playerCount;
      const at = (loc: GameLocation, owner: number, slot: BaseSlot = 0) =>
        loc.kind === 'track' ? spacePoint(n, loc.index, snap.viewer) : loc.kind === 'home' ? homePoint(n, owner, loc.slot, snap.viewer) : basePoint(n, owner, slot, snap.viewer);
      const p = b.action.kind === 'move' ? session.preview(b.seat, b.action.move, before) : null;
      if (b.action.kind === 'move') {
        // The trail is drawn from the board the move was played on (preview on the earlier view).
        setTrail(trailSpots(p, b.action.move));
      }
      const kills = b.events.filter((e): e is Extract<GameEvent, { type: 'kill' }> => e.type === 'kill');
      // §14.4: a 7 walks spot by spot, 140 ms a spot; other cards fly straight. Blake, 2026-12-05: each kill plays
      // when the walker reaches the victim's space (fly-back, marker, bubble, word), the walk pauses briefly, then
      // goes on while the victim flies back. Later parts of a split the same.
      const walkFx: WalkFx = { count: 0, played: [], bubbles: [], words: [] };
      const flights: Promise<void>[] = [];
      const slotsAfter = baseSlots(currentSlots, snap.view.marbles);
      // 18 (R-15.1, C-178): an elimination plays in place of the kill's fly-back. §6.F: a move that eliminates
      // walks 140 ms a space like a 7; ranged ones fire before the marble moves, Anvil and Blade from 1 space short.
      const eliminates = kills.some((k) => k.eliminated);
      const speed = eliminationSpeed(before);
      let elimCount = 0;
      const eliminate = async (k: Extract<GameEvent, { type: 'kill' }>, from: Point, effectsAt: () => void) => {
        const type = k.eliminationType!;
        const second = ++elimCount > 1; // C-179: a 7's 2nd elimination skips its wind-up
        const timing = eliminationTiming(type, { speed, second, reduced: reduce });
        const H = at({ kind: 'base' }, k.victimSeat, slotsAfter[k.marbleId] ?? 0);
        const built = buildElimination({
          id: `el${snap.view.turn.number}x${b.seq}x${elimCount}`,
          type, theme: themeRef.current, A: from, V: spacePoint(n, k.index, snap.viewer), H,
          attacker: marbleHex(seats[ownerOf(k.attackerMarbleId)]!.color), victim: marbleHex(seats[k.victimSeat]!.color),
          reduced: reduce, startAt: timing.startAt, speed,
        });
        const draw = { key: built.css.slice(12, 40) + elimCount, css: built.css, html: built.html };
        const ids = [k.marbleId, ...(reduce ? [] : [k.attackerMarbleId])];
        setHidden((h) => new Set([...h, ...ids]));
        setElims((q) => [...q, draw]);
        // The bubble (and marker) come with the comic word (§6.F).
        await wait(Math.max(0, (built.wordAt - timing.startAt) * speed), skipped);
        effectsAt();
        await wait(Math.max(0, built.shownMs - (built.wordAt - timing.startAt) * speed), skipped);
        setWalk((w) => ({ ...w, [k.marbleId]: H }));
        setElims((q) => q.filter((x) => x !== draw));
        setHidden((h) => new Set([...h].filter((id) => !ids.includes(id))));
      };
      if (!reduce && p && b.action.kind === 'move' && (b.action.move.type === 'split7' || eliminates)) {
        // Where each marble stands as the walk goes (ranged eliminations fire from there).
        const pos = marblePoints({ settings: before.settings, marbles: before.marbles }, snap.viewer, currentSlots);
        for (const x of sevenWalkPlan(p.marbles, kills)) {
          if (skip) break;
          if (x.kind === 'step') {
            const pt = at(x.loc, ownerOf(x.marbleId));
            pos.set(x.marbleId, pt);
            setWalk((w) => ({ ...w, [x.marbleId]: pt }));
            await wait(WALK_MS, skipped);
            continue;
          }
          const k = x.kill;
          walkFx.count++;
          walkFx.played.push(k);
          const played = [...walkFx.played];
          if (k.eliminated && k.eliminationType !== null) {
            // Blake, 2026-12-05: eliminations on a 7 play at their point in the walk too.
            await eliminate(k, pos.get(k.attackerMarbleId) ?? spacePoint(n, k.index, snap.viewer), () => showWalkKills(b, before, walkFx, played));
            continue;
          }
          showWalkKills(b, before, walkFx, played);
          flights.push(flyBack(k.marbleId, spacePoint(n, k.index, snap.viewer), at({ kind: 'base' }, k.victimSeat, slotsAfter[k.marbleId] ?? 0), skipped));
          await wait(KILL_PAUSE_MS, skipped);
        }
        await Promise.all(flights);
      } else if (reduce && eliminates && !skip) {
        // Reduce Motion (§6.F): no walk or effect; each victim fades out on its space and in at base.
        for (const k of kills) {
          if (skip) break;
          walkFx.count++;
          walkFx.played.push(k);
          const played = [...walkFx.played];
          if (k.eliminated && k.eliminationType !== null) await eliminate(k, spacePoint(n, k.index, snap.viewer), () => showWalkKills(b, before, walkFx, played));
          else showWalkKills(b, before, walkFx, played);
        }
      }
      const later = kills.slice(walkFx.count).filter((k) => !(reduce && k.eliminated));
      // R-6.3 / §14.3: the viewer's own fold plays the flip and dissolve on the hand it had.
      const foldedHand = b.events.some((e) => e.type === 'fold' && e.seat === snap.viewer) ? before.hands[snap.viewer] : null;
      currentSlots = baseSlots(currentSlots, snap.view.marbles);
      current = { view: snap.view, viewer: snap.viewer };
      setSlots(currentSlots);
      // Q11: a killed marble flies back to base in an arc lasting 0.9 s; it starts where it died.
      const arcs = !reduce && !skip ? later.map((k) => ({ id: k.marbleId, from: spacePoint(n, k.index, snap.viewer), to: at({ kind: 'base' }, k.victimSeat, currentSlots[k.marbleId] ?? 0) })) : [];
      setWalk(Object.fromEntries(arcs.map((a) => [a.id, a.from])));
      setShown(current);
      setShownSeq(b.seq);
      playEffects(b, current.view, before, walkFx);
      if (Array.isArray(foldedHand) && foldedHand.length) {
        setFolding(foldedHand);
        await wait(reduce ? 600 : FOLD_MS, skipped);
        setFolding(null);
      }
      if (arcs.length) {
        await wait(FLY_MS, skipped);
        for (let i = 1; i <= ARC_STEPS && !skip; i++) {
          const t = i / ARC_STEPS;
          setWalk(Object.fromEntries(arcs.map((a) => [a.id, arcPoint(a.from, a.to, t)])));
          await wait(FLYBACK_MS / ARC_STEPS, skipped);
        }
        setWalk({});
      } else {
        setWalk({});
        if (moved(before, snap.view)) await wait(reduce ? REDUCED_MS : FLY_MS, skipped);
      }
    };

    /** A killed marble's 0.9 s arc to its base slot (Q11); it stays drawn there until the batch's board is shown. */
    const flyBack = async (id: string, from: Point, to: Point, skipped: Promise<void>) => {
      let skip = false;
      void skipped.then(() => (skip = true));
      setWalk((w) => ({ ...w, [id]: from }));
      for (let i = 1; i <= ARC_STEPS && !skip; i++) {
        await wait(FLYBACK_MS / ARC_STEPS, skipped);
        setWalk((w) => ({ ...w, [id]: arcPoint(from, to, i / ARC_STEPS) }));
      }
      setWalk((w) => ({ ...w, [id]: to }));
    };

    /** The kill effects for the first `fx.count` kills of a 7, shown mid-walk; they replace the previous ones. */
    const showWalkKills = (b: EventBatch, before: SeatView, fx: WalkFx, played: readonly unknown[]) => {
      const part = killsPlayed(b, played);
      markersRef = markersAfter(markersRef, part);
      setMarkers(markersRef);
      const stamp = ++fxId;
      const old = { bubbles: fx.bubbles, words: fx.words };
      fx.bubbles = batchBubbles(part, seats, before.marbles).map((x, i) => ({ ...x, key: `wb${stamp}-${i}` }));
      setBubbles((q) => [...q.filter((x) => !old.bubbles.includes(x)), ...fx.bubbles].slice(-3));
      const nb = fx.bubbles;
      timers.push(setTimeout(() => setBubbles((q) => q.filter((x) => !nb.includes(x))), BUBBLE_MS));
      const n = before.settings.playerCount;
      const k = part.events.filter((e): e is Extract<GameEvent, { type: 'kill' }> => e.type === 'kill').at(-1)!;
      const spot = spacePoint(n, k.index, current.viewer);
      fx.words = effectWords(themeRef.current, { kills: killWordCount(part.events), homes: 0, allHome: false }).map((text, i) => ({
        key: `ww${stamp}-${i}`,
        text,
        kind: wordKind(text),
        color: null,
        at: { x: BOARD_SIZE / 2, y: clamp(spot.y + i * 44, 60, BOARD_SIZE - 60) },
      }));
      setWords((q) => [...q.filter((x) => !old.words.includes(x)), ...fx.words]);
      const nw = fx.words;
      timers.push(setTimeout(() => setWords((q) => q.filter((x) => !nw.includes(x))), Math.max(0, ...nw.map((w) => wordDuration(themeRef.current, w.kind)))));
    };

    /** 12: markers, bubbles, home bursts, all-home glow and the theme's words for one batch; 14: the trade. */
    const playEffects = (b: EventBatch, v: SeatView, before: SeatView, walkFx: WalkFx) => {
      // A 7 whose kills all played mid-walk: only the rest (homes) here. If the walk was skipped part-way, the
      // mid-walk kill effects are replaced by the batch's full ones.
      const allKills = b.events.filter((e) => e.type === 'kill').length;
      const killsDone = walkFx.count > 0 && walkFx.count === allKills;
      if (walkFx.count > 0 && !killsDone) {
        setBubbles((q) => q.filter((x) => !walkFx.bubbles.includes(x)));
        setWords((q) => q.filter((x) => !walkFx.words.includes(x)));
      }
      const fxBatch = killsDone ? { ...b, events: b.events.filter((e) => e.type !== 'kill') } : b;
      const me = current.viewer;
      if (b.action.kind === 'timeout' && b.seat === me && b.events.some((e) => e.type === 'pass')) setPassTimedOut(true);
      const rankOf = (id: string) => (Array.isArray(v.hands[me]) ? v.hands[me].find((c) => c.id === id)?.rank : undefined) ?? '?';
      const got = passReceived(b.events, me, seats, (id) => rankOf(id) as Card['rank']);
      if (got) {
        setReceived({ cardId: got.cardId, color: got.color });
        const bb = { ...got.bubble, key: `p${++fxId}` };
        setBubbles((q) => [...q, bb].slice(-3));
        timers.push(setTimeout(() => setBubbles((q) => q.filter((x) => x !== bb)), BUBBLE_MS));
      }
      const sentRank = (id: string) => (Array.isArray(before.hands[me]) ? before.hands[me].find((c) => c.id === id)?.rank : undefined) ?? '?';
      const n2 = passNote(b.events, me, seats, (id) => sentRank(id) as Card['rank']);
      if (n2) {
        setNote(n2);
        timers.push(setTimeout(() => setNote(null), BUBBLE_MS));
      }
      const n = v.settings.playerCount;
      if (!killsDone) {
        markersRef = markersAfter(markersRef, b);
        setMarkers(markersRef);
      }
      const stamp = ++fxId;
      const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
      const bubbles = batchBubbles(fxBatch, seats, v.marbles).map((x, i) => ({ ...x, key: `b${stamp}-${i}` }));
      if (bubbles.length) {
        setBubbles((q) => [...q, ...bubbles].slice(-3));
        later(BUBBLE_MS, () => setBubbles((q) => q.filter((x) => !bubbles.includes(x))));
      }
      const homes = b.events.filter((e): e is Extract<GameEvent, { type: 'enterHome' }> => e.type === 'enterHome');
      const bursts = homes.flatMap((h, i) => {
        const m = v.marbles.find((x) => x.id === h.marbleId);
        if (!m || m.loc.kind !== 'home') return [];
        return [{ key: `h${stamp}-${i}`, at: homePoint(n, m.owner, m.loc.slot, current.viewer), color: seats[m.owner]!.color }];
      });
      const done = [...new Set(homes.map((h) => ownerOf(h.marbleId)))].filter((o) => v.marbles.filter((m) => m.owner === o && m.loc.kind === 'home').length === 4);
      const glows = done.flatMap((o) =>
        v.marbles.filter((m) => m.owner === o && m.loc.kind === 'home').map((m) => ({ key: `g${stamp}-${m.id}`, at: homePoint(n, o, (m.loc as { slot: 1 | 2 | 3 | 4 }).slot, current.viewer), color: seats[o]!.color })),
      );
      if (bursts.length || glows.length) {
        setBursts((q) => [...q, ...bursts]);
        setGlows((q) => [...q, ...glows]);
        later(HOME_FX_MS, () => {
          setBursts((q) => q.filter((x) => !bursts.includes(x)));
          setGlows((q) => q.filter((x) => !glows.includes(x)));
        });
      }
      const kills = fxBatch.events.filter((e): e is Extract<GameEvent, { type: 'kill' }> => e.type === 'kill');
      const texts = effectWords(themeRef.current, { kills: killWordCount(kills), homes: homes.length, allHome: done.length > 0 });
      if (texts.length) {
        const spot = kills[0] ? spacePoint(n, kills[0].index, current.viewer) : bursts[0]?.at ?? { x: BOARD_SIZE / 2, y: BOARD_SIZE / 2 };
        const homeColor = bursts[0]?.color ?? null;
        const words = texts.map((text, i) => ({ key: `w${stamp}-${i}`, text, kind: wordKind(text), color: wordKind(text) === 'kill' || wordKind(text) === 'double' ? null : homeColor, at: wordKind(text) === 'allhome' ? { x: BOARD_SIZE / 2, y: BOARD_SIZE / 2 } : { x: BOARD_SIZE / 2, y: clamp(spot.y + i * 44, 60, BOARD_SIZE - 60) } }));
        setWords((q) => [...q, ...words]);
        later(Math.max(...words.map((w) => wordDuration(themeRef.current, w.kind))), () => setWords((q) => q.filter((x) => !words.includes(x))));
      }
      if (done.length && (themeRef.current === 'christmas' || themeRef.current === 'regal')) {
        setGifts(true);
        later(rainDuration(themeRef.current), () => setGifts(false));
      }
    };

    // One batch at a time on the board, even when a tap skips one that is still unwinding (Blake's online test, 2026-12-07).
    const queue = createEventQueue(play, { onBatch: inOrder(onBatch) });
    queueRef.current = queue;
    const off = session.subscribe((b) => {
      setIdle(false);
      const viewer = viewerOf(session.view(humanSeat));
      snaps.set(b.seq, { view: session.view(viewer), viewer });
      queue.push(b);
    });
    const offIdle = queue.onIdle(() => {
      setIdle(true);
      if (session.view(humanSeat).phase === 'over') onGameOver();
      else session.idle();
    });
    // iOS freezes timers while the app is in the background: catch up on return (C-163).
    const onVisible = () => document.visibilityState === 'visible' && session.resync();
    document.addEventListener('visibilitychange', onVisible);
    if (session.view(humanSeat).phase === 'over') onGameOver();
    else session.idle();
    return () => {
      off();
      offIdle();
      document.removeEventListener('visibilitychange', onVisible);
      timers.forEach(clearTimeout);
      session.stop();
    };
    // The session and mode are fixed for the life of this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // The countdown redraws 4× a second while TURN_TIMER is ON.
  const timerMs = shown.view.settings.turnTimerSeconds === null ? null : shown.view.settings.turnTimerSeconds * 1000;
  const linkDown = link.c !== 'connected';
  const voteOpen = vote.open !== null;
  useEffect(() => {
    if (timerMs === null && !linkDown && !voteOpen) return;
    const id = setInterval(() => setNow(clock.now()), 250);
    return () => clearInterval(id);
  }, [timerMs, linkDown, voteOpen, clock]);

  const v = shown.view;
  const viewer = shown.viewer;

  // 10 Card choices: on the viewer's own turn, once the queue has drained (R-6.4.3, R-6.4.4).
  const myTurn = mode !== 'autoplay' && idle && v.phase === 'play' && !v.result && v.turn.seat === viewer;
  const index: MoveIndex | null = useMemo(
    () => (myTurn ? buildMoveIndex(session.legalMoves(viewer), (m) => session.preview(viewer, m)) : null),
    // A new board or a new turn rebuilds it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myTurn, v, viewer, session],
  );
  useEffect(() => {
    setTapState(initialTap());
    setCallouts(null);
  }, [index]);
  const handById = useMemo(() => new Map((Array.isArray(v.hands[viewer]) ? v.hands[viewer] : []).map((c) => [c.id, c])), [v, viewer]);
  // Built once per selection (the 7 path previews every legal part), not on each redraw — the timer redraws 4× a second (R3).
  const overlay = useMemo(
    () => (index ? playOverlay(tapState, index, (id) => handById.get(id)!.rank, (seat) => seats[seat]!.name) : null),
    [index, tapState, handById, seats],
  );

  const dispatch = (ev: TapEvent) => {
    if (!index) return;
    const r = tap(tapState, ev, index);
    setTapState(r.state);
    setCallouts(null);
    const move = r.play;
    if (move) queueRef.current?.tap(() => session.act(viewer, { kind: 'move', move }));
  };
  // R-10.7: while a 7 is split, the parts chosen so far are drawn already moved (11 seven-split-parts).
  const shownMarbles = index && tapState.kind === 'seven' && tapState.parts.length ? sevenBoard(v.marbles, index.legal, tapState.cardId, tapState.parts, index.preview) : v.marbles;
  const shownSlots = shownMarbles === v.marbles ? slots : baseSlots(slots, shownMarbles);
  const n = v.settings.playerCount;
  const onBoardTap = (at: { x: number; y: number }) => {
    const q = queueRef.current;
    if (q?.busy()) return q.skipCurrent();
    if (!index || !overlay || tapState.kind === 'idle') return;
    if (callouts) return setCallouts(null);
    const points = marblePoints({ settings: v.settings, marbles: shownMarbles }, viewer, shownSlots);
    const e = index.card(tapState.cardId);
    const movable = tapState.kind === 'seven' ? overlay.rings.concat(litMarbles(tapState, index)) : (e?.marbles ?? []);
    const hits: Hit[] = [
      ...overlay.targets.map((t): Hit => ({ id: t.key, kind: 'target', spot: { id: t.key, loc: t.loc, homeOwner: t.homeOwner }, point: targetPoint(n, viewer, t) })),
      ...[...new Set(movable)].map((id): Hit => {
        const m = shownMarbles.find((x) => x.id === id)!;
        return { id, kind: 'marble', spot: { id, loc: m.loc, homeOwner: m.loc.kind === 'home' ? m.owner : null }, point: points.get(id)! };
      }),
    ];
    // C-181: the marked kill spot confirms on the board, even inside a crowd (R3: it reopened the callout).
    const marked = tapState.kind === 'confirmKill' ? tapState.target : tapState.kind === 'seven' ? tapState.marked : null;
    const r = resolveTap(at, hits, n, marked);
    if (r.kind === 'none') return dispatch({ kind: 'elsewhere' });
    if (r.kind === 'one') return dispatch({ kind: r.hit.kind, id: r.hit.id });
    // A 7's step numbers run along consecutive spaces and are numbered: the nearest one is the tap (no callout).
    if (tapState.kind === 'seven' && r.hits[0]!.kind === 'target') return dispatch({ kind: 'target', id: r.hits[0]!.id });
    // DESIGN-SPEC §14.2: close marbles or spots open enlarged copies.
    const at2 = calloutPoints(r.hits.map((h) => h.point));
    setCallouts(
      r.hits.map((h, i) => {
        const t = overlay.targets.find((x) => x.key === h.id);
        const owner = h.kind === 'marble' ? v.marbles.find((x) => x.id === h.id)!.owner : null;
        return { id: h.id, kind: h.kind, from: h.point, at: at2[i]!, color: owner === null ? null : seats[owner]!.color, label: t ? (t.kill ? (t.marked ? 'confirm kill?' : 'kill?') : t.label) : null, kill: t?.kill ?? false };
      }),
    );
  };
  const rawBar = turnBar(v, seats, viewer);
  // §7.1 (C-164, C-165): a seat with no connection shows dashed with a ⌛; Presence never changes the game.
  const withBots = <P extends Pill | null>(p: P): P => (showBots ? markBots(p, seats) as P : p);
  const bar = rawBar.kind === 'pills' ? { ...rawBar, previous: withBots(markOffline(rawBar.previous, session.presence)), current: withBots(markOffline(rawBar.current, session.presence)!), next: withBots(markOffline(rawBar.next, session.presence)) } : rawBar;
  const shownBar = strip ? { kind: 'strip' as const, round: strip.round, starter: { seat: strip.seat, name: seats[strip.seat]!.name, color: seats[strip.seat]!.color } } : bar;
  const actor = v.phase === 'play' ? v.turn.seat : null;
  const actorDeadline = actor === null ? null : session.deadline(actor);
  // C-174: in the pass phase the strip shows the viewer's own pick timer.
  const passDeadline = timerMs !== null && v.phase === 'pass' && !v.round.passLocked[viewer] ? session.deadline(viewer) : null;
  const pillTimer = timerMs !== null && actorDeadline !== null ? timerFace(actorDeadline - now, timerMs) : timerMs !== null && passDeadline !== null ? timerFace(passDeadline - now, timerMs) : null;
  const myDeadline = timerMs !== null ? session.deadline(viewer) : null;
  const handTimer = timerMs !== null && myDeadline !== null ? timerFace(myDeadline - now, timerMs).fraction : null;
  const box = useMemo(() => handBox(v, viewer, session.legalMoves(viewer)), [v, viewer, session]);
  // 13: burning (no legal move) and folding (R-6.3, R-6.4.1, Q14).
  const status = idle && v.phase === 'play' && !v.result && v.turn.seat === viewer && mode !== 'autoplay' ? session.status(viewer) : null;
  const hm = handMode(v, viewer, status, status === 'discard' ? session.noMoveReason(viewer) : null, []);
  const burning = hm?.kind === 'burn';
  // 14 pass phase (R-6.2.1): the viewer picks a card, then waits for the trade.
  const passing = idle && mode !== 'autoplay' && v.phase === 'pass' && !v.result && !v.round.passLocked[viewer];
  const pTitle = passTitle(v, viewer, seats, passTimedOut);
  const title = strip ? 'Dealing.' : pTitle !== null ? pTitle : folding || hm?.kind === 'fold' ? foldTitle(theme) : hm?.kind === 'burn' ? burnTitle(theme, hm.reason) : handTitle(v, seats, viewer);
  const titleKind = strip ? 'normal' : folding || hm?.kind === 'fold' ? 'fold' : hm?.kind === 'burn' ? (hm.reason === 'blockaded' ? 'blocked' : 'burn') : 'normal';
  const lastSeat = v.round.lastActor;
  const top = v.played[v.played.length - 1];
  const centre = lastSeat !== null && top ? { card: top, color: seats[lastSeat]!.color } : null;
  const next = bar.startingNext;
  const banner = connectionBanner(link.c, linkDown ? now - link.since : 0);
  const actorGone = bar.kind === 'pills' && bar.current.offline === true && !bar.current.you ? bar.current.name : null;
  const goneNote = actorGone === null ? null : offlineNote(actorGone, timerMs !== null);

  return (
    <GameBoardView
      mode={mode}
      theme={theme}
      n={v.settings.playerCount}
      viewer={viewer}
      seats={seats}
      marbles={shownMarbles}
      slots={shownSlots}
      walk={walk}
      elims={elims}
      hidden={hidden}
      fx={{
        markers: markers.map((m, i) => {
          const p = spacePoint(v.settings.playerCount, m.index, viewer);
          const c = BOARD_SIZE / 2;
          const d = Math.hypot(p.x - c, p.y - c) || 1;
          const off = m.outside ? HOLE_SIZE[v.settings.playerCount]! * 1.15 : 0;
          return { key: `k${i}-${m.index}`, at: { x: p.x + ((p.x - c) / d) * off, y: p.y + ((p.y - c) / d) * off }, color: seats[m.victim]!.color };
        }),
        bursts,
        glows,
        words,
        bubbles,
        gifts,
      }}
      trail={lastMove ? trail : []}
      centre={centre}
      bar={shownBar}
      pillTimer={pillTimer}
      startingNext={next}
      title={title}
      box={box}
      handTimer={handTimer}
      leaving={leaving}
      placeholder={placeholder}
      onBoardTap={onBoardTap}
      banner={strip ? strip.round : null}
      titleKind={titleKind}
      folding={folding}
      pass={
        v.phase === 'pass' || received
          ? {
              selected: passing ? passPick : null,
              onCard: passing ? (id: string) => setPassPick((x) => (x === id ? null : id)) : null,
              button:
                passing && passPick && handById.get(passPick)
                  ? {
                      ...passButton(handById.get(passPick)!.rank, seats[passReceiver(v, viewer)]!),
                      onPass: () => {
                        const id = passPick;
                        setPassPick(null);
                        queueRef.current?.tap(() => session.act(viewer, { kind: 'pass', cardId: id }));
                      },
                    }
                  : null,
              colorOf: (id) => (received && received.cardId === id ? received.color : null),
              // 14: a pick waits off the hand (pass-waiting); a timed-out pick stays, tagged "Passed" (pass-timeout).
              hidden: new Set(v.phase === 'pass' && v.round.myPass && !passTimedOut ? [v.round.myPass] : []),
              passed: v.phase === 'pass' && passTimedOut ? v.round.myPass : null,
              flash: passing && passPrompt(v, viewer, passPick),
              note,
            }
          : note
            ? { selected: null, onCard: null, button: null, colorOf: () => null, hidden: new Set(), note }
            : null
      }
      onBurn={burning ? (cardId) => queueRef.current?.tap(() => session.act(viewer, { kind: 'discard', cardId })) : null}
      play={
        overlay && !burning
          ? {
              overlay,
              callouts,
              onCard: (id) => dispatch({ kind: 'card', id }),
              onCancel: () => dispatch({ kind: 'cancel' }),
              onDoNothing: () => dispatch({ kind: 'doNothing' }),
              onCallout: (c) => dispatch({ kind: c.kind, id: c.id }),
              onStep: (key) => dispatch({ kind: 'target', id: key }),
            }
          : null
      }
      vote={
        vote.open
          ? {
              title: <VoteBanner seats={seats} accused={vote.open.accused} />,
              buttons: <VoteButtons seconds={secondsLeft(vote.open.deadline, now)} {...voteTaps(vote, viewer, (yes) => session.vote(viewer, yes), () => setVote(voted))} />,
            }
          : null
      }
      bubbleExtra={vote.passed ? <PassedBubble seats={seats} accused={vote.passed} /> : null}
      overlayExtra={
        <>
          {vote.passed ? <RedPulse /> : null}
          {goneNote ? <OfflineNote text={goneNote} /> : null}
          {banner !== 'none' ? <ConnectionOverlay kind={banner} theme={theme} onRetry={() => session.resync()} onMenu={onLeave} /> : null}
        </>
      }
      onMenu={() => setLeaving(true)}
      onLeave={() => {
        setLeaving(false);
        onLeave();
      }}
      onStay={() => setLeaving(false)}
      onPlaceholder={setPlaceholder}
      onSheet={(kind) => (kind === 'collusion' && session.collusionUsed(viewer) ? undefined : setSheet(kind))}
      alarmUsed={session.collusionUsed(viewer)}
      sheet={
        sheet === 'kills' ? <KillsSheet rows={killRanking(v.stats, seats, killsTab)} tab={killsTab} onTab={setKillsTab} onClose={() => setSheet(null)} bots={showBots ? botNames(seats) : []} />
        : sheet === 'moves' ? <MovesSheet rows={movesLog(session.history(viewer).filter((e) => e.seq <= shownSeq), seats, viewer)} onClose={() => setSheet(null)} />
        : sheet === 'hands' ? <HandsSheet rows={handsRows(v, seats, viewer) ?? []} onClose={() => setSheet(null)} />
        : sheet === 'chat' ? (
          <ChatSheet
            log={chatLog}
            seats={seats}
            onSend={(text) => {
              // Blake, 2026-12-05: any send closes the sheet so the bubble shows on the board.
              session.chat(viewer, text);
              setSheet(null);
            }}
            onClose={() => setSheet(null)}
          />
        )
        : sheet === 'collusion' ? (
          <CallSheet
            seats={seats}
            viewer={viewer}
            onStart={(accused) => {
              // Blake, 2026-12-05: your "Started a collusion vote 🚨" bubble; the vote then ends silently (bots vote no).
              void session.startCollusion(viewer, accused).then((r) => {
                if (r.ok) pushBubble({ seat: viewer, name: seats[viewer]!.name, color: seats[viewer]!.color, text: 'Started a collusion vote', icon: '🚨', kind: 'chat' });
              });
              setSheet(null);
            }}
            onCancel={() => setSheet(null)}
          />
        )
        : null
      }
    />
  );
}
