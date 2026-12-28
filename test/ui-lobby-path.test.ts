// Blake's 2026-12-07 crash path, end to end on the real room core: lobby → mode → start, plus a lobby Rejoin.
// (The crash itself was a React effect; test/app-effects guards that class. This covers the path's decisions and messages.)
import { describe, expect, it } from 'vitest';
import { createLobbyClient, type LobbyClient } from '../src/session/network/lobbyClient';
import { followStage, onlineScreen, type LobbyStage } from '../src/ui/logic/lobbyLive';
import { fakeLink, type FakeLink } from './helpers/fakeServer';
import { roomRig } from './helpers/roomRig';

const IDS = ['#0001', '#0002', '#0003'];

function phones() {
  const r = roomRig();
  const socks = IDS.map((id) => r.join(id, `P${id.slice(-1)}`));
  const links: FakeLink[] = IDS.map((id, i) => fakeLink(r, id, socks[i]!));
  const clients: LobbyClient[] = links.map((l) => createLobbyClient(l));
  links.forEach((l) => l.reconnect()); // a fresh hello, so each client hears the lobby from the start
  const stage: LobbyStage[] = IDS.map(() => 'waiting');
  const prev = IDS.map(() => ({ current: 'waiting' as LobbyStage }));
  const follow = () =>
    clients.forEach((c, i) => {
      const next = followStage(prev[i]!, c.lobby()!.stage);
      if (next) stage[i] = next;
    });
  const screens = () => clients.map((c, i) => onlineScreen({ started: c.snapshot() !== null, fresh: c.snapshot()?.seq === 0, starting: true, fight: c.fight() !== null, stage: stage[i]!, mode: c.lobby()?.mode ?? null }));
  return { r, links, clients, stage, follow, screens };
}

describe('§4.4 lobby → mode → start (Blake, 2026-12-07)', () => {
  it('R-3.1 §4.4: the host picks Free-for-all with 3 players: guests stay on 05 until the host taps Next, then all see 06; Start begins the game (Blake, 2026-12-07)', () => {
    const { clients, follow, screens } = phones();
    follow();
    expect(screens()).toEqual(['05-lobby-waiting', '05-lobby-waiting', '05-lobby-waiting']);
    clients[0]!.send({ t: 'lobby.mode', mode: 'FFA' });
    follow();
    for (const c of clients) expect(c.lobby()!.mode).toBe('FFA');
    // Blake's decision (2026-12-07 online test): picking a mode moves nobody; the host's Next moves everyone.
    expect(screens()).toEqual(['05-lobby-waiting', '05-lobby-waiting', '05-lobby-waiting']);
    clients[0]!.send({ t: 'lobby.stage', stage: 'mode' }); // Next
    follow();
    expect(screens()).toEqual(['06-lobby-mode', '06-lobby-mode', '06-lobby-mode']);
    clients[0]!.send({ t: 'lobby.start' });
    follow();
    for (const c of clients) expect(c.snapshot()?.seq).toBe(0);
    expect(screens()).toEqual(['08-game-starting', '08-game-starting', '08-game-starting']);
  });

  it('§4.4 §4.6: only the host moves the stage; the host’s Back on 06 takes everyone back to 05 (Blake, 2026-12-07)', () => {
    const { clients, follow, screens } = phones();
    clients[0]!.send({ t: 'lobby.mode', mode: 'FFA' });
    clients[1]!.send({ t: 'lobby.stage', stage: 'mode' }); // a guest cannot
    follow();
    expect(screens()).toEqual(['05-lobby-waiting', '05-lobby-waiting', '05-lobby-waiting']);
    clients[0]!.send({ t: 'lobby.stage', stage: 'mode' });
    follow();
    clients[0]!.send({ t: 'lobby.stage', stage: 'waiting' }); // Back
    follow();
    expect(screens()).toEqual(['05-lobby-waiting', '05-lobby-waiting', '05-lobby-waiting']);
  });

  it('§4.4: Next with no mode picked is refused', () => {
    const { clients } = phones();
    clients[0]!.send({ t: 'lobby.stage', stage: 'mode' });
    expect(clients[1]!.lobby()!.stage).toBe('waiting');
  });

  it('§4.4: a mode that no longer fits clears and everyone is back on waiting', () => {
    const { r, clients, stage, follow, screens } = phones();
    clients[0]!.send({ t: 'lobby.mode', mode: 'FFA' });
    clients[0]!.send({ t: 'lobby.stage', stage: 'mode' });
    follow();
    // A fourth player joins: FFA does not fit 4 (R-3.1), so the server clears the mode.
    r.join('#0004', 'P4');
    follow();
    expect(clients[0]!.lobby()!.mode).toBeNull();
    expect(clients[0]!.lobby()!.stage).toBe('waiting');
    expect(screens()).toEqual(['05-lobby-waiting', '05-lobby-waiting', '05-lobby-waiting']);
  });

  it('§7.3: Rejoin works for a lobby: a player who left the screen comes back to the same seat and mode', () => {
    const { links, clients } = phones();
    clients[0]!.send({ t: 'lobby.mode', mode: 'FFA' });
    links[2]!.cut(); // the app was closed (not Leave lobby)
    links[2]!.reconnect(); // Rejoin
    const l = clients[2]!.lobby()!;
    expect(l.seats.map((s) => s.playerId)).toEqual(IDS);
    expect(l.mode).toBe('FFA');
    expect(clients[2]!.error()).toBeNull();
  });
});

describe('§4.4 guests follow the host to the seating screen (Blake, 2026-12-07 online test)', () => {
  it('§4.4: the local stage follows the lobby stage once per change, taken now (not in a later React updater)', () => {
    const prev = { current: 'waiting' as LobbyStage };
    expect(followStage(prev, 'waiting')).toBeNull(); // unchanged: nothing to do
    expect(followStage(prev, 'mode')).toBe('mode');
    expect(prev.current).toBe('mode');
    expect(followStage(prev, 'mode')).toBeNull();
    expect(followStage(prev, 'waiting')).toBe('waiting');
  });
});
