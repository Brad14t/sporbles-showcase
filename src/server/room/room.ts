// The Room: lobby → colour fight → game → over (phase-4-online §2.4). Pure TS: every outside thing comes in through
// RoomDeps. Lobby is built (Task 4.2); fight, game, presence and the rest plug in task by task.
import { listLegalMoves, type GameEvent } from '../../engine/index';
import { createSeededRng } from '../../engine/rng';
import type { Color, LobbyPlayer } from '../../lobby/colorFight';
import type { LogEntry } from '../../shared/gameCore';
import { PROTOCOL_VERSION, parseClientMsg, type ClientMsg, type JoinError, type RematchWait, type ServerMsg } from '../../shared/protocol';
import type { RoomDeps } from './deps';
import { autoDraw, autoPick, draw, drawsDone, fightView, pick, picksDone, settledColors, startFight, takenColors, type FightState } from './fight';
import { cancel, nextAlarm, schedule, takeDue, type Job, type Scheduled } from './jobs';
import { batchFor, botSeatsOf, gameOf, levelOfSeat, handleAct, seqFresh, snapshotFor, startGame, storedOf, type RoomGame, type StoredGame } from './game';
import { buildResult } from './results';
import { botDecision, botJobs } from './bots';
import { REMATCH_WAIT_MS, rematchLobby, rematchSpecOf, type RematchSpec } from './rematch';
import { HEARTBEAT_SWEEP_MS, HOST_HANDOFF_MS, isPresenceJobOf, emptyPresence, staleSockets, markOffline, nextHost, onSocketBack, onSocketGone, presenceOf, type PresenceState } from './presence';
import { emptyChat, postChat, type ChatState } from './chat';
import { newCollusion, type CollusionState } from '../../session/collusion';
import { expireCollusion, shownOpen, startCollusion, usedBy, voteCollusion, type CollusionStep } from './collusionRoom';
import { GAME_KEY, LOG_PREFIX, loadRoom, persistedOf, saveAction, type Persisted } from './persist';
import { deadlineOf, emptyTimer, onCap, onDue, onIdle, onRefused, shouldTimeOut, type TimerState } from './timer';
import { addBot, canStart, isBotId, join, leave, peopleOf, removeBot, setBotLevel, lobbyView, modeFits, newLobby, setColor, setMode, setRules, setStage, swap, type LobbyResult, type LobbyState } from './lobby';

/** C-190, Q10: a game, lobby or fight with nobody online for this long is closed. */
export const ABANDON_MS = 30 * 60_000;
/** §7.5: an abandoned game's record is kept this long, then purged. */
export const ABANDONED_KEEP_MS = 30 * 24 * 3_600_000;

/** §4.6: a lobby with nobody in it closes after 8 minutes. */
export const LOBBY_EMPTY_CLOSE_MS = 8 * 60_000;

export type RoomPhase = 'lobby' | 'fight' | 'starting' | 'game' | 'closed' | 'abandoned';

/** Stored under key 'room'. Later tasks add the fight and game state here (Task 7.4 owns the full shape). */
export interface RoomMeta {
  code: string;
  phase: RoomPhase;
  lobby: LobbyState;
  /** The colour fight while phase is 'fight'. Holds the secret result; it is stored, never sent (R-2.3). */
  fight: FightState | null;
  /** The running game (phase 'game'): holds the seed and every hand, so it is stored and never sent (§5.2). */
  game: StoredGame | null;
  /** Running turn countdowns (§6): stored, so a deadline survives a restart. */
  timer: TimerState;
  /** Who is shown offline (Q9). Presence is display only: it never changes the game (C-164). */
  presence: PresenceState;
  /** §8.1: the last 5 chat messages and each seat's rate bucket. Never part of the game (C-187). */
  chat: ChatState;
  /** §8.2: who started a vote in which round (C-182) and the open vote. Never part of the game (C-183). */
  collusion: CollusionState;
  /** Q13: set when a finished game's saved state was purged; a seated player who comes back is told it is over, not abandoned. */
  over?: true;
  /** Q17: the host's rematch of this finished game: asked (the new room is being made) or ready (its code). */
  rematch?: { state: 'asked'; code?: string } | { state: 'ready'; code: string };
  jobs: Scheduled[];
}

/** R3 finding 2: how many alarms in a row failed (outside 'room', so a rollback does not undo it). */
const ALARM_FAILS_KEY = 'alarmFails';
/** 1 minute after the first failure, doubling, never more than 30 minutes. */
export const alarmBackoff = (fails: number): number => Math.min(30 * 60_000, 60_000 * 2 ** Math.max(0, fails - 1));

export class Room {
  /** The live game, rebuilt from meta.game; it changes in step with it (see persistGame). */
  private game: RoomGame | null;
  /** Game messages wait here until the work that made them is stored (Blake, R2 item 2: commit, then send). */
  private outbox: (() => void)[] = [];

  /** What the store holds of the game, so a save writes only what changed (Task 7.4). */
  private persisted: Persisted;

  private constructor(
    private readonly deps: RoomDeps,
    private meta: RoomMeta,
  ) {
    this.game = meta.game ? gameOf(meta.game) : null;
    this.persisted = persistedOf(meta);
  }

  static create(code: string, host: { playerId: string; name: string; color: Color }, deps: RoomDeps): Room {
    const meta: RoomMeta = { code, phase: 'lobby', lobby: newLobby(code, host, deps.clock.now()), fight: null, game: null, timer: emptyTimer(), presence: emptyPresence(), chat: emptyChat(), collusion: newCollusion(), jobs: [] };
    saveAction(deps.store, meta, { game: null, logLength: 0 });
    const room = new Room(deps, meta);
    // The host is seated before any socket exists: until it connects, it goes offline and hands off like anyone else (Q9, Q7).
    room.gone(host.playerId);
    room.watchSockets(null);
    deps.directory.setActive(host.playerId, { code, mode: null, phase: 'lobby' });
    return room;
  }

  /**
   * §4.1, §4.6 (R1 carry-over): the Directory hands out a code again once its lobby has closed, but that code's Room DO
   * still holds the closed record. A closed room is wiped and made new; any other record means the code is taken.
   */
  static createOrReset(code: string, host: { playerId: string; name: string; color: Color }, deps: RoomDeps): Room | null {
    const old = deps.store.get<{ phase?: RoomPhase }>('room');
    if (old !== null) {
      if (old.phase !== 'closed') return null;
      deps.store.transaction(() => {
        for (const k of deps.store.list('')) deps.store.delete(k);
      });
    }
    return Room.create(code, host, deps);
  }

