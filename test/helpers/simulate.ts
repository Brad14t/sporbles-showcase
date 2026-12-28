// Plays one seeded bot game and checks the spec §6 invariants after every step.
// The checks here are written independently of the engine's move logic, so they can catch it.
import { decksFor } from '../../src/engine/deck';
import * as engine from '../../src/engine/index';
import { resolveBoard } from '../../src/engine/apply';
import type { GameEvent, Move, Result, Settings, State } from '../../src/engine/index';
import { botStep } from './bot';

export const TURN_CAP = 5_000;
/** Every loop step (passes and folds included), so a game that stalls without play turns still fails. */
export const STEP_CAP = 50_000;

export interface GameReport {
  turns: number;
  rounds: number;
  ended: boolean;
  reason?: string;
  /** R-15.1: kills rolled, eliminations hit, and the sum and variance of the chances rolled at. */
  rolls: number;
  hits: number;
  expectedHits: number;
  variance: number;
}

function locKey(m: State['marbles'][number]): string | null {
  if (m.loc.kind === 'track') return `t${m.loc.index}`;
  if (m.loc.kind === 'home') return `h${m.owner}-${m.loc.slot}`;
  return null;
}

const allHome = (s: State, seat: number) => s.marbles.filter((m) => m.owner === seat).every((m) => m.loc.kind === 'home');

/** Throws with a description on the first broken invariant. */
export function checkInvariants(prev: State | null, s: State): void {
  const n = s.settings.playerCount;
  for (let seat = 0; seat < n; seat++) {
    const count = s.marbles.filter((m) => m.owner === seat).length;
    if (count !== 4) throw new Error(`seat ${seat} has ${count} marbles`);
    if (s.round.folded[seat] && s.hands[seat]!.length > 0) throw new Error(`folded seat ${seat} still holds cards`);
  }
  const cards = [...s.drawPile, ...s.hands.flat(), ...s.played, ...s.foldedPile];
  const want = 54 * decksFor(n);
  if (cards.length !== want) throw new Error(`card count ${cards.length}, expected ${want}`);
  if (new Set(cards.map((c) => c.id)).size !== want) throw new Error('duplicate card id');
  const seen = new Set<string>();
  for (const m of s.marbles) {
    const k = locKey(m);
    if (k === null) continue;
    if (seen.has(k)) throw new Error(`two marbles at ${k}`);
    seen.add(k);
  }
  if (s.result) {
    const seats = s.result.kind === 'seat' ? [s.result.seat] : s.result.seats;
    if (!seats.every((seat) => allHome(s, seat))) throw new Error('winner is not all home');
    if (s.result.kind === 'team') {
      const team = s.result.team;
      const members = s.team.flatMap((t, seat) => (t === team ? [seat] : []));
      if (JSON.stringify(members) !== JSON.stringify(seats)) throw new Error('winner team does not match its seats');
    }
    if (s.phase !== 'over') throw new Error('winner set but the game is not over');
  }
  // R-15.3 / C-186: one stats row per seat; every kill is one death; an elimination is also a kill.
  if (s.stats.length !== n) throw new Error(`stats has ${s.stats.length} rows, expected ${n}`);
  let kills = 0;
  let deaths = 0;
  for (const [seat, st] of s.stats.entries()) {
    for (const v of [st.kills, st.eliminations, st.deaths]) {
      if (!Number.isInteger(v) || v < 0) throw new Error(`seat ${seat} has a bad stats count ${v}`);
    }
    if (st.eliminations > st.kills) throw new Error(`seat ${seat} has ${st.eliminations} eliminations but ${st.kills} kills`);
    kills += st.kills;
    deaths += st.deaths;
  }
  if (kills !== deaths) throw new Error(`total kills ${kills} ≠ total deaths ${deaths}`);
  if (prev) {
    for (const before of prev.marbles) {
      if (before.loc.kind !== 'home') continue;
      const after = s.marbles.find((m) => m.id === before.id)!;
      if (after.loc.kind !== 'home' || after.loc.slot < before.loc.slot) throw new Error(`${before.id} left home or moved back`);
    }
  }
}

