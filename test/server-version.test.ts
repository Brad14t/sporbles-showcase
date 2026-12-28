// Task 7.5: protocol version and "update required" (phase-4-online §7.6). The protocol is pretended to be at version 3,
// so "previous" (2) and "older" (1) both exist.
import { describe, expect, it, vi } from 'vitest';
import { roomRig } from './helpers/roomRig';
import { started } from './helpers/startedRoom';

vi.mock('../src/shared/protocol', async (orig) => ({ ...(await orig<typeof import('../src/shared/protocol')>()), PROTOCOL_VERSION: 3 }));

const hello = (r: ReturnType<typeof roomRig>, playerId: string, v: number) => {
  const sock = r.open();
  r.say(sock, { t: 'hello', v, playerId, token: `tok-${playerId}-0123456789abcdef`, name: playerId, lastSeq: null });
  return sock;
};

describe('§7.6: protocol version', () => {
  it('§7.6: the current and previous protocol versions are accepted', () => {
    const r = roomRig();
    for (const [i, v] of [3, 2].entries()) {
      const sock = hello(r, `#000${i + 1}`, v);
      expect(r.last(sock, 'lobby')).not.toBeNull();
      expect(r.last(sock, 'updateRequired')).toBeNull();
      expect(r.closed).not.toContain(sock);
    }
  });

  it('§7.6: an older version gets updateRequired and keeps its seat for rejoin', () => {
    const { r, socks } = started(3, 'FFA');
    r.drop(socks[1]!);
    const state = JSON.stringify([...r.store.data]);
    const old = hello(r, '#0002', 1);
    expect(r.to(old)).toEqual([{ t: 'updateRequired' }]);
    expect(r.closed).toContain(old);
    expect(JSON.stringify([...r.store.data])).toBe(state); // nothing about the seat changed
    // The updated app comes back with the current version and gets its board.
    const fresh = hello(r, '#0002', 3);
    expect(r.last(fresh, 'snapshot')!.snap.you).toBe(1);
  });

  it('§7.6: a version from the future is not served either, and does not take a lobby seat', () => {
    const r = roomRig();
    r.join('#0001');
    const stranger = hello(r, '#0007', 4);
    expect(r.to(stranger)).toEqual([{ t: 'updateRequired' }]);
    expect(r.store.get<{ lobby: { seats: string[] } }>('room')!.lobby.seats).toEqual(['#0001']);
  });
});
