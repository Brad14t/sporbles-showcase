// 17 Collusion in the local session (R-15.4, C-182, C-183; phase-3-ui §3.6, Q7): the pure collusion reducer
// driven by the session clock. Bots vote no at once, so with one human a live vote fails straight away and shows
// nothing (C-183); the passed state is only in the gallery. Shaming only: it never touches the game.
import { castVote, newCollusion, onRound, settle, startVote, type CollusionState, type CollusionVote } from '../collusion';
import type { Clock, SeatInfo } from './types';

export interface CollusionDriver {
  /** C-182: this seat has started a vote this round. */
  used(seat: number): boolean;
  /** R-15.4: the starter votes yes; bots vote no at once (Q7). `outcome` is null while the vote is still open. */
  start(starter: number, accused: number[]): { ok: boolean; outcome: 'passed' | 'failed' | null };
  /** The vote still open, if any. */
  open(): CollusionVote | null;
  /** C-182 for the saved game: the round and the seats that started a vote in it (leave + rejoin keeps it). */
  snapshot(): { round: number; started: number[] };
}

const id = (seat: number) => `s${seat}`;

export function createCollusionDriver(deps: { seats: readonly SeatInfo[]; clock: Pick<Clock, 'now'>; round(): number; restore?: { round: number; started: number[] } | null }): CollusionDriver {
  let cs: CollusionState = deps.restore ? { ...newCollusion(), round: deps.restore.round, startedThisRound: deps.restore.started.map((s) => `s${s}`) } : newCollusion();
  const sync = () => {
    const r = onRound(cs, deps.round());
    if (r.ok) cs = r.cs;
  };
  const players = deps.seats.map((s) => id(s.seat));
  return {
    used(seat) {
      sync();
      return cs.startedThisRound.includes(id(seat));
    },
    start(starter, accused) {
      sync();
      const now = deps.clock.now();
      const r = startVote(cs, { starter: id(starter), accused: accused.map(id), players, now });
      if (!r.ok) return { ok: false, outcome: null };
      cs = r.cs;
      for (const s of deps.seats) {
        if (s.controller !== 'bot') continue;
        const v = castVote(cs, { voter: id(s.seat), yes: false, now });
        if (v.ok) cs = v.cs;
      }
      const settled = settle(cs, now);
      cs = settled.cs;
      return { ok: true, outcome: settled.outcome };
    },
    open: () => cs.vote,
    snapshot() {
      sync();
      return { round: cs.round, started: cs.startedThisRound.map((x) => Number(x.slice(1))) };
    },
  };
}