  /**
   * Q17, Q17a: the room of a rematch. Same mode, rules, seats and colours; no colour fight. Everyone starts out offline until
   * their socket comes; the game starts when the last one is here or after 30 s, whoever is missing stays offline (Q17a 1).
   * Every player's Rejoin box says "Rematch started" until it begins.
   */
  static createRematch(code: string, spec: RematchSpec, deps: RoomDeps): Room | null {
    const old = deps.store.get<{ phase?: RoomPhase; code?: string; lobby?: { seats?: string[] } }>('room');
    if (old !== null) {
      // Asked again with the same code (the first call may have landed): the room made for this rematch is the answer.
      if (old.code === code && old.phase !== 'closed' && JSON.stringify(old.lobby?.seats) === JSON.stringify(spec.seats.map((s) => s.playerId))) return Room.load(deps);
      if (old.phase !== 'closed') return null;
      deps.store.transaction(() => {
        for (const k of deps.store.list('')) deps.store.delete(k);
      });
    }
    const now = deps.clock.now();
    const meta: RoomMeta = { code, phase: 'starting', lobby: rematchLobby(code, spec, now), fight: null, game: null, timer: emptyTimer(), presence: emptyPresence(), chat: emptyChat(), collusion: newCollusion(), jobs: [{ at: now + REMATCH_WAIT_MS, job: { kind: 'rematchGo' } }] };
    saveAction(deps.store, meta, { game: null, logLength: 0 });
    const room = new Room(deps, meta);
    // online-bots §4.7: bots are never offline and have no Rejoin record.
    const people = spec.seats.map((x) => x.playerId).filter((id) => !isBotId(id));
    for (const id of people) room.gone(id);
    room.watchSockets(null);
    for (const id of people) deps.directory.setActive(id, { code, mode: spec.mode, phase: 'game', rematch: true });
    return room;
  }

  /** A woken DO: everything comes from the store (§7.4). */
  static load(deps: RoomDeps): Room {
    const loaded = loadRoom(deps.store);
    // §7.4: a snapshot that fails its shape check or migration closes the game as abandoned instead of crashing every phone.
    if (!loaded.ok) return Room.unreadable(deps, loaded.reason, loaded.code);
    const room = new Room(deps, { ...loaded.room, game: loaded.game });
    // Q17: a rematch that was being made when the DO went away is made again, with the same code if one was handed out.
    const asked = room.meta.rematch;
    if (asked?.state === 'asked' && room.game) deps.rematch.start(rematchSpecOf(room.game, room.meta.lobby), asked.code);
    // Q17a: a finished game whose host is still away when the room wakes hands the host on in time.
    if (room.watchHost()) room.commit();
    // §6.1: a woken DO checks its timers against the decisions that are really due (a no-op when they agree).
    if (room.meta.phase === 'game' && room.syncTimers([])) room.commit();
    // R-12.4: a finished game whose record call may have been lost (its purge job holds the end time) is sent again.
    const purge = room.meta.jobs.find((j) => j.job.kind === 'purge');
    if (room.meta.phase === 'game' && room.game?.core.state().result && purge) room.sendResult(room.game, purge.at - ABANDONED_KEEP_MS);
    return room;
  }

  /**
   * §7.4, C-168: the stored room could not be read. The game is closed as abandoned and never recorded. The log line has
   * the code and a fixed reason only: no names, no chat, no tokens (§9).
   */
  private static unreadable(deps: RoomDeps, reason: string, code: string | null): Room {
    console.error(`room ${code ?? '?'}: stored state unreadable (${reason}); closed as abandoned`);
    const raw = deps.store.get<Partial<RoomMeta>>('room');
    const readable = typeof raw === 'object' && raw !== null && typeof raw.lobby === 'object' && raw.lobby !== null && Array.isArray(raw.lobby.seats);
    const base = newLobby(code ?? '', { playerId: '', name: '', color: 'Red' }, 0);
    const lobby: LobbyState = readable ? (raw!.lobby as LobbyState) : { ...base, host: '', joinOrder: [], seats: [], players: {} };
    const now = deps.clock.now();
    const meta: RoomMeta = {
      code: code ?? '',
      phase: 'abandoned',
      lobby,
      fight: null,
      game: null,
      timer: emptyTimer(),
      presence: emptyPresence(),
      chat: emptyChat(),
      collusion: newCollusion(),
      jobs: [{ at: now + ABANDONED_KEEP_MS, job: { kind: 'purge' } }],
    };
    saveAction(deps.store, meta, { game: null, logLength: 0 });
    deps.store.setAlarm(nextAlarm(meta.jobs));
    for (const id of lobby.seats) if (!isBotId(id)) deps.directory.setEnded(id, meta.code); // online-bots §3.2: bots have no Rejoin record
    return new Room(deps, meta);
  }

  /** A new socket: it must say hello first (§3). */
  connect(_socketId: string): void {}

  message(socketId: string, raw: string): void {
    try {
      this.handle(socketId, raw);
    } catch (e) {
      this.outbox = []; // what was queued belongs to work that did not stick
      throw e;
    }
    this.flush();
  }

  private handle(socketId: string, raw: string): void {
    const bound = this.deps.hub.sockets().find((s) => s.id === socketId);
    if (!bound) return;
    const msg = parseClientMsg(raw);
    if (bound.playerId === null) {
      // §3: anything but a good hello first closes the socket.
      if (msg?.t !== 'hello') return this.deps.hub.close(socketId);
      return this.hello(socketId, msg);
    }
    // §9: a message that fails parsing is dropped; the sender gets nothing.
    if (!msg) return;
    if (this.meta.phase === 'closed' || this.meta.phase === 'abandoned') return;
    this.lobbyMessage(socketId, bound.playerId, msg);
    this.fightMessage(socketId, bound.playerId, msg);
    this.gameMessage(socketId, bound.playerId, msg);
  }

  /**
   * A socket closed. The adapter says whose it was (it keeps that on the socket), because the hub may have forgotten it.
   * §7.1: the seat shows offline only after the grace; a seat with another socket open is not gone at all (C-166).
   */
  disconnect(socketId: string, playerId: string | null): void {
    if (this.meta.phase === 'closed' || this.meta.phase === 'abandoned') return;
    // C-190: with the last socket gone, the 30-minute clock starts (a seated player or not).
    this.watchSockets(socketId);
    if (playerId === null || !this.meta.lobby.players[playerId]) return this.flush();
    if (this.deps.hub.sockets().some((s) => s.playerId === playerId && s.id !== socketId)) return;
    this.gone(playerId);
    // Q17b: during a rematch wait everyone hears at once that this player is no longer back (not after the grace).
    if (this.rematchWait(socketId)) this.broadcastLobby(socketId);
    this.flush();
  }

  /**
   * C-190: while any socket is open there is no abandon job; when the last one closes (or the room was made and nobody
   * came) one is set for 30 minutes on. `except` is a socket that is closing right now.
   */
  watchSockets(except: string | null): void {
    const p = this.meta.phase;
    if (p === 'closed' || p === 'abandoned') return;
    const anyone = this.deps.hub.sockets().some((s) => s.playerId !== null && s.id !== except);
    const over = p === 'game' && !!this.game?.core.state().result;
    const now = this.deps.clock.now();
    let jobs = this.meta.jobs;
    // Q9 heartbeat: the sweep runs only while someone is connected and the game is not over (each run is a DO alarm,
    // billed as a request).
    const sweeping = jobs.some((x) => x.job.kind === 'sweep');
    // Q17a: a finished game keeps the sweep until the rematch is made, so a host whose phone died is found and replaced.
    const sweepOn = anyone && (!over || this.meta.rematch === undefined);
    if (sweepOn && !sweeping) jobs = schedule(jobs, { at: now + HEARTBEAT_SWEEP_MS, job: { kind: 'sweep' } });
    else if (!sweepOn && sweeping) jobs = cancel(jobs, (j) => j.kind === 'sweep');
    if (!over) {
      const has = jobs.some((x) => x.job.kind === 'abandon');
      if (anyone && has) jobs = cancel(jobs, (j) => j.kind === 'abandon');
      else if (!anyone && !has) jobs = schedule(jobs, { at: now + ABANDON_MS, job: { kind: 'abandon' } });
    }
    if (jobs === this.meta.jobs) return;
    this.meta = { ...this.meta, jobs };
    this.commit();
  }