/** R-15.3: `next.stats` must equal `prev.stats` plus exactly the kill events of this step. */
export function checkKillStats(prev: State, next: State, events: GameEvent[]): void {
  const want = prev.stats.map((st) => ({ ...st }));
  for (const e of events) {
    if (e.type !== 'kill') continue;
    want[e.attackerSeat]!.kills++;
    if (e.eliminated) want[e.attackerSeat]!.eliminations++;
    want[e.victimSeat]!.deaths++;
  }
  if (JSON.stringify(want) !== JSON.stringify(next.stats)) {
    throw new Error(`stats ${JSON.stringify(next.stats)} do not match the kill events (expected ${JSON.stringify(want)})`);
  }
}

/**
 * Checks a move against the rules on its own terms, before the engine applies it:
 * a 7 uses exactly 7 over 1–3 distinct marbles (R-10.7.1, R-10.7.2); a normal move never
 * passes or lands on a Blocker (R-8.1); with HOME_LOCK ON a track move never passes its
 * own Home Entry (R-7.8).
 */
export function checkAction(before: State, _seat: number, move: Move): void {
  if (move.type === 'split7') {
    const total = move.parts.reduce((t, p) => t + p.steps, 0);
    const distinct = new Set(move.parts.map((p) => p.marbleId)).size === move.parts.length;
    if (total !== 7 || move.parts.length < 1 || move.parts.length > 3 || !distinct || move.parts.some((p) => p.steps < 1)) {
      throw new Error(`a 7 must use exactly 7 over 1–3 distinct marbles: ${JSON.stringify(move.parts)}`);
    }
    return;
  }
  if (move.type !== 'forward' && move.type !== 'back4') return;
  const m = before.marbles.find((x) => x.id === move.marbleId)!;
  if (m.loc.kind !== 'track') return;
  const L = before.board.trackLength;
  const steps = move.type === 'back4' ? 4 : move.steps;
  const sign = move.type === 'back4' ? -1 : 1;
  const toEntry = (before.board.homeEntry[m.owner]! - m.loc.index + L) % L;
  const goHome = move.type === 'forward' && move.goHome === true;
  for (let i = 1; i <= steps; i++) {
    if (goHome && i > toEntry) break; // now in the home lane
    const idx = (((m.loc.index + sign * i) % L) + L) % L;
    const other = before.marbles.find((x) => x.loc.kind === 'track' && x.loc.index === idx);
    if (other && before.board.starter[other.owner] === idx) throw new Error(`${move.marbleId} passed or landed on a Blocker at ${idx}`);
  }
  if (move.type === 'forward' && before.settings.homeLock && !goHome && steps > toEntry) {
    throw new Error(`HOME_LOCK: ${move.marbleId} passed its own Home Entry`);
  }
}

/**
 * R-5.3 (addendum A1): `round.lastActor` is the seat of the last move or discard this round:
 * a play-phase move, discard or timeout sets it; a new round (roundStart) clears it; nothing else changes it.
 */
export function checkLastActor(prev: State, next: State, seat: number, kind: 'move' | 'discard' | 'pass' | 'timeout', events: GameEvent[]): void {
  let want = kind === 'move' || kind === 'discard' || (kind === 'timeout' && prev.phase === 'play') ? seat : prev.round.lastActor;
  if (events.some((e) => e.type === 'roundStart')) want = null;
  if (next.round.lastActor !== want) throw new Error(`round.lastActor is ${next.round.lastActor}, expected ${want} after ${kind} by seat ${seat}`);
}

/** Addendum A4 acceptance 5 (R-6.4.1): for the seat to act, noMoveReason is non-null exactly when it must burn. */
export function checkNoMoveReason(s: State): void {
  if (s.result || s.phase !== 'play') return;
  const seat = s.turn.seat;
  const reason = engine.noMoveReason(s, seat);
  const status = engine.turnStatus(s, seat);
  if ((reason !== null) !== (status === 'discard')) throw new Error(`noMoveReason ${reason} but turnStatus ${status} for seat ${seat}`);
  if (engine.noMoveReason(engine.viewFor(s, seat), seat) !== reason) throw new Error("noMoveReason differs on the seat's own view");
}

