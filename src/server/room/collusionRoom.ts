// The collusion vote in a Room (phase-4-online §8.2; R-15.4, C-182, C-183, Q14). Pure: wraps the shared reducer
// (src/session/collusion.ts) with playerId keys and seats, and decides what is shown. It never sees game state.
import { castVote, onRound, settle, startVote, type CollusionState } from '../../session/collusion';
import type { CollusionShown } from '../../session/local/types';
import { isBotId } from './lobby';

/** What happened to the vote, and what (if anything) everyone is told. Q14: never a tally, never a single vote. */
export interface CollusionStep {
  cs: CollusionState;
  /** False: the message was refused and nothing changed. */
  ok: boolean;
  /** C-183: passed → the red message with these seats. Failed or still open → null (nothing is shown). */
  passed: number[] | null;
  /** The vote ended this step (passed or failed): its deadline job can go. */
  ended: boolean;
}

const refused = (cs: CollusionState): CollusionStep => ({ cs, ok: false, passed: null, ended: false });

/** online-bots §4.3 (R-15.4, C-183 v1.6): only people vote and count; bots never start or cast a vote. */
const peopleIn = (players: readonly string[]): string[] => players.filter((id) => !isBotId(id));

/** Settles after a change (C-183): passes at once on a majority of all people, fails as soon as it cannot. */
function settled(cs: CollusionState, players: readonly string[], now: number): CollusionStep {
  const accused = cs.vote?.accused ?? [];
  const s = settle(cs, now);
  if (s.outcome === 'passed') return { cs: s.cs, ok: true, passed: accused.map((id) => players.indexOf(id)), ended: true };
  return { cs: s.cs, ok: true, passed: null, ended: s.outcome === 'failed' };
}

/** R-15.4, C-182: `accused` are seats; every one must be a seat of this game. `round` clears last round's starters. */
export function startCollusion(cs: CollusionState, input: { starter: string; accused: readonly number[]; players: readonly string[]; round: number; now: number }): CollusionStep {
  const { players } = input;
  const base = onRound(cs, input.round);
  if (!base.ok) return refused(cs);
  if (!input.accused.every((s) => Number.isInteger(s) && s >= 0 && s < players.length)) return refused(base.cs);
  // A bot can be accused (R-15.4); the voters are the people.
  const accused = input.accused.map((s) => players[s]!);
  const r = startVote(base.cs, { starter: input.starter, accused, players: [...players], voters: peopleIn(players), now: input.now });
  if (!r.ok) return refused(base.cs);
  return settled(r.cs, players, input.now);
}

/** R-15.4: one vote per player, final. */
export function voteCollusion(cs: CollusionState, input: { voter: string; yes: boolean; players: readonly string[]; now: number }): CollusionStep {
  const r = castVote(cs, { voter: input.voter, yes: input.yes, now: input.now });
  if (!r.ok) return refused(cs);
  return settled(r.cs, input.players, input.now);
}

/** The vote's deadline: whatever is not passed by now has failed, silently (C-183). */
export function expireCollusion(cs: CollusionState, players: readonly string[], now: number): CollusionStep {
  if (!cs.vote) return refused(cs);
  return settled(cs, players, now);
}

/** What a phone is shown for the open vote (the spec's `open` kind): deadline and who, never any votes (Q14). */
export function shownOpen(cs: CollusionState, players: readonly string[]): Extract<CollusionShown, { kind: 'open' }> | null {
  const v = cs.vote;
  if (!v) return null;
  return { kind: 'open', starter: players.indexOf(v.starter), accused: v.accused.map((id) => players.indexOf(id)), deadline: v.deadline };
}

/** C-182: has this player started a vote in `round`? (The snapshot's `collusionUsed`; kept across rejoin and restart.) */
export function usedBy(cs: CollusionState, playerId: string, round: number): boolean {
  return cs.round === round && cs.startedThisRound.includes(playerId);
}