  /**
   * Q9 heartbeat (Blake, 2026-12-07): a socket silent for HEARTBEAT_STALE_MS (lost signal, flat battery: no close ever
   * comes) is closed, and its player's grace counts from when it went silent.
   */
  private sweep(): void {
    const { hub } = this.deps;
    for (const { s, staleAt } of staleSockets(hub.sockets(), (id) => hub.lastSeen(id), this.deps.clock.now())) {
      hub.close(s.id);
      if (s.playerId !== null && this.meta.lobby.players[s.playerId] && !this.hasSocket(s.playerId)) this.gone(s.playerId, staleAt);
    }
    this.watchSockets(null);
  }

  /** Q9, Q7: starts the grace (and for the lobby host the 2-minute hand-off) for a player with no socket. */
  private gone(playerId: string, at: number = this.deps.clock.now()): void {
    const l = this.meta.lobby;
    const r = onSocketGone(this.meta.presence, playerId, at, (this.meta.phase === 'lobby' || this.meta.phase === 'fight' || this.isOver()) && l.host === playerId);
    let jobs = this.meta.jobs;
    // Already going offline (the heartbeat closed the socket, then its close event came): the earlier clock stands.
    const pending = new Set(jobs.map((x) => x.job).filter((j) => isPresenceJobOf(j, playerId)).map((j) => j.kind));
    for (const s of r.jobs) if (!pending.has(s.job.kind)) jobs = schedule(jobs, s);
    this.meta = { ...this.meta, presence: r.p, jobs };
    this.commit();
  }

  /** A started game with a result. */
  private isOver(): boolean {
    return this.meta.phase === 'game' && !!this.game?.core.state().result;
  }

  /** Q17a: the seat of the host, when the host has one. */
  private hostSeat(g: RoomGame): number | undefined {
    const i = g.players.indexOf(this.meta.lobby.host);
    return i >= 0 ? i : undefined;
  }

  /** Q17a (3), §4.6: a finished game's host who has no socket passes on after 2 minutes. True when a job was added. */
  private watchHost(): boolean {
    const host = this.meta.lobby.host;
    if (!this.isOver() || this.hasSocket(host) || this.meta.jobs.some((x) => x.job.kind === 'hostHandoff')) return false;
    this.meta = { ...this.meta, jobs: schedule(this.meta.jobs, { at: this.deps.clock.now() + HOST_HANDOFF_MS, job: { kind: 'hostHandoff', playerId: host } }) };
    return true;
  }

  /** A socket for this player is open: no longer going offline. Others hear only if the offline mark had shown. */
  private back(playerId: string): void {
    const r = onSocketBack(this.meta.presence, playerId);
    this.meta = { ...this.meta, presence: r.p, jobs: cancel(this.meta.jobs, (j) => isPresenceJobOf(j, playerId)) };
    this.watchHost(); // Q17a: someone is here to take over from an absent host of a finished game
    this.commit();
    if (r.changed) this.tellPresence(playerId);
  }

  /** Q9: the lobby is re-sent (it carries each seat's online flag); a game gets one small presence message. */
  private tellPresence(playerId: string): void {
    if (this.meta.phase === 'game' && this.game) {
      const seat = this.game.players.indexOf(playerId);
      if (seat >= 0) this.broadcastAll({ t: 'presence', seat, online: presenceOf(this.meta.presence, playerId) === 'online' });
    } else this.broadcastLobby();
  }

  private hasSocket(playerId: string): boolean {
    return this.deps.hub.sockets().some((s) => s.playerId === playerId);
  }

  /** The one DO alarm: runs what is due, then re-arms for the earliest job left. Alarms are at-least-once (§6.1). */
  alarm(): void {
    // One job at a time, earliest first, each in its own transaction with one save and its messages sent after: a job may
    // schedule another that is already due (a countdown that began late), and each timeout's batch is sent right after
    // that timeout is stored. Bounded, so a bug cannot spin.
    let ran = false;
    for (let round = 0; round < 100; round++) {
      const first = takeDue(this.meta.jobs, this.deps.clock.now()).due[0];
      if (!first) break;
      // If anything throws, the job and everything it changed roll back, nothing is sent, and the next alarm tries again.
      const before = this.meta;
      try {
        this.deps.store.transaction(() => {
          this.meta = { ...this.meta, jobs: this.meta.jobs.filter((x) => x !== first) };
          this.runJob(first.job, first.at);
          this.commit();
        });
      } catch (e) {
        this.outbox = [];
        this.meta = before;
        this.persisted = persistedOf(before);
        this.game = before.game ? gameOf(before.game) : null; // the live core followed the rolled-back writes
        // R3 finding 2: back off (1 min, doubling, capped) so a job that keeps failing is never re-fired at once.
        const fails = (this.deps.store.get<number>(ALARM_FAILS_KEY) ?? 0) + 1;
        this.deps.store.put(ALARM_FAILS_KEY, fails);
        const next = nextAlarm(this.meta.jobs);
        this.deps.store.setAlarm(next === null ? null : Math.max(next, this.deps.clock.now() + alarmBackoff(fails)));
        throw e;
      }
      this.flush();
      ran = true;
      // F2 (bot-levels Task 5.3, §4): at most one bot decision per alarm. A Hard or Impossible decision can take up to
      // ~100–200 ms of CPU, so two in one invocation could pass the 200 ms flag. Any other due job, a second botAct
      // included, waits for the next alarm, which the re-arm below sets at once (it is already due).
      if (first.job.kind === 'botAct') break;
    }
    if (ran && this.deps.store.get(ALARM_FAILS_KEY) !== null) this.deps.store.delete(ALARM_FAILS_KEY);
    this.deps.store.setAlarm(nextAlarm(this.meta.jobs));
  }

  /** For the room's own modules: replaces any job with the same id. */
  schedule(s: Scheduled): void {
    this.meta = { ...this.meta, jobs: schedule(this.meta.jobs, s) };
    this.save();
    this.deps.store.setAlarm(nextAlarm(this.meta.jobs));
  }

  cancel(pred: (j: Job) => boolean): void {
    this.meta = { ...this.meta, jobs: cancel(this.meta.jobs, pred) };
    this.save();
    this.deps.store.setAlarm(nextAlarm(this.meta.jobs));
  }

  // ---- Lobby (§4) -------------------------------------------------------------------------------------------

  private refuse(socketId: string, error: JoinError): void {
    this.deps.hub.send(socketId, { t: 'joinError', error });
    this.deps.hub.close(socketId);
  }

