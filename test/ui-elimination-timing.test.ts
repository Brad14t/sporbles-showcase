// Task 6.1: 18 Eliminations — which one, how long, and where it plays in the move (R-15.1, C-178, C-179;
// DESIGN-SPEC §6.F Eliminations, §14.4, §14.5; Blake 2026-12-05 decisions).
import { describe, expect, it } from 'vitest';
import { listLegalMoves, previewMove, type Move } from '../src/engine/index';
import { ELIMINATIONS, eliminationSpeed, eliminationTiming } from '../src/ui/logic/eliminationTiming';
import { sevenWalkPlan } from '../src/ui/logic/sevenWalk';
import { scenario } from './helpers/scenario';

type Split = Extract<Move, { type: 'split7' }>;
type K = { marbleId: string; index: number; part: number | null; eliminated: boolean; eliminationType: 1 | 2 | 3 | 4 | 5 | 6 | null };
const show = (plan: ReturnType<typeof sevenWalkPlan<K>>) =>
  plan.map((x) => (x.kind === 'step' ? `${x.marbleId}@${x.loc.kind === 'track' ? x.loc.index : x.loc.kind}` : `${x.kill.eliminated ? 'elim' : 'kill'} ${x.kill.marbleId}`));

describe('18 eliminations (R-15.1, DESIGN-SPEC §6.F)', () => {
  it('R-15.1: type 1–6 → Lightning, TNT, Fireball, Anvil, Blade, Vortex', () => {
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => ELIMINATIONS[t].name)).toEqual(['Lightning', 'TNT', 'Fireball', 'Anvil', 'Blade', 'Vortex']);
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => ELIMINATIONS[t].word)).toEqual(['KRAKOOM!', 'BOOM!', 'FWOOSH!', 'CLANG!', 'SHING!', 'SHLOOP!']);
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => ELIMINATIONS[t].range)).toEqual(['ranged', 'ranged', 'ranged', 'short', 'short', 'ranged']);
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => ELIMINATIONS[t].ms)).toEqual([3200, 2900, 2900, 2900, 2700, 2800]);
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => ELIMINATIONS[t].bubble('Pip'))).toEqual([
      'Zapped Pip ⚡', 'Blew up Pip 🧨', 'Torched Pip 🔥', 'Dropped an anvil on Pip', 'Sliced Pip in half ⚔️', 'Sent Pip into the void 🌀',
    ]);
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => ELIMINATIONS[t].moves('Pip'))).toEqual(['zapped Pip', 'blew up Pip', 'torched Pip', "anvil'd Pip", 'sliced Pip', 'voided Pip']);
  });

  it('DESIGN-SPEC §14.5: length × (1 − 0.2 × progress(view))', () => {
    const view = (n: number, home: number) => ({
      settings: { playerCount: n },
      marbles: Array.from({ length: n * 4 }, (_, i) => ({ loc: i < home ? { kind: 'home' as const, slot: 1 as const } : { kind: 'base' as const } })),
    });
    expect(eliminationSpeed(view(4, 0))).toBe(1);
    expect(eliminationSpeed(view(4, 4))).toBeCloseTo(0.9); // 4 of the 8-marble cap
    expect(eliminationSpeed(view(4, 8))).toBeCloseTo(0.8); // the cap: 20 % shorter
    expect(eliminationSpeed(view(4, 12))).toBeCloseTo(0.8);
    // A 3 s elimination at the cap ≈ 2.4 s (§14.5); Blake 2026-12-05: the effect only, not the 140 ms walk.
    expect(eliminationTiming(1, { speed: 0.8, second: false, reduced: false }).ms).toBeCloseTo(3200 * 0.8);
  });

  it('C-179: the second elimination of one 7 is cut to about 2 s with no wind-up', () => {
    for (const t of [1, 2, 3, 4, 5, 6] as const) {
      const first = eliminationTiming(t, { speed: 1, second: false, reduced: false });
      const second = eliminationTiming(t, { speed: 1, second: true, reduced: false });
      expect(first.startAt).toBe(0);
      expect(second.startAt).toBe(ELIMINATIONS[t].windup); // starts where the wind-up ends
      expect(second.ms).toBeGreaterThanOrEqual(1900);
      expect(second.ms).toBeLessThanOrEqual(2300);
    }
  });

  it('Reduce Motion: fades only, ~300 ms', () => {
    const r = eliminationTiming(4, { speed: 0.8, second: true, reduced: true });
    expect(r).toMatchObject({ effect: false, fadeMs: 300, startAt: 0 });
    expect(r.ms).toBe(600); // fade out on its space, fade in at base (DESIGN-SPEC §6.F)
  });
});

describe('where an elimination plays in the move (DESIGN-SPEC §14.4; Blake 2026-12-05)', () => {
  const seven = (marbles: Parameters<typeof scenario>[0]['marbles']) => {
    const s = scenario({ n: 4, marbles, hands: { 0: ['7'] } });
    const m = listLegalMoves(s, 0).find((x): x is Split => x.type === 'split7' && x.parts.length === 1)!;
    return previewMove(s, 0, m)!;
  };
  const kill = (marbleId: string, index: number, t: K['eliminationType']): K => ({ marbleId, index, part: 0, eliminated: t !== null, eliminationType: t });

  it('Blake 2026-12-05: on a 7 a ranged elimination fires before the marble moves, from where it started', () => {
    const p = seven({ 0: [3], 1: [5, 8] });
    expect(show(sevenWalkPlan(p.marbles, [kill('m1-0', 5, 1), kill('m1-1', 8, null)]))).toEqual([
      'elim m1-0', 'm0-0@4', 'm0-0@5', 'm0-0@6', 'm0-0@7', 'm0-0@8', 'kill m1-1', 'm0-0@9', 'm0-0@10',
    ]);
  });

  it('Blake 2026-12-05: Anvil and Blade strike mid-walk from 1 space short, then the marble steps on', () => {
    const p = seven({ 0: [3], 1: [5, 8] });
    expect(show(sevenWalkPlan(p.marbles, [kill('m1-0', 5, null), kill('m1-1', 8, 4)]))).toEqual([
      'm0-0@4', 'm0-0@5', 'kill m1-0', 'm0-0@6', 'm0-0@7', 'elim m1-1', 'm0-0@8', 'm0-0@9', 'm0-0@10',
    ]);
    // Next to the victim at the start: it strikes from where it stands.
    const q = seven({ 0: [3], 1: [4] });
    expect(show(sevenWalkPlan(q.marbles, [kill('m1-0', 4, 5)])).slice(0, 2)).toEqual(['elim m1-0', 'm0-0@4']);
  });

  it('C-178: an elimination ends exactly like a kill: same steps for the mover, the same victim sent home', () => {
    const p = seven({ 0: [3], 1: [5] });
    const plain = sevenWalkPlan(p.marbles, [kill('m1-0', 5, null)]);
    for (const t of [1, 2, 3, 4, 5, 6] as const) {
      const el = sevenWalkPlan(p.marbles, [kill('m1-0', 5, t)]);
      expect(el.filter((x) => x.kind === 'step')).toEqual(plain.filter((x) => x.kind === 'step'));
      expect(el.filter((x) => x.kind === 'kill').map((x) => x.kind === 'kill' && x.kill.marbleId)).toEqual(['m1-0']);
    }
  });
});
