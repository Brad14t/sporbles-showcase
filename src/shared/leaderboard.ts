// Leaderboard numbers (docs/specs/leaderboard.md; R-12.1, R-12.2, R-12.4, R-15.3, C-146, C-186). Pure: shared by the
// Directory (which keeps the summary) and the phone (which filters, ranks and shows it).
//
// A row is keyed by a Player ID (resolved through re-links, §10.6) or, for a legacy name nobody is linked to yet,
// by `legacy:<name>` (L2). The summary never depends on the order records are added (§7.2).
import type { Mode } from '../engine/index';
import type { Color } from '../lobby/colorFight';
import type { LegacyRecord } from './legacyScores';
import type { ResultRecord } from './results';

export type LbView = Mode | 'All';
/** GET /api/leaderboard's body version (protocol.ts LeaderboardBody). Here so the phone can check it without importing protocol values. */
export const LB_API_VERSION = 1;
export const LB_MIN_GAMES = 5; // Q4: fewer games → Unranked, no flair

/** §10.3 links (legacy name → Player ID) and §10.6 re-links (new Player ID → the row's Player ID). */
export interface Links {
  links: Record<string, string>;
  aliases: Record<string, string>;
}
export const NO_LINKS: Links = { links: {}, aliases: {} };

interface Totals {
  games: number;
  wins: number;
  kills: number;
  eliminations: number;
  deaths: number;
  /** Online games only: the ones that have kills and deaths (§2.2). */
  online: number;
}
interface Entry {
  /** The legacy name counted in this row, linked or not (L2, L4). */
  legacyName: string | null;
  modes: Partial<Record<Mode, Totals>>;
  /** FFA games and wins by table size (Q7). */
  ffa: Record<string, { games: number; wins: number }>;
  /** Q12: online games per colour and the latest time it was used. */
  colors: Partial<Record<Color, { n: number; last: number }>>;
  /** The latest online game: which Player ID played it, and under what name (§6, Q13). */
  last: { at: number; id: string; name: string } | null;
}
export interface LbSummary {
  v: 1;
  games: Partial<Record<Mode, number>>;
  players: Record<string, Entry>;
  /** Q6: `<mode>|<key>|<key>` (keys sorted). */
  pairs: Record<string, { won: number; lost: number }>;
  /** Q6: `<mode>|<side>|<side>`, each side its sorted keys joined by `,`, sides sorted; wins in the same order. */
  matchups: Record<string, [number, number]>;
}

export const emptySummary = (): LbSummary => ({ v: 1, games: {}, players: {}, pairs: {}, matchups: {} });

/** §10.6: a re-linked Player ID counts as its row's ID. Chains are refused by addAlias; this follows a few hops anyway. */
export function resolveId(id: string, aliases: Readonly<Record<string, string>>): string {
  let at = id;
  for (let i = 0; i < 8 && aliases[at] !== undefined; i++) at = aliases[at]!;
  return at;
}

interface Seat {
  key: string;
  legacyName: string | null;
  team: number | null;
  won: boolean;
  online: { id: string; name: string; color: Color; kills: number; eliminations: number; deaths: number } | null;
}

