// The "Link family names" sheet's decisions (leaderboard spec §11.1; L1, L3, §10.4, Q13). Pure. The sheet is shown only
// to the admin's phone; the server checks every call anyway.
import { viewFor } from '../../shared/leaderboard';
import { LEGACY_NAMES, LEGACY_SCORES, parseLegacy } from '../../shared/legacyScores';
import type { Color } from '../../session/local/types';
import type { AdminChange, AdminGame, AdminOp, AdminRes, LeaderboardBody } from '../../shared/protocol';

export interface KnownPlayer {
  playerId: string;
  name: string;
}
export type Group = 'import' | 'names' | 'moved' | 'games';

/** §10.1: each legacy name's old-game count, from the file itself. */
const OLD_GAMES: Readonly<Record<string, number>> = parseLegacy(LEGACY_SCORES).reduce<Record<string, number>>((m, r) => {
  for (const p of r.players) m[p.legacyName] = (m[p.legacyName] ?? 0) + 1;
  return m;
}, {});
export const LEGACY_GAME_COUNT = parseLegacy(LEGACY_SCORES).length;

const label = (id: string, name: string | undefined) => `${name ?? id} ${id}`.replace(`${id} ${id}`, id);

export interface AdminGroups {
  showImport: boolean;
  names: { name: string; oldGames: number; linked: { playerId: string; label: string; color: Color | null } | null }[];
  relinks: { newId: string; label: string }[];
  /** Rows on the board that have a Player ID (re-link step 2), A–Z. */
  rows: { playerId: string; label: string }[];
  /** L3: Player ID → the legacy name linked to it. */
  linkedTo: Record<string, string>;
}

export function adminGroups(body: LeaderboardBody, players: readonly KnownPlayer[]): AdminGroups {
  const nameOf = (id: string) => body.names[id] ?? players.find((p) => p.playerId === id)?.name;
  const board = viewFor(body.summary, 'All', body.names, body.colors);
  // A link shows in the summary as a Player ID row that carries a legacy name (§10.3).
  const linkedTo: Record<string, string> = {};
  for (const [key, e] of Object.entries(body.summary.players)) if (!key.startsWith('legacy:') && e.legacyName !== null) linkedTo[key] = e.legacyName;
  const byName = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' });
  return {
    showImport: !body.imported,
    names: LEGACY_NAMES.map((name) => {
      const id = Object.keys(linkedTo).find((k) => linkedTo[k] === name);
      return { name, oldGames: OLD_GAMES[name] ?? 0, linked: id ? { playerId: id, label: label(id, nameOf(id)), color: board.players.find((r) => r.key === id)?.color ?? null } : null };
    }),
    relinks: Object.entries(body.aliases)
      .map(([newId, target]) => ({ newId, label: `${newId} → ${label(target, nameOf(target))}` }))
      .sort((a, b) => (a.newId < b.newId ? -1 : 1)),
    rows: board.players.filter((r) => r.playerId !== null).map((r) => ({ playerId: r.playerId!, label: label(r.playerId!, nameOf(r.playerId!)) })).sort(byName),
    linkedTo,
  };
}

export type Picking = { for: 'link'; name: string } | { for: 'new' } | { for: 'row'; newId: string };
export interface PickerRow {
  playerId: string;
  label: string;
  disabled: boolean;
  note: string | null;
}

/** §11.1: the picker: latest name + #NNNN, A–Z, filtered by the search box. */
export function pickerRows(g: AdminGroups, players: readonly KnownPlayer[], picking: Picking, query: string): PickerRow[] {
  const q = query.trim().toLowerCase();
  const base: PickerRow[] =
    picking.for === 'row'
      ? g.rows.filter((r) => r.playerId !== picking.newId).map((r) => ({ ...r, disabled: false, note: null }))
      : players
          .map((p) => {
            const other = g.linkedTo[p.playerId];
            const busy = picking.for === 'link' && other !== undefined && other !== picking.name;
            return { playerId: p.playerId, label: label(p.playerId, p.name), disabled: busy, note: busy ? `linked to ${other}` : null };
          })
          .sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }));
  return q === '' ? base : base.filter((r) => r.label.toLowerCase().includes(q));
}

// ---------- The sheet's steps ----------

export type Step =
  | { k: 'main' }
  | ({ k: 'pick' } & Picking)
  | { k: 'confirm'; text: string; yes: string; op: AdminOp };
