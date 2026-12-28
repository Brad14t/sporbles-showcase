import { describe, expect, it } from 'vitest';
import * as engine from '../src/engine/index';
import type { State } from '../src/engine/index';

describe('public engine API', () => {
  it('integration: a seeded 2v2 game played only through index.ts goes pass → play → round 2, and every seat\'s view hides the others\' hands', () => {
    const rng = engine.createSeededRng(2026);
    let s: State = engine.newGame({ playerCount: 4, mode: '2v2', teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null }, rng);
    const phases = new Set<string>([s.phase]);
    for (let step = 0; step < 500 && s.round.number < 2; step++) {
      let r: ReturnType<typeof engine.applyMove>;
      if (s.phase === 'pass') {
        const seat = s.round.passes.findIndex((p) => p === null);
        r = engine.pass(s, seat, s.hands[seat]![0]!.id, rng);
      } else {
        const seat = s.turn.seat;
        const moves = engine.listLegalMoves(s, seat);
        r = moves.length > 0 ? engine.applyMove(s, seat, moves[0]!, rng) : engine.discard(s, seat, s.hands[seat]![0]!.id, rng);
      }
      if (!r.ok) throw new Error(r.reason);
      s = r.state;
      phases.add(s.phase);
      for (let viewer = 0; viewer < 4; viewer++) {
        const v = engine.viewFor(s, viewer);
        v.hands.forEach((h, seat) => expect(Array.isArray(h)).toBe(seat === viewer));
      }
    }
    expect(s.round.number).toBe(2);
    expect([...phases]).toEqual(expect.arrayContaining(['pass', 'play']));
  });
});
