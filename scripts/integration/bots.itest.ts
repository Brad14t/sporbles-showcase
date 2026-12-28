// Online bots Task 3.1 / 3.2: two headless phones and bot seats on the real Worker. Capped at 3 bot actions: never a full game.
// Local: `npx wrangler dev` (with .dev.vars, DEV_STARTS=1), then `npx vitest run -c vitest.integration.config.ts scripts/integration/bots.itest.ts`.
// Live (Task 3.2): GAME_URL=https://… BOTS=1 (one bot; the add/remove dance is skipped; bot games write no record, R-12.5).
import { afterAll, expect, it } from 'vitest';
import { Phone, sleep } from './client';

const phones: Phone[] = [];
afterAll(() => phones.forEach((p) => p.close()));
const live = process.env.BOTS === '1';
const CAP = 3; // R-12.5: the run stops after 3 bot actions

it('online-bots §4: lobby bots, then 3 bot actions arrive as normal batches; no bot hand and no botSeed leaks', async () => {
  const n = Math.floor(Math.random() * 9000);
  const mk = (name: string, i: number) => {
    const p = new Phone(name, `#${String(1000 + ((n + i) % 8000)).padStart(4, '0')}`);
    phones.push(p);
    return p;
  };
  const [a, b] = [mk('Host', 0), mk('Guest', 1)];
  await a.hello();
  await b.hello();
  const code = await a.create('Lime');
  await a.connect(code);
  await b.connect(code);
  b.send({ t: 'lobby.color', color: 'Magenta' });
  const wanted = live ? 1 : 2;
  const botSeats = () => a.lobby!.seats.filter((s) => s.bot);
  const settle = async (ok: () => boolean) => {
    for (let i = 0; i < 40 && !ok(); i++) await sleep(100);
    expect(ok()).toBe(true);
  };
  if (live) {
    a.send({ t: 'lobby.addBot' });
    await settle(() => botSeats().length === 1);
  } else {
    a.send({ t: 'lobby.addBot' });
    a.send({ t: 'lobby.addBot' });
    await settle(() => botSeats().length === 2);
    a.send({ t: 'lobby.removeBot', id: botSeats()[0]!.playerId });
    await settle(() => botSeats().length === 1);
    a.send({ t: 'lobby.addBot' });
    await settle(() => botSeats().length === 2);
    await settle(() => b.lobby?.seats.filter((s) => s.bot).length === 2); // the guest sees the same bots
  }
  expect(botSeats()).toHaveLength(wanted);
  expect(a.lobby!.botLevel).toBe('easy');
  const bots = new Set(botSeats().map((s) => s.seat));

  const mode = live ? 'FFA' : '2v2'; // R-3.1: 3 seats = FFA, 4 seats = 2v2 (pass phase first)
  a.send({ t: 'lobby.mode', mode });
  await sleep(400);
  const snaps = [a, b].map((p) => p.next((m) => m.t === 'snapshot'));
  a.send({ t: 'lobby.start' });
  await Promise.all(snaps);

  // Humans play on until 3 bot actions have arrived on the host's phone.
  a.nudge();
  b.nudge();
  const botBatches = () => a.log.flatMap((m, i) => (m.t === 'batch' && bots.has(m.batch.seat) ? [{ seq: m.batch.seq, seat: m.batch.seat, i }] : []));
  const end = Date.now() + 120_000;
  while (botBatches().length < CAP && Date.now() < end) await sleep(100);
  a.acting = false;
  b.acting = false;
  expect(botBatches().length).toBeGreaterThanOrEqual(CAP);
  // �4.1: a bot's move arrives at least 1.2 s after the batch before it (the pace; animation time comes on top). Passes are staggered 250 ms instead.
  const batchAts = a.log.flatMap((m, i) => (m.t === 'batch' ? [{ i, at: a.logAt[i]! }] : []));
  const gaps = botBatches().slice(0, CAP).map(({ i, seat }) => ({ seat, kind: (a.log[i] as { batch: { action: { kind: string } } }).batch.action.kind, ms: batchAts.find((x) => x.i === i)!.at - batchAts[batchAts.findIndex((x) => x.i === i) - 1]!.at }));
  for (const g of gaps.filter((x) => x.kind !== 'pass')) expect(g.ms).toBeGreaterThanOrEqual(1000);
  console.log('bot batch gaps (ms after the batch before):', JSON.stringify(gaps));

  // Every bot action came to the guest too, as the same batch (same seq).
  const seqsA = botBatches().map((x) => x.seq);
  const seqsB = new Set(b.log.filter((m) => m.t === 'batch').map((m) => (m.t === 'batch' ? m.batch.seq : -1)));
  for (const s of seqsA.slice(0, CAP)) expect(seqsB.has(s)).toBe(true);

  // R-5.4: no message holds a bot's hand, and none carries botSeed.
  for (const p of [a, b]) {
    expect(JSON.stringify(p.log)).not.toContain('botSeed');
    for (const m of p.log) {
      const v = m.t === 'batch' ? m.batch.view : m.t === 'snapshot' ? m.snap.view : null;
      if (!v) continue;
      for (const s of bots) expect(Array.isArray(v.hands[s])).toBe(false);
    }
  }
  a.send({ t: 'lobby.leave' });
  b.send({ t: 'lobby.leave' });
  await sleep(300);
}, 180_000);
