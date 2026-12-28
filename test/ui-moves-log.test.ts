// Task 6.2: 16 Game info — Kills / Deaths (R-15.3, DESIGN-SPEC §14.6), Moves log ("Recent plays", §6.F) and
// Open hands (R-5.4). Copy approved by Blake, 2026-12-05; ties share a place (Blake, 2026-12-05).
import { describe, expect, it } from 'vitest';
import { viewFor, type GameEvent, type Move } from '../src/engine/index';
import type { MoveLogEntry, SeatInfo } from '../src/session/local/types';
import { handsRows, killRanking, movesLog, withRoundHeaders } from '../src/ui/logic/movesLog';
import { scenario } from './helpers/scenario';

const SEATS: SeatInfo[] = [
  { seat: 0, name: 'Blake', color: 'Lime', controller: 'human', team: null },
  { seat: 1, name: 'Max', color: 'Orange', controller: 'bot', team: null },
  { seat: 2, name: 'Jo', color: 'Cyan', controller: 'bot', team: null },
  { seat: 3, name: 'Sam', color: 'Magenta', controller: 'bot', team: null },
];
let seq = 0;
const entry = (seat: number, action: MoveLogEntry['action'], events: GameEvent[] = [], noMove: MoveLogEntry['noMove'] = null): MoveLogEntry => ({ seq: ++seq, seat, action, events, noMove });
const mv = (seat: number, move: Move, events: GameEvent[] = []) => entry(seat, { kind: 'move', move }, events);
const kill = (victimSeat: number, marbleId: string, over: Partial<Extract<GameEvent, { type: 'kill' }>> = {}): GameEvent => ({
  type: 'kill', marbleId, victimSeat, attackerSeat: 0, attackerMarbleId: 'm0-0', index: 12, attackerOnSpace: true, part: null, eliminated: false, eliminationType: null, ...over,
});
const rows = (es: MoveLogEntry[], viewer = 0) => movesLog(es, SEATS, viewer).map((r) => [r.name, r.rank, r.text, r.tags.join(' ')].join(' | '));

