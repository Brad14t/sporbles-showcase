// A 7's walk with its kills in place (R-10.7.3; DESIGN-SPEC §14.4, phase-3-ui §6; Blake, 2026-12-05): the walker
// steps spot by spot, and each victim's kill (fly-back, marker, bubble — and in Step 6 its elimination) plays the
// moment the walker reaches that victim's space, then the walk goes on. Pure.
import type { MovePreview } from '../../session/local/types';

type Location = MovePreview['marbles'][number]['to'];

export type WalkStep<K> = { kind: 'step'; marbleId: string; loc: Location } | { kind: 'kill'; kill: K };

/** Eliminations that strike from 1 space short (Anvil, Blade); the others are ranged (DESIGN-SPEC §6.F). */
const SHORT = new Set([4, 5]);

/**
 * `moves` are previewMove's marbles in part order; `kills` the move's kill events in event order. A kill goes
 * right after the step of its part onto its space (`index`). An elimination (Blake, 2026-12-05): a ranged one
 * fires before its part's marble moves, from where it started; Anvil and Blade strike before the step onto the
 * victim's space, i.e. from 1 space short (or from the start when the victim is next to it). One that matches
 * no step plays at the end.
 */
export function sevenWalkPlan<K extends { index: number; part: number | null; eliminated?: boolean; eliminationType?: number | null }>(
  moves: MovePreview['marbles'],
  kills: readonly K[],
): WalkStep<K>[] {
  const left = [...kills];
  const out: WalkStep<K>[] = [];
  const take = (pred: (k: K) => boolean) => {
    for (let i = 0; i < left.length; ) {
      if (pred(left[i]!)) out.push({ kind: 'kill', kill: left.splice(i, 1)[0]! });
      else i++;
    }
  };
  const onPath = (k: K, mm: MovePreview['marbles'][number]) => k.part === mm.part && mm.path.some((l) => l.kind === 'track' && l.index === k.index);
  for (const mm of moves) {
    take((k) => k.eliminated === true && !SHORT.has(k.eliminationType ?? 0) && onPath(k, mm));
    for (const loc of mm.path) {
      const here = (k: K) => loc.kind === 'track' && k.index === loc.index && k.part === mm.part;
      take((k) => k.eliminated === true && SHORT.has(k.eliminationType ?? 0) && here(k));
      out.push({ kind: 'step', marbleId: mm.marbleId, loc });
      take((k) => k.eliminated !== true && here(k));
    }
  }
  for (const k of left) out.push({ kind: 'kill', kill: k });
  return out;
}

/** The batch as far as its first `count` kills: what the board's kill effects show at that moment of the walk. */
export function killsSoFar<B extends { events: readonly { type: string }[] }>(batch: B, count: number): B {
  let seen = 0;
  return { ...batch, events: batch.events.filter((e) => e.type === 'kill' && seen++ < count) };
}

/**
 * The batch as far as the kills the walk has played so far (final review I1): a ranged elimination fires before
 * the marble moves, so walk order and event order differ; only the kills already shown count, in event order.
 */
export function killsPlayed<B extends { events: readonly { type: string }[] }>(batch: B, played: readonly unknown[]): B {
  return { ...batch, events: batch.events.filter((e) => e.type === 'kill' && played.includes(e)) };
}
