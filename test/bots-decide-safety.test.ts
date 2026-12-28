// later.md / device-test T4: a bot decision that throws never stalls a game. decide() (bot-levels §3) logs it and plays
// Easy's choice for that bot instead (R-15.5), on both paths: the Room's botDecision (server alarm) and LocalSession
// (offline). One bot turn each; no game is played.
import { afterEach, describe, expect, it, vi } from 'vitest';

const { boom, thrower } = vi.hoisted(() => {
  const boom = { on: false };
  const thrower = (real: (...a: never[]) => unknown) => (...a: never[]) => {
    if (boom.on) throw new Error('bot blew up');
    return real(...a);
  };
  return { boom, thrower };
});
vi.mock('../src/bots/medium', async (orig) => {
  const real = await orig<typeof import('../src/bots/medium')>();
  return { ...real, mediumDecide: thrower(real.mediumDecide as never) };
});
vi.mock('../src/bots/hard', async (orig) => {
  const real = await orig<typeof import('../src/bots/hard')>();
  return { ...real, hardDecide: thrower(real.hardDecide as never) };
});
vi.mock('../src/bots/impossible', async (orig) => {
  const real = await orig<typeof import('../src/bots/impossible')>();
  return { ...real, impossibleDecide: thrower(real.impossibleDecide as never) };
});

import { decide } from '../src/bots/decide';
import { botRng, easyDecide } from '../src/bots/easy';
import { listLegalMoves, viewFor, type State } from '../src/engine/index';
import { botDecision } from '../src/server/room/bots';
import { scenario } from '../src/server/room/devScenario';
import { rig, seatsFor, settingsOf } from './helpers/sessionDriver';

const botTurn = (): State => scenario({ n: 3, marbles: { 0: [25], 1: [36], 2: [20] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['5', '2', 'K'] }, turn: 2 });
const rng = () => botRng(9, 2, 1, 1, 1);

afterEach(() => {
  boom.on = false;
  vi.restoreAllMocks();
});

describe('a bot that throws plays Easy instead (later.md, device-test T4)', () => {
  it.each(['medium', 'hard', 'impossible'] as const)('R-15.5: decide at %s logs the error and returns Easy\'s choice', (level) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = botTurn();
    const view = viewFor(s, 2);
    const easy = easyDecide(view, 2, listLegalMoves(view, 2), rng());
    boom.on = true;
    expect(decide(level, s, 2, rng())).toEqual(easy);
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0]![0])).toContain(level);
  });

  it('online-bots §4.1: the Room\'s botDecision (server alarm) gets a move, not a throw', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = botTurn();
    const easy = botDecision(s, 2, 9, 'easy');
    boom.on = true;
    expect(() => botDecision(s, 2, 9, 'impossible')).not.toThrow();
    expect(botDecision(s, 2, 9, 'impossible')).toEqual(easy);
  });

  it('phase-3-ui §3.3: offline, a throwing Hard bot still takes its turn', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const st = settingsOf(5, 'FFA');
    const r = rig(st, { seats: seatsFor(st, 'bot'), botLevel: 'hard', autoIdle: false, dev: true });
    r.session.idle();
    boom.on = true;
    r.clock.advance(800);
    expect(r.session.history(0)).toHaveLength(1);
    expect(r.session.history(0)[0]!.action.kind).toBe('move');
  });
});
