// Leaderboard Task 3.3: flair by win rate on the Main Menu and the lobby chips (spec §3.3; Q2, Q4, Q9; DESIGN-SPEC §6.B.0).
// No games are played: hand-made ResultRecords.
import { describe, expect, it } from 'vitest';
import { LB_API_VERSION, NO_LINKS, rebuildSummary } from '../src/shared/leaderboard';
import type { LbSummary } from '../src/shared/leaderboard';
import type { LeaderboardBody, LobbyView } from '../src/shared/protocol';
import { waitingView } from '../src/ui/logic/lobbyLive';
import { flairOf, menuFlair } from '../src/ui/logic/menu';
import { ffa, times } from './helpers/lbRecords';

const names = { '#0001': 'Ann', '#0002': 'Bo', '#0003': 'Cy', '#0004': 'Di' };
const body = (summary: LbSummary, aliases: Record<string, string> = {}): LeaderboardBody => ({ v: LB_API_VERSION, summary, aliases, names, colors: {}, imported: false });
/** #0001 wins 3 of 5 (60%), #0002 wins 2 of 5 (40%), #0003 wins 0 of 5; #0004 played 1 game (Unranked). */
const sum = rebuildSummary({ overrides: {},
  results: [...times(3, () => ffa(['#0001', '#0002', '#0003'], '#0001')), ...times(2, () => ffa(['#0001', '#0002', '#0003'], '#0002')), ffa(['#0004', '#0002', '#0003'], '#0004')],
  legacy: [],
  ...NO_LINKS,
});

describe('§3.3: Main Menu flair', () => {
  it('Q2 §6.B.0: Main Menu flair follows win rate', () => {
    expect(menuFlair(body(sum), '#0001')).toBe('fire');
    expect(menuFlair(body(sum), '#0003')).toBe('poop');
    expect(menuFlair(body(sum), '#0002')).toBe('none');
  });

  it('Q4: an Unranked player has no flair', () => {
    expect(menuFlair(body(sum), '#0004')).toBe('none');
    expect(menuFlair(body(sum), '#0042')).toBe('none');
  });

  it('§5: nothing saved yet (or no confirmed ID) means no flair', () => {
    expect(menuFlair(null, '#0001')).toBe('none');
    expect(menuFlair(body(sum), null)).toBe('none');
  });

  it('Q13: a re-linked phone gets its row’s flair', () => {
    expect(menuFlair(body(sum, { '#0099': '#0001' }), '#0099')).toBe('fire');
  });
});

describe('§3.3 Q9: lobby chips', () => {
  const lobby = (ids: string[]): LobbyView => ({
    code: 'KQWZ',
    host: ids[0]!,
    seats: ids.map((playerId, seat) => ({ seat, playerId, name: playerId, color: 'Red', online: true })),
    mode: null,
    stage: 'waiting',
    rules: { teammateControl: false, homeLock: false, openHands: false, turnTimerSeconds: null, countsOnLeaderboard: true },
    phase: 'lobby',
  });

  it('Q9: lobby chips show flair for ranked 1st and last', () => {
    const w = waitingView(lobby(['#0002', '#0003', '#0001']), '#0002', null, body(sum));
    expect([w.fire, w.poop]).toEqual([2, 1]);
  });

  it('Q9: no flair when 1st and last are not in the lobby, or nothing is saved', () => {
    expect(waitingView(lobby(['#0002', '#0004']), '#0002', null, body(sum))).toMatchObject({ fire: null, poop: null });
    expect(waitingView(lobby(['#0001', '#0003']), '#0001', null, null)).toMatchObject({ fire: null, poop: null });
  });
});

describe('§3.3: one ranking for many players', () => {
  it('Q2: flairOf gives the same answer as menuFlair for every player', () => {
    const b = body(sum, { '#0099': '#0001' });
    const f = flairOf(b);
    for (const id of ['#0001', '#0002', '#0003', '#0004', '#0099', '#0042']) expect(f(id)).toBe(menuFlair(b, id));
    expect(flairOf(null)('#0001')).toBe('none');
  });
});
