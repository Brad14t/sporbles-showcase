// Task 6.1: the shared animation budget the server's turn timer uses (phase-4-online §6.2).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ANIM_MS, FLYBACK_MS, FOLD_MS, STRIP_MS, ELIMINATION_MS, ELIMINATION_WINDUP_MS, animationBudget, eventDurations, timerCap } from '../src/shared/animation';
import { ELIMINATIONS } from '../src/ui/logic/eliminationTiming';
import { createEventQueue } from '../src/ui/logic/eventQueue';
import type { EventBatch, GameEvent } from '../src/session/local/types';
import { fakeClock } from './helpers/fakeClock';

const kill = (eliminationType: 1 | 2 | 3 | 4 | 5 | 6 | null): GameEvent => ({
  type: 'kill', marbleId: 'm1-0', victimSeat: 1, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 5, attackerOnSpace: true, part: null,
  eliminated: eliminationType !== null, eliminationType,
});

describe('§6.2: animation budget', () => {
  it('C-163 §6.2: timerCap is budget + 2 s', () => {
    const events: GameEvent[] = [kill(null), { type: 'enterHome', marbleId: 'm0-0' }];
    expect(animationBudget(events)).toBe(ANIM_MS.kill);
    expect(timerCap(events)).toBe(ANIM_MS.kill + 2000);
    expect(timerCap([])).toBe(2000); // nothing to animate: the actor still gets 2 s to see the board
  });

  it('C-163 §6.2: timerCap never exceeds 20 s (a 7 with two eliminations)', () => {
    // C-179: the second elimination of one 7 skips its wind-up.
    const two: GameEvent[] = [kill(1), kill(2)];
    expect(animationBudget(two)).toBe(ELIMINATION_MS[1] + ELIMINATION_MS[2] - ELIMINATION_WINDUP_MS[2]);
    expect(timerCap(two)).toBeLessThanOrEqual(20_000);
    // Even a long batch (round start, fold, many kills) is held at 20 s.
    const long: GameEvent[] = [{ type: 'roundStart', number: 2 }, { type: 'fold', seat: 0 }, ...Array.from({ length: 8 }, () => kill(1))];
    expect(animationBudget(long)).toBeGreaterThan(20_000);
    expect(timerCap(long)).toBe(20_000);
  });

  it('C-163 §6.2: the elimination table is the UI table: one source', () => {
    for (const t of [1, 2, 3, 4, 5, 6] as const) {
      expect(ELIMINATIONS[t].ms).toBe(ELIMINATION_MS[t]);
      expect(ELIMINATIONS[t].windup).toBe(ELIMINATION_WINDUP_MS[t]);
    }
  });

  it('C-163 §6.2: the board plays with the same constants the budget counts (a changed table or a private copy fails)', () => {
    expect(ANIM_MS.fold).toBe(FOLD_MS);
    expect(ANIM_MS.roundStart).toBe(STRIP_MS);
    expect(ANIM_MS.kill).toBe(FLYBACK_MS);
    expect([FOLD_MS, STRIP_MS, FLYBACK_MS]).toEqual([3400, 1600, 900]); // phase-3-ui §6, §14.3, Q11
    const board = readFileSync(new URL('../src/ui/screens/09-game-board/GameBoard.tsx', import.meta.url), 'utf8');
    expect(board).toContain("from '../../../shared/animation'");
    for (const name of ['FLY_MS', 'WALK_MS', 'FLYBACK_MS', 'KILL_PAUSE_MS', 'STRIP_MS', 'FOLD_MS', 'REDUCED_MS']) {
      expect(board, `${name} is imported, not redefined`).not.toContain(`const ${name} =`);
      expect(board, `${name} is used`).toContain(name);
    }
  });

  it("C-163 §6.2: the UI event queue's total for a batch equals animationBudget", async () => {
    // Three recorded-shape batches: a new round, a plain kill with a home, and a 7 with two eliminations and a fold.
    const batches: GameEvent[][] = [
      [{ type: 'discard', seat: 0, cardId: '0-4H', timeout: false }, { type: 'reshuffle' }, { type: 'roundStart', number: 2 }],
      [kill(null), { type: 'enterHome', marbleId: 'm0-1' }],
      [kill(3), kill(5), { type: 'fold', seat: 2 }],
    ];
    for (const events of batches) {
      const clock = fakeClock(0);
      const times = new Map(events.map((e, i) => [e, eventDurations(events)[i]!]));
      const q = createEventQueue((e) => new Promise<void>((res) => void clock.setTimeout(res, times.get(e)!)));
      const batch: EventBatch = { seq: 1, seat: 0, action: { kind: 'timeout' }, events };
      q.push(batch);
      while (q.busy()) {
        await new Promise<void>((r) => setTimeout(r, 0));
        clock.runNext();
      }
      expect(clock.now()).toBe(animationBudget(events));
    }
  });
});