/** Adds one game to `s` in place (rebuildSummary clones once; addRecord/addLegacy clone per call). */
function add(s: LbSummary, mode: Mode, size: number, endedAt: number | null, seats: Seat[]): LbSummary {
  s.games[mode] = (s.games[mode] ?? 0) + 1;
  // One game counts once per row, even if two re-linked IDs of the same person both sat in it (the first seat counts).
  const once = new Set<string>();
  seats = seats.filter((p) => !once.has(p.key) && once.add(p.key));
  for (const p of seats) {
    const e = (s.players[p.key] ??= { legacyName: null, modes: {}, ffa: {}, colors: {}, last: null });
    if (p.legacyName !== null) e.legacyName = p.legacyName;
    const t = (e.modes[mode] ??= { games: 0, wins: 0, kills: 0, eliminations: 0, deaths: 0, online: 0 });
    t.games++;
    if (p.won) t.wins++;
    if (mode === 'FFA') {
      const f = (e.ffa[size] ??= { games: 0, wins: 0 });
      f.games++;
      if (p.won) f.wins++;
    }
    if (p.online && endedAt !== null) {
      // R-15.3, C-186: kills include eliminations, which are also counted on their own; deaths include eliminations.
      t.online++;
      t.kills += p.online.kills;
      t.eliminations += p.online.eliminations;
      t.deaths += p.online.deaths;
      const c = (e.colors[p.online.color] ??= { n: 0, last: endedAt });
      c.n++;
      c.last = Math.max(c.last, endedAt);
      const later = e.last === null || endedAt > e.last.at || (endedAt === e.last.at && p.online.id > e.last.id);
      if (later) e.last = { at: endedAt, id: p.online.id, name: p.online.name };
    }
  }
  if (mode !== 'FFA') {
    const teams = new Map<number, Seat[]>();
    for (const p of seats) if (p.team !== null) teams.set(p.team, [...(teams.get(p.team) ?? []), p]);
    // Q6: every pair of teammates is a partnership.
    for (const members of teams.values()) {
      const keys = [...new Set(members.map((m) => m.key))].sort();
      const won = members.some((m) => m.won);
      for (let i = 0; i < keys.length; i++)
        for (let j = i + 1; j < keys.length; j++) {
          const pr = (s.pairs[`${mode}|${keys[i]}|${keys[j]}`] ??= { won: 0, lost: 0 });
          if (won) pr.won++;
          else pr.lost++;
        }
    }
    // Q6: the winning team beats every team not on it; losing teams get nothing against each other (2v2v2).
    const side = (members: Seat[]) => [...new Set(members.map((m) => m.key))].sort().join(',');
    const winner = [...teams.values()].find((ms) => ms.some((m) => m.won));
    if (winner) {
      const w = side(winner);
      for (const ms of teams.values()) {
        if (ms === winner) continue;
        const o = side(ms);
        if (o === w) continue;
        const [a, b] = w < o ? [w, o] : [o, w];
        const m = (s.matchups[`${mode}|${a}|${b}`] ??= [0, 0]);
        m[w === a ? 0 : 1]++;
      }
    }
  }
  return s;
}

const legacyKey = (name: string, l: Links) => (l.links[name] !== undefined ? resolveId(l.links[name]!, l.aliases) : `legacy:${name}`);

/** v1.1 spec §2: the admin's Remove / Restore choices, gameId → counts (the `lbcount:<gameId>` rows). */
export type CountOverrides = Readonly<Record<string, boolean>>;

/** v1.1 R-12.5, spec §2: the admin's row if there is one, else the host's lobby switch, else true (saved before v1.1). */
export function gameCounts(r: ResultRecord, overrides: CountOverrides): boolean {
  return overrides[r.gameId] ?? r.counts ?? true;
}

/** R-12.4: one online result record into the summary (R-12.1: `won` is already true for every winning teammate). A game that doesn't count (R-12.5) changes nothing. */
export function addRecord(sum: LbSummary, r: ResultRecord, l: Links, overrides: CountOverrides): LbSummary {
  return gameCounts(r, overrides) ? addRecordInto(structuredClone(sum), r, l) : sum;
}
function addRecordInto(sum: LbSummary, r: ResultRecord, l: Links): LbSummary {
  return add(
    sum,
    r.mode,
    r.playerCount,
    r.endedAt,
    r.players.map((p) => ({
      key: resolveId(p.playerId, l.aliases),
      legacyName: null,
      team: p.team,
      won: p.won,
      online: { id: p.playerId, name: p.name, color: p.color, kills: p.kills, eliminations: p.eliminations, deaths: p.deaths },
    })),
  );
}

/** §10: one legacy game into the summary. It counts for wins and games only (§2.2). */
export function addLegacy(sum: LbSummary, r: LegacyRecord, l: Links): LbSummary {
  return addLegacyInto(structuredClone(sum), r, l);
}
function addLegacyInto(sum: LbSummary, r: LegacyRecord, l: Links): LbSummary {
  return add(
    sum,
    r.mode,
    r.playerCount,
    null,
    r.players.map((p) => ({ key: legacyKey(p.legacyName, l), legacyName: p.legacyName, team: p.team, won: p.won, online: null })),
  );
}

