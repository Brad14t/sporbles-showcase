// Task 0.1 (Q2): temporary bench Worker `bench-worker`. Measures the worst-case 7 on Workers Free.
// Guarded: every request needs ?key= matching the BENCH_KEY var set at deploy time, otherwise 404.
// The Worker is deleted after measuring (Blake: a measurement route must not stay live).
// Workers freeze performance.now() between I/O, so wall time here reads ~0: the CPU time comes from
// `wrangler tail --format json` (cpuTime) and the dashboard.
import { bench, type WorstSevenFixture } from './bench';
import fixture from '../../test/fixtures/worst-seven.json';

interface Env {
  BENCH_KEY?: string;
}

export default {
  fetch(req: Request, env: Env): Response {
    const url = new URL(req.url);
    if (url.pathname !== '/bench' || !env.BENCH_KEY || url.searchParams.get('key') !== env.BENCH_KEY) return new Response('Not found', { status: 404 });
    const n = Math.min(Number(url.searchParams.get('n') ?? '5') || 5, 20);
    const r = bench(fixture as unknown as WorstSevenFixture, n, () => performance.now(), url.searchParams.get("mode") === "server");
    return Response.json({ ...r, n });
  },
};
