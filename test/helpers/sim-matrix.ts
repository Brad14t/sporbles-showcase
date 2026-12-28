// The simulation matrix (plan Task 17): 8 valid (n, mode) pairs × 16 setting combos × 8 seeds = 1,024 cases.
// No full games (CLAUDE.md Testing, Blake 2026-12-05): each case is an opening run capped at OPENING_TURNS from
// the deal, plus a near-end run (every seat close to finishing) played on to its result. Every step of both is
// checked against every invariant.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Mode, Settings } from '../../src/engine/index';
import { createSeededRng } from '../../src/engine/index';
import { playFrom, playGame } from './simulate';
import { NEAR_END_STEPS, nearEnd } from './shortRuns';

export const OPENING_TURNS = 150;

const PAIRS: [number, Mode][] = [[3, 'FFA'], [4, '2v2'], [5, 'FFA'], [6, '2v2v2'], [6, '3v3'], [6, 'FFA'], [7, 'FFA'], [8, 'FFA']];
export const SEEDS = 8;
export const SHARDS = 8;

export interface SimCase {
  label: string;
  settings: Settings;
  seed: number;
}

export function allCases(): SimCase[] {
  const out: SimCase[] = [];
  for (const [n, mode] of PAIRS) {
    for (let bits = 0; bits < 16; bits++) {
      const settings: Settings = {
        playerCount: n,
        mode,
        teammateControl: Boolean(bits & 1),
        homeLock: Boolean(bits & 2),
        openHands: Boolean(bits & 4),
        turnTimerSeconds: bits & 8 ? 30 : null,
      };
      for (let seed = 1; seed <= SEEDS; seed++) {
        const flags = `${bits & 1 ? 'C' : 'c'}${bits & 2 ? 'L' : 'l'}${bits & 4 ? 'O' : 'o'}${bits & 8 ? 'T' : 't'}`;
        out.push({ label: `${n}p ${mode} ${flags} seed ${seed}`, settings, seed: seed * 1000 + bits * 10 + n });
      }
    }
  }
  return out;
}

/** Runs every SHARDS-th game starting at `shard`, and prints the turn counts for the report. */
export function runShard(shard: number): void {
  const cases = allCases().filter((_, i) => i % SHARDS === shard);
  describe(`simulation shard ${shard + 1}/${SHARDS} (spec §6, short runs)`, () => {
    it(`spec §6: ${cases.length} seeded openings (${OPENING_TURNS} turns) and ${cases.length} near-end runs keep every invariant; every near-end run reaches a result`, () => {
      const t0 = performance.now();
      const turns: number[] = [];
      let longest = { turns: -1, label: '' };
      const roll = { rolls: 0, hits: 0, expectedHits: 0, variance: 0 };
      for (const c of cases) {
        let open, end;
        try {
          open = playGame(c.settings, c.seed, { turnCap: OPENING_TURNS });
          end = playFrom(nearEnd(c.settings, c.seed), createSeededRng(c.seed + 1), { stepCap: NEAR_END_STEPS });
        } catch (e) {
          throw new Error(`${c.label} (seed ${c.seed}): ${(e as Error).message}`);
        }
        // An opening stops at the cap (or ends early); a near-end run must reach its result.
        expect(open.ended || open.turns === OPENING_TURNS, `${c.label} (seed ${c.seed}) opening: ${open.reason}`).toBe(true);
        expect(end.ended, `${c.label} (seed ${c.seed}) near end: ${end.reason ?? 'did not end'}`).toBe(true);
        for (const r of [open, end]) {
          roll.rolls += r.rolls;
          roll.hits += r.hits;
          roll.expectedHits += r.expectedHits;
          roll.variance += r.variance;
        }
        turns.push(end.turns);
        if (end.turns > longest.turns) longest = { turns: end.turns, label: `${c.label} (seed ${c.seed}) near end` };
      }
      const sorted = [...turns].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)]!;
      // R-15.1: over the shard, eliminations stay within 4σ of the chances they were rolled at (seeded, so deterministic).
      expect(roll.rolls, 'R-15.1: the shard should see kills').toBeGreaterThan(0);
      expect(Math.abs(roll.hits - roll.expectedHits), `R-15.1: elimination rate ${JSON.stringify(roll)}`).toBeLessThanOrEqual(4 * Math.sqrt(roll.variance));
      const ms = Math.round(performance.now() - t0);
      const report = { shard, games: cases.length, longest, median, ms, roll, turns };
      console.log(`SIM ${JSON.stringify(report)}`);
      // Vitest hides console output of passing tests, so also write the report when asked to.
      const dir = process.env.SIM_REPORT_DIR;
      if (dir) writeFileSync(join(dir, `sim-shard-${shard}.json`), JSON.stringify(report));
    }, 600_000);
  });
}
