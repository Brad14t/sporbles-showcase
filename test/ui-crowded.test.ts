// Task 5.2: crowded-marble picker (DESIGN-SPEC §14.2). UI only: it never offers anything not in legalMoves (R-6.4.4).
import { describe, expect, it } from 'vitest';
import { listLegalMoves, previewMove, type Settings, type State } from '../src/engine/index';
import { BOARD_SIZE } from '../src/ui/logic/boardGeometry';
import { calloutPoints, crowdOf, resolveTap, spacesApart, type Spot } from '../src/ui/logic/crowdedPicker';
import { buildMoveIndex } from '../src/ui/logic/moveIndex';
import { scenario } from './helpers/scenario';
import { shortRuns } from './helpers/shortRuns';

const track = (id: string, index: number): Spot => ({ id, loc: { kind: 'track', index }, homeOwner: null });
const home = (id: string, owner: number, slot: 1 | 2 | 3 | 4): Spot => ({ id, loc: { kind: 'home', slot }, homeOwner: owner });

describe('crowded picker (DESIGN-SPEC §14.2)', () => {
  it('DESIGN-SPEC §14.2: marbles or targets within 3 spaces get callouts', () => {
    // Counted along the track, round the wrap (72 spaces with 4 players).
    expect(spacesApart(track('a', 70), track('b', 1), 4)).toBe(3);
    expect(spacesApart(track('a', 10), track('b', 14), 4)).toBe(4);
    // Seat 0's Home Entry is 70: H1 is one step past it.
    expect(spacesApart(track('a', 69), home('h', 0, 1), 4)).toBe(2);
    expect(spacesApart(home('a', 0, 1), home('b', 0, 4), 4)).toBe(3);
    expect(spacesApart(home('a', 0, 1), home('b', 1, 1), 4)).toBeGreaterThan(3);
    // Two targets on one space (a J's +11 kill and a switch there) are 0 apart.
    expect(spacesApart(track('a', 5), track('b', 5), 4)).toBe(0);

    const spots = [track('m0-0', 10), track('m0-1', 12), track('m0-2', 13), track('m0-3', 40)];
    expect(crowdOf(spots[0]!, spots, 4).map((s) => s.id)).toEqual(['m0-0', 'm0-1', 'm0-2']);
    // Nothing within 3: no callout, the tap selects directly.
    expect(crowdOf(spots[3]!, spots, 4).map((s) => s.id)).toEqual(['m0-3']);
  });

  it('DESIGN-SPEC §14.2: callout copies sit inside the board, apart from each other and off their own spots', () => {
    const origins = [
      { x: 160, y: 270 },
      { x: 160, y: 287 },
      { x: 160, y: 304 },
    ];
    const pts = calloutPoints(origins);
    expect(pts).toHaveLength(3);
    for (const [i, p] of pts.entries()) {
      expect(Math.hypot(p.x - BOARD_SIZE / 2, p.y - BOARD_SIZE / 2)).toBeLessThanOrEqual(BOARD_SIZE / 2 - 36);
      expect(Math.hypot(p.x - origins[i]!.x, p.y - origins[i]!.y)).toBeGreaterThanOrEqual(40);
      for (const q of pts.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(40);
    }
  });

  it('R-6.4.4: the crowded picker never offers an option not in legalMoves (fuzz over seeded positions)', () => {
    const configs: Settings[] = [
      { playerCount: 4, mode: '2v2', teammateControl: true, homeLock: false, openHands: false, turnTimerSeconds: null },
      { playerCount: 6, mode: 'FFA', teammateControl: false, homeLock: true, openHands: false, turnTimerSeconds: null },
      { playerCount: 8, mode: 'FFA', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null },
    ];
    let crowds = 0;
    for (const [i, settings] of configs.entries()) {
      for (const s of shortRuns([settings], 5200 + i)) {
        if (s.phase === 'play') {
          const seat = s.turn.seat;
          const legal = listLegalMoves(s, seat);
          const ix = buildMoveIndex(legal, (m) => previewMove(s, seat, m));
          for (const c of s.hands[seat]!) {
            const e = ix.card(c.id);
            if (!e) continue;
            const marbleSpots = e.marbles.map((id): Spot => {
              const m = s.marbles.find((x) => x.id === id)!;
              return { id, loc: m.loc, homeOwner: m.loc.kind === 'home' ? m.owner : null };
            });
            for (const sp of marbleSpots) {
              const crowd = crowdOf(sp, marbleSpots, settings.playerCount);
              if (crowd.length > 1) crowds++;
              for (const o of crowd) expect(e.marbles).toContain(o.id);
              const targets = [...e.startTargets, ...(e.targetsByMarble[sp.id] ?? [])];
              const tSpots = targets.map((t): Spot => ({ id: t.key, loc: t.loc, homeOwner: t.homeOwner }));
              for (const t of tSpots) {
                for (const o of crowdOf(t, tSpots, settings.playerCount)) {
                  expect(legal).toContainEqual(targets.find((x) => x.key === o.id)!.move);
                }
              }
            }
          }
        }
      }
    }
    // The fuzz must actually reach crowded positions.
    expect(crowds).toBeGreaterThan(20);
  }, 120_000);

  it('DESIGN-SPEC §14.2: a scenario with three close marbles crowds all three', () => {
    const s = scenario({ n: 4, marbles: { 0: [10, 12, 13] }, hands: { 0: ['5'] } });
    const ix = buildMoveIndex(listLegalMoves(s, 0), (m) => previewMove(s, 0, m));
    const e = ix.card(s.hands[0]![0]!.id)!;
    const spots = e.marbles.map((id) => track(id, (s.marbles.find((m) => m.id === id)!.loc as { index: number }).index));
    expect(crowdOf(spots[0]!, spots, 4)).toHaveLength(3);
  });
});

describe('board taps (DESIGN-SPEC §6.F, §14.2)', () => {
  const hit = (id: string, kind: 'marble' | 'target', index: number, x: number, y: number) => ({ id, kind, spot: track(id, index), point: { x, y } });

  it('DESIGN-SPEC §6.F: a tap picks the nearest lit spot or movable marble within 22 px; lit spots win a tie', () => {
    const hits = [hit('m0-0', 'marble', 10, 100, 100), hit('t1', 'target', 30, 200, 200)];
    expect(resolveTap({ x: 110, y: 104 }, hits, 4)).toEqual({ kind: 'one', hit: hits[0] });
    expect(resolveTap({ x: 150, y: 150 }, hits, 4)).toEqual({ kind: 'none' });
    const tie = [hit('m0-0', 'marble', 10, 100, 100), hit('t1', 'target', 30, 100, 100)];
    expect(resolveTap({ x: 100, y: 100 }, tie, 4)).toMatchObject({ kind: 'one', hit: { id: 't1' } });
  });

  it('DESIGN-SPEC §14.2: a tap near one of several close marbles opens the crowd, same kind only', () => {
    const hits = [hit('m0-0', 'marble', 10, 100, 100), hit('m0-1', 'marble', 12, 100, 130), hit('t1', 'target', 11, 100, 115), hit('m0-2', 'marble', 40, 300, 300)];
    const r = resolveTap({ x: 101, y: 101 }, hits, 4);
    expect(r.kind).toBe('crowd');
    if (r.kind === 'crowd') expect(r.hits.map((h) => h.id)).toEqual(['m0-0', 'm0-1']);
  });

  it('C-181: a tap on the marked kill spot confirms it even when other lit spots are within 3 spaces (no callout)', () => {
    // R3 logs: a J kill picked from a callout, then the red spot tapped again, reopened the callout instead.
    const hits = [hit('t-kill', 'target', 20, 100, 100), hit('t-switch', 'target', 21, 100, 125), hit('t-other', 'target', 22, 100, 150)];
    expect(resolveTap({ x: 101, y: 101 }, hits, 4).kind).toBe('crowd');
    expect(resolveTap({ x: 101, y: 101 }, hits, 4, 't-kill')).toEqual({ kind: 'one', hit: hits[0] });
    // A tap on a neighbour of the marked spot still opens the crowd.
    expect(resolveTap({ x: 100, y: 126 }, hits, 4, 't-kill').kind).toBe('crowd');
  });
});