/** §7.2: the summary from scratch (on import, on each link change, and when the stored one is missing). */
export function rebuildSummary(x: { results: readonly ResultRecord[]; legacy: readonly LegacyRecord[]; overrides: CountOverrides } & Links): LbSummary {
  const l: Links = { links: x.links, aliases: x.aliases };
  const s = emptySummary(); // one fresh object, filled in place: O(records), not O(records × summary size)
  for (const r of x.legacy) addLegacyInto(s, r, l);
  for (const r of x.results) if (gameCounts(r, x.overrides)) addRecordInto(s, r, l); // v1.1 R-12.5
  return s;
}

// ---------- Links (§10.3, L3) and re-links (§10.6, Q13) ----------

export type LinkResult = { ok: true; value: Links } | { ok: false; reason: string };
const fail = (reason: string): LinkResult => ({ ok: false, reason });

/** L3: one legacy name ↔ one Player ID. A link always points at the row's own ID, never a re-linked one (§10.6). */
export function addLink(l: Links, name: string, playerId: string, legacyNames: readonly string[]): LinkResult {
  if (!legacyNames.includes(name)) return fail(`"${name}" is not a legacy name`);
  const root = resolveId(playerId, l.aliases);
  const taken = Object.entries(l.links).find(([n, id]) => n !== name && id === root);
  if (taken) return fail(`${root} is linked to ${taken[0]}`);
  return { ok: true, value: { links: { ...l.links, [name]: root }, aliases: l.aliases } };
}

export function removeLink(l: Links, name: string): LinkResult {
  if (l.links[name] === undefined) return fail(`"${name}" is not linked`);
  const { [name]: _gone, ...links } = l.links;
  return { ok: true, value: { links, aliases: l.aliases } };
}

/** Q13: count `newId`'s games under `targetId`'s row. */
export function addAlias(l: Links, newId: string, targetId: string): LinkResult {
  if (newId.startsWith('legacy:') || targetId.startsWith('legacy:')) return fail('only Player IDs can be re-linked; link a legacy name instead');
  if (l.aliases[newId] !== undefined) return fail(`${newId} is already re-linked; undo that first`);
  if (Object.values(l.aliases).includes(newId)) return fail(`other Player IDs are re-linked to ${newId}`);
  if (Object.values(l.links).includes(newId)) return fail(`${newId} is linked to a legacy name; unlink it first`);
  const root = resolveId(targetId, l.aliases);
  if (root === newId) return fail('a Player ID can’t be re-linked to itself');
  return { ok: true, value: { links: l.links, aliases: { ...l.aliases, [newId]: root } } };
}

export function removeAlias(l: Links, newId: string): LinkResult {
  if (l.aliases[newId] === undefined) return fail(`${newId} is not re-linked`);
  const { [newId]: _gone, ...aliases } = l.aliases;
  return { ok: true, value: { links: l.links, aliases } };
}

// ---------- Views (§3) ----------

export interface LbRow {
  key: string;
  playerId: string | null;
  legacyName: string | null;
  /** §6: latest name; ` #NNNN` added while two rows share it (Q11). */
  name: string;
  /** Q12: most-used colour; null (grey) with no online games. */
  color: Color | null;
  games: number;
  wins: number;
  kills: number;
  eliminations: number;
  deaths: number;
  onlineGames: number;
}
export type RankedRow = LbRow & { rank: number };
export interface LbBoard {
  teamGames: number;
  ffaGames: number;
  /** Every row with a game in this view. */
  players: LbRow[];
  /** Q3, Q4: ranked by win rate, ≥ 5 games; rank 1… with no shared places. */
  winRate: RankedRow[];
  /** Q4: 1–4 games, in Win rate order, no rank. */
  unranked: LbRow[];
  wins: RankedRow[];
  kills: RankedRow[];
  deaths: RankedRow[];
  partnerships: { a: LbRow; b: LbRow; won: number; lost: number }[];
  matchups: { a: LbRow[]; b: LbRow[]; aWins: number; bWins: number }[];
  /** Q7: by table size; only on All and Free-for-all. `games` and `wins` are at that size only. */
  ffaBySize: Record<number, LbRow[]>;
}

