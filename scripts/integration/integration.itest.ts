// Task 9.1: the real Worker, the real DOs, headless phones. Capped at 20 actions per seat: never a full game.
// Run: `npx wrangler dev` (with .dev.vars) in one terminal, then `npx vitest run -c vitest.integration.config.ts`.
// GAME_URL=https://… points it at a deployed Worker instead (then no .dev.vars: DEV-only features are refused there).
import { afterAll, describe, expect, it } from 'vitest';
import type { Mode } from '../../src/engine/index';
import { Phone, sleep } from './client';

const phones: Phone[] = [];
afterAll(() => phones.forEach((p) => p.close()));

let counter = Math.floor(Math.random() * 9000);
const fresh = (name: string) => {
  const p = new Phone(name, `#${String(1000 + (counter++ % 8000)).padStart(4, '0')}`);
  phones.push(p);
  return p;
};

/** Creates a lobby with n phones, picks the mode (and the timer) and starts. Colours are made different so there is no fight. */
async function startGame(n: number, mode: Mode, timerSeconds: number | null = null) {
  const ps = Array.from({ length: n }, (_, i) => fresh(`P${i + 1}`));
  for (const p of ps) await p.hello();
  const COLORS = ['Lime', 'Magenta', 'Cyan', 'Orange', 'Red', 'Royal'];
  const code = await ps[0]!.create(COLORS[0]!);
  await ps[0]!.connect(code);
  for (const [i, p] of ps.slice(1).entries()) {
    await p.connect(code);
    p.send({ t: 'lobby.color', color: COLORS[i + 1]! as never });
  }
  await sleep(300);
  ps[0]!.send({ t: 'lobby.mode', mode });
  if (timerSeconds !== null) ps[0]!.send({ t: 'lobby.rules', rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: timerSeconds } });
  await sleep(300);
  expect(ps[0]!.lobby?.seats).toHaveLength(n);
  expect(ps[0]!.lobby?.mode).toBe(mode);
  const snaps = ps.map((p) => p.next((m) => m.t === 'snapshot'));
  ps[0]!.send({ t: 'lobby.start' });
  await Promise.all(snaps);
  return { ps, code };
}

async function until(cond: () => boolean, ms: number, what: string) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(100);
  }
}

describe('Task 9.1: Worker integration (capped, no full games)', () => {
  it('§5: FFA 3 — create, join, start, 20 actions each', async () => {
    const { ps } = await startGame(3, 'FFA');
    ps.forEach((p) => p.nudge());
    await until(() => ps.every((p) => p.actions >= 20), 60_000, 'every seat made 20 actions');
    ps.forEach((p) => (p.acting = false));
    expect(ps.every((p) => p.seq >= 20)).toBe(true);
  });

  it('§5: 2v2 (pass phase) — 20 actions each, then one disconnect and rejoin gets a snapshot', async () => {
    const { ps, code } = await startGame(4, '2v2');
    ps.forEach((p) => p.nudge());
    await until(() => ps.every((p) => p.actions >= 20), 60_000, 'every seat made 20 actions');
    ps.forEach((p) => (p.acting = false));
    // C-166: a phone drops and comes back: same seat, a fresh snapshot, the game as it is now.
    const p = ps[1]!;
    const seat = p.you;
    p.drop();
    await sleep(500);
    p.acting = false;
    await p.connect(code, p.seq); // resolves on the first snapshot
    expect(p.snap).not.toBeNull();
    expect(p.you).toBe(seat);
    expect(p.snap!.code).toBe(code);
    // §7.3: /api/me shows the game for the Rejoin box.
    expect(await p.me()).toMatchObject({ ok: true, game: { code, mode: '2v2', phase: 'game' } });
  });

  it('C-165: a 10 s turn timer times a seat out when it does not act', async () => {
    const { ps } = await startGame(3, 'FFA', 10);
    // Nobody acts: the first decision times out on the server's clock (cap = animation budget + 2 s, then 10 s).
    ps.forEach((p) => (p.acting = false));
    await until(() => ps.some((p) => p.timeouts > 0), 40_000, 'a timeout batch');
  });

  it('Q12: a player in a lobby cannot create or join another', async () => {
    const a = fresh('A');
    const b = fresh('B');
    await a.hello();
    await b.hello();
    const code = await b.create('Lime');
    await b.connect(code);
    await expect(b.create('Lime')).rejects.toThrow(/otherGame/);
    const c = fresh('C');
    await c.hello();
    await expect(c.connect('ZZZZ')).rejects.toThrow(/unknown/);
  });
});
