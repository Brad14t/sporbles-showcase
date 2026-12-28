// online-bots Task 1.4: due decisions → botAct jobs, and one job → a move (R-15.5, R-6.2.1; spec §4.1, §4.2).
// Seeded scenario positions only; nothing is played.
import { describe, expect, it } from 'vitest';
import { listLegalMoves, viewFor, type GameEvent } from '../src/engine/index';
import { scenario } from '../src/server/room/devScenario';
import { BOT_DELAY_MS, BOT_PASS_STAGGER_MS, botDecision, botDelay, botJobs } from '../src/server/room/bots';
import { jobId, type Scheduled } from '../src/server/room/jobs';
import { timerCap } from '../src/shared/animation';
import type { Due } from '../src/shared/due';

const NOW = 1_000_000;
const EVENTS: GameEvent[] = [{ type: 'roundStart', number: 1 } as GameEvent];
const CAP = timerCap(EVENTS);
const turn = (seat: number): Due => ({ seat, key: `t:1:1:0:${seat}`, phaseCode: 1 });
const pass = (seat: number): Due => ({ seat, key: `p:1:${seat}`, phaseCode: 0 });

describe('bots: botAct jobs', () => {
  it('bots §4.2: a due bot turn gets one botAct at dueAt + cap + 1,200', () => {
    expect(BOT_DELAY_MS).toBe(1_200);
    expect(botJobs([turn(2)], EVENTS, [2], [], null, NOW)).toEqual([{ at: NOW + CAP + 1_200, job: { kind: 'botAct', key: turn(2).key, seat: 2 } }]);
  });

  it('bots §4.2 TURN_TIMER: botDelay(null) and botDelay(10_000) are 1,200 (timer ÷ 4 = 2,500); botDelay(4_000) is 1,000', () => {
    expect(botDelay(null)).toBe(1_200);
    expect(botDelay(10_000)).toBe(1_200);
    expect(botDelay(4_000)).toBe(1_000);
    expect(botJobs([turn(1)], EVENTS, [1], [], 4_000, NOW)[0]!.at).toBe(NOW + CAP + 1_000);
  });

  it('bots R-6.2.1: pass picks are staggered 250 ms by bot-seat order', () => {
    expect(BOT_PASS_STAGGER_MS).toBe(250);
    const due = [pass(0), pass(1), pass(2), pass(3)]; // seats 1 and 3 are bots
    const jobs = botJobs(due, EVENTS, [1, 3], [], null, NOW);
    expect(jobs.map((j) => [j.job, j.at])).toEqual([
      [{ kind: 'botAct', key: 'p:1:1', seat: 1 }, NOW + CAP + 1_200],
      [{ kind: 'botAct', key: 'p:1:3', seat: 3 }, NOW + CAP + 1_200 + 250],
    ]);
  });

  it('bots §4.1: a key already queued is not queued twice; a person\'s key never gets a botAct', () => {
    const queued: Scheduled[] = [{ at: NOW, job: { kind: 'botAct', key: turn(2).key, seat: 2 } }];
    expect(botJobs([turn(2)], EVENTS, [2], queued, null, NOW + 50)).toEqual([]);
    expect(botJobs([turn(0)], EVENTS, [2], [], null, NOW)).toEqual([]);
    expect(botJobs([turn(2)], EVENTS, [], [], null, NOW)).toEqual([]); // a game with no bots
    expect(jobId({ kind: 'botAct', key: 'k', seat: 2 })).toBe('botAct:k');
  });
});

describe('bots: botDecision', () => {
  const play = scenario({ n: 3, marbles: { 1: [10], 2: [20] }, hands: { 1: ['5', '2', 'K'] }, turn: 1 });
  const seven = scenario({ n: 3, marbles: { 1: [10, 30] }, hands: { 1: ['7'] }, turn: 1 });
  const passPhase = scenario({ n: 4, mode: '2v2', hands: { 0: ['2'], 1: ['3', '4'], 2: ['5'], 3: ['6'] }, phase: 'pass' });

  it('bots R-15.5: botDecision returns a move that is in listLegalMoves (play turn, 7 split, pass pick)', () => {
    for (const s of [play, seven]) {
      const a = botDecision(s, 1, 42);
      expect(a?.kind).toBe('move');
      const legal = listLegalMoves(viewFor(s, 1), 1);
      expect(legal).toContainEqual((a as { move: unknown }).move);
    }
    const p = botDecision(passPhase, 1, 42);
    expect(p?.kind).toBe('pass');
    expect(passPhase.hands[1]!.map((c) => c.id)).toContain((p as { cardId: string }).cardId);
    // Nothing due for that seat → null (not its turn).
    expect(botDecision(play, 2, 42)).toBeNull();
  });

  it('bots §4.1: the same seed and position give the same decision', () => {
    expect(botDecision(play, 1, 7)).toEqual(botDecision(play, 1, 7));
    expect(botDecision(passPhase, 3, 7)).toEqual(botDecision(passPhase, 3, 7));
  });
});