const MODES: readonly Mode[] = ['2v2', '3v3', '2v2v2', 'FFA'];
const inView = (view: LbView, m: Mode) => view === 'All' || view === m;
const byName = (a: LbRow, b: LbRow) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * Q12 (changed by Blake, 2026-12-09): the default marble colour of whichever ID played last, else the row's own ID's
 * (same order as the name, Q13); else the most-used online colour, ties by the latest game; else null (grey).
 * An unlinked legacy row never has a default (L2).
 */
function colorOf(key: string, e: Entry, defaults: Readonly<Record<string, Color>>): Color | null {
  if (!key.startsWith('legacy:')) {
    const d = (e.last ? defaults[e.last.id] : undefined) ?? defaults[key];
    if (d !== undefined) return d;
  }
  let best: [Color, { n: number; last: number }] | null = null;
  for (const [c, v] of Object.entries(e.colors) as [Color, { n: number; last: number }][])
    if (!best || v.n > best[1].n || (v.n === best[1].n && (v.last > best[1].last || (v.last === best[1].last && c < best[0])))) best = [c, v];
  return best ? best[0] : null;
}

/** §6, L4, Q13: the directory name of whichever ID played last, else the row's own, else the record's, else the legacy name. */
function nameOf(key: string, e: Entry, names: Readonly<Record<string, string>>): string {
  if (e.last) return names[e.last.id] ?? names[key] ?? e.last.name;
  return names[key] ?? e.legacyName ?? key;
}

/** Q11: every row's display name, with ` #NNNN` only on rows whose name clashes with another row on the board. */
function displayNames(sum: LbSummary, names: Readonly<Record<string, string>>): Map<string, string> {
  const base = new Map(Object.entries(sum.players).map(([k, e]) => [k, nameOf(k, e, names)]));
  const count = new Map<string, number>();
  for (const n of base.values()) count.set(n.toLowerCase(), (count.get(n.toLowerCase()) ?? 0) + 1);
  return new Map([...base].map(([k, n]) => [k, (count.get(n.toLowerCase()) ?? 0) > 1 && !k.startsWith('legacy:') ? `${n} ${k}` : n]));
}

/** Q3: win rate, then more wins, then more games, then name A–Z. */
export function compareWinRate(a: LbRow, b: LbRow): number {
  return b.wins * a.games - a.wins * b.games || b.wins - a.wins || b.games - a.games || byName(a, b);
}

const shared = (rows: LbRow[], val: (r: LbRow) => number): RankedRow[] => rows.map((r) => ({ ...r, rank: 1 + rows.filter((o) => val(o) > val(r)).length }));

