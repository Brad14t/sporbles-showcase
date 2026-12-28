// LocalSession (phase-3-ui §3): wraps the engine for one phone, runs the Easy bots and the turn timer,
// filters events per seat and saves a replayable action log.
import { botRng } from '../../bots/easy';
import { decide } from '../../bots/decide';
import {
  eventsFor,
  listLegalMoves,
  noMoveReason,
  previewMove,
  turnStatus,
  viewFor,
  type State,
} from '../../engine/index';
import { createGameCore } from '../../shared/gameCore';
import { botWaitMs } from './botDriver';
import { createCollusionDriver } from './collusionDriver';
import { parseSavedGame } from './saved';
import { timerMs, type Due } from './timer';
import type {
  ChatMessage,
  EventBatch,
  GameEvent,
  GameMeta,
  LocalSession,
  LoggedAction,
  NoMoveReason,
  SavedGame,
  SaveSlot,
  SessionAction,
  SessionDeps,
  SessionInit,
} from './types';

/** True when this game's result counts toward the leaderboard (the record is still saved either way). C-184, R-12.5: bot games never count; dev games never count either (Blake, R1 item 9); nor one the host switched off (v1.1). */
export function countsOnLeaderboard(meta: GameMeta): boolean {
  return !meta.bot && !meta.dev && meta.counts !== false;
}

/** v1.1 spec §3.2: a game that would count but the host switched off (the phone tells it apart from a bot game). */
export function notCounted(meta: GameMeta): boolean {
  return !meta.bot && !meta.dev && meta.counts === false;
}

/**
 * §3.5: after every accepted action the game is saved, except once the engine has a result: a finished game has
 * nothing to rejoin, so the save goes at that moment, not when the board later goes idle (R4 item 4).
 */
