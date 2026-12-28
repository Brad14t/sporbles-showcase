// Leaderboard Task 3.4: the "Link family names" sheet (spec §11.1; L1, L3, §10.4, Q13). Shown only to the admin; the
// server checks every call. No games are played: hand-made ResultRecords and the legacy file.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { LB_API_VERSION, rebuildSummary } from '../src/shared/leaderboard';
import { LEGACY_SCORES, parseLegacy } from '../src/shared/legacyScores';
import type { LeaderboardBody } from '../src/shared/protocol';
import { adminGroups, adminStep, ADMIN_START, pickerRows, type AdminState } from '../src/ui/logic/lbAdmin';
import { AdminSheet } from '../src/ui/screens/21-leaderboard/AdminSheet';
import { Leaderboard } from '../src/ui/screens/21-leaderboard/Leaderboard';
import { ffa } from './helpers/lbRecords';

const PLAYERS = [
  { playerId: '#4821', name: 'Ari' },
  { playerId: '#5102', name: 'Ari' },
  { playerId: '#0007', name: 'Remy' },
  { playerId: '#0002', name: 'Bo' },
];
function body(imported: boolean, links: Record<string, string> = {}, aliases: Record<string, string> = {}): LeaderboardBody {
  return {
    v: LB_API_VERSION,
    summary: rebuildSummary({ overrides: {}, results: [ffa(['#4821', '#0007', '#0002'], '#0002')], legacy: imported ? parseLegacy(LEGACY_SCORES) : [], links, aliases }),
    aliases,
    names: Object.fromEntries(PLAYERS.map((p) => [p.playerId, p.name])),
    colors: {},
    imported,
  };
}
const wrap = (el: React.ReactElement) => renderToStaticMarkup(createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: el })).replace(/&#x27;/g, "'");
const sheet = (b: LeaderboardBody, state: AdminState = ADMIN_START) =>
  wrap(createElement(AdminSheet, { body: b, players: PLAYERS, initial: state, onCall: async () => null, onGames: async () => null, onClose: () => {} }));

describe('L1: who sees it', () => {
  it('L1: the button is hidden for non-admins', () => {
    const lb = (onAdmin: (() => void) | null) => wrap(createElement(Leaderboard, { body: body(false), viewerId: null, onBack: () => {}, onAdmin }));
    expect(lb(null)).not.toContain('Link family names');
    expect(lb(() => {})).toContain('Link family names');
  });
});

describe('§10.4: the Import group', () => {
  it('§10.4: Import group disappears after import', () => {
    expect(adminGroups(body(false), PLAYERS).showImport).toBe(true);
    expect(sheet(body(false))).toContain('Import family scores — 43 games from before the app');
    expect(adminGroups(body(true), PLAYERS).showImport).toBe(false);
    expect(sheet(body(true))).not.toContain('Import family scores');
  });

  it('§11.1: Import asks first', () => {
    const s = adminStep(ADMIN_START, { t: 'askImport' });
    expect(s.step).toMatchObject({ k: 'confirm', text: 'Add 43 old games to the leaderboard? This can only be done once.', yes: 'Import', op: { op: 'import' } });
  });
});

describe('L3: family names', () => {
  it('§11.1: each legacy name with its old-game count, linked or not', () => {
    const g = adminGroups(body(true, { Ari: '#4821' }), PLAYERS);
    expect(g.names.map((n) => [n.name, n.oldGames, n.linked?.label ?? null])).toEqual([
      ['Ari', 32, 'Ari #4821'],
      ['Blake', 43, null],
      ['Kim', 43, null],
      ['Kit', 20, null],
      ['Remy', 43, null],
    ]);
  });

  it('L3: a Player ID linked elsewhere is greyed out', () => {
    const rows = pickerRows(adminGroups(body(true, { Remy: '#0007' }), PLAYERS), PLAYERS, { for: 'link', name: 'Ari' }, '');
    expect(rows.find((r) => r.playerId === '#0007')).toMatchObject({ disabled: true, note: 'linked to Remy' });
    expect(rows.find((r) => r.playerId === '#4821')).toMatchObject({ disabled: false, note: null });
    expect(rows.map((r) => r.label)).toEqual(['Ari #4821', 'Ari #5102', 'Bo #0002', 'Remy #0007']);
  });

  it('§11.1: the picker search filters by name or ID', () => {
    const g = adminGroups(body(true), PLAYERS);
    expect(pickerRows(g, PLAYERS, { for: 'link', name: 'Remy' }, 'ari').map((r) => r.playerId)).toEqual(['#4821', '#5102']);
    expect(pickerRows(g, PLAYERS, { for: 'link', name: 'Remy' }, '0007').map((r) => r.playerId)).toEqual(['#0007']);
  });

  it('§11.1: Link asks to confirm with the name, old-game count and Player ID', () => {
    const g = adminGroups(body(true), PLAYERS);
    let s = adminStep(ADMIN_START, { t: 'openLink', name: 'Ari' });
    s = adminStep(s, { t: 'pick', playerId: '#4821', groups: g, players: PLAYERS });
    expect(s.step).toMatchObject({ k: 'confirm', text: "Link Ari's 32 old games to Ari #4821?", yes: 'Link', op: { op: 'link', name: 'Ari', playerId: '#4821' } });
  });
});

describe('Q13: moved phones', () => {
  it('Q13: re-link two-step flow and Undo', () => {
    const g = adminGroups(body(true), PLAYERS);
    let s = adminStep(ADMIN_START, { t: 'openRelink' });
    expect(s.step).toEqual({ k: 'pick', for: 'new' });
    s = adminStep(s, { t: 'pick', playerId: '#5102', groups: g, players: PLAYERS });
    expect(s.step).toEqual({ k: 'pick', for: 'row', newId: '#5102' });
    // Step 2 lists rows on the board, never the new ID itself.
    expect(pickerRows(g, PLAYERS, { for: 'row', newId: '#5102' }, '').map((r) => r.playerId)).toEqual(['#4821', '#0002', '#0007']);
    s = adminStep(s, { t: 'pick', playerId: '#4821', groups: g, players: PLAYERS });
    expect(s.step).toMatchObject({ k: 'confirm', text: "Count Ari #5102's games as Ari #4821? Both will show as one row.", yes: 'Re-link', op: { op: 'alias', newId: '#5102', targetId: '#4821' } });

    const linked = adminGroups(body(true, {}, { '#5102': '#4821' }), PLAYERS);
    expect(linked.relinks).toEqual([{ newId: '#5102', label: '#5102 → Ari #4821' }]);
    const u = adminStep(ADMIN_START, { t: 'askUndo', newId: '#5102' });
    expect(u.step).toMatchObject({ k: 'confirm', text: "Undo this re-link? #5102's games go back to their own row.", op: { op: 'unalias', newId: '#5102' } });
  });

  it('§11.1: Cancel goes back to the list', () => {
    const s = adminStep(adminStep(ADMIN_START, { t: 'askImport' }), { t: 'cancel' });
    expect(s).toEqual(ADMIN_START);
  });
});

describe('§11.1: saving', () => {
  it('§11.1: a failed save shows the error line under its group', () => {
    let s = adminStep(ADMIN_START, { t: 'askImport' });
    s = adminStep(s, { t: 'saving' });
    expect(s.busy).toBe(true);
    s = adminStep(s, { t: 'failed' });
    expect(s).toMatchObject({ step: { k: 'main' }, error: 'import', busy: false });
    const h = sheet(body(false), s);
    expect(h).toContain("Couldn't save. Try again.");
  });

  it('§11.1: a good save clears the error and returns to the list', () => {
    let s: AdminState = { ...ADMIN_START, error: 'names' };
    s = adminStep(s, { t: 'openLink', name: 'Remy' });
    s = adminStep(s, { t: 'pick', playerId: '#0007', groups: adminGroups(body(true), PLAYERS), players: PLAYERS });
    s = adminStep(adminStep(s, { t: 'saving' }), { t: 'saved' });
    expect(s).toEqual(ADMIN_START);
  });
});
