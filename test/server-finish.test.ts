// Pulled forward from Task 10.1 so a finished game never leaves its players stuck in the Directory (phase-4-online §7.3, Q12).
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import { nearEnd } from '../src/server/room/devStarts';
import { act, logLen, next, started, stored, tamper } from './helpers/startedRoom';

describe('Q12 §7.3: a finished game frees its players', () => {
  it('Q12: when the game is over every seat\'s open-game record is cleared, so they can create or join again', () => {
    const { r, socks, ids } = started(3, 'FFA');
    tamper(r, (g) => {
      g.state = nearEnd(g.state.settings, 3);
    });
    const rng = createSeededRng(11);
    const before = r.directoryCalls.length;
    for (let i = 0; i < 60 && !stored(r).state.result; i++) {
      const { seat, action } = next(r, rng);
      const len = logLen(r);
      act(r, socks[seat]!, `f${i}`, action);
      expect(logLen(r), `action ${i} accepted`).toBe(len + 1);
    }
    expect(stored(r).state.result).not.toBeNull();
    const cleared = r.directoryCalls.slice(before).filter((c) => c.fn === 'setActive' && c.args[1] === null).map((c) => c.args[0]);
    expect(new Set(cleared)).toEqual(new Set(ids));
  });
});
