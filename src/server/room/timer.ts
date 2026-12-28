// The server-owned turn timer (phase-4-online §6; C-163, C-165, C-174, C-175). Pure: it only turns decisions that
// become due into stored timer state and alarm jobs; the Room runs the jobs. A decision's countdown starts at the
// acting seat's `idle` (its animations ended) or at dueAt + cap, whichever is first (§6.2).
import type { GameEvent } from '../../engine/index';
import { timerCap } from '../../shared/animation';
import type { Due } from '../../session/local/timer';
import type { Scheduled } from './jobs';

export interface TimerState {
  /** By Due.key. `startedAt` is null until the countdown has begun. */
  pending: Record<string, { seat: number; dueAt: number; cap: number; startedAt: number | null }>;
  /** Decisions whose timeout the engine refused: not armed again while they stay due (else every wake would retry). */
  refused: string[];
}

export const emptyTimer = (): TimerState => ({ pending: {}, refused: [] });

/**
 * Decisions now due: each new one is recorded with its cap (from the batch that made it due) and gets a `turnStart` job
 * at dueAt + cap. Keys no longer due are dropped (someone acted); keys already known keep their state and job.
 */
export function onDue(t: TimerState, due: readonly Due[], events: readonly GameEvent[], now: number): { t: TimerState; jobs: Scheduled[] } {
  const pending: TimerState['pending'] = {};
  const jobs: Scheduled[] = [];
  const cap = timerCap(events);
  const live = new Set(due.map((d) => d.key));
  const refused = (t.refused ?? []).filter((k) => live.has(k));
  for (const d of due) {
    if (refused.includes(d.key)) continue;
    const known = t.pending[d.key];
    if (known) {
      pending[d.key] = known;
    } else {
      pending[d.key] = { seat: d.seat, dueAt: now, cap, startedAt: null };
      jobs.push({ at: now + cap, job: { kind: 'turnStart', key: d.key, seat: d.seat } });
    }
  }
  return { t: { pending, refused }, jobs };
}

function start(t: TimerState, keys: readonly string[], at: number, turnMs: number): { t: TimerState; jobs: Scheduled[]; started: string[] } {
  const pending = { ...t.pending };
  const jobs: Scheduled[] = [];
  const started: string[] = [];
  for (const key of keys) {
    const p = pending[key];
    if (!p || p.startedAt !== null) continue; // already running (or gone): starting twice would move its deadline
    pending[key] = { ...p, startedAt: at };
    jobs.push({ at: at + turnMs, job: { kind: 'turnEnd', key, seat: p.seat } });
    started.push(key);
  }
  return { t: { ...t, pending }, jobs, started };
}

/** §6.2: the actor's `idle` starts every countdown of that seat that has not begun (pass phase: its own pick only). */
export function onIdle(t: TimerState, seat: number, now: number, turnMs: number): { t: TimerState; jobs: Scheduled[]; started: string[] } {
  return start(t, Object.keys(t.pending).filter((k) => t.pending[k]!.seat === seat), now, turnMs);
}

/** The cap ran out with no idle (actor offline or slow): the countdown starts at dueAt + cap, not when the alarm woke. */
export function onCap(t: TimerState, key: string, at: number, turnMs: number): { t: TimerState; jobs: Scheduled[]; started: string[] } {
  return start(t, [key], at, turnMs);
}

/** When `seat`'s running countdown ends (server ms), or null (not started, or TURN_TIMER OFF). */
export function deadlineOf(t: TimerState, seat: number, turnMs: number | null): number | null {
  if (turnMs === null) return null;
  const ends = Object.values(t.pending).flatMap((p) => (p.seat === seat && p.startedAt !== null ? [p.startedAt + turnMs] : []));
  return ends.length === 0 ? null : Math.min(...ends);
}

/** §6.1: the time is up only for a countdown that has begun and whose decision is still due (alarms are at-least-once). */
export function shouldTimeOut(t: TimerState, due: readonly Due[], key: string): boolean {
  const p = t.pending[key];
  return p !== undefined && p.startedAt !== null && due.some((d) => d.key === key);
}

/** The engine refused the timeout for `key`: stop counting it, and do not arm it again while it stays due. */
export function onRefused(t: TimerState, key: string): TimerState {
  const { [key]: _gone, ...pending } = t.pending;
  return { pending, refused: [...(t.refused ?? []), key] };
}
