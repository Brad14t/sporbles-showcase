// A 7's walk with its kills in place (Blake, 2026-12-05; DESIGN-SPEC §14.4, phase-3-ui §6): each victim's kill
// plays when the walking marble reaches that victim's space, not after the walk.
import { describe, expect, it } from 'vitest';
import { applyMove, createSeededRng, listLegalMoves, previewMove, type GameEvent, type Move } from '../src/engine/index';
import { sevenWalkPlan } from '../src/ui/logic/sevenWalk';
import { scenario } from './helpers/scenario';

type Split = Extract<Move, { type: 'split7' }>;
const show = (plan: ReturnType<typeof sevenWalkPlan<{ marbleId: string; index: number; part: number | null }>>) =>
  plan.map((x) => (x.kind === 'step' ? `${x.marbleId}@${x.loc.kind === 'track' ? x.loc.index : x.loc.kind}` : `kill ${x.kill.marbleId}`));

describe('7 walk plan (R-10.7.3, DESIGN-SPEC §14.4)', () => {
  it('R-10.7.3: each marble passed is killed the moment the walker reaches its space, then the walk goes on', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5, 8] }, hands: { 0: ['7'] } });
    const move = listLegalMoves(s, 0).find((m): m is Split => m.type === 'split7')!;
    const p = previewMove(s, 0, move)!;
    expect(show(sevenWalkPlan(p.marbles, p.kills))).toEqual([
      'm0-0@4', 'm0-0@5', 'kill m1-0', 'm0-0@6', 'm0-0@7', 'm0-0@8', 'kill m1-1', 'm0-0@9', 'm0-0@10',
    ]);
  });

  it('R-10.7.3: a later part of a split kills at its own step, after the earlier part has walked', () => {
    const s = scenario({ n: 4, marbles: { 0: [3, 40], 1: [44] }, hands: { 0: ['7'] } });
    const move = listLegalMoves(s, 0).find(
      (m): m is Split => m.type === 'split7' && m.parts.length === 2 && m.parts[0]!.marbleId === 'm0-0' && m.parts[0]!.steps === 3 && m.parts[1]!.steps === 4,
    )!;
    const p = previewMove(s, 0, move)!;
    expect(show(sevenWalkPlan(p.marbles, p.kills))).toEqual(['m0-0@4', 'm0-0@5', 'm0-0@6', 'm0-1@41', 'm0-1@42', 'm0-1@43', 'm0-1@44', 'kill m1-0']);
  });

  it('R-10.7.3: the plan uses the kill events the move really produced (same order, nothing lost)', () => {
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5, 8] }, hands: { 0: ['7'] } });
    const move = listLegalMoves(s, 0).find((m): m is Split => m.type === 'split7')!;
    const r = applyMove(s, 0, move, createSeededRng(1));
    if (!r.ok) throw new Error(r.reason);
    const kills = r.events.filter((e): e is Extract<GameEvent, { type: 'kill' }> => e.type === 'kill');
    const plan = sevenWalkPlan(previewMove(s, 0, move)!.marbles, kills);
    expect(plan.flatMap((x) => (x.kind === 'kill' ? [x.kill] : []))).toEqual(kills);
  });

  it('R-10.7.3: a kill whose space is not on any path still plays, at the end of the walk', () => {
    const s = scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['7'] } });
    const move = listLegalMoves(s, 0).find((m): m is Split => m.type === 'split7')!;
    const p = previewMove(s, 0, move)!;
    const plan = sevenWalkPlan(p.marbles, [{ marbleId: 'mX', index: 60, part: 0 }]);
    expect(plan.at(-1)).toEqual({ kind: 'kill', kill: { marbleId: 'mX', index: 60, part: 0 } });
  });
});

describe('7 kill effects as the walk goes (DESIGN-SPEC §14.4, §6.F)', () => {
  it('R-10.7.3 / C-185: at the first kill one bubble and one marker; after the second, one "Killed 2 marbles with a 7" bubble and two markers', async () => {
    const { batchBubbles, markersAfter } = await import('../src/ui/logic/killMarkers');
    const { killsSoFar } = await import('../src/ui/logic/sevenWalk');
    const s = scenario({ n: 4, marbles: { 0: [3], 1: [5, 8] }, hands: { 0: ['7'] } });
    const move = listLegalMoves(s, 0).find((m): m is Split => m.type === 'split7')!;
    const r = applyMove(s, 0, move, createSeededRng(1));
    if (!r.ok) throw new Error(r.reason);
    // Two plain kills (the roll is the engine's; an elimination has its own bubble, ui-kill-markers).
    const events = r.events.map((e) => (e.type === 'kill' ? { ...e, eliminated: false, eliminationType: null } : e));
    const batch = { seq: 1, seat: 0, action: { kind: 'move' as const, move }, events };
    const seats = [0, 1, 2, 3].map((i) => ({ name: `P${i}`, color: 'Lime' as const }));
    const one = killsSoFar(batch, 1);
    expect(batchBubbles(one, seats as never, r.state.marbles).map((b) => b.text)).toEqual(["Killed P1's marble"]);
    expect(markersAfter([], one)).toHaveLength(1);
    const two = killsSoFar(batch, 2);
    expect(batchBubbles(two, seats as never, r.state.marbles).map((b) => b.text)).toEqual(['Killed 2 marbles with a 7']);
    expect(markersAfter([], two)).toHaveLength(2);
    // Home entries and other events are left to the end of the batch.
    expect(killsSoFar(batch, 9).events.every((e) => e.type === 'kill')).toBe(true);
  });
});

describe('7 kill effects follow the walk order (final review I1)', () => {
  it('R-10.7.3 / R-15.1: a ranged elimination that fires before the walk shows only its own kill, not the plain kill met later', async () => {
    const { killsPlayed } = await import('../src/ui/logic/sevenWalk');
    const plain = { type: 'kill', marbleId: 'm1-0', victimSeat: 1, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 5, attackerOnSpace: false, part: 0, eliminated: false, eliminationType: null } as const;
    const zap = { ...plain, marbleId: 'm1-1', index: 8, eliminated: true, eliminationType: 1 } as const;
    const batch = { seq: 1, seat: 0, action: { kind: 'move' as const, move: { type: 'split7' as const, cardId: 'c', parts: [{ marbleId: 'm0-0', steps: 7 }] } }, events: [plain, zap, { type: 'enterHome' as const, marbleId: 'm0-2' }] };
    // The walk plays the zap first (ranged, before the marble moves): only the zap is shown.
    expect(killsPlayed(batch, [zap]).events).toEqual([zap]);
    // Then the walker reaches the plain kill: both, in event order; other events stay for the end.
    expect(killsPlayed(batch, [zap, plain]).events).toEqual([plain, zap]);
  });
});