export function saveOrClear(state: Pick<State, 'phase'>, saved: SavedGame, slot: Pick<SaveSlot, 'write' | 'clear'>): void {
  if (state.phase === 'over') slot.clear();
  else slot.write(saved);
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function build(init: SessionInit, deps: SessionDeps, replay: SavedGame['actions'], collusionSaved: SavedGame['collusion'] = null): LocalSession {
  const { clock } = deps;
  // R-6.4.4 / R-6.2.1: apply, rollback and the action log live in the shared core (also used by the server Room).
  const core = createGameCore({ settings: init.settings, seed: init.seed, state: null, draws: 0, log: [], start: init.start });
  // Dev near-end start (init.start): the dealt state is rewritten, so the game can't be rebuilt from its seed and is never saved.
  const listeners = new Set<(b: EventBatch) => void>();
  const chatListeners = new Set<(m: ChatMessage) => void>();
  const meta: GameMeta = { bot: init.seats.some((s) => s.controller === 'bot'), dev: init.dev };
  const humanSeat = init.seats.find((s) => s.controller === 'human')?.seat ?? 0;
  const botIndex = new Map(init.seats.filter((s) => s.controller === 'bot').map((s, i) => [s.seat, i]));
  const turnMs = timerMs(init.settings);
  const botLevel = init.botLevel ?? 'easy';

  // The saved game, kept up to date in place: each accepted action appends one entry (no O(n) rebuild).
  const saved: SavedGame = {
    version: 1,
    settings: init.settings,
    seed: init.seed,
    botSeed: init.botSeed,
    seats: init.seats,
    actions: [],
    bot: meta.bot,
    open: init.open,
    dev: init.dev,
    collusion: collusionSaved,
    botLevel,
  };
  const persist = () => {
    if (!init.start) saveOrClear(core.state(), saved, deps.slot);
  };
  // 17 Collusion (R-15.4, C-182, Q7): driven by the session clock; who used 🚨 this round is saved (rejoin keeps it).
  const collusion = createCollusionDriver({ seats: init.seats, clock, round: () => core.state().round.number, restore: collusionSaved });

  /** R-6.4.4: a refused action returns the engine's reason and changes nothing, rng included. */
  const apply = (seat: number, action: SessionAction): { ok: true; seq: number; events: EventBatch['events'] } | { ok: false; reason: string } => {
    const r = core.apply(seat, action);
    if (!r.ok) return r;
    saved.actions.push({ seat, action: r.entry.action });
    return { ok: true, seq: r.entry.seq, events: r.entry.events };
  };

  for (const { seat, action } of replay) {
    const r = apply(seat, action);
    if (!r.ok) throw new Error(`resume: saved action ${core.log().length + 1} was refused: ${r.reason}`);
  }

  // ---- Bots and the turn timer (bots-easy §6, phase-3-ui §3.4). Both start only once the UI is idle.
  let stopped = false;
  /** Pending bot decisions and running timers, by Due.key. */
  const botTimers = new Map<string, number>();
  const deadlines = new Map<string, { seat: number; at: number; id: number }>();

  const due = (): Due[] => core.due();

  /** Drops bot timers and deadlines whose decision is no longer due (someone acted). */
  const prune = () => {
    const live = new Set(due().map((d) => d.key));
    for (const [key, id] of botTimers) if (!live.has(key)) (clock.clearTimeout(id), botTimers.delete(key));
    for (const [key, d] of deadlines) if (!live.has(key)) (clock.clearTimeout(d.id), deadlines.delete(key));
  };

  const runBot = (d: Due) => {
    botTimers.delete(d.key);
    if (stopped || !due().some((x) => x.key === d.key)) return;
    const st0 = core.state();
    const moves = st0.phase === 'play' ? listLegalMoves(viewFor(st0, d.seat), d.seat) : [];
    // bots-easy §5: a fresh rng keyed by the position, never the game rng. bot-levels §3: decide picks by the game's level.
    const choice = decide(botLevel, st0, d.seat, botRng(init.botSeed, d.seat, st0.round.number, st0.turn.number, d.phaseCode));
    if (choice && session.actNow(d.seat, choice).ok) return;
    // C-163 (copying the server's botFallback): a refused or null choice must not freeze the game. The timeout when the
    // timer is on; with it off, the first legal move, else the first card burned (R-6.4.1) or passed (R-6.2.1).
    if (session.actNow(d.seat, { kind: 'timeout' }).ok) return;
    const st = core.state();
    const move = moves[0];
    if (move && session.actNow(d.seat, { kind: 'move', move }).ok) return;
    const card = st.hands[d.seat]?.[0];
    if (card) session.actNow(d.seat, { kind: st.phase === 'pass' ? 'pass' : 'discard', cardId: card.id });
  };

  /** C-163 / C-174: at 0 the session calls timeout once; a late (frozen) check still calls it once. */
  const checkDeadlines = () => {
    if (stopped) return;
    for (const d of due()) {
      const dl = deadlines.get(d.key);
      if (dl && clock.now() >= dl.at && due().some((x) => x.key === d.key)) {
        clock.clearTimeout(dl.id);
        deadlines.delete(d.key);
        session.actNow(d.seat, { kind: 'timeout' });
      }
    }
  };

  const schedule = () => {
    if (stopped) return;
    for (const d of due()) {
      if (turnMs !== null && !deadlines.has(d.key)) {
        const at = clock.now() + turnMs;
        deadlines.set(d.key, { seat: d.seat, at, id: clock.setTimeout(checkDeadlines, turnMs) });
      }
      const bi = botIndex.get(d.seat);
      if (bi !== undefined && !botTimers.has(d.key)) {
        botTimers.set(d.key, clock.setTimeout(() => runBot(d), botWaitMs(init.settings, d.phaseCode, bi)));
      }
    }
  };

  const shownAction = core.shownAction;

  /** R-5.4 / addendum A3: the viewer's events only. The open table shows the acting seat (§3.3). */
  const viewer = (actor: number) => (init.open ? actor : humanSeat);

  const session: LocalSession = {
    view: (seat) => viewFor(core.state(), seat),
    legalMoves: (seat) => (core.state().phase === 'play' && core.state().turn.seat === seat ? listLegalMoves(core.state(), seat) : []),
    status: (seat) => turnStatus(core.state(), seat),
    preview: (seat, move, on) => previewMove(on ?? viewFor(core.state(), seat), seat, move),
    noMoveReason: (seat) => noMoveReason(viewFor(core.state(), seat), seat),
    // C-161: there is no undo; an accepted action is final.
    act: (seat, action) => Promise.resolve(session.actNow(seat, action)),
    actNow(seat, action) {
      const r = apply(seat, action);
      if (!r.ok) return r;
      persist();
      prune();
      const who = viewer(seat);
      const batch: EventBatch = { seq: r.seq, seat, action: shownAction(seat, action, who), events: eventsFor(r.events, who) };
      for (const fn of listeners) fn(clone(batch));
      return r;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    history: (seat) => core.history(seat),
    seats: () => clone(init.seats),
    meta: () => ({ ...meta }),
    botLevel: () => botLevel,
    idle() {
      stopped = false;
      schedule();
    },
    resync: checkDeadlines,
    deadline(seat) {
      for (const d of deadlines.values()) if (d.seat === seat) return d.at;
      return null;
    },
    stop() {
      stopped = true;
      for (const id of botTimers.values()) clock.clearTimeout(id);
      for (const d of deadlines.values()) clock.clearTimeout(d.id);
      botTimers.clear();
      deadlines.clear();
    },
    collusionUsed: (seat) => collusion.used(seat),
    startCollusion(seat, accused) {
      const r = collusion.start(seat, accused);
      if (r.ok) {
        saved.collusion = collusion.snapshot();
        persist();
      }
      return Promise.resolve(r);
    },
    // Bots vote no at once (Q7), so a local vote never stays open: nothing to vote on or show.
    vote: () => Promise.resolve(),
    onCollusion: () => () => {},
    presence: () => 'online',
    onPresence: () => () => {},
    onConnection: () => () => {},
    chat(seat, text) {
      const m = { seat, text, at: clock.now() };
      for (const fn of chatListeners) fn({ ...m });
    },
    onChat(fn) {
      chatListeners.add(fn);
      return () => void chatListeners.delete(fn);
    },
  };
  return session;
}

export function createLocalSession(init: SessionInit, deps: SessionDeps): LocalSession {
  return build(init, deps, []);
}

/** Rebuilds the exact game, rng position included, by replaying the saved actions from the seed (§3.5). */
export function resumeLocalSession(saved: SavedGame, deps: SessionDeps): LocalSession {
  const { settings, seed, botSeed, seats, open, dev, botLevel } = saved;
  return build({ settings, seed, botSeed, seats, open, dev, ...(botLevel ? { botLevel } : {}) }, deps, saved.actions, saved.collusion);
}

/**
 * Start-up's way back into a saved game (plan Review Focus 5). A missing, unparseable,
 * wrong-version or badly shaped save, or one whose actions no longer replay, is removed
 * and gives null, so the Rejoin box hides instead of the app crashing.
 */
export function tryResumeLocalSession(deps: SessionDeps, opts: { dev: boolean } = { dev: true }): LocalSession | null {
  const saved = parseSavedGame(deps.slot.read(), opts);
  if (saved) {
    try {
      return resumeLocalSession(saved, deps);
    } catch {
      // Falls through: the save no longer replays.
    }
  }
  deps.slot.clear();
  return null;
}
