// online-bots Task 1.6: only people vote and count (R-15.4, C-183; spec §4.3, Q2). Short setups only.
import { describe, expect, it } from 'vitest';
import type { RoomRig } from './helpers/roomRig';
import { roomRig } from './helpers/roomRig';

const P = ['#0001', '#0002'];
/** 2v2 with 2 people (seats 0, 1) and 2 bots (seats 2, 3), started. */
function game() {
  const r = roomRig();
  const socks = P.map((id) => r.join(id));
  r.say(socks[0]!, { t: 'lobby.addBot' });
  r.say(socks[0]!, { t: 'lobby.addBot' });
  r.say(socks[0]!, { t: 'lobby.mode', mode: '2v2' });
  r.say(socks[0]!, { t: 'lobby.start' });
  return { r, socks };
}
const shown = (r: RoomRig, sock: string) => r.to(sock).flatMap((m) => (m.t === 'collusion' ? [m.c] : []));
const vote = (r: RoomRig) => r.store.get<{ collusion: { vote: { players: string[] } | null } }>('room')!.collusion.vote;

describe('bots: collusion', () => {
  it('bots R-15.4 C-183: with 2 people + 2 bots, 2 yes votes pass; 1 yes doesn\'t', () => {
    const { r, socks } = game();
    r.say(socks[0]!, { t: 'collusion.start', accused: [2, 3] });
    expect(shown(r, socks[1]!).at(-1)).toMatchObject({ kind: 'open', starter: 0, accused: [2, 3] }); // 1 yes of 2 people: open
    r.say(socks[1]!, { t: 'collusion.vote', yes: true });
    expect(shown(r, socks[1]!).at(-1)).toEqual({ kind: 'passed', accused: [2, 3] });
  });

  it('bots C-183: 1 yes and 1 no of 2 people fails', () => {
    const { r, socks } = game();
    r.say(socks[0]!, { t: 'collusion.start', accused: [3] });
    r.say(socks[1]!, { t: 'collusion.vote', yes: false });
    expect(shown(r, socks[0]!).at(-1)).toEqual({ kind: 'closed' });
  });

  it('bots R-15.4: a bot can be accused; a bot never starts or casts a vote', () => {
    const { r, socks } = game();
    r.say(socks[1]!, { t: 'collusion.start', accused: [2] });
    expect(vote(r)!.players).toEqual(P); // only people vote and count
    expect(shown(r, socks[0]!).at(-1)).toMatchObject({ kind: 'open', starter: 1, accused: [2] });
  });
});
