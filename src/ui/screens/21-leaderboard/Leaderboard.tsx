// 21 Leaderboard (docs/design/screens/21-leaderboard; R-12.4, R-12.5, C-168; leaderboard spec §3, §6, §11.2).
// Live data: GET /api/leaderboard's body, ranked by the shared functions. Props only.
import { useState, type CSSProperties } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import type { ThemeId } from '../../../app/theme/themes';
import { Dot } from '../../components/Marble/Marble';
import type { LbRow, LbView } from '../../../shared/leaderboard';
import type { LeaderboardBody } from '../../../shared/protocol';
import { boardFor, ffaSizes, FILTERS, leaderboardTitle, percent, savedTime, sectionsFor, viewerKey, type LbStatus } from '../../logic/leaderboard';
import { ThemeBackdrop } from '../shared';
import './leaderboard.css';
import './admin-sheet.css';

const PLACES = ['1st', '2nd', '3rd'];
const place = (rank: number) => PLACES[rank - 1] ?? `${rank}th`;

/** Q12, §6: the row's colour; a grey-dot row uses the leaderboard fill: never the empty grey, never a marble colour. */
const mc = (p: LbRow) => ({ '--m': p.color ? `var(--sp-marble-${p.color.toLowerCase()})` : 'var(--sp-ui-lb-fill)' }) as CSSProperties;
/** §6, L2: a grey dot for a row with no online colour. */
const PDot = ({ p, size = 14 }: { p: LbRow; size?: number }) =>
  p.color ? <Dot color={p.color} size={size} /> : <span aria-hidden="true" className="lbd-nodot" style={{ '--d': `${size}px` } as CSSProperties} />;

interface Words {
  title: string;
  back: string;
  headings: { rate: string; wins: string; kills: string; deaths: string; partners: string; matchups: string; ffa: string };
  footer: string;
  /** §11.2. */
  unranked: string;
  oldTag: string;
  loading: string;
  offline(time: string): string;
  error: string;
  retry: string;
  empty: string;
  noMode(mode: string): string;
}
/** §11.2: the mode as the "no games yet" line names it. */
const MODE_WORD: Record<LbView, string> = { All: '', '2v2': '2v2', '3v3': '3v3', '2v2v2': '2v2v2', FFA: 'free-for-all' };
const PLAIN: Words = {
  title: 'Leaderboard',
  back: 'Back to main menu',
  headings: { rate: 'Win rate', wins: 'Most wins', kills: 'Most kills', deaths: 'Most deaths', partners: 'Partnerships', matchups: 'Matchups', ffa: 'Free-for-all wins' },
  footer: 'Updates automatically after every game',
  unranked: 'Unranked · fewer than 5 games',
  oldTag: 'old scores',
  loading: 'Loading the leaderboard…',
  offline: (t) => `Offline · showing scores from ${t}`,
  error: "Can't load the leaderboard. Check your connection.",
  retry: 'Try again',
  empty: "No games yet. Finish an online game to get on the board. Bot games don't count.",
  noMode: (m) => `No ${m} games yet.`,
};
export const LEADERBOARD_WORDS: Record<ThemeId, Words> = {
  none: PLAIN,
  clean: PLAIN,
  regal: {
    ...PLAIN,
    title: 'Hall of Fame',
    loading: 'Loading the Hall of Fame…',
    error: "Can't load the Hall of Fame. Check your connection.",
  },
  retro: {
    title: 'HIGH SCORES',
    back: 'Back to main menu',
    headings: { rate: 'WIN RATE %', wins: 'MOST WINS', kills: 'KILLS', deaths: 'DEATHS', partners: 'BEST PARTNERS', matchups: 'MATCHUPS', ffa: 'FREE FOR ALL' },
    footer: 'UPDATES AFTER EVERY GAME',
    unranked: 'UNRANKED · UNDER 5 GAMES',
    oldTag: 'OLD',
    loading: 'LOADING…',
    offline: (t) => `NO SIGNAL · SCORES FROM ${t}`,
    error: 'NO SIGNAL',
    retry: 'TRY AGAIN',
    empty: 'NO SCORES YET · PLAY ONLINE TO ENTER',
    noMode: (m) => `NO ${m.toUpperCase()} GAMES YET`,
  },
  christmas: {
    title: 'Nice list',
    back: 'Back to main menu',
    headings: { rate: 'Win rate', wins: 'Most wins', kills: 'Most kills', deaths: 'Most deaths', partners: 'Partnerships', matchups: 'Matchups', ffa: 'Free-for-all wins' },
    footer: 'Santa updates this after every game 🎅',
    unranked: 'Unranked · fewer than 5 games',
    oldTag: 'old scores',
    loading: 'Checking the list twice…',
    offline: (t) => `No signal at the North Pole · list from ${t}`,
    error: "Santa's list is out of reach. Check your connection.",
    retry: 'Try again',
    empty: 'The list is empty. Finish an online game to get on it 🎅',
    noMode: (m) => `No ${m} games yet.`,
  },
};
const ICON = { rate: '📈', wins: '🏆', kills: '💀', deaths: '🪦', partners: '🤝', matchups: '⚔️', ffa: '🎯' } as const;