describe('16 Game info (R-15.3, R-5.4, DESIGN-SPEC §6.F, §14.6)', () => {
  it('R-15.3: Kills and Deaths tabs from state.stats, with medals for 1st–3rd', () => {
    const stats = [{ kills: 3, eliminations: 1, deaths: 1 }, { kills: 2, eliminations: 1, deaths: 0 }, { kills: 1, eliminations: 0, deaths: 2 }, { kills: 0, eliminations: 0, deaths: 3 }];
    // The 16 kills frame: 1st Blake 3 · 1 ⚡, 2nd Max, 3rd Jo, 4th Sam 0.
    expect(killRanking(stats, SEATS, 'kills').map((r) => [r.place, r.medal, r.name, r.count, r.eliminations, r.leader])).toEqual([
      [1, 'gold', 'Blake', 3, 1, true], [2, 'silver', 'Max', 2, 1, false], [3, 'bronze', 'Jo', 1, 0, false], [4, null, 'Sam', 0, 0, false],
    ]);
    // The 16 deaths frame: Sam 3, Jo 2, Blake 1, Max 0.
    expect(killRanking(stats, SEATS, 'deaths').map((r) => [r.place, r.name, r.count])).toEqual([[1, 'Sam', 3], [2, 'Jo', 2], [3, 'Blake', 1], [4, 'Max', 0]]);
    // Blake 2026-12-05: ties share the place and medal, seat order within a tie; every row tied for 1st leads.
    const tied = [{ kills: 2, eliminations: 0, deaths: 0 }, { kills: 2, eliminations: 0, deaths: 0 }, { kills: 1, eliminations: 0, deaths: 0 }, { kills: 0, eliminations: 0, deaths: 0 }];
    expect(killRanking(tied, SEATS, 'kills').map((r) => [r.place, r.medal, r.name, r.leader])).toEqual([
      [1, 'gold', 'Blake', true], [1, 'gold', 'Max', true], [3, 'bronze', 'Jo', false], [4, null, 'Sam', false],
    ]);
  });

  it('moves log: KILL, ELIMINATION, BURN 🔥 tags; folds of others listed', () => {
    seq = 0;
    const log = [
      mv(0, { type: 'forward', cardId: '0-9H', marbleId: 'm0-0', steps: 9 }, [kill(1, 'm1-0')]),
      mv(1, { type: 'forward', cardId: '0-3S', marbleId: 'm1-1', steps: 3 }),
      mv(2, { type: 'start', cardId: '0-KD', marbleId: 'm2-0' }),
      mv(3, { type: 'split7', cardId: '0-7C', parts: [{ marbleId: 'm3-0', steps: 4 }, { marbleId: 'm3-1', steps: 3 }] }, [{ type: 'enterHome', marbleId: 'm3-1' }]),
      mv(0, { type: 'switch', cardId: '0-JH', marbleId: 'm0-1', targetId: 'm2-2' }),
      entry(1, { kind: 'discard', cardId: '0-5H' }, [{ type: 'discard', seat: 1, cardId: '0-5H', timeout: false }], 'other'),
    ];
    // The 16 recent-plays frame, newest first.
    expect(rows(log)).toEqual([
      'Max | 5 | No legal move | BURN',
      'Blake | J | Switched with Jo | ',
      'Sam | 7 | Split 7 · 4 + 3 | HOME',
      'Jo | K | Started a marble | ',
      'Max | 3 | Moved 3 | ',
      'Blake | 9 | Moved 9 · sent Max home | KILL',
    ]);
    seq = 0;
    const more = [
      mv(0, { type: 'forward', cardId: '0-AH', marbleId: 'm0-0', steps: 1 }),
      mv(0, { type: 'forward', cardId: '0-KH', marbleId: 'm0-0', steps: 13 }),
      mv(0, { type: 'back4', cardId: '0-4H', marbleId: 'm0-0' }),
      mv(0, { type: 'split7', cardId: '0-7H', parts: [{ marbleId: 'm0-0', steps: 7 }] }, [kill(1, 'm1-0', { part: 0 }), kill(2, 'm2-0', { part: 0 })]),
      mv(1, { type: 'forward', cardId: '0-9S', marbleId: 'm1-0', steps: 9 }, [kill(0, 'm0-0', { attackerSeat: 1, eliminated: true, eliminationType: 1 })]),
      mv(1, { type: 'forward', cardId: '0-6S', marbleId: 'm1-0', steps: 6 }, [kill(1, 'm1-2', { attackerSeat: 1 })]),
      mv(2, { type: 'jokerNothing', cardId: '0-JOKER-1' }),
      entry(3, { kind: 'discard', cardId: '0-2C' }, [{ type: 'discard', seat: 3, cardId: '0-2C', timeout: false }], 'blockaded'),
      entry(2, { kind: 'timeout' }, [{ type: 'discard', seat: 2, cardId: '0-8D', timeout: true }]),
      entry(1, { kind: 'move', move: { type: 'forward', cardId: '0-10H', marbleId: 'm1-0', steps: 10 } }, [{ type: 'fold', seat: 3 }, { type: 'fold', seat: 0 }]),
      entry(1, { kind: 'pass', cardId: null }, [{ type: 'pass', seat: 1, timeout: true }]),
    ];
    expect(rows(more)).toEqual([
      // Passes are never listed (R-5.4); another seat's fold is; the viewer's own fold is not.
      'Sam |  | Folded | ',
      'Max | 10 | Moved 10 | ',
      "Jo | 8 | Time's up | BURN",
      'Sam | 2 | Blockaded | BURN',
      'Jo | Joker | Joker · did nothing | ',
      'Max | 6 | Moved 6 · sent own marble home | KILL',
      'Max | 9 | Moved 9 · zapped Blake | ELIMINATION',
      'Blake | 7 | Moved 7 · sent Max and Jo home | KILL',
      'Blake | 4 | Moved 4 back | ',
      'Blake | K | Moved 13 | ',
      'Blake | A | Moved 1 | ',
    ]);
    expect(movesLog([], SEATS, 0)).toEqual([]);
  });

  it('R-5.4: Hands tab only when OPEN_HANDS', () => {
    const s = scenario({ n: 4, hands: { 0: ['A'], 1: ['5', '9'], 2: ['K'], 3: [] } });
    expect(handsRows(viewFor(s, 0), SEATS, 0)).toBeNull();
    const open = scenario({ n: 4, settings: { openHands: true }, hands: { 0: ['A'], 1: ['5', '9'], 2: ['K'], 3: [] } });
    // Everyone else, with their cards (16 open-hands frame).
    expect(handsRows(viewFor(open, 0), SEATS, 0)!.map((r) => [r.name, r.cards.map((c) => c.rank)])).toEqual([['Max', ['5', '9']], ['Jo', ['K']], ['Sam', []]]);
    // Play order starting after the viewer (the frame lists the next player first).
    expect(handsRows(viewFor(open, 2), SEATS, 2)!.map((r) => r.name)).toEqual(['Sam', 'Blake', 'Max']);
  });

  it('Blake 2026-12-05: Recent plays has a header per round, newest round on top, each above its own plays', () => {
    seq = 0;
    const log = [
      mv(0, { type: 'forward', cardId: '0-9H', marbleId: 'm0-0', steps: 9 }),
      // The last play of round 1 starts round 2.
      mv(1, { type: 'forward', cardId: '0-3S', marbleId: 'm1-1', steps: 3 }, [{ type: 'roundStart', number: 2 }]),
      entry(2, { kind: 'pass', cardId: null }, [{ type: 'pass', seat: 2, timeout: true }]),
      mv(2, { type: 'start', cardId: '0-KD', marbleId: 'm2-0' }),
      mv(3, { type: 'forward', cardId: '0-5C', marbleId: 'm3-0', steps: 5 }, [{ type: 'fold', seat: 1 }, { type: 'roundStart', number: 3 }]),
      mv(0, { type: 'forward', cardId: '0-2H', marbleId: 'm0-0', steps: 2 }),
    ];
    const items = withRoundHeaders(movesLog(log, SEATS, 0)).map((x) => (x.kind === 'round' ? `== Round ${x.round}` : `${x.row.name} ${x.row.text}`));
    expect(items).toEqual([
      '== Round 3',
      'Blake Moved 2',
      '== Round 2',
      'Max Folded',
      'Sam Moved 5',
      'Jo Started a marble',
      '== Round 1',
      'Max Moved 3',
      'Blake Moved 9',
    ]);
    expect(withRoundHeaders([])).toEqual([]);
  });
});
