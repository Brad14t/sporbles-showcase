import { describe, expect, it } from 'vitest';
import { castVote, newCollusion, onRound, settle, startVote, VOTE_MS, type CollusionState } from '../src/session/collusion';

const PLAYERS = ['a', 'b', 'c', 'd'];
const T0 = 1_000_000;

type Res = { ok: true; cs: CollusionState } | { ok: false; reason: string };
function ok(r: Res): CollusionState {
  if (!r.ok) throw new Error(r.reason);
  return r.cs;
}
/** Round 1, `starter` accuses `accused`, at T0. */
const opened = (starter = 'a', accused = ['b']) => ok(startVote(ok(onRound(newCollusion(), 1)), { starter, accused, players: PLAYERS, now: T0 }));
const vote = (cs: CollusionState, voter: string, yes: boolean, now = T0 + 1) => ok(castVote(cs, { voter, yes, now }));

describe('collusion vote (R-15.4)', () => {
  it('R-15.4: the starter votes yes automatically; any number of players can be accused; the accused can vote', () => {
    const cs = ok(startVote(newCollusion(), { starter: 'a', accused: ['b', 'c', 'd'], players: PLAYERS, now: T0 }));
    expect(cs.vote).toEqual({ starter: 'a', accused: ['b', 'c', 'd'], players: PLAYERS, deadline: T0 + 20_000, votes: { a: true } });
    expect(VOTE_MS).toBe(20_000);
    expect(vote(cs, 'b', false).vote!.votes).toEqual({ a: true, b: false });
  });

  it('C-182: a second vote by the same player in the same round is refused', () => {
    const done = settle(opened(), T0 + VOTE_MS).cs;
    expect(done.vote).toBeNull();
    expect(startVote(done, { starter: 'a', accused: ['c'], players: PLAYERS, now: T0 + VOTE_MS }).ok).toBe(false);
    expect(startVote(done, { starter: 'b', accused: ['c'], players: PLAYERS, now: T0 + VOTE_MS }).ok).toBe(true);
  });

  it('C-182: after onRound(next round) the same player may start again', () => {
    const done = settle(opened(), T0 + VOTE_MS).cs;
    const next = ok(onRound(done, 2));
    expect(startVote(next, { starter: 'a', accused: ['c'], players: PLAYERS, now: T0 + VOTE_MS }).ok).toBe(true);
    // The same round number again changes nothing.
    expect(ok(onRound(done, 1)).startedThisRound).toEqual(['a']);
  });

  it('C-182: a start refused because a vote is open does not use up the once-per-round (Q7)', () => {
    const cs = opened();
    expect(startVote(cs, { starter: 'b', accused: ['a'], players: PLAYERS, now: T0 + 1 }).ok).toBe(false);
    const done = settle(cs, T0 + VOTE_MS).cs;
    expect(startVote(done, { starter: 'b', accused: ['a'], players: PLAYERS, now: T0 + VOTE_MS }).ok).toBe(true);
  });

  it('C-183: 4 players — 2 yes fails, 3 yes passes', () => {
    const two = vote(vote(vote(opened(), 'b', true), 'c', false), 'd', false);
    expect(settle(two, T0 + 2).outcome).toBe('failed');
    const three = vote(vote(opened(), 'b', true), 'c', true);
    const r = settle(three, T0 + 2);
    expect(r.outcome).toBe('passed');
    expect(r.cs.vote).toBeNull();
  });

  it('C-183: players who never vote count against; the deadline fails the vote', () => {
    const cs = vote(opened(), 'b', true); // 2 yes of 4, c and d silent
    expect(settle(cs, T0 + VOTE_MS - 1).outcome).toBeNull();
    const r = settle(cs, T0 + VOTE_MS);
    expect(r.outcome).toBe('failed');
    expect(r.cs.vote).toBeNull();
  });

  it('C-183: 5 players need 3 yes', () => {
    const five = ['a', 'b', 'c', 'd', 'e'];
    const cs = ok(startVote(newCollusion(), { starter: 'a', accused: ['e'], players: five, now: T0 }));
    expect(settle(vote(cs, 'b', true), T0 + 2).outcome).toBeNull();
    expect(settle(vote(vote(cs, 'b', true), 'c', true), T0 + 2).outcome).toBe('passed');
  });

  it('C-183: settles early once the result is certain (Q6)', () => {
    const cs = vote(vote(opened(), 'b', false), 'c', false); // 1 yes; even d's yes would make only 2 of 4
    expect(settle(cs, T0 + 2).outcome).toBe('failed');
  });

  it('C-183: a vote after the deadline, a second vote, or a voter not in the game is refused', () => {
    const cs = opened();
    expect(castVote(cs, { voter: 'b', yes: true, now: T0 + VOTE_MS }).ok).toBe(false);
    expect(castVote(vote(cs, 'b', true), { voter: 'b', yes: false, now: T0 + 2 }).ok).toBe(false);
    expect(castVote(cs, { voter: 'a', yes: false, now: T0 + 2 }).ok).toBe(false); // the starter already voted yes
    expect(castVote(cs, { voter: 'z', yes: true, now: T0 + 2 }).ok).toBe(false);
    expect(castVote(newCollusion(), { voter: 'a', yes: true, now: T0 }).ok).toBe(false); // no vote open
  });

  it('C-183: once its deadline has passed, a vote nobody settled no longer blocks a new one', () => {
    const cs = opened(); // a's vote, never settled
    const r = startVote(cs, { starter: 'b', accused: ['c'], players: PLAYERS, now: T0 + 50_000 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cs.vote).toMatchObject({ starter: 'b', deadline: T0 + 50_000 + VOTE_MS, votes: { b: true } });
    expect(r.cs.startedThisRound).toEqual(['a', 'b']);
    // Before the deadline the open vote still blocks.
    expect(startVote(cs, { starter: 'b', accused: ['c'], players: PLAYERS, now: T0 + VOTE_MS - 1 }).ok).toBe(false);
  });

  it('C-183: an expired vote that passed but was never settled still blocks, so its result is not lost', () => {
    const cs = vote(vote(opened(), 'b', true), 'c', true); // 3 of 4 yes, never settled
    expect(startVote(cs, { starter: 'd', accused: ['c'], players: PLAYERS, now: T0 + 50_000 }).ok).toBe(false);
    expect(settle(cs, T0 + 50_000).outcome).toBe('passed');
  });

  it('R-15.4: a player may accuse themselves', () => {
    const cs = ok(startVote(newCollusion(), { starter: 'a', accused: ['a', 'b'], players: PLAYERS, now: T0 }));
    expect(cs.vote!.accused).toEqual(['a', 'b']);
  });

  it('R-15.4: startVote refuses an empty accused list, an accused player not in the game, or a starter not in the game', () => {
    const cs = newCollusion();
    expect(startVote(cs, { starter: 'a', accused: [], players: PLAYERS, now: T0 }).ok).toBe(false);
    expect(startVote(cs, { starter: 'a', accused: ['z'], players: PLAYERS, now: T0 }).ok).toBe(false);
    expect(startVote(cs, { starter: 'z', accused: ['a'], players: PLAYERS, now: T0 }).ok).toBe(false);
  });

  it('C-183: player ids that match object built-ins (constructor, toString) still vote and count', () => {
    const odd = ['constructor', 'toString', 'hasOwnProperty'];
    let cs = ok(startVote(newCollusion(), { starter: 'constructor', accused: ['toString'], players: odd, now: T0 }));
    expect(settle(cs, T0 + 1).outcome).toBeNull();
    cs = vote(cs, 'toString', true);
    expect(settle(cs, T0 + 2).outcome).toBe('passed');
  });

  it('R-15.4: state survives JSON unchanged, and inputs are never changed', () => {
    const cs = opened();
    const before = JSON.stringify(cs);
    const after = vote(cs, 'b', true);
    settle(after, T0 + 2);
    expect(JSON.stringify(cs)).toBe(before);
    expect(JSON.parse(JSON.stringify(after))).toEqual(after);
  });
});