  private hello(socketId: string, msg: Extract<ClientMsg, { t: 'hello' }>): void {
    const { hub } = this.deps;
    // §7.6: this version and the one before it. Anyone else is told to update and closed, before anything about the room
    // is looked at or changed: a seat is never lost to a stale app (it rejoins once updated).
    if (msg.v !== PROTOCOL_VERSION && msg.v !== PROTOCOL_VERSION - 1) {
      hub.send(socketId, { t: 'updateRequired' });
      return hub.close(socketId);
    }
    // §3 (R1 carry-over): the Worker bound the verified Player ID to this socket; a hello claiming another is refused.
    const verified = hub.sockets().find((s) => s.id === socketId)?.verified ?? null;
    if (verified !== null && verified !== msg.playerId) return hub.close(socketId);
    // online-bots §3.2, §7: no socket ever binds to a bot seat.
    if (isBotId(msg.playerId)) return hub.close(socketId);
    if (this.meta.phase === 'closed') return this.refuse(socketId, 'closed');
    const l = this.meta.lobby;
    if (this.meta.phase === 'abandoned') {
      // §7.5: a player of the abandoned game is told it ended; anyone else, that the code is closed.
      if (!l.players[msg.playerId]) return this.refuse(socketId, 'closed');
      hub.send(socketId, { t: 'ended', reason: this.meta.over ? 'over' : 'abandoned', code: this.meta.code });
      return hub.close(socketId);
    }
    if (!l.players[msg.playerId]) {
      // A stranger: only while the lobby is open (§4.2). A player who holds a seat rejoins at any time (§7).
      if (this.meta.phase !== 'lobby') return this.refuse(socketId, 'started');
      const joined = join(l, { playerId: msg.playerId, name: msg.name.trim() || msg.playerId, color: null });
      if (!joined.ok) return this.refuse(socketId, joined.error as JoinError);
      this.meta = { ...this.meta, lobby: joined.l, jobs: cancel(this.meta.jobs, (j) => j.kind === 'lobbyClose') };
      this.save();
      this.deps.store.setAlarm(nextAlarm(this.meta.jobs));
      // The mode may have been cleared by this join: every seat's Rejoin record follows.
      for (const id of joined.l.joinOrder) this.deps.directory.setActive(id, { code: this.meta.code, mode: joined.l.mode, phase: 'lobby' });
    }
    // Review Focus 2 (C-166): the newest socket owns the seat; an older one is closed and hears nothing more.
    for (const s of hub.sockets()) if (s.playerId === msg.playerId && s.id !== socketId) hub.close(s.id);
    hub.bind(socketId, msg.playerId);
    this.watchSockets(null);
    this.back(msg.playerId);
    if (this.meta.phase === 'game') {
      this.sendSnapshot(socketId, msg.playerId);
      // Q17: a player who comes back to a finished game is told where its rematch is.
      if (this.meta.rematch?.state === 'ready') this.emit(socketId, { t: 'rematch', code: this.meta.rematch.code });
      return;
    }
    // Q17: the last player of a rematch is back: no need to wait out the 30 s.
    if (this.rematchMayStart(false)) return this.beginGame();
    this.broadcastLobby();
    if (this.meta.phase === 'fight') this.broadcastFight();
  }

  /** Every socket gets the same lobby, told who it is. Called once per change (§4.4). */
  /** `except`: a socket that is closing right now (it hears nothing and does not count as back). */
  private broadcastLobby(except: string | null = null): void {
    const { hub } = this.deps;
    const sockets = hub.sockets().filter((s) => s.id !== except);
    const view = lobbyView(this.meta.lobby, this.onlineFn(), this.lobbyPhase(), this.rematchWait(except));
    for (const s of sockets) if (s.playerId !== null) hub.send(s.id, { t: 'lobby', lobby: view, you: s.playerId });
  }

  private sendLobbyTo(socketId: string, playerId: string): void {
    this.deps.hub.send(socketId, { t: 'lobby', lobby: lobbyView(this.meta.lobby, this.onlineFn(), this.lobbyPhase(), this.rematchWait(null)), you: playerId });
  }

  /**
   * Q17b: while a rematch waits (phase 'starting' with its 30 s job), who is back: every bot from the start, and each person
   * with an open socket (the same test that starts the game, rematchMayStart). IDs only, plus the wait's end and the
   * server's time now (Blake, 2026-12-10). Nothing else: no tokens, seat secrets or seed. `except`: a socket closing now.
   */
  private rematchWait(except: string | null): RematchWait | undefined {
    if (this.meta.phase !== 'starting' || this.game) return undefined;
    const job = this.meta.jobs.find((j) => j.job.kind === 'rematchGo');
    if (!job) return undefined;
    const open = new Set(this.deps.hub.sockets().filter((s) => s.id !== except && s.playerId !== null).map((s) => s.playerId));
    const back = this.meta.lobby.seats.filter((id) => isBotId(id) || open.has(id));
    return { back, waitEndsAt: job.at, serverNow: this.deps.clock.now() };
  }

  /** Q9: a seat is online until its grace has run out. */
  private onlineFn(): (id: string) => boolean {
    return (id) => presenceOf(this.meta.presence, id) === 'online';
  }

  private lobbyPhase(): 'lobby' | 'fight' | 'starting' {
    const p = this.meta.phase;
    return p === 'fight' || p === 'starting' ? p : 'lobby';
  }

  private setLobby(l: LobbyState): void {
    const modeChanged = l.mode !== this.meta.lobby.mode;
    this.meta = { ...this.meta, lobby: l };
    this.save();
    if (modeChanged) for (const id of l.joinOrder) this.deps.directory.setActive(id, { code: this.meta.code, mode: l.mode, phase: 'lobby' });
  }

  /** A host action: applied and broadcast once, or refused with the sender's lobby re-sent so their screen resyncs. */
  private apply(socketId: string, playerId: string, r: LobbyResult): void {
    if (!r.ok) return this.sendLobbyTo(socketId, playerId);
    this.setLobby(r.l);
    this.broadcastLobby();
  }

  private lobbyMessage(socketId: string, playerId: string, msg: ClientMsg): void {
    const l = this.meta.lobby;
    // Q19: leaving cancels a fight in progress. Every other lobby message waits for the lobby.
    if (this.meta.phase !== 'lobby' && !(this.meta.phase === 'fight' && msg.t === 'lobby.leave')) return;
    switch (msg.t) {
      case 'lobby.mode':
        return this.apply(socketId, playerId, setMode(l, playerId, msg.mode));
      case 'lobby.stage':
        return this.apply(socketId, playerId, setStage(l, playerId, msg.stage));
      case 'lobby.rules':
        // §5.2: open hands exists only in dev builds; the production server refuses it.
        if (msg.rules.openHands && !this.deps.dev) return this.sendLobbyTo(socketId, playerId);
        return this.apply(socketId, playerId, setRules(l, playerId, msg.rules));
      case 'lobby.swap':
        return this.apply(socketId, playerId, swap(l, playerId, msg.a, msg.b));
      case 'lobby.addBot':
        return this.apply(socketId, playerId, addBot(l, playerId));
      case 'lobby.removeBot':
        return this.apply(socketId, playerId, removeBot(l, playerId, msg.id));
      case 'lobby.setBotLevel':
        return this.apply(socketId, playerId, setBotLevel(l, playerId, msg.botId, msg.level));
      case 'lobby.color':
        this.setLobby(setColor(l, playerId, msg.color));
        return this.broadcastLobby();
      case 'lobby.leave':
        this.deps.hub.close(socketId);
        return this.leaveLobby(playerId);
      case 'lobby.start': {
        // §4.6: host only, with a mode that fits the count (R-3.1). The colour fight comes with Task 4.3.
        const mode = l.mode;
        // R-15.5 Q5: and at least 2 people. C-176: the fight is among people only; a bot never shares a colour.
        if (playerId !== l.host || mode === null || !canStart(l)) return this.sendLobbyTo(socketId, playerId);
        const players: LobbyPlayer[] = peopleOf(l);
        const fight = startFight(players, createSeededRng(this.deps.random()), this.deps.clock.now());
        // R-2.3: no shared colours → the game starts at once.
        if (fight === null) {
          this.meta = { ...this.meta, phase: 'starting' };
          this.save();
          this.broadcastLobby();
          return this.beginGame();
        }
        this.meta = { ...this.meta, phase: 'fight', fight };
        this.save();
        this.armFight();
        this.broadcastLobby();
        return this.broadcastFight();
      }
      default:
        return;
    }
  }

