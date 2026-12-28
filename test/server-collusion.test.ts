// Task 8.2: the collusion vote on the server (phase-4-online §8.2; R-15.4, C-182, C-183, Q14). Short setups only.
import { describe, expect, it } from 'vitest';
import { VOTE_MS } from '../src/session/collusion';
import { GAME_KEY } from '../src/server/room/persist';
import type { RoomRig } from './helpers/roomRig';
import { started, tamper } from './helpers/startedRoom';

const collusion = (r: RoomRig, sock: string) => r.to(sock).filter((m) => m.t === 'collusion').map((m) => (m.t === 'collusion' ? m.c : null));
const gameBytes = (r: RoomRig) => JSON.stringify([r.store.get(GAME_KEY), r.store.list('log:').map((k) => r.store.get(k))]);
const room = (r: RoomRig) => r.store.get<{ collusion: { vote: { votes: Record<string, boolean>; deadline: number } | null; startedThisRound: string[] }; jobs: { job: { kind: string } }[] }>('room')!;

describe('R-15.4: starting a vote', () => {
  it("R-15.4: the starter's yes is automatic", () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    expect(room(r).collusion.vote!.votes).toEqual({ '#0001': true });
    const open = { kind: 'open', starter: 0, accused: [1], deadline: r.clock.now() + VOTE_MS };
    for (const s of socks) expect(collusion(r, s)).toEqual([open]);
    expect(room(r).jobs.map((j) => j.job.kind)).toContain('collusion');
  });

  it('R-15.4: a start that names nobody, a seat outside the game or the same seat twice is ignored', () => {
    const { r, socks } = started(3, 'FFA');
    for (const accused of [[], [3], [1, 1]]) r.say(socks[0]!, { t: 'collusion.start', accused });
    expect(room(r).collusion.vote).toBeNull();
    expect(room(r).collusion.startedThisRound).toEqual([]);
  });

  it('R-15.4: a start while a vote is open is refused and the sender is shown the open vote again', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[2]!, { t: 'collusion.start', accused: [0] });
    expect(room(r).collusion.vote!.votes).toEqual({ '#0001': true });
    expect(room(r).collusion.startedThisRound).toEqual(['#0001']);
    expect(collusion(r, socks[2]!).at(-1)).toMatchObject({ kind: 'open', starter: 0 });
    expect(collusion(r, socks[1]!)).toHaveLength(1); // the others heard nothing more
  });
});

describe('C-182: one vote per player per round', () => {
  it('C-182: a second start in the same round is refused, also after leave and rejoin and restart()', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: false });
    r.say(socks[2]!, { t: 'collusion.vote', yes: false }); // settled: failed
    expect(room(r).collusion.vote).toBeNull();
    const again = () => r.say(socks[0]!, { t: 'collusion.start', accused: [2] });
    again();
    expect(room(r).collusion.vote).toBeNull();
    expect(collusion(r, socks[0]!).at(-1)).toEqual({ kind: 'closed' }); // the refused sender is resynced: nothing is open
    r.drop(socks[0]!);
    const back = r.join('#0001');
    expect(r.last(back, 'snapshot')!.snap.collusionUsed).toBe(true);
    r.say(back, { t: 'collusion.start', accused: [2] });
    expect(room(r).collusion.vote).toBeNull();
    r.restart();
    r.say(back, { t: 'collusion.start', accused: [2] });
    expect(room(r).collusion.vote).toBeNull();
    // Someone else has not used theirs.
    r.say(socks[1]!, { t: 'collusion.start', accused: [2] });
    expect(room(r).collusion.vote).not.toBeNull();
  });

  it('C-182: a new round gives everyone their vote back', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: false });
    r.say(socks[2]!, { t: 'collusion.vote', yes: false });
    tamper(r, (g) => (g.state.round.number += 1)); // the next round (a position reached by editing, not by playing)
    r.say(socks[0]!, { t: 'collusion.start', accused: [2] });
    expect(room(r).collusion.vote).not.toBeNull();
  });
});