export interface AdminState {
  step: Step;
  /** The group that shows "Couldn't save. Try again." */
  error: Group | null;
  busy: boolean;
  /** The call in flight. */
  pending: AdminOp | null;
}
export const ADMIN_START: AdminState = { step: { k: 'main' }, error: null, busy: false, pending: null };

export type AdminEvent =
  | { t: 'askImport' }
  | { t: 'openLink'; name: string }
  | { t: 'openRelink' }
  | { t: 'pick'; playerId: string; groups: AdminGroups; players: readonly KnownPlayer[] }
  | { t: 'askUndo'; newId: string }
  | { t: 'cancel' }
  | { t: 'saving'; op?: AdminOp }
  | { t: 'saved' }
  | { t: 'failed' };

export const groupOf = (op: AdminOp): Group => (op.op === 'import' ? 'import' : op.op === 'link' || op.op === 'unlink' ? 'names' : op.op === 'count' || op.op === 'games' ? 'games' : 'moved');

export function adminStep(s: AdminState, e: AdminEvent): AdminState {
  const to = (step: Step): AdminState => ({ ...s, step });
  switch (e.t) {
    case 'askImport':
      return to({ k: 'confirm', text: `Add ${LEGACY_GAME_COUNT} old games to the leaderboard? This can only be done once.`, yes: 'Import', op: { op: 'import' } });
    case 'openLink':
      return to({ k: 'pick', for: 'link', name: e.name });
    case 'openRelink':
      return to({ k: 'pick', for: 'new' });
    case 'pick': {
      if (s.step.k !== 'pick') return s;
      const nameOf = (id: string) => e.players.find((p) => p.playerId === id)?.name ?? e.groups.rows.find((r) => r.playerId === id)?.label.replace(` ${id}`, '');
      const who = (id: string) => label(id, nameOf(id));
      if (s.step.for === 'link') {
        const n = s.step.name;
        return to({ k: 'confirm', text: `Link ${n}'s ${OLD_GAMES[n] ?? 0} old games to ${who(e.playerId)}?`, yes: 'Link', op: { op: 'link', name: n, playerId: e.playerId } });
      }
      if (s.step.for === 'new') return to({ k: 'pick', for: 'row', newId: e.playerId });
      const newId = s.step.newId;
      return to({ k: 'confirm', text: `Count ${who(newId)}'s games as ${who(e.playerId)}? Both will show as one row.`, yes: 'Re-link', op: { op: 'alias', newId, targetId: e.playerId } });
    }
    case 'askUndo':
      return to({ k: 'confirm', text: `Undo this re-link? ${e.newId}'s games go back to their own row.`, yes: 'Undo', op: { op: 'unalias', newId: e.newId } });
    case 'cancel':
      return { ...s, step: { k: 'main' } };
    case 'saving': {
      const op = e.op ?? (s.step.k === 'confirm' ? s.step.op : null);
      return { ...s, busy: true, pending: op };
    }
    case 'saved':
      return ADMIN_START;
    case 'failed':
      return { step: { k: 'main' }, busy: false, pending: null, error: s.pending ? groupOf(s.pending) : s.error };
  }
}

// ---------- Recent games (v1.1 §4.2, Q3, Q4; DESIGN-SPEC §6.D) ----------

export interface RecentState {
  games: AdminGame[];
  more: boolean;
  /** The first page has arrived (so "No online games yet." is true, not "still loading"). */
  loaded: boolean;
  loading: boolean;
}
export const RECENT_START: RecentState = { games: [], more: false, loaded: false, loading: false };

export type RecentEvent =
  | { t: 'loading' }
  | { t: 'page'; games: AdminGame[]; more: boolean; append: boolean }
  | { t: 'counted'; gameId: string; counts: boolean }
  | { t: 'failed' };

export function recentStep(s: RecentState, e: RecentEvent): RecentState {
  switch (e.t) {
    case 'loading':
      return { ...s, loading: true };
    case 'page': {
      // Q3: the page key is (endedAt, gameId) so none is skipped; a game already shown is never shown twice.
      const seen = new Set(e.append ? s.games.map((g) => g.gameId) : []);
      const fresh = e.games.filter((g) => !seen.has(g.gameId));
      return { games: e.append ? [...s.games, ...fresh] : fresh, more: e.more, loaded: true, loading: false };
    }
    case 'counted':
      // The row stays where it is; only its state flips (Remove = the admin's choice, Restore = counts again).
      return { ...s, games: s.games.map((g) => (g.gameId === e.gameId ? { ...g, counts: e.counts, why: e.counts ? null : 'admin' } : g)) };
    case 'failed':
      return { ...s, loading: false };
  }
}