export function viewFor(sum: LbSummary, view: LbView, names: Readonly<Record<string, string>>, colors: Readonly<Record<string, Color>> = {}): LbBoard {
  const shown = displayNames(sum, names);
  const rowOf = (key: string): LbRow => {
    const e = sum.players[key]!;
    const t: Totals = { games: 0, wins: 0, kills: 0, eliminations: 0, deaths: 0, online: 0 };
    for (const m of MODES) {
      const x = e.modes[m];
      if (!x || !inView(view, m)) continue;
      t.games += x.games;
      t.wins += x.wins;
      t.kills += x.kills;
      t.eliminations += x.eliminations;
      t.deaths += x.deaths;
      t.online += x.online;
    }
    return {
      key,
      playerId: key.startsWith('legacy:') ? null : key,
      legacyName: e.legacyName,
      name: shown.get(key)!,
      color: colorOf(key, e, colors),
      games: t.games,
      wins: t.wins,
      kills: t.kills,
      eliminations: t.eliminations,
      deaths: t.deaths,
      onlineGames: t.online,
    };
  };
  const players = Object.keys(sum.players).map(rowOf).filter((r) => r.games > 0).sort(byName);
  const byKey = new Map(players.map((r) => [r.key, r]));

  const winRate = players.filter((r) => r.games >= LB_MIN_GAMES).sort(compareWinRate).map((r, i) => ({ ...r, rank: i + 1 }));
  const unranked = players.filter((r) => r.games < LB_MIN_GAMES).sort(compareWinRate);
  const wins = shared([...players].sort((a, b) => b.wins - a.wins || b.games - a.games || byName(a, b)), (r) => r.wins);
  const fought = players.filter((r) => r.onlineGames > 0); // §2.2: legacy-only rows have no kills or deaths, not 0
  const kills = shared([...fought].sort((a, b) => b.kills - a.kills || a.onlineGames - b.onlineGames || byName(a, b)), (r) => r.kills);
  const deaths = shared([...fought].sort((a, b) => b.deaths - a.deaths || a.onlineGames - b.onlineGames || byName(a, b)), (r) => r.deaths);

  // Q6: partnerships, merged across the modes in view; each pair A–Z inside.
  const pairs = new Map<string, { a: LbRow; b: LbRow; won: number; lost: number }>();
  for (const [k, v] of Object.entries(sum.pairs)) {
    const [mode, ka, kb] = k.split('|') as [Mode, string, string];
    if (!inView(view, mode)) continue;
    const [a, b] = [byKey.get(ka)!, byKey.get(kb)!].sort(byName) as [LbRow, LbRow];
    const id = `${a.key}|${b.key}`;
    const p = pairs.get(id) ?? { a, b, won: 0, lost: 0 };
    p.won += v.won;
    p.lost += v.lost;
    pairs.set(id, p);
  }
  const partnerships = [...pairs.values()].sort(
    (x, y) => y.won * (x.won + x.lost) - x.won * (y.won + y.lost) || y.won + y.lost - (x.won + x.lost) || byName(x.a, y.a) || byName(x.b, y.b),
  );

  // Q6: matchups, merged across the modes in view; members A–Z, sides A–Z by their names.
  const sideNames = (rows: LbRow[]) => rows.map((r) => r.name).join('+');
  const mus = new Map<string, { a: LbRow[]; b: LbRow[]; aWins: number; bWins: number }>();
  for (const [k, [wa, wb]] of Object.entries(sum.matchups)) {
    const [mode, sa, sb] = k.split('|') as [Mode, string, string];
    if (!inView(view, mode)) continue;
    const rows = (s: string) => s.split(',').map((x) => byKey.get(x)!).sort(byName);
    let [a, b, aw, bw] = [rows(sa), rows(sb), wa, wb];
    if (sideNames(b).localeCompare(sideNames(a), 'en', { sensitivity: 'base' }) < 0) [a, b, aw, bw] = [b, a, bw, aw];
    const id = `${a.map((r) => r.key).join(',')}|${b.map((r) => r.key).join(',')}`;
    const m = mus.get(id) ?? { a, b, aWins: 0, bWins: 0 };
    m.aWins += aw;
    m.bWins += bw;
    mus.set(id, m);
  }
  const matchups = [...mus.values()].sort((x, y) => y.aWins + y.bWins - (x.aWins + x.bWins) || sideNames(x.a).localeCompare(sideNames(y.a), 'en') || sideNames(x.b).localeCompare(sideNames(y.b), 'en'));

  // Q7: everyone who played that table size, 0 wins included.
  const ffaBySize: LbBoard['ffaBySize'] = {};
  if (view === 'All' || view === 'FFA') {
    for (const r of players)
      for (const [size, f] of Object.entries(sum.players[r.key]!.ffa)) (ffaBySize[Number(size)] ??= []).push({ ...r, games: f.games, wins: f.wins });
    for (const list of Object.values(ffaBySize)) list.sort((a, b) => b.wins - a.wins || b.games - a.games || byName(a, b));
  }

  const count = (pred: (m: Mode) => boolean) => MODES.filter((m) => inView(view, m) && pred(m)).reduce((n, m) => n + (sum.games[m] ?? 0), 0);
  return { teamGames: count((m) => m !== 'FFA'), ffaGames: count((m) => m === 'FFA'), players, winRate, unranked, wins, kills, deaths, partnerships, matchups, ffaBySize };
}

/** Q2, Q4, §6.B.0: 🔥 for 1st and 💩 for last ranked by win rate in All; none when Unranked or nobody is ranked. */
export function flairFor(sum: LbSummary, viewerId: string, aliases: Readonly<Record<string, string>>, names: Readonly<Record<string, string>>): 'fire' | 'poop' | 'none' {
  const key = resolveId(viewerId, aliases);
  const ranked = viewFor(sum, 'All', names).winRate;
  if (ranked[0]?.key === key) return 'fire';
  if (ranked.length > 1 && ranked[ranked.length - 1]!.key === key) return 'poop';
  return 'none';
}