describe('C-183: the majority and what it changes', () => {
  it('C-183: passes with yes from more than half of all players: the red message goes to everyone', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1, 2] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: true }); // 2 of 3
    for (const s of socks) expect(collusion(r, s).at(-1)).toEqual({ kind: 'passed', accused: [1, 2] });
    expect(room(r).collusion.vote).toBeNull();
    expect(room(r).jobs.map((j) => j.job.kind)).not.toContain('collusion');
  });

  it('C-183: passes only with yes from more than half of all players, online or not', () => {
    const { r, socks } = started(4, '2v2');
    r.drop(socks[2]!);
    r.drop(socks[3]!);
    r.advance(15_000); // both are shown offline now
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: true }); // 2 of 4 is not more than half
    expect(room(r).collusion.vote).not.toBeNull();
    expect(collusion(r, socks[0]!).some((c) => c?.kind === 'passed')).toBe(false);
    // An offline player cannot vote; one who is back can, and that makes 3 of 4.
    const back = r.join('#0003');
    r.say(back, { t: 'collusion.vote', yes: true });
    expect(collusion(r, back).at(-1)).toEqual({ kind: 'passed', accused: [1] });
  });

  it('C-183: a failed or timed-out vote shows no failure, only a closed that dismisses the modal', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: false });
    r.say(socks[2]!, { t: 'collusion.vote', yes: false }); // cannot pass any more: failed
    for (const s of socks) expect(collusion(r, s)).toEqual([expect.objectContaining({ kind: 'open' }), { kind: 'closed' }]); // dismiss only, no failure message
    // And a vote nobody answers runs out at 20 s with the same silence.
    const { r: r2, socks: s2 } = started(3, 'FFA');
    r2.say(s2[0]!, { t: 'collusion.start', accused: [1] });
    r2.advance(VOTE_MS - 1);
    expect(room(r2).collusion.vote).not.toBeNull();
    r2.advance(1);
    expect(room(r2).collusion.vote).toBeNull();
    for (const s of s2) expect(collusion(r2, s).map((c) => c!.kind)).toEqual(['open', 'closed']);
    expect(room(r2).jobs.map((j) => j.job.kind)).not.toContain('collusion');
  });

  it('C-183: the game snapshot is byte-identical before and after a vote', () => {
    const { r, socks } = started(3, 'FFA');
    const before = gameBytes(r);
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: true });
    expect(gameBytes(r)).toBe(before);
  });

  it('Q14: no message carries individual votes', () => {
    const { r, socks } = started(4, '2v2');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: false });
    r.say(socks[2]!, { t: 'collusion.vote', yes: true });
    r.drop(socks[3]!);
    const back = r.join('#0004');
    const seen = [...socks, back].flatMap((s) => collusion(r, s));
    for (const c of seen) expect(Object.keys(c!).sort()).toSatisfy((k: string[]) => k.every((x) => ['kind', 'starter', 'accused', 'deadline'].includes(x)));
    expect(JSON.stringify(seen)).not.toContain('votes');
    expect(JSON.stringify(r.last(back, 'snapshot')!.snap.collusion)).not.toContain('"yes"');
  });
});

describe('C-182 §8.2: the open vote across a rejoin or a restart', () => {
  it('§8.2: a rejoin snapshot carries the open vote and its deadline; a restart keeps the vote and the 20 s end', () => {
    const { r, socks } = started(3, 'FFA');
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    const deadline = room(r).collusion.vote!.deadline;
    r.drop(socks[2]!);
    r.restart();
    const back = r.join('#0003');
    expect(r.last(back, 'snapshot')!.snap.collusion).toEqual({ kind: 'open', starter: 0, accused: [1], deadline });
    expect(r.last(back, 'snapshot')!.snap.collusionUsed).toBe(false);
    r.say(back, { t: 'collusion.vote', yes: true });
    expect(collusion(r, back).at(-1)).toEqual({ kind: 'passed', accused: [1] });
  });

  it('R-15.4: a player votes once; a second vote, or a vote with none open, is ignored', () => {
    const { r, socks } = started(4, '2v2');
    r.say(socks[1]!, { t: 'collusion.vote', yes: true }); // none open
    r.say(socks[0]!, { t: 'collusion.start', accused: [1] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: false });
    r.say(socks[1]!, { t: 'collusion.vote', yes: true }); // already voted
    expect(room(r).collusion.vote!.votes).toEqual({ '#0001': true, '#0002': false });
  });
});