/** The call a row's button makes: a plain "set to", never a flip (spec §4.1). */
export const countOp = (g: AdminGame): AdminChange => ({ op: 'count', gameId: g.gameId, counts: !g.counts });
/** Show more asks for the games after the last one shown. */
export const nextBefore = (games: readonly AdminGame[]): { endedAt: number; gameId: string } | null => {
  const last = games.at(-1);
  return last ? { endedAt: last.endedAt, gameId: last.gameId } : null;
};

/** Current names of every known player, with ` #NNNN` only while two of them share a name (v1 §6, Q11). */
export function recentNames(body: LeaderboardBody, players: readonly KnownPlayer[]): Map<string, string> {
  const base = new Map<string, string>();
  for (const [id, name] of Object.entries(body.names)) base.set(id, name);
  for (const p of players) base.set(p.playerId, p.name);
  const count = new Map<string, number>();
  for (const n of base.values()) count.set(n.toLowerCase(), (count.get(n.toLowerCase()) ?? 0) + 1);
  return new Map([...base].map(([id, n]) => [id, (count.get(n.toLowerCase()) ?? 0) > 1 ? `${n} ${id}` : n]));
}

export interface RecentRow {
  gameId: string;
  when: string;
  mode: string;
  who: string;
  counts: boolean;
  dim: boolean;
  tag: 'Off in lobby' | 'Removed' | null;
  action: 'Remove' | 'Restore';
}

const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/** "Dec 9, 3:42 PM"; today shows the time only. */
export function whenText(endedAt: number, now: number): string {
  const d = new Date(endedAt);
  return sameDay(d, new Date(now)) ? clock(d) : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${clock(d)}`;
}

const MODE_NAME: Record<AdminGame['mode'], string> = { '2v2': '2v2', '3v3': '3v3', '2v2v2': '2v2v2', FFA: 'Free-for-all' };

/** Line 2: winners first, 🏆 before the winning player or team. Teams read "A & B vs C & D". */
function whoText(g: AdminGame, nameOf: (id: string) => string): string {
  const name = (p: AdminGame['players'][number]) => nameOf(p.playerId);
  if (g.players.every((p) => p.team === null)) {
    const winners = g.players.filter((p) => p.won).map((p) => `🏆 ${name(p)}`);
    return [...winners, ...g.players.filter((p) => !p.won).map(name)].join(', ');
  }
  const ids = [...new Set(g.players.map((p) => p.team))];
  const teams = ids.map((t) => ({ won: g.players.some((p) => p.team === t && p.won), names: g.players.filter((p) => p.team === t).map(name).join(' & ') }));
  return [...teams.filter((t) => t.won).map((t) => `🏆 ${t.names}`), ...teams.filter((t) => !t.won).map((t) => t.names)].join(' vs ');
}

export function recentRows(games: readonly AdminGame[], names: ReadonlyMap<string, string>, now: number): RecentRow[] {
  const nameOf = (id: string) => names.get(id) ?? id;
  return games.map((g) => ({
    gameId: g.gameId,
    when: whenText(g.endedAt, now),
    mode: g.mode === 'FFA' ? `${MODE_NAME.FFA} · ${g.playerCount}` : MODE_NAME[g.mode],
    who: whoText(g, nameOf),
    counts: g.counts,
    dim: !g.counts,
    tag: g.counts ? null : g.why === 'lobby' ? 'Off in lobby' : 'Removed',
    action: g.counts ? 'Remove' : 'Restore',
  }));
}

/** One Remove / Restore: the call, and the list event to apply only when the server said ok (a failure leaves the row alone). */
export async function saveCount(op: AdminChange, call: (op: AdminChange) => Promise<AdminRes | null>): Promise<{ ok: boolean; event: RecentEvent | null }> {
  const r = await call(op);
  const ok = !!r && r.ok;
  return { ok, event: ok && op.op === 'count' ? { t: 'counted', gameId: op.gameId, counts: op.counts } : null };
}

/** One page of Recent games: the first (before = null) or the next after the last row shown (Q3). */
export async function loadPage(get: (before: { endedAt: number; gameId: string } | null) => Promise<{ games: AdminGame[]; more: boolean } | null>, shown: readonly AdminGame[], append: boolean): Promise<{ ok: boolean; event: RecentEvent }> {
  const page = await get(append ? nextBefore(shown) : null);
  return page ? { ok: true, event: { t: 'page', games: page.games, more: page.more, append } } : { ok: false, event: { t: 'failed' } };
}
