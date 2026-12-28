// One DO alarm multiplexes every timer (phase-4-online §6.1). The queue is plain data: pure functions, no clock.
export type Job =
  | { kind: 'turnStart'; key: string; seat: number }
  | { kind: 'turnEnd'; key: string; seat: number }
  /** online-bots §4.1: a bot's due decision, by the same key as the turn timer. */
  | { kind: 'botAct'; key: string; seat: number }
  | { kind: 'collusion' }
  | { kind: 'lobbyClose' }
  | { kind: 'hostHandoff'; playerId: string }
  | { kind: 'offline'; playerId: string }
  | { kind: 'abandon' }
  | { kind: 'sweep' }
  | { kind: 'fightDraw'; round: number }
  | { kind: 'fightPick'; playerId: string }
  | { kind: 'rematchGo' }
  | { kind: 'purge' };

export interface Scheduled {
  at: number;
  job: Job;
}

/** Stable identity: scheduling the same id replaces the earlier job. */
export function jobId(j: Job): string {
  switch (j.kind) {
    case 'turnStart':
    case 'turnEnd':
    case 'botAct':
      return `${j.kind}:${j.key}`;
    case 'hostHandoff':
    case 'offline':
    case 'fightPick':
      return `${j.kind}:${j.playerId}`;
    case 'fightDraw':
      return `${j.kind}:${j.round}`;
    default:
      return j.kind;
  }
}

export function schedule(q: readonly Scheduled[], s: Scheduled): Scheduled[] {
  const id = jobId(s.job);
  return [...q.filter((x) => jobId(x.job) !== id), s];
}

export function cancel(q: readonly Scheduled[], pred: (j: Job) => boolean): Scheduled[] {
  return q.filter((x) => !pred(x.job));
}

export function nextAlarm(q: readonly Scheduled[]): number | null {
  return q.length === 0 ? null : Math.min(...q.map((x) => x.at));
}

const byTime = (a: Scheduled, b: Scheduled) => a.at - b.at || (jobId(a.job) < jobId(b.job) ? -1 : jobId(a.job) > jobId(b.job) ? 1 : 0);

/** Jobs at or before `now`, ordered by time then id; the rest stay as they were. */
export function takeDue(q: readonly Scheduled[], now: number): { due: Scheduled[]; rest: Scheduled[] } {
  return { due: q.filter((x) => x.at <= now).sort(byTime), rest: q.filter((x) => x.at > now) };
}
