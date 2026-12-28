// NetworkSession (phase-4-online §5.3, §5.4): the GameSession a phone uses for an online game. It keeps the last snapshot
// and batches in memory and answers every read from them; the server holds the game. The UI runs unchanged on it.
import { listLegalMoves, noMoveReason, previewMove, type Move, type SeatView, type TurnStatus } from '../../engine/index';
import type { Batch, ClientMsg, ServerMsg, Snapshot } from '../../shared/protocol';
import type { ActResult, ChatMessage, Clock, CollusionShown, Connection, EventBatch, GameMeta, GameSession, MoveLogEntry, Presence, SeatInfo, SessionAction } from '../local/types';
import { localDeadline, offset } from './clockOffset';

/** The socket as the session sees it. Whoever builds it (the app, a test's fake server) owns reconnecting. */
export interface Transport {
  send(m: ClientMsg): void;
  onMessage(fn: (m: ServerMsg) => void): () => void;
  onState(fn: (c: Connection) => void): () => void;
  /** Close and open again; the server answers with a fresh snapshot (§7.3). */
  reconnect(): void;
  close(): void;
}

export interface NetworkSession extends GameSession {
  /** The seat this phone plays. */
  you(): number;
  /** A snapshot replaced the cache (after a reconnect): the board must show it afresh. Fires with the new seq. */
  onSnapshot(fn: (seq: number) => void): () => void;
  /** The server's room code. */
  code(): string;
  /** The server ended the game for this phone (abandoned), or asked it to update. */
  onEnded(fn: (m: Extract<ServerMsg, { t: 'ended' | 'updateRequired' }>) => void): () => void;
  /** Stops listening to the transport (the board is done with the game). The transport is the caller's to close. */
  dispose(): void;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function createNetworkSession(t: Transport, first: Snapshot, clock: Pick<Clock, 'now'>): NetworkSession {
  let snap = first;
  let view: SeatView = first.view;
  let status: TurnStatus = first.status;
  let history: MoveLogEntry[] = [...first.history];
  let lastSeq = first.seq;
  let seats: SeatInfo[] = first.seats;
  let presence: Presence[] = [...first.presence];
  // C-182: one vote per player per round. `usedRound` is the round the 🚨 was used in (null: not used); a new round clears it.
  let usedRound: number | null = first.collusionUsed ? first.view.round.number : null;
  /** §8.2: the open vote, with its deadline on this phone's clock. */
  const isUsed = () => usedRound !== null && usedRound === view.round.number;
  let off = offset(first.serverNow, clock.now());
  /** §8.2: the open vote, with its deadline on this phone's clock; and whether this phone has voted in it (final, R-15.4). */
  const localVote = (c: Extract<CollusionShown, { kind: 'open' }> | null) => (c ? { ...c, deadline: localDeadline(c.deadline, off) } : null);
  let openVote: Extract<CollusionShown, { kind: 'open' }> | null = first.collusion?.kind === 'open' ? localVote(first.collusion) : null;
  let iVoted = false;
  /** Server-clock deadlines by seat (what the server sent); `deadline(seat)` converts them. */
  let deadlines = new Map<number, number>();
  let connection: Connection = 'connected';
  let moves: { seq: number; seat: number; list: Move[] } | null = null;
  let pending: { id: string; resolve: (r: ActResult) => void } | null = null;
  let nextId = 1;
  // Action ids repeat on a retry (the server dedupes them), so they only need to differ between sessions.
  const salt = crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36);

  const listeners = new Set<(b: EventBatch) => void>();
  const chatListeners = new Set<(m: ChatMessage) => void>();
  const collusionListeners = new Set<(c: CollusionShown) => void>();
  const connectionListeners = new Set<(c: Connection) => void>();
  const presenceListeners = new Set<(seat: number) => void>();
  const snapshotListeners = new Set<(seq: number) => void>();
  const endedListeners = new Set<(m: Extract<ServerMsg, { t: 'ended' | 'updateRequired' }>) => void>();

  /** §5.3: a batch's `deadline` is the viewer's own running countdown, else the acting seat's; who owns it follows the phase. */
  const setDeadline = (v: SeatView, you: number, at: number | null) => {
    deadlines = new Map();
    if (at !== null) deadlines.set(v.phase === 'play' ? v.turn.seat : you, at);
  };
  setDeadline(view, first.you, first.deadline);

  const applySnapshot = (s: Snapshot) => {
    snap = s;
    view = s.view;
    status = s.status;
    history = [...s.history];
    lastSeq = s.seq;
    seats = s.seats;
    presence = [...s.presence];
    usedRound = s.collusionUsed ? s.view.round.number : null;
    off = offset(s.serverNow, clock.now());
    openVote = s.collusion?.kind === 'open' ? localVote(s.collusion) : null;
    setDeadline(view, s.you, s.deadline);
    moves = null;
  };

  const applyBatch = (b: Batch) => {
    view = b.view;
    status = b.status;
    off = offset(b.serverNow, clock.now());
    setDeadline(view, snap.you, b.deadline);
    history.push({ seq: b.seq, seat: b.seat, action: b.action, events: b.events, noMove: b.noMove });
    lastSeq = b.seq;
    moves = null;
  };

  const settle = (r: ActResult) => {
    const p = pending;
    pending = null;
    p?.resolve(r);
  };