/** Addendum A2 (R-6.4.3): the preview taken before a move equals what the move did. */
export function checkPreview(prev: State, next: State, seat: number, move: Move, events: GameEvent[]): void {
  const p = engine.previewMove(prev, seat, move);
  if (!p) throw new Error(`previewMove gave null for a legal move ${JSON.stringify(move)}`);
  const kills = events.flatMap((e) =>
    e.type === 'kill' ? [{ marbleId: e.marbleId, victimSeat: e.victimSeat, attackerMarbleId: e.attackerMarbleId, index: e.index, attackerOnSpace: e.attackerOnSpace, part: e.part }] : [],
  );
  if (JSON.stringify(p.kills) !== JSON.stringify(kills)) throw new Error(`preview kills ${JSON.stringify(p.kills)} ≠ ${JSON.stringify(kills)}`);
  const home = events.flatMap((e) => (e.type === 'enterHome' ? [e.marbleId] : []));
  if (JSON.stringify(p.enterHome) !== JSON.stringify(home)) throw new Error(`preview enterHome ${JSON.stringify(p.enterHome)} ≠ ${JSON.stringify(home)}`);
  const killed = new Set(kills.map((k) => k.marbleId));
  for (const m of p.marbles) {
    if (killed.has(m.marbleId)) continue;
    const after = next.marbles.find((x) => x.id === m.marbleId)!.loc;
    if (JSON.stringify(after) !== JSON.stringify(m.to)) throw new Error(`preview puts ${m.marbleId} at ${JSON.stringify(m.to)}, the move put it at ${JSON.stringify(after)}`);
  }
}

export function playGame(settings: Settings, seed: number, caps: { turnCap?: number; stepCap?: number } = {}): GameReport {
  const rng = engine.createSeededRng(seed);
  return playFrom(engine.newGame(settings, rng), rng, caps);
}

/** Plays on from `start` (a new game or a scenario) with every check after every step, until a result or a cap. */
export function playFrom(start: State, rng: engine.Rng, caps: { turnCap?: number; stepCap?: number } = {}): GameReport {
  const turnCap = caps.turnCap ?? TURN_CAP;
  const stepCap = caps.stepCap ?? STEP_CAP;
  let s = start;
  checkInvariants(null, s);
  let turns = 0;
  const roll = { rolls: 0, hits: 0, expectedHits: 0, variance: 0 };
  for (let step = 0; !s.result; step++) {
    if (turns >= turnCap) return { turns, rounds: s.round.number, ended: false, reason: `hit the ${turnCap}-turn cap`, ...roll };
    if (step >= stepCap) return { turns, rounds: s.round.number, ended: false, reason: `hit the ${stepCap}-step cap`, ...roll };
    const seat = s.phase === 'pass' ? s.round.passes.findIndex((p) => p === null) : s.turn.seat;
    const action = botStep(s, seat, rng);
    let r: Result;
    switch (action.kind) {
      case 'pass':
        r = engine.pass(s, seat, action.cardId, rng);
        break;
      case 'timeout':
        r = engine.timeout(s, seat, rng);
        break;
      case 'discard':
        r = engine.discard(s, seat, action.cardId, rng);
        turns++;
        break;
      case 'move':
        checkAction(s, seat, action.move);
        // applyMove accepts only a move listLegalMoves offers (R-6.4.4); a refusal fails the game below.
        r = engine.applyMove(s, seat, action.move, rng);
        turns++;
        break;
    }
    if (!r.ok) throw new Error(`${action.kind} refused: ${r.reason}`);
    if (action.kind === 'timeout' && s.phase === 'play') turns++;
    checkLastActor(s, r.state, seat, action.kind, r.events);
    checkNoMoveReason(r.state);
    checkInvariants(s, r.state);
    checkKillStats(s, r.state, r.events); // R-15.3: only kill events move the stats
    if (action.kind === 'move') checkPreview(s, r.state, seat, action.move, r.events);
    if (action.kind === 'move') {
      // C-178: an elimination ends exactly like a kill, so the marbles match the roll-free resolution.
      if (JSON.stringify(r.state.marbles) !== JSON.stringify(resolveBoard(s, action.move).state.marbles)) {
        throw new Error(`marbles after ${JSON.stringify(action.move)} differ from the roll-free resolution`);
      }
      // R-15.1: tally every roll against the chance it was rolled at (worked out before the move).
      const chance = engine.eliminationChance(s);
      for (const e of r.events) {
        if (e.type !== 'kill') continue;
        roll.rolls++;
        if (e.eliminated) roll.hits++;
        roll.expectedHits += chance;
        roll.variance += chance * (1 - chance);
      }
    }
    s = r.state;
  }
  return { turns, rounds: s.round.number, ended: true, ...roll };
}
