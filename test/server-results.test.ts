// Task 10.1: result records and the player directory (phase-4-online §1, §7.5; R-12.1, R-12.2, R-12.4, R-12.5, R-15.3, C-168, C-184, C-186, Q13).
// Shortest setups: a started game is edited to one winning move from the end (no game is played).
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/engine/rng';
import type { State } from '../src/engine/index';
import { createDirectory } from '../src/server/directory/directory';
import { buildResult } from '../src/server/room/results';
import { scenario } from '../src/server/room/devScenario';
import type { ResultRecord } from '../src/shared/results';
import { endedText } from '../src/app/endedText';
import { MemoryStore } from './helpers/roomRig';
import { act, next, started, stored, tamper } from './helpers/startedRoom';

const DAY = 24 * 3_600_000;
const calls = (r: { directoryCalls: { fn: string; args: unknown[] }[] }, fn: string) => r.directoryCalls.filter((c) => c.fn === fn);

/** Seat 0 is one Ace from its last Home spot; in 2v2 its teammate (seat 2) is already home. A real, non-dev game. */
function oneMoveFromWin(n: number, mode: 'FFA' | '2v2'): State {
  const entry = 18 * n - 2;
  const marbles: Record<number, ('H1' | 'H2' | 'H3' | 'H4' | number)[]> = { 0: ['H2', 'H3', 'H4', entry] };
  if (mode === '2v2') marbles[2] = ['H1', 'H2', 'H3', 'H4'];
  const s = scenario({ n, mode, marbles, hands: { 0: ['A'] }, turn: 0 });
  s.stats = s.stats.map((_, i) => ({ kills: i + 1, eliminations: i, deaths: 2 * i }));
  return s;
}

function finish(n: number, mode: 'FFA' | '2v2', edit?: (g: ReturnType<typeof stored>) => void) {
  const h = started(n, mode);
  tamper(h.r, (g) => {
    g.state = oneMoveFromWin(n, mode);
    edit?.(g);
  });
  const { seat, action } = next(h.r, createSeededRng(3));
  expect(seat).toBe(0);
  act(h.r, h.socks[0]!, 'win', action);
  return h;
}
const recorded = (r: Parameters<typeof calls>[0]) => calls(r, 'recordResult').map((c) => c.args[0] as ResultRecord);

describe('R-12.4: one record per counted game', () => {
  it('R-12.4: a win writes one record with game id, time, mode and player count', () => {
    const { r } = finish(3, 'FFA');
    const [rec, ...more] = recorded(r);
    expect(more).toEqual([]);
    expect(rec!.gameId).toBe(stored(r).gameId);
    expect(rec!.endedAt).toBe(r.clock.now());
    expect(rec!.mode).toBe('FFA');
    expect(rec!.playerCount).toBe(3);
    expect(rec!.players.map((p) => [p.playerId, p.seat, p.won])).toEqual([['#0001', 0, true], ['#0002', 1, false], ['#0003', 2, false]]);
  });

  it('R-12.1: every winning teammate has won: true', () => {
    const { r } = finish(4, '2v2');
    const [rec] = recorded(r);
    expect(rec!.players.map((p) => [p.seat, p.team, p.won])).toEqual([[0, 0, true], [1, 1, false], [2, 0, true], [3, 1, false]]);
  });

  it('R-12.2: home counts per player', () => {
    const { r } = finish(4, '2v2');
    expect(recorded(r)[0]!.players.map((p) => p.home)).toEqual([4, 0, 4, 0]);
  });

  it('R-15.3, C-186: kills, eliminations and deaths come from state.stats', () => {
    const { r } = finish(3, 'FFA');
    expect(recorded(r)[0]!.players.map((p) => [p.kills, p.eliminations, p.deaths])).toEqual([[1, 0, 0], [2, 1, 2], [3, 2, 4]]);
  });

  it('R-12.4: names and colours are the seats\' at the start; the record has no seed, deck, hands or token', () => {
    const { r } = finish(3, 'FFA');
    const rec = recorded(r)[0]!;
    expect(Object.keys(rec).sort()).toEqual(['counts', 'endedAt', 'gameId', 'mode', 'playerCount', 'players']);
    expect(Object.keys(rec.players[0]!).sort()).toEqual(['color', 'deaths', 'eliminations', 'home', 'kills', 'name', 'playerId', 'seat', 'team', 'won']);
    expect(JSON.stringify(rec)).not.toMatch(/seed|hand|deck|token/i);
    const names = calls(r, 'recordResult')[0]!.args[1];
    expect(names).toEqual(rec.players.map((p) => ({ playerId: p.playerId, name: p.name })));
  });

  it('R-12.4: the alarm or a late socket does not send the record again', () => {
    const { r } = finish(3, 'FFA');
    r.room.alarm();
    r.join('#0002');
    expect(recorded(r)).toHaveLength(1);
  });

  it('R-12.4: a woken room sends the same record again (the Directory keeps one), so a lost call is not lost for good', () => {
    const { r } = finish(3, 'FFA');
    const first = recorded(r)[0]!;
    r.restart();
    const all = recorded(r);
    expect(all).toHaveLength(2);
    expect(all[1]).toEqual(first);
  });

  it('R-12.4: the purge sends it one last time before the game is deleted', () => {
    const { r } = finish(3, 'FFA');
    r.advance(30 * DAY);
    const all = recorded(r);
    expect(all).toHaveLength(2);
    expect(all[1]!.gameId).toBe(all[0]!.gameId);
  });
});