  /** §4.4: the player's seat is freed and later players move up; their sockets close. */
  private leaveLobby(playerId: string): void {
    if (this.meta.phase === 'fight') {
      // Q19: back to the lobby; the mode clears if the count no longer fits (leave does it, R-3.1).
      this.meta = { ...this.meta, phase: 'lobby', fight: null };
      this.armFight(); // no fight left: its timers are cancelled and the alarm re-armed
    }
    this.setLobby(leave(this.meta.lobby, playerId));
    this.deps.directory.setActive(playerId, null);
    for (const s of this.deps.hub.sockets()) if (s.playerId === playerId) this.deps.hub.close(s.id);
    if (this.meta.lobby.seats.length === 0) this.schedule({ at: this.deps.clock.now() + LOBBY_EMPTY_CLOSE_MS, job: { kind: 'lobbyClose' } });
    this.broadcastLobby();
  }

  /**
   * Q12 (Blake, 2026-12-07): the player made a new game elsewhere. In a lobby or colour fight the seat is freed, as Leave lobby;
   * in a started game nothing changes: the seat stays and the others wait for it (C-164).
   */
  leaveBy(playerId: string): void {
    const p = this.meta.phase;
    if ((p === 'lobby' || p === 'fight') && this.meta.lobby.players[playerId]) this.leaveLobby(playerId);
    this.flush();
  }

  // ---- Colour fight (§4.5) ----------------------------------------------------------------------------------

  /** C-176 (online-bots Q7): people only. A colour held only by a bot counts as free; the bot moves aside (setColor). */
  private fightPlayers(): LobbyPlayer[] {
    return peopleOf(this.meta.lobby);
  }

  private fightViewNow(f: FightState) {
    return fightView(f, takenColors(this.fightPlayers(), f));
  }

  private broadcastFight(): void {
    const f = this.meta.fight;
    if (!f) return;
    const msg: ServerMsg = { t: 'fight', fight: this.fightViewNow(f) };
    for (const s of this.deps.hub.sockets()) if (s.playerId !== null) this.deps.hub.send(s.id, msg);
  }

  /** One DO alarm job for whatever the fight waits on next: the open round's auto-draw or the current picker's auto-pick. */
  private armFight(): void {
    const f = this.meta.fight;
    let jobs = cancel(this.meta.jobs, (j) => j.kind === 'fightDraw' || j.kind === 'fightPick');
    if (f && !drawsDone(f)) jobs = schedule(jobs, { at: f.drawDeadline, job: { kind: 'fightDraw', round: f.round } });
    else if (f && f.pickOrder[0] !== undefined && f.pickDeadline !== null) jobs = schedule(jobs, { at: f.pickDeadline, job: { kind: 'fightPick', playerId: f.pickOrder[0] } });
    this.meta = { ...this.meta, jobs };
    this.save();
    this.deps.store.setAlarm(nextAlarm(jobs));
  }

  /** After any change to the fight: re-arm the timer, tell everyone, and when the last colour is settled go on to the start. */
  private fightChanged(f: FightState): void {
    this.meta = { ...this.meta, fight: f };
    this.save();
    this.armFight();
    this.broadcastFight();
    if (!picksDone(f)) return;
    // Everyone's colour is now different (R-2.3): the game starts.
    const colors = settledColors(this.fightPlayers(), f);
    let l = this.meta.lobby;
    for (const [id, c] of Object.entries(colors)) l = setColor(l, id, c);
    this.meta = { ...this.meta, phase: 'starting', fight: null, lobby: l };
    this.save();
    this.broadcastLobby();
    this.beginGame();
  }

  private fightMessage(socketId: string, playerId: string, msg: ClientMsg): void {
    const f = this.meta.fight;
    if (this.meta.phase !== 'fight' || !f) return;
    const now = this.deps.clock.now();
    if (msg.t === 'fight.draw') {
      const next = draw(f, playerId, now);
      if (next !== f) this.fightChanged(next);
    } else if (msg.t === 'fight.pick') {
      const r = pick(f, playerId, msg.color, takenColors(this.fightPlayers(), f), now);
      if (r.ok) this.fightChanged(r.f);
      else this.deps.hub.send(socketId, { t: 'fight', fight: this.fightViewNow(f) }); // out of turn or taken: resync the sender
    }
  }

  /**
   * Q17, Q17a: a rematch starts when every person is back (bots are always back, online-bots §4.7), or when its 30 s are
   * up. R-15.5 (Blake, 2026-12-09): it never starts with fewer than 2 people back; at 30 s that cancels it. `timeUp`: the rematchGo job is running now.
   */
  private rematchMayStart(timeUp: boolean): boolean {
    if (this.meta.phase !== 'starting' || this.game) return false;
    const l = this.meta.lobby;
    const people = l.seats.filter((id) => !isBotId(id));
    const back = people.filter((id) => this.hasSocket(id)).length;
    const counting = this.meta.jobs.some((j) => j.job.kind === 'rematchGo');
    if (counting && !timeUp) return back === people.length;
    return timeUp && back >= 2; // Q17a 1: after 30 s it starts whoever is missing, but never with fewer than 2 people (R-15.5)
  }

  /** R-15.5: the 30 s are up with fewer than 2 people back. The rematch is cancelled; those back are told and the codes freed. */
  private cancelRematch(): void {
    const l = this.meta.lobby;
    this.meta = { ...this.meta, phase: 'closed', jobs: [] };
    this.save();
    this.deps.directory.freeCode(this.meta.code);
    for (const id of l.seats) if (!isBotId(id)) this.deps.directory.setActive(id, null);
    // Sent straight away, then closed, as the abandoned path does: the outbox goes out after this save, too late for a closed socket.
    for (const s of this.deps.hub.sockets()) {
      if (s.playerId === null) continue;
      this.deps.hub.send(s.id, { t: 'ended', reason: 'noRematch', code: this.meta.code });
      this.deps.hub.close(s.id);
    }
  }

  // ---- Game (§5) --------------------------------------------------------------------------------------------

  /** R-4.2, R-2.3: the lobby's seats and settled colours become the game; every connected seat gets its snapshot. */
  private beginGame(): void {
    const l = this.meta.lobby;
    const colors = Object.fromEntries(l.seats.map((id) => [id, l.players[id]!.color]));
    let g: RoomGame;
    try {
      g = startGame(l, colors, this.deps);
    } catch {
      // The lobby cannot start (a setting this server refuses): back to the lobby instead of stuck in 'starting'.
      this.meta = { ...this.meta, phase: 'lobby', fight: null };
      this.save();
      return this.broadcastLobby();
    }
    this.game = g;
    this.meta = { ...this.meta, phase: 'game', fight: null, game: storedOf(g), timer: emptyTimer(), jobs: cancel(this.meta.jobs, (j) => j.kind === 'rematchGo') };
    // Q12: every seat's Rejoin record now says "game".
    for (const id of l.seats) if (!isBotId(id)) this.deps.directory.setActive(id, { code: this.meta.code, mode: l.mode, phase: 'game' });
    // The first decision is due now; the deal's "Round N" strip is what its cap allows for (§6.2).
    this.syncTimers([{ type: 'roundStart', number: g.core.state().round.number }]);
    this.commit();
    for (const s of this.deps.hub.sockets()) if (s.playerId !== null) this.sendSnapshot(s.id, s.playerId);
  }