function Card({ id, icon, title, note, children, extra }: { id: string; icon: string; title: string; note?: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <section className="lbd-card" aria-labelledby={id}>
      <header className="lbd-card-head">
        <h2 id={id} className="lbd-card-title">
          <span aria-hidden="true">{icon}</span> {title}
        </h2>
        {extra}
      </header>
      {children}
      {note ? <p className="lbd-note">{note}</p> : null}
    </section>
  );
}

export interface LeaderboardProps {
  /** Null while loading the first time, or offline with nothing saved (§11.2). */
  body: LeaderboardBody | null;
  status?: LbStatus;
  onRetry?: () => void;
  /** §3.2: the phone's own Player ID, for the "You" tag (resolved through re-links, Q13). */
  viewerId: string | null;
  initialView?: LbView;
  onBack(): void;
  /** L1, §11.1: opens "Link family names"; null on every phone but the admin's (the server checks every call anyway). */
  onAdmin?: (() => void) | null;
}

export function Leaderboard(p: LeaderboardProps) {
  const { theme } = useTheme();
  const w = LEADERBOARD_WORDS[theme];
  const head = (
    <div className="lbd-head">
      <button type="button" className="lbd-back" aria-label={w.back} onClick={p.onBack}>
        <span aria-hidden="true" />
      </button>
      <h1 className="lbd-title">{w.title}</h1>
    </div>
  );
  // §11.2: nothing to show yet: one plain line (and Try again when offline with nothing saved).
  if (p.body === null) {
    const failed = p.status?.k === 'error';
    return (
      <div className="sp-screen lbd">
        <ThemeBackdrop />
        <div className="lbd-body">
          {head}
          <div className="lbd-state" role="status">
            <p className="lbd-state-line" data-blink={(!failed && theme === 'retro') || undefined}>
              {failed ? w.error : w.loading}
            </p>
            {failed && p.onRetry ? (
              <button type="button" className="lbd-retry" onClick={p.onRetry}>
                {w.retry}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }
  return <Board {...p} body={p.body} w={w} head={head} />;
}

function Board({ body, viewerId, initialView = 'All', onAdmin = null, status, w, head }: LeaderboardProps & { body: LeaderboardBody; w: Words; head: React.ReactNode }) {
  const [view, setView] = useState<LbView>(initialView);
  const data = boardFor(body, view);
  const show = sectionsFor(view);
  const me = viewerKey(body, viewerId);
  const { sizes, initial } = ffaSizes(data);
  const [picked, setSize] = useState<number | null>(null);
  const size = picked !== null && sizes.includes(picked) ? picked : initial;
  const leader = data.winRate[0];
  const maxWins = Math.max(1, ...data.wins.map((x) => x.wins));
  const ffa = size === null ? [] : (data.ffaBySize[size] ?? []);
  // §11.2: an empty board shows one line; a chip with no games keeps the chips and shows its own line.
  const empty = boardFor(body, 'All').players.length === 0;
  const none = data.players.length === 0;
  /** The name with its tags: "You" (§3.2) and "old scores" on an unlinked legacy row (L2). */
  const Name = ({ p }: { p: LbRow }) => (
    <>
      <span className="lbd-name">{p.name}</span>
      {p.key === me ? <span className="lbd-tag" data-you>You</span> : null}
      {p.playerId === null ? <span className="lbd-tag">{w.oldTag}</span> : null}
    </>
  );
  const rateRow = (r: LbRow, rank: number | null, flair: 'fire' | 'poop' | null) => (
    <li key={r.key} className="lbd-rate" data-first={rank === 1 || undefined} data-you={r.key === me || undefined} style={mc(r)}>
      <span className="lbd-rank">{rank ?? ''}</span>
      <span className="lbd-who">
        <PDot p={r} />
        <Name p={r} />
        {flair === 'fire' ? <span aria-label="best win rate">🔥</span> : flair === 'poop' ? <span aria-label="worst win rate">💩</span> : null}
      </span>
      <span className="lbd-pct">{percent(r.wins, r.games)}%</span>
      <span className="lbd-bar" role="img" aria-label={`${percent(r.wins, r.games)} percent`}>
        {Array.from({ length: 10 }, (_, k) => (
          <span key={k} data-on={k < Math.round((10 * r.wins) / r.games) || undefined} />
        ))}
      </span>
      <span className="lbd-frac">
        {r.wins}/{r.games}
      </span>
    </li>
  );
  return (
    <div className="sp-screen lbd">
      <ThemeBackdrop />
      <div className="lbd-body">
        {head}
        {status?.k === 'offline' ? <p className="lbd-offline">{w.offline(savedTime(status.at, status.now))}</p> : null}
        {empty ? null : <p className="lbd-summary">
          {leader ? <PDot p={leader} /> : null}
          {leaderboardTitle(data)}
        </p>}
        {empty ? <p className="lbd-state-line" data-inline>{w.empty}</p> : (<>
        <div className="lbd-chips" role="tablist" aria-label="Game type">
          {FILTERS.map((f) => (
            <button key={f.view} type="button" role="tab" aria-selected={view === f.view} className="lbd-chip" data-on={view === f.view || undefined} onClick={() => setView(f.view)}>
              {f.label}
            </button>
          ))}
        </div>
        {none ? <p className="lbd-state-line" data-inline>{w.noMode(MODE_WORD[view])}</p> : (<>
        <div className="lbd-tiles">
          <div className="lbd-tile">
            <span className="lbd-tile-label">Leader</span>
            <span className="lbd-tile-value">{leader ? <><PDot p={leader} /> {leader.name}</> : '—'}</span>
          </div>
          <div className="lbd-tile">
            <span className="lbd-tile-label">Team games</span>
            <span className="lbd-tile-value">{data.teamGames}</span>
          </div>
          <div className="lbd-tile">
            <span className="lbd-tile-label">FFA games</span>
            <span className="lbd-tile-value">{data.ffaGames}</span>
          </div>
        </div>

        <Card id="lbd-rate" icon={ICON.rate} title={w.headings.rate} note="All wins ÷ all games played. This decides the ranking: 🔥 for 1st and 💩 for last, the flair players see on their Main Menu.">
          <ol className="lbd-rows">
            {data.winRate.map((r, i) => rateRow(r, r.rank, view === 'All' && i === 0 ? 'fire' : view === 'All' && i > 0 && i === data.winRate.length - 1 ? 'poop' : null))}
          </ol>
          {data.unranked.length > 0 ? (
            <>
              <h3 className="lbd-sub-head">{w.unranked}</h3>
              <ol className="lbd-rows" data-unranked>
                {data.unranked.map((r) => rateRow(r, null, null))}
              </ol>
            </>
          ) : null}
        </Card>

        <Card id="lbd-wins" icon={ICON.wins} title={w.headings.wins} note="One block = one win.">
          <div className="lbd-cols">
            {data.wins.map((r, i) => (
              <div key={r.key} className="lbd-col" data-you={r.key === me || undefined} style={mc(r)}>
                {/* Two grid rows shared by every column: bars on one baseline, names below (a 2-line name never lifts its bar). */}
                <span className="lbd-col-top">
                  <span className="lbd-col-place">{place(r.rank)}</span>
                  <span className="lbd-col-n">{r.wins}</span>
                  <span className="lbd-stack" style={{ height: `${(r.wins / maxWins) * 170}px` }} aria-hidden="true" data-i={i} />
                </span>
                <span className="lbd-col-name">{r.name}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card id="lbd-kills" icon={ICON.kills} title={w.headings.kills} note="Online games only. ⚡ shows how many of those were eliminations.">
          <ol className="lbd-rows">
            {data.kills.map((r) => (
              <li key={r.key} className="lbd-line" data-you={r.key === me || undefined}>
                <span className="lbd-coin" data-medal={['gold', 'silver', 'bronze'][r.rank - 1] ?? 'none'}>
                  {place(r.rank)}
                </span>
                <PDot p={r} />
                <Name p={r} />
                <span className="lbd-big">
                  {r.kills} <span aria-hidden="true">💀</span>
                  <span className="lbd-sub">· {r.eliminations} ⚡</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>

        <Card id="lbd-deaths" icon={ICON.deaths} title={w.headings.deaths} note="Online games only. Times a player's marble was killed, eliminations included.">
          <ol className="lbd-rows">
            {data.deaths.map((r) => (
              <li key={r.key} className="lbd-line" data-you={r.key === me || undefined}>
                <span className="lbd-rank">{r.rank}</span>
                <PDot p={r} />
                <Name p={r} />
                <span className="lbd-big">
                  {r.deaths} <span aria-hidden="true">🪦</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>

        {show.partners ? (
          <Card id="lbd-partners" icon={ICON.partners} title={w.headings.partners} note="Team modes only. Record and win rate for each pair.">
            <ul className="lbd-rows">
              {data.partnerships.map((p) => (
                <li key={p.a.key + '|' + p.b.key} className="lbd-line">
                  <span className="lbd-pair">
                    <PDot p={p.a} />
                    <PDot p={p.b} />
                  </span>
                  <span className="lbd-name">
                    {p.a.name} + {p.b.name}
                  </span>
                  <span className="lbd-rec">
                    {p.won}–{p.lost}
                  </span>
                  <span className="lbd-pct-s">{percent(p.won, p.won + p.lost)}%</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {show.matchups ? (
          <Card id="lbd-matchups" icon={ICON.matchups} title={w.headings.matchups}>
            <ul className="lbd-rows">
              {data.matchups.map((m) => (
                <li key={m.a.map((p) => p.key).join(',') + '|' + m.b.map((p) => p.key).join(',')} className="lbd-match" data-aleads={m.aWins > m.bWins || undefined} data-bleads={m.bWins > m.aWins || undefined}>
                  <span className="lbd-side">
                    {m.a.map((p) => (
                      <span key={p.key} className="lbd-side-one">
                        <PDot p={p} size={12} /> {p.name}
                      </span>
                    ))}
                  </span>
                  <span className="lbd-score">
                    {m.aWins}–{m.bWins}
                  </span>
                  <span className="lbd-side" data-right>
                    {m.b.map((p) => (
                      <span key={p.key} className="lbd-side-one">
                        {p.name} <PDot p={p} size={12} />
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {show.ffa ? (
          <Card
            id="lbd-ffa"
            icon={ICON.ffa}
            title={w.headings.ffa}
            extra={
              sizes.length > 0 ? (
                <label className="lbd-size">
                  <span className="lbd-sr">Table size</span>
                  <select value={size ?? undefined} onChange={(e) => setSize(Number(e.target.value))}>
                    {sizes.map((n) => (
                      <option key={n} value={n}>
                        {n} players
                      </option>
                    ))}
                  </select>
                </label>
              ) : null
            }
          >
            {ffa.length === 0 ? <p className="lbd-note">No free-for-all games yet.</p> : null}
            <ul className="lbd-rows">
              {ffa.map((r) => (
                <li key={r.key} className="lbd-ffa" data-you={r.key === me || undefined} style={mc(r)}>
                  <PDot p={r} />
                  <span className="lbd-name">{r.name}</span>
                  <span className="lbd-blocks" aria-hidden="true">
                    {r.wins === 0 ? <em>no wins yet</em> : Array.from({ length: r.wins }, (_, k) => <span key={k} />)}
                  </span>
                  <span className="lbd-big">{r.wins}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
          </>)}
        </>)}
        {onAdmin ? (
          <button type="button" className="lbd-admin" onClick={onAdmin}>
            Link family names
          </button>
        ) : null}
        <p className="lbd-footer">{w.footer}</p>
      </div>
    </div>
  );
}
