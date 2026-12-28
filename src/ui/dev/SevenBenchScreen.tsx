// Dev-only: #/seven-bench (Task 5.3, addendum Q7). Replays to the worst-case 7 from the seeded 1,000-game
// search and shows the median of 5 timed 7-picker taps, for a screenshot from the real iPhone.
import { useEffect, useState } from 'react';
import { medianSeven, reachCase, type SevenCase, type SevenTiming } from './sevenBench';
import { WORST_SEVEN } from './worstSeven';

export default function SevenBenchScreen() {
  const [out, setOut] = useState<(SevenTiming & { runs: number[] }) | string>('Replaying the game…');
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const c: SevenCase = WORST_SEVEN;
        const s = await reachCase(c);
        // Warm up once (JIT), then the median of 5 (Q7).
        medianSeven(s, c.seat, () => performance.now(), 1);
        const m = medianSeven(s, c.seat, () => performance.now(), 5);
        if (live) setOut(m);
      } catch (e) {
        if (live) setOut(`Error: ${String(e)}`);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  const c = WORST_SEVEN;
  return (
    <div style={{ padding: 'calc(var(--sp-safe-top) + 16px) 20px 20px', font: '16px/1.5 Inter, system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22 }}>7 picker speed</h1>
      <p>
        Worst 7: {c.splits} splits (seed {c.seed}, action {c.actions}, seat {c.seat}).
      </p>
      {typeof out === 'string' ? (
        <p>{out}</p>
      ) : (
        <>
          <p style={{ fontSize: 40, fontWeight: 900, margin: '12px 0' }}>{out.pickerMs.toFixed(1)} ms</p>
          <p>Median picker tap (5 runs): {out.runs.map((r) => r.toFixed(1)).join(' · ')} ms</p>
          <p>listLegalMoves (median): {out.legalMs.toFixed(1)} ms</p>
          <p>{out.pickerMs >= 50 ? 'At or over 50 ms: A5 needed.' : 'Under 50 ms: A5 not needed.'}</p>
          <p style={{ color: '#5B6474' }}>{navigator.userAgent}</p>
        </>
      )}
    </div>
  );
}