  /** The stored game follows the live core after every accepted action (saved by the caller's commit). */
  private syncGame(): void {
    if (this.game) this.meta = { ...this.meta, game: storedOf(this.game) };
  }

  /** One write of the whole room and the alarm for its earliest job. */
  private commit(): void {
    this.save();
    this.deps.store.setAlarm(nextAlarm(this.meta.jobs));
  }

  /** Queued until the work is stored; a send that throws (a half-closed socket) never undoes anything. */
  private emit(socketId: string, msg: ServerMsg): void {
    this.outbox.push(() => this.deps.hub.send(socketId, msg));
  }

  private flush(): void {
    const out = this.outbox;
    this.outbox = [];
    for (const fn of out) {
      try {
        fn();
      } catch {
        // One bad socket must not stop the others (nothing is logged: no names or text, spec §9).
      }
    }
  }

  private presence(g: RoomGame): ('online' | 'offline')[] {
    return g.players.map((id) => presenceOf(this.meta.presence, id));
  }

  private turnMs(): number | null {
    const sec = this.game?.settings.turnTimerSeconds ?? null;
    return sec === null ? null : sec * 1000;
  }

  /** What `seat` is shown as a countdown: its own running one, else the acting seat's in the play phase. */
  private deadlineFor(g: RoomGame, seat: number): number | null {
    const ms = this.turnMs();
    const own = deadlineOf(this.meta.timer, seat, ms);
    if (own !== null) return own;
    const s = g.core.state();
    return s.phase === 'play' ? deadlineOf(this.meta.timer, s.turn.seat, ms) : null;
  }

  private sendSnapshot(socketId: string, playerId: string): void {
    const g = this.game;
    const seat = g ? g.players.indexOf(playerId) : -1;
    if (!g || seat < 0) return;
    const round = g.core.state().round.number;
    const snap = snapshotFor(g, seat, { presence: this.presence(g), chat: this.meta.chat.messages, collusion: shownOpen(this.meta.collusion, g.players), collusionUsed: usedBy(this.meta.collusion, playerId, round), deadline: this.deadlineFor(g, seat), serverNow: this.deps.clock.now(), host: this.hostSeat(g) });
    this.emit(socketId, { t: 'snapshot', snap });
  }

  /** R-5.4: each seat gets its own batch for the one accepted action. */
  private broadcastBatch(g: RoomGame, entry: LogEntry): void {
    const now = this.deps.clock.now();
    for (const s of this.deps.hub.sockets()) {
      const seat = s.playerId === null ? -1 : g.players.indexOf(s.playerId);
      if (seat >= 0) this.emit(s.id, { t: 'batch', batch: batchFor(g, entry, seat, this.deadlineFor(g, seat), now) });
    }
  }

  /**
   * §6: brings the stored countdowns in line with what is due now. New decisions get their cap and a `turnStart` job;
   * countdowns and jobs of decisions that are gone (someone acted, the game ended) are dropped.
   */
  private syncTimers(events: readonly GameEvent[]): boolean {
    const bots = this.syncBots(events);
    const g = this.game;
    if (!g || this.turnMs() === null) return bots;
    const { t, jobs } = onDue(this.meta.timer, g.core.due(), events, this.deps.clock.now());
    let q = cancel(this.meta.jobs, (j) => (j.kind === 'turnStart' || j.kind === 'turnEnd') && !(j.key in t.pending));
    for (const s of jobs) q = schedule(q, s);
    const changed = JSON.stringify(t) !== JSON.stringify(this.meta.timer) || JSON.stringify(q) !== JSON.stringify(this.meta.jobs);
    this.meta = { ...this.meta, timer: t, jobs: q };
    return changed || bots;
  }

  /**
   * online-bots §4.1 (self-healing): every due bot decision has one `botAct` job, and none is left for a decision that is
   * gone. Runs with the timers: after every accepted action, at the start and whenever the room wakes.
   */
  private syncBots(events: readonly GameEvent[]): boolean {
    const g = this.game;
    const before = this.meta.jobs;
    const due = g && g.botSeed !== undefined && !g.core.state().result ? g.core.due() : [];
    const live = new Set(due.map((d) => d.key));
    let q = cancel(before, (j) => j.kind === 'botAct' && !live.has(j.key));
    if (g) for (const s of botJobs(due, events, botSeatsOf(g), q, this.turnMs(), this.deps.clock.now())) q = schedule(q, s);
    if (q.length === before.length && q.every((x, i) => x === before[i])) return false;
    this.meta = { ...this.meta, jobs: q };
    return true;
  }

  /**
   * online-bots §4.1: a bot's decision, through the same core and broadcast as a person's move. At-least-once: nothing
   * happens unless that decision is still due. C-163: if the engine refuses it, the key is logged (never a card) and the
   * timeout path discards a random card, so the game moves on.
   */
  private runBotAct(key: string, seat: number): void {
    const g = this.game;
    if (this.meta.phase !== 'game' || !g || g.botSeed === undefined) return;
    if (!g.core.due().some((d) => d.key === key && d.seat === seat)) return;
    const action = botDecision(g.core.state(), seat, g.botSeed, levelOfSeat(g, seat));
    let r = action ? g.core.apply(seat, action) : null;
    if (!r?.ok) {
      console.error(`room ${this.meta.code}: bot decision ${key} refused; fallback`);
      r = this.botFallback(g, seat);
      if (!r?.ok) return; // nothing the engine accepts: left due, retried when the room next wakes (no loop)
    }
    this.afterAction(g, r.entry);
  }

  /**
   * C-163: the timeout path's random discard (TURN_TIMER on). With it off the engine has no timeout, so the first legal
   * move from the server's own state is played, or the first card burned when there is none (R-6.4.1).
   */
  private botFallback(g: RoomGame, seat: number): ReturnType<RoomGame['core']['apply']> | null {
    const t = g.core.apply(seat, { kind: 'timeout' });
    if (t.ok) return t;
    const s = g.core.state();
    const move = listLegalMoves(s, seat)[0];
    if (move) return g.core.apply(seat, { kind: 'move', move });
    const card = s.hands[seat]?.[0];
    return card ? g.core.apply(seat, { kind: s.phase === 'pass' ? 'pass' : 'discard', cardId: card.id }) : null;
  }

  /** A countdown began: its jobs are queued and everyone is told when it ends. */
  private started(t: TimerState, jobs: Scheduled[], keys: readonly string[]): void {
    let q = this.meta.jobs;
    for (const s of jobs) q = schedule(q, s);
    this.meta = { ...this.meta, timer: t, jobs: q };
    const ms = this.turnMs();
    const now = this.deps.clock.now();
    for (const seat of new Set(keys.map((k) => t.pending[k]!.seat))) {
      this.broadcastAll({ t: 'deadline', seat, at: deadlineOf(t, seat, ms), serverNow: now });
    }
  }

  private broadcastAll(msg: ServerMsg): void {
    for (const s of this.deps.hub.sockets()) if (s.playerId !== null) this.emit(s.id, msg);
  }

  /** After an accepted action or a timeout: timers follow and the game is stored (by the caller's commit); seats hear after. */
  private afterAction(g: RoomGame, entry: LogEntry): void {
    this.syncTimers(entry.events);
    this.syncGame();
    this.broadcastBatch(g, entry);
    this.releaseIfOver(g);
  }

