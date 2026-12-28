// Task 2.2: the alarm job queue (phase-4-online §6.1): one DO alarm multiplexes every timer.
import { describe, expect, it } from 'vitest';
import { cancel, jobId, nextAlarm, schedule, takeDue, type Scheduled } from '../src/server/room/jobs';

const at = (t: number, job: Scheduled['job']): Scheduled => ({ at: t, job });

describe('§6.1: job queue', () => {
  it('§6.1: nextAlarm is the earliest job; scheduling the same jobId replaces it', () => {
    expect(nextAlarm([])).toBeNull();
    let q: Scheduled[] = [];
    q = schedule(q, at(500, { kind: 'lobbyClose' }));
    q = schedule(q, at(200, { kind: 'turnEnd', key: 't:1:1:0:0', seat: 0 }));
    expect(nextAlarm(q)).toBe(200);
    // The same id again moves it, it does not add a second one.
    q = schedule(q, at(900, { kind: 'turnEnd', key: 't:1:1:0:0', seat: 0 }));
    expect(q).toHaveLength(2);
    expect(nextAlarm(q)).toBe(500);
    // A different key is a different job.
    q = schedule(q, at(100, { kind: 'turnEnd', key: 't:1:2:1:1', seat: 1 }));
    expect(q).toHaveLength(3);
    expect(jobId({ kind: 'turnStart', key: 'k', seat: 0 })).not.toBe(jobId({ kind: 'turnEnd', key: 'k', seat: 0 }));
    expect(cancel(q, (j) => j.kind === 'turnEnd')).toEqual([at(500, { kind: 'lobbyClose' })]);
  });

  it('§6.1: takeDue returns jobs at or before now in order and keeps the rest', () => {
    const q: Scheduled[] = [
      at(300, { kind: 'purge' }),
      at(100, { kind: 'offline', playerId: '#0002' }),
      at(100, { kind: 'offline', playerId: '#0001' }),
      at(200, { kind: 'abandon' }),
    ];
    const { due, rest } = takeDue(q, 200);
    // By time, then by id.
    expect(due.map((d) => jobId(d.job))).toEqual(['offline:#0001', 'offline:#0002', 'abandon']);
    expect(rest).toEqual([at(300, { kind: 'purge' })]);
    expect(takeDue(q, 99).due).toEqual([]);
  });
});
