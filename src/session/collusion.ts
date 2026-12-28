// Collusion vote — RULES.md R-15.4, C-182, C-183. A pure reducer for the session layer:
// it never sees game state, draws no randomness, and takes the time in as `now` (ms) (spec v1.0 §5).
// It is for shaming only and never changes the game.

/** R-15.4: every player has 20 s to vote. */
export const VOTE_MS = 20_000;

export interface CollusionVote {
  starter: string;
  accused: string[];
  /** Everyone in the game when the vote started; the majority is counted over all of them (C-183). */
  players: string[];
  deadline: number;
  votes: Record<string, boolean>;
}

export interface CollusionState {
  round: number;
  /** Who has started a vote this round (C-182). */
  startedThisRound: string[];
  vote: CollusionVote | null;
}

export type CollusionResult = { ok: true; cs: CollusionState } | { ok: false; reason: string };

const refuse = (reason: string): CollusionResult => ({ ok: false, reason });

export function newCollusion(): CollusionState {
  return { round: 0, startedThisRound: [], vote: null };
}

/** A new round number clears who has started a vote (C-182). An open vote runs on to its deadline. */
export function onRound(cs: CollusionState, round: number): CollusionResult {
  if (round === cs.round) return { ok: true, cs };
  return { ok: true, cs: { ...cs, round, startedThisRound: [] } };
}

/**
 * R-15.4: opens a vote; the starter votes yes. Refused if the starter already started one this round
 * (C-182), if a vote is open (that doesn't use up the starter's turn, spec v1.0 §8 Q7), or if the
 * starter or an accused player isn't in the game, or nobody is accused.
 */
export function startVote(
  cs: CollusionState,
  input: { starter: string; accused: string[]; players: string[]; now: number; voters?: string[] },
): CollusionResult {
  const { starter, accused, players, now } = input;
  // online-bots §4.3 (R-15.4, C-183 v1.6): who votes and counts; anyone in the game can be accused. Default: everyone.
  const voters = input.voters ?? players;
  // A vote past its deadline that nobody settled no longer blocks a new one if it failed: a failed vote shows
  // nothing (C-183), so closing it here loses nothing. A passed one stays until `settle` reports it.
  if (cs.vote && now >= cs.vote.deadline) {
    const s = settle(cs, now);
    if (s.outcome === 'failed') cs = s.cs;
  }
  if (cs.vote) return refuse('a vote is already open; settle it first');
  if (new Set(players).size !== players.length) return refuse('duplicate player');
  if (!players.includes(starter) || !voters.includes(starter)) return refuse('the starter is not in the game');
  if (cs.startedThisRound.includes(starter)) return refuse('one vote per player per round (C-182)');
  if (accused.length === 0) return refuse('nobody is accused');
  if (new Set(accused).size !== accused.length) return refuse('an accused player is listed twice');
  if (!accused.every((id) => players.includes(id))) return refuse('an accused player is not in the game');
  return {
    ok: true,
    cs: {
      ...cs,
      startedThisRound: [...cs.startedThisRound, starter],
      vote: { starter, accused: [...accused], players: [...voters], deadline: now + VOTE_MS, votes: { [starter]: true } },
    },
  };
}

/** One vote per player, final. Refused with no vote open, at or after the deadline, or from someone not in the game. */
export function castVote(cs: CollusionState, input: { voter: string; yes: boolean; now: number }): CollusionResult {
  const { voter, yes, now } = input;
  const v = cs.vote;
  if (!v) return refuse('no vote is open');
  if (now >= v.deadline) return refuse('the vote has ended');
  if (!v.players.includes(voter)) return refuse('the voter is not in the game');
  if (Object.hasOwn(v.votes, voter)) return refuse('this player has already voted');
  return { ok: true, cs: { ...cs, vote: { ...v, votes: { ...v.votes, [voter]: yes } } } };
}

/**
 * C-183: passes as soon as yes votes are more than half of all players. Fails as soon as that can no
 * longer happen, or at the deadline (spec v1.0 §8 Q6). Otherwise still open (null). A settled vote is cleared.
 */
export function settle(cs: CollusionState, now: number): { cs: CollusionState; outcome: 'passed' | 'failed' | null } {
  const v = cs.vote;
  if (!v) return { cs, outcome: null };
  const half = v.players.length / 2;
  const yes = v.players.filter((id) => Object.hasOwn(v.votes, id) && v.votes[id] === true).length;
  const notVoted = v.players.filter((id) => !Object.hasOwn(v.votes, id)).length;
  const closed = { ...cs, vote: null };
  if (yes > half) return { cs: closed, outcome: 'passed' };
  if (yes + notVoted <= half || now >= v.deadline) return { cs: closed, outcome: 'failed' };
  return { cs, outcome: null };
}