  /**
   * The game just ended. Sent once the action is stored, like the batches:
   * - Q12, §7.3: nobody has an open game any more; a player who is offline instead sees "ended while you were away".
   * - R-12.4, R-12.5: one result record (never for a bot or dev game); the Directory also ignores a repeat game id.
   * - Q13: the saved game and log are purged in 30 days (the record is kept).
   */
  private releaseIfOver(g: RoomGame): void {
    if (!g.core.state().result) return;
    if (this.meta.jobs.some((j) => j.job.kind === 'purge')) return; // already handled
    const now = this.deps.clock.now();
    this.meta = { ...this.meta, jobs: [...cancel(this.meta.jobs, (j) => j.kind === 'sweep'), { at: now + ABANDONED_KEEP_MS, job: { kind: 'purge' } }] }; // Q9: nothing to watch now
    // Presence, not the raw socket: a phone that lost signal still has one for up to 14 s (Q9) but is not online.
    this.watchHost();
    const online = new Set(g.players.filter((id) => this.hasSocket(id) && presenceOf(this.meta.presence, id) === 'online'));
    this.outbox.push(() => {
      for (const id of g.players) {
        if (isBotId(id)) continue; // online-bots §3.2: bots have no Rejoin record
        if (online.has(id)) this.deps.directory.setActive(id, null);
        else this.deps.directory.setEnded(id, g.code);
      }
      this.sendResult(g, now);
    });
  }

  /** R-12.4: the Directory ignores a repeat game id, so this is sent again whenever the room wakes or purges (a lost call is not lost for good). */
  private sendResult(g: RoomGame, endedAt: number): void {
    const rec = buildResult(g, endedAt);
    if (rec) this.deps.directory.recordResult(rec, rec.players.map((p) => ({ playerId: p.playerId, name: p.name })));
  }

  private gameMessage(socketId: string, playerId: string, msg: ClientMsg): void {
    const g = this.game;
    if (this.meta.phase !== 'game' || !g) return;
    const seat = g.players.indexOf(playerId); // §5.1: the seat is the socket's player, never named by the message
    if (seat < 0) return;
    if (msg.t === 'rematch') return this.rematchMessage(socketId, playerId, g);
    if (msg.t === 'chat') return this.chat(seat, msg.text);
    if (msg.t === 'collusion.start' || msg.t === 'collusion.vote') return this.collusionMessage(socketId, g, playerId, msg);
    if (msg.t !== 'act' && msg.t !== 'idle') return;
    // One transaction, one save. If it fails, the live game, its timers and dedupe memory go back to what the store holds.
    const before = this.meta;
    try {
      this.deps.store.transaction(() => {
        if (this.gameStep(socketId, g, seat, msg)) this.commit();
      });
    } catch (e) {
      this.meta = before;
      this.persisted = persistedOf(before);
      this.game = before.game ? gameOf(before.game) : null;
      throw e;
    }
  }

  /**
   * Q17: only the host, only once the game is over, and only one room is made. A repeat tap after it is ready sends the code
   * again; the new room itself is made by the adapter after this is stored (it needs the Directory and another DO).
   */
  private rematchMessage(socketId: string, playerId: string, g: RoomGame): void {
    if (!g.core.state().result || playerId !== this.meta.lobby.host) return;
    const r = this.meta.rematch;
    if (r?.state === 'ready') return this.emit(socketId, { t: 'rematch', code: r.code });
    // A repeat tap while it is being made asks the adapter again with the same code; making it twice is harmless.
    if (!r) {
      this.meta = { ...this.meta, rematch: { state: 'asked' } };
      this.commit();
    }
    const spec = rematchSpecOf(g, this.meta.lobby);
    const code = this.meta.rematch?.state === 'asked' ? this.meta.rematch.code : undefined;
    this.outbox.push(() => this.deps.rematch.start(spec, code));
  }

  /** Q17: the adapter made the new room. Everyone on Game over (a socket here) is sent its code; the others find it in their Rejoin box. */
  rematchReady(code: string): void {
    if (this.meta.phase !== 'game' || this.meta.rematch?.state === 'ready') return;
    this.meta = { ...this.meta, rematch: { state: 'ready', code } };
    this.commit();
    this.broadcastAll({ t: 'rematch', code });
    this.flush();
  }

  /** Q17: the Directory handed out the new room's code. It is kept before the room is made, so a retry or a restart uses the same one. */
  rematchAllocated(code: string): void {
    if (this.meta.rematch?.state !== 'asked' || this.meta.rematch.code !== undefined) return;
    this.meta = { ...this.meta, rematch: { state: 'asked', code } };
    this.commit();
  }

  /** R-15.6, C-187: relayed to every seat and kept (last 5) in the room record; the game is not touched. */
  private chat(seat: number, text: string): void {
    const r = postChat(this.meta.chat, seat, text, this.deps.clock.now());
    if (r.relay === null) return; // dropped: the sender is told nothing (Q15)
    this.meta = { ...this.meta, chat: r.c };
    this.commit();
    this.broadcastAll({ t: 'chat', m: r.relay });
  }

  /**
   * R-15.4, C-182, C-183: the vote is the room's, not the game's: it is kept in the room record (so "used this round"
   * survives a rejoin and a restart) and never touches the State or the log.
   */
  private collusionMessage(socketId: string, g: RoomGame, playerId: string, msg: Extract<ClientMsg, { t: 'collusion.start' | 'collusion.vote' }>): void {
    const now = this.deps.clock.now();
    const cs = this.meta.collusion;
    const step =
      msg.t === 'collusion.start'
        ? startCollusion(cs, { starter: playerId, accused: msg.accused, players: g.players, round: g.core.state().round.number, now })
        : voteCollusion(cs, { voter: playerId, yes: msg.yes, players: g.players, now });
    if (!step.ok) {
      // Refused (a second start this round, a vote already open, a repeat vote): the sender's screen is put right and
      // nobody else hears anything. Showing the open vote again, or that none is open.
      if (msg.t === 'collusion.start') this.emit(socketId, { t: 'collusion', c: shownOpen(cs, g.players) ?? { kind: 'closed' } });
      return;
    }
    const opened = msg.t === 'collusion.start';
    this.applyCollusion(g, step, opened);
  }

  private applyCollusion(g: RoomGame, step: CollusionStep, opened: boolean): void {
    let jobs = this.meta.jobs;
    const open = shownOpen(step.cs, g.players);
    if (open) jobs = schedule(jobs, { at: open.deadline, job: { kind: 'collusion' } });
    else jobs = cancel(jobs, (j) => j.kind === 'collusion');
    this.meta = { ...this.meta, collusion: step.cs, jobs };
    this.commit();
    // Q14: everyone is told a vote opened (deadline and who, never votes); only a passed vote is shown, to everyone.
    if (opened && open) this.broadcastAll({ t: 'collusion', c: open });
    if (step.passed !== null) this.broadcastAll({ t: 'collusion', c: { kind: 'passed', accused: step.passed } });
    // Blake 2026-12-06: a vote that can no longer pass (or ran out) only dismisses the modal: `closed`, no tally, no failure text.
    else if (step.ended) this.broadcastAll({ t: 'collusion', c: { kind: 'closed' } });
  }