  const offMessage = t.onMessage((m) => {
    switch (m.t) {
      case 'snapshot':
        // A reconnect: the cache is replaced and no batch fires; the Moves log shows what was missed (§7.3).
        applySnapshot(m.snap);
        settle({ ok: false, reason: 'resynced' });
        for (const fn of snapshotListeners) fn(lastSeq);
        return;
      case 'batch': {
        const b = m.batch;
        if (b.seq <= lastSeq) return; // a duplicate
        if (b.seq > lastSeq + 1) return t.reconnect(); // a gap: ask for a fresh snapshot instead of showing a jump
        applyBatch(b);
        const shown: EventBatch = { seq: b.seq, seat: b.seat, action: b.action, events: b.events };
        for (const fn of listeners) fn(clone(shown));
        return;
      }
      case 'actResult':
        if (pending && pending.id === m.id) settle(m.result);
        return;
      case 'deadline': {
        off = offset(m.serverNow, clock.now());
        if (m.at === null) deadlines.delete(m.seat);
        else deadlines.set(m.seat, m.at);
        return;
      }
      case 'presence':
        presence[m.seat] = m.online ? 'online' : 'offline';
        for (const fn of presenceListeners) fn(m.seat);
        return;
      case 'chat':
        for (const fn of chatListeners) fn({ ...m.m });
        return;
      case 'collusion': {
        const c = m.c.kind === 'open' ? localVote(m.c)! : m.c;
        openVote = c.kind === 'open' ? c : null;
        if (c.kind === 'open') iVoted = false;
        for (const fn of collusionListeners) fn(c);
        return;
      }
      case 'ended':
      case 'updateRequired':
        for (const fn of endedListeners) fn(m);
        return;
      default:
        return; // lobby messages are the lobby client's
    }
  });

  const offState = t.onState((c) => {
    connection = c;
    // An act still waiting when the link drops is not known to have landed: the board unlocks and the snapshot says.
    if (c !== 'connected') settle({ ok: false, reason: 'offline' });
    for (const fn of connectionListeners) fn(c);
  });

  const session: NetworkSession = {
    view: () => view,
    legalMoves(seat) {
      if (seat !== snap.you || view.phase !== 'play' || view.turn.seat !== seat) return [];
      // §5.4, Q20: the phone lists its own moves from its own view, once per seq.
      if (!moves || moves.seq !== lastSeq || moves.seat !== seat) moves = { seq: lastSeq, seat, list: listLegalMoves(view, seat) };
      return moves.list;
    },
    status: () => status,
    preview: (seat, move, on) => previewMove(on ?? view, seat, move),
    noMoveReason: (seat) => noMoveReason(view, seat),
    act(seat, action: SessionAction) {
      if (seat !== snap.you) return Promise.resolve({ ok: false, reason: 'not your seat' });
      // R1 carry-over: a second act before the first result is refused here and nothing is sent.
      if (pending) return Promise.resolve({ ok: false, reason: 'busy' });
      if (connection !== 'connected') return Promise.resolve({ ok: false, reason: 'offline' });
      const id = `${salt}-${nextId++}`;
      return new Promise<ActResult>((resolve) => {
        pending = { id, resolve };
        t.send({ t: 'act', id, seq: lastSeq, action });
      });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    history: () => history,
    seats: () => clone(seats),
    meta: (): GameMeta => ({ ...snap.meta }),
    idle: () => t.send({ t: 'idle', seq: lastSeq }),
    resync() {
      if (connection !== 'connected') t.reconnect();
    },
    deadline(seat) {
      const at = deadlines.get(seat);
      return at === undefined ? null : localDeadline(at, off);
    },
    stop() {
      // The socket belongs to the app (Leave game closes it); the board unmounting does not.
    },
    chat: (_seat, text) => t.send({ t: 'chat', text }),
    onChat(fn) {
      chatListeners.add(fn);
      return () => void chatListeners.delete(fn);
    },
    collusionUsed: () => isUsed(),
    startCollusion(_seat, accused) {
      if (isUsed()) return Promise.resolve({ ok: false, outcome: null });
      usedRound = view.round.number;
      t.send({ t: 'collusion.start', accused });
      // The outcome arrives on onCollusion (a passed vote), to everyone alike (Q14).
      return Promise.resolve({ ok: true, outcome: null });
    },
    vote(_seat, yes) {
      iVoted = true;
      t.send({ t: 'collusion.vote', yes });
      return Promise.resolve();
    },
    collusionVoted: () => iVoted,
    openCollusion: () => (openVote ? { ...openVote } : null),
    onCollusion(fn) {
      collusionListeners.add(fn);
      return () => void collusionListeners.delete(fn);
    },
    presence: (seat) => presence[seat] ?? 'online',
    onPresence(fn) {
      presenceListeners.add(fn);
      return () => void presenceListeners.delete(fn);
    },
    onConnection(fn) {
      connectionListeners.add(fn);
      return () => void connectionListeners.delete(fn);
    },
    you: () => snap.you,
    onSnapshot(fn) {
      snapshotListeners.add(fn);
      return () => void snapshotListeners.delete(fn);
    },
    code: () => snap.code,
    onEnded(fn) {
      endedListeners.add(fn);
      return () => void endedListeners.delete(fn);
    },
    dispose() {
      offMessage();
      offState();
    },
  };
  return session;
}
