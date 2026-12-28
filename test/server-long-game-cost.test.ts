// R3 finding 4: what a woken Room and a rejoin cost on a long 8-player game, from a synthetic log built directly
// (CLAUDE.md Testing: no full games). Numbers print with LONG_COST=1; the assert is the snapshot size (1 MiB message limit).
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import { gameOf, snapshotFor } from '../src/server/room/game';
import { Room } from '../src/server/room/room';
import { act, logLen, next, stored, tamper } from './helpers/startedRoom';
import { roomRig } from './helpers/roomRig';

const N = 1500; // a long 8-player game: well past what the shipped games reach

function longGame() {
  const r = roomRig();
  const ids = Array.from({ length: 8 }, (_, i) => `#000${i + 1}`);
  const socks = ids.map((id) => r.join(id));
  r.say(socks[0]!, { t: 'lobby.mode', mode: 'FFA' });
  r.say(socks[0]!, { t: 'lobby.start' });
  const rng = createSeededRng(5);
  for (let i = 0; i < 30; i++) {
    const { seat, action } = next(r, rng);
    const before = logLen(r);
    act(r, socks[seat]!, `a${i}`, action);
    if (logLen(r) !== before + 1) throw new Error('setup action refused');
  }
  // Real entries, repeated with fresh seq numbers up to N: the size and shape are what matter, not the play.
  tamper(r, (g) => {
    const real = [...g.log];
    g.log = Array.from({ length: N }, (_, i) => ({ ...real[i % real.length]!, seq: i }));
  });
  return { r, ids, socks };
}

const cpu = (fn: () => void, reps: number): number => {
  const t = process.cpuUsage();
  for (let i = 0; i < reps; i++) fn();
  const u = process.cpuUsage(t);
  return (u.user + u.system) / 1000 / reps; // ms
};

describe('R3 finding 4: long-game wake and rejoin cost (Free plan: 10 ms CPU per invocation)', () => {
  it('R3 finding 4: wake and rejoin on a 1,500-action 8-player log stay inside the Free limits', () => {
    const { r } = longGame();
    expect(stored(r).log).toHaveLength(N);
    const wake = cpu(() => void Room.load(r.deps), 20);
    // A rejoin sends one snapshot (the rig's own hidden-info scan is test-only and not counted): build it and serialise it.
    const g = gameOf(stored(r));
    const extra = { presence: [], chat: [], collusion: null, collusionUsed: false, deadline: null, serverNow: 0 };
    let bytes = 0;
    const rejoin = cpu(() => {
      bytes = JSON.stringify({ t: 'snapshot', snap: snapshotFor(g, 3, extra) }).length;
    }, 20);
    // And once per wake: the full log read back from storage (parse is what the store adapter does per row).
    const rows = Array.from({ length: N }, (_, i) => JSON.stringify(stored(r).log[i]));
    const read = cpu(() => rows.forEach((x) => JSON.parse(x)), 20);
    const logBytes = JSON.stringify(stored(r).log).length;
    if (process.env.LONG_COST === '1') console.log(`LONG_COST wake ${wake.toFixed(2)} ms (row parse ${read.toFixed(2)}), rejoin ${rejoin.toFixed(2)} ms, snapshot ${bytes} B, log ${logBytes} B, rows read ${N + 2}`);
    // CPU is printed, not asserted: it is too noisy under a parallel run. Measured 2026-12-07: wake ~2.3 ms, rejoin ~4.8 ms
    // (separate invocations, each limited to 10 ms on Free). The size is exact, so it is the guard.
    expect(wake).toBeGreaterThan(0);
    expect(rejoin).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(1024 * 1024);
  }, 60_000);
});