  /** True when something changed and must be saved. */
  private gameStep(socketId: string, g: RoomGame, seat: number, msg: Extract<ClientMsg, { t: 'act' | 'idle' }>): boolean {
    if (msg.t === 'idle') {
      // §6.2: the actor's animations are done. A seq from before the decision began is stale and ignored (§5.1).
      const ms = this.turnMs();
      if (ms === null || !seqFresh(g, msg.seq)) return false;
      const r = onIdle(this.meta.timer, seat, this.deps.clock.now(), ms);
      if (r.started.length === 0) return false;
      this.started(r.t, r.jobs, r.started);
      return true;
    }
    const r = handleAct(g, seat, msg);
    if (r.accepted) this.syncTimers(r.entry!.events);
    if (r.accepted) this.syncGame();
    this.emit(socketId, { t: 'actResult', id: msg.id, result: r.result });
    if (r.accepted && r.entry) this.broadcastBatch(g, r.entry);
    if (r.accepted) this.releaseIfOver(g);
    return r.accepted;
  }

  /** C-163, C-174, C-175: the time is up: the server calls `timeout` once, if that decision is still due. */
  private runTurnEnd(key: string): void {
    const g = this.game;
    if (this.meta.phase !== 'game' || !g) return;
    // Alarms are at-least-once, and a human act may have landed first: only a started, still-due decision times out (§6.1).
    // online-bots §4.2: a bot never times out while its own botAct is queued (the timer stays as a safety net).
    const botQueued = this.meta.jobs.some((j) => j.job.kind === 'botAct' && j.job.key === key);
    if (botQueued || !shouldTimeOut(this.meta.timer, g.core.due(), key)) {
      this.syncTimers([]);
      return;
    }
    const r = g.core.apply(this.meta.timer.pending[key]!.seat, { kind: 'timeout' });
    if (!r.ok) {
      // Nothing the timer can do (the engine refused): stop counting it, and do not arm it again while it stays due.
      this.meta = { ...this.meta, timer: onRefused(this.meta.timer, key) };
      return;
    }
    this.afterAction(g, r.entry);
  }

  private runJob(job: Job, at: number): void {
    const f = this.meta.fight;
    switch (job.kind) {
      case 'fightDraw':
        // C-188. At-least-once: a stale alarm (the round moved on) does nothing.
        if (this.meta.phase === 'fight' && f && !drawsDone(f) && f.round === job.round) this.fightChanged(autoDraw(f, this.deps.clock.now()));
        return;
      case 'fightPick':
        // C-189.
        if (this.meta.phase === 'fight' && f && f.pickOrder[0] === job.playerId) this.fightChanged(autoPick(f, takenColors(this.fightPlayers(), f), this.deps.clock.now()));
        return;
      case 'turnStart': {
        // §6.2: no idle came before dueAt + cap, so the countdown begins now (counted from `at`, not from a late alarm).
        const ms = this.turnMs();
        if (ms === null) return;
        const r = onCap(this.meta.timer, job.key, at, ms);
        if (r.started.length > 0) this.started(r.t, r.jobs, r.started);
        return;
      }
      case 'turnEnd':
        return this.runTurnEnd(job.key);
      case 'botAct':
        return this.runBotAct(job.key, job.seat);
      case 'offline': {
        // Q9: the grace ran out. At-least-once: a player who has a socket again is not marked.
        if (this.meta.phase === 'closed' || !this.meta.lobby.players[job.playerId] || this.hasSocket(job.playerId)) return;
        const r = markOffline(this.meta.presence, job.playerId);
        this.meta = { ...this.meta, presence: r.p };
        if (r.changed) this.tellPresence(job.playerId);
        return;
      }
      case 'hostHandoff': {
        // Q7, §4.6: still the host and still without a socket: the next connected player by join order takes over.
        // Q17a (3): the same in a finished game, so a rematch can still be started.
        const l = this.meta.lobby;
        const over = this.isOver();
        if ((this.meta.phase !== 'lobby' && this.meta.phase !== 'fight' && !over) || l.host !== job.playerId || this.hasSocket(job.playerId)) return;
        const host = nextHost(l.joinOrder, l.host, (id) => this.hasSocket(id));
        if (host === null) return;
        this.meta = { ...this.meta, lobby: { ...l, host } };
        if (over && this.game) this.broadcastAll({ t: 'host', seat: this.hostSeat(this.game) ?? 0 });
        else this.broadcastLobby();
        return;
      }
      case 'rematchGo':
        // Q17: 30 s are up. At-least-once: a game already begun (everyone came) does nothing. Whoever is missing stays offline (Q17a 1).
        if (this.rematchMayStart(true)) this.beginGame();
        else if (this.meta.phase === 'starting' && !this.game) this.cancelRematch();
        return;
      case 'collusion': {
        // §8.2: the 20 s are up. At-least-once: a vote already settled does nothing.
        const g = this.game;
        if (!g || this.meta.phase !== 'game') return;
        const step = expireCollusion(this.meta.collusion, g.players, this.deps.clock.now());
        if (step.ok) this.applyCollusion(g, step, false);
        return;
      }
      case 'abandon':
        return this.runAbandon();
      case 'sweep':
        return this.sweep();
      case 'purge':
        // §7.5, Q13: 30 days on, an abandoned or finished game's saved state is deleted; the code stays closed.
        if (this.meta.phase === 'abandoned' || (this.meta.phase === 'game' && this.game?.core.state().result)) {
          if (this.meta.phase === 'game' && this.game) this.sendResult(this.game, this.deps.clock.now() - ABANDONED_KEEP_MS); // last chance before the game is deleted
          this.game = null;
          this.meta = { ...this.meta, phase: 'abandoned', ...(this.meta.phase === 'game' ? { over: true as const } : {}), game: null, jobs: [] };
          // Also what a failed load left behind (nothing of it was read into meta.game).
          this.deps.store.delete(GAME_KEY);
          for (const k of this.deps.store.list(LOG_PREFIX)) this.deps.store.delete(k);
        }
        return;
      case 'lobbyClose':
        // §4.6: nobody came back. The code is freed; a later join is told "closed".
        if (this.meta.phase === 'lobby' && this.meta.lobby.seats.length === 0) {
          this.meta = { ...this.meta, phase: 'closed', jobs: cancel(this.meta.jobs, (j) => j.kind === 'abandon') };
          this.save();
          this.deps.directory.freeCode(this.meta.code);
        }
        return;
      default:
        // Other handlers arrive with their tasks (fight 4.3, turn timers 6.2, presence 7.1, abandon 7.3, …).
        return;
    }
  }

  /** C-190, Q10: nobody online for 30 minutes. At-least-once: a stale alarm after someone came back does nothing. */
  private runAbandon(): void {
    const p = this.meta.phase;
    if (p === 'closed' || p === 'abandoned' || this.deps.hub.sockets().some((s) => s.playerId !== null)) return;
    const code = this.meta.code;
    if (p === 'game') {
      const g = this.game;
      if (!g || g.core.state().result) return; // a finished game is not abandoned (Task 10 closes it)
      // C-168 (R-12.5): no result record is written. The record is kept 30 days, then purged (§7.5).
      this.meta = { ...this.meta, phase: 'abandoned', timer: emptyTimer(), jobs: [{ at: this.deps.clock.now() + ABANDONED_KEEP_MS, job: { kind: 'purge' } }] };
      for (const id of g.players) if (!isBotId(id)) this.deps.directory.setEnded(id, code);
      return;
    }
    // A lobby or colour fight (Q12): nobody comes back, so the code and every player are freed.
    this.meta = { ...this.meta, phase: 'closed', fight: null, jobs: [] };
    this.deps.directory.freeCode(code);
    for (const id of this.meta.lobby.seats) if (!isBotId(id)) this.deps.directory.setActive(id, null);
  }

  private save(): void {
    saveAction(this.deps.store, this.meta, this.persisted);
    this.persisted = persistedOf(this.meta);
  }
}
