// Manual helper: two headless phones join ROOM and stay connected for HOLD_S seconds (not part of any suite).
import { it } from 'vitest';
import { Phone, sleep } from './client';
it.skipIf(!process.env.ROOM)('hold (manual: ROOM=CODE HOLD_S=60)', async () => {
  const code = process.env.ROOM!;
  const ps = [new Phone('Bot1', `#${4000 + Math.floor(Math.random() * 999)}`), new Phone('Bot2', `#${5000 + Math.floor(Math.random() * 999)}`)];
  for (const p of ps) { await p.hello(); await p.connect(code); }
  await sleep(Number(process.env.HOLD_S ?? 60) * 1000);
  ps.forEach((p) => p.close());
}, 600_000);