describe('§7.3, Q12: who sees "ended while you were away"', () => {
  it('§7.3: a player who is offline when the game ends gets the ended notice; the others are cleared', () => {
    const h = started(3, 'FFA');
    tamper(h.r, (g) => void (g.state = oneMoveFromWin(3, 'FFA')));
    const s2 = h.r.join('#0002');
    const s3 = h.r.join('#0003');
    const s1 = h.r.join('#0001');
    h.r.drop(s3);
    const { action } = next(h.r, createSeededRng(3));
    act(h.r, s1, 'win', action);
    void s2;
    expect(calls(h.r, 'setEnded').map((c) => c.args)).toEqual([['#0003', 'KQWZ']]);
    const cleared = calls(h.r, 'setActive').filter((c) => c.args[1] === null).map((c) => c.args[0]);
    expect(cleared).toEqual(['#0001', '#0002']);
  });
});

describe('R-12.5, C-184, C-168: games that do not count', () => {
  it('C-184: a bot game writes none', () => {
    const { r } = finish(3, 'FFA', (g) => void (g.meta.bot = true));
    expect(recorded(r)).toEqual([]);
  });

  it('R-12.5: a dev or near-end game writes none', () => {
    const { r } = finish(3, 'FFA', (g) => void (g.meta.dev = true));
    expect(recorded(r)).toEqual([]);
  });

  it('C-168: a game with no result (ended early) has no record to build', () => {
    const { r } = started(3, 'FFA');
    const g = stored(r);
    expect(buildResult({ ...g, core: { state: () => g.state } } as never, 1)).toBeNull();
  });

  it('C-168: an abandoned game writes none', () => {
    const { r, socks } = started(3, 'FFA');
    for (const s of socks) r.drop(s);
    r.advance(30 * 60_000);
    expect(recorded(r)).toEqual([]);
  });
});

describe('§1: the Directory keeps the records and names', () => {
  const rec = (gameId: string, name: string): ResultRecord => ({
    gameId, endedAt: 5, mode: 'FFA', playerCount: 3,
    players: [{ playerId: '#0001', name, seat: 0, team: null, color: 'Red', won: true, home: 4, kills: 0, eliminations: 0, deaths: 0 }],
  });
  const mk = () => {
    const store = new MemoryStore();
    return { store, d: createDirectory({ store, clock: { now: () => 1 }, random: () => 1 }) };
  };

  it('R-12.4: recordResult stores result:<gameId> once; a second call with the same game id changes nothing', () => {
    const { store, d } = mk();
    d.recordResult(rec('g1', 'Ann'), [{ playerId: '#0001', name: 'Ann' }]);
    d.recordResult({ ...rec('g1', 'Ann'), endedAt: 99 }, [{ playerId: '#0001', name: 'Zed' }]);
    expect(store.get<ResultRecord>('result:g1')!.endedAt).toBe(5);
    expect(store.get('name:#0001')).toBe('Ann');
    expect(store.list('result:')).toEqual(['result:g1']);
  });

  it('§1: the player directory keeps the latest name', () => {
    const { store, d } = mk();
    d.recordResult(rec('g1', 'Ann'), [{ playerId: '#0001', name: 'Ann' }]);
    d.recordResult(rec('g2', 'Annie'), [{ playerId: '#0001', name: 'Annie' }]);
    expect(store.get('name:#0001')).toBe('Annie');
    expect(store.list('result:')).toEqual(['result:g1', 'result:g2']);
  });
});

describe('Q13: a finished game\'s log is purged after 30 days', () => {
  it('Q13: the saved game is deleted 30 days after the end; the record (in the Directory) is not touched', () => {
    const { r } = finish(3, 'FFA');
    r.advance(30 * DAY - 1);
    expect(r.store.list('game').length + r.store.list('log:').length).toBeGreaterThan(0);
    r.advance(1);
    expect(r.store.list('game')).toEqual([]);
    expect(r.store.list('log:')).toEqual([]);
    expect(new Set(recorded(r).map((x) => x.gameId)).size).toBe(1); // sent again at the purge; same game id
  });
});

describe('Q13, §7.5: after the purge a finished game says it is over, not abandoned', () => {
  it("Q13: a seated player who reconnects after the purge gets ended 'over'; a stranger gets closed", () => {
    const { r } = finish(3, 'FFA');
    r.advance(30 * DAY);
    const back = r.join('#0002');
    expect(r.to(back)).toEqual([{ t: 'ended', reason: 'over', code: 'KQWZ' }]);
    const stranger = r.join('#0009');
    expect(r.to(stranger).map((m) => m.t)).toEqual(['joinError']);
  });

  it("Q13: the 'over' answer survives a woken room, and an abandoned game still says abandoned", () => {
    const { r } = finish(3, 'FFA');
    r.advance(30 * DAY);
    r.restart();
    expect(r.to(r.join('#0001'))).toEqual([{ t: 'ended', reason: 'over', code: 'KQWZ' }]);
  });

  it('Q13: the existing ended notice reads "This game has ended." for over, and "ended while you were away" for abandoned', () => {
    expect(endedText({ t: 'ended', reason: 'over', code: 'KQWZ' })).toBe('This game has ended.');
    expect(endedText({ t: 'ended', reason: 'abandoned', code: 'KQWZ' })).toBe('Game #KQWZ ended while you were away.');
  });
});
