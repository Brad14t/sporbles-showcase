// "Link family names" (leaderboard spec §11.1, approved as written; L1, L3, §10.4, Q13). Admin only: the Leaderboard
// shows the button only on the admin's phone, and the server checks every call. The same bottom sheet as Chat / Kills
// (modal, dimmed screen behind, Close bar). Props only: the App makes the calls.
import { useEffect, useReducer, useState, type CSSProperties } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import type { AdminChange, AdminGame, AdminRes, LeaderboardBody } from '../../../shared/protocol';
import { Confirm } from '../../components/Modal/Modal';
import { Sheet } from '../../components/Sheet/Sheet';
import { Dot } from '../../components/Marble/Marble';
import { adminGroups, adminStep, ADMIN_START, countOp, LEGACY_GAME_COUNT, loadPage, pickerRows, recentNames, recentRows, recentStep, RECENT_START, saveCount, type AdminState, type Group, type KnownPlayer, type RecentState } from '../../logic/lbAdmin';
import './admin-sheet.css';

export interface AdminSheetProps {
  body: LeaderboardBody;
  players: readonly KnownPlayer[];
  /** One change; null = no connection. The board behind refreshes after a good save (the App's part). */
  onCall(op: AdminChange): Promise<AdminRes | null>;
  /** v1.1 Q3: one page of stored games after `before` (null = the first page); null back = couldn't load. */
  onGames(before: { endedAt: number; gameId: string } | null): Promise<{ games: AdminGame[]; more: boolean } | null>;
  onClose(): void;
  /** Tests and the gallery show the Recent games group already loaded. */
  recent?: { games: AdminGame[]; more: boolean };
  /** The clock for "today shows the time only" (tests pass theirs). */
  now?: number;
  /** Tests and the gallery start the sheet at a given step. */
  initial?: AdminState;
}

const ERROR = "Couldn't save. Try again.";

/** DESIGN-SPEC §16: the Recent games words; Retro is in capitals, the other themes keep the plain admin words. */
const RECENT_WORDS = { head: 'Recent games', remove: 'Remove', restore: 'Restore', off: 'Off in lobby', removed: 'Removed', more: 'Show more', empty: 'No online games yet.' };

export function AdminSheet({ body, players, onCall, onGames, onClose, recent, now, initial = ADMIN_START }: AdminSheetProps) {
  const { theme } = useTheme();
  const [s, dispatch] = useReducer(adminStep, initial);
  const [rs, rdispatch] = useReducer(recentStep, recent ? ({ games: recent.games, more: recent.more, loaded: true, loading: false } as RecentState) : RECENT_START);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const g = adminGroups(body, players);
  const run = async (op: AdminChange) => {
    dispatch({ t: 'saving', op });
    const r = await saveCount(op, onCall);
    if (r.event) rdispatch(r.event);
    dispatch(r.ok ? { t: 'saved' } : { t: 'failed' });
  };
  const loadGames = async (append: boolean) => {
    rdispatch({ t: 'loading' });
    const r = await loadPage(onGames, rs.games, append);
    setLoadError(!r.ok);
    rdispatch(r.event);
  };
  useEffect(() => {
    if (!recent) void loadGames(false);
    // The first page loads once, when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Retro empty lines carry no full stop, like "NO SCORES YET" (DESIGN-SPEC §16).
  const words = Object.fromEntries(Object.entries(RECENT_WORDS).map(([k, v]) => [k, theme === 'retro' ? v.toUpperCase().replace(/\.$/, '') : v])) as typeof RECENT_WORDS;
  const rows = recentRows(rs.games, recentNames(body, players), now ?? Date.now());
  const err = (group: Group) => (s.error === group ? <p className="lba-error" role="alert">{ERROR}</p> : null);
  const step = s.step;

  if (step.k === 'pick') {
    const rows = pickerRows(g, players, step, query);
    const title = step.for === 'link' ? `Link ${step.name} to…` : step.for === 'new' ? 'Which is the new Player ID?' : 'Which row is theirs?';
    return (
      <>
        <div className="lba-scrim" aria-hidden="true" onClick={onClose} />
        <Sheet
          label="Link family names"
          title={title}
          head={
            <input className="lba-search" type="search" placeholder="Search names or #IDs" aria-label="Search players" value={query} onChange={(e) => setQuery(e.target.value)} />
          }
          closeLabel="Back"
          onClose={() => {
            setQuery('');
            dispatch({ t: 'cancel' });
          }}
        >
          {rows.length === 0 ? <p className="lba-note">No players match.</p> : null}
          {rows.map((r) => (
            <button
              key={r.playerId}
              type="button"
              className="lba-pick"
              disabled={r.disabled}
              onClick={() => {
                setQuery('');
                dispatch({ t: 'pick', playerId: r.playerId, groups: g, players });
              }}
            >
              <span className="lba-pick-label">{r.label}</span>
              {r.note ? <span className="lba-pick-note">{r.note}</span> : null}
            </button>
          ))}
        </Sheet>
      </>
    );
  }

  return (
    <>
      <div className="lba-scrim" aria-hidden="true" onClick={onClose} />
      <Sheet label="Link family names" title="Link family names" onClose={onClose}>
        {g.showImport ? (
          <section className="lba-group" aria-label="Import">
            <p className="lba-line">Import family scores — {LEGACY_GAME_COUNT} games from before the app</p>
            <button type="button" className="lba-btn" data-primary disabled={s.busy} onClick={() => dispatch({ t: 'askImport' })}>
              Import
            </button>
            {err('import')}
          </section>
        ) : null}

        <section className="lba-group" aria-label="Family names">
          <h3 className="lba-head">Family names</h3>
          {g.names.map((n) => (
            <div key={n.name} className="lba-row">
              <span className="lba-who">
                <span className="lba-name">{n.name}</span>
                <span className="lba-sub">{n.oldGames} old games</span>
              </span>
              {n.linked ? (
                <>
                  <span className="lba-linked">
                    {n.linked.color ? <Dot color={n.linked.color} size={12} /> : <span className="lbd-nodot" style={{ '--d': '12px' } as CSSProperties} aria-hidden="true" />}
                    {n.linked.label}
                  </span>
                  <span className="lba-acts">
                    <button type="button" className="lba-btn" disabled={s.busy} onClick={() => dispatch({ t: 'openLink', name: n.name })}>
                      Change
                    </button>
                    <button type="button" className="lba-btn" disabled={s.busy} onClick={() => void run({ op: 'unlink', name: n.name })}>
                      Unlink
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <span className="lba-linked lba-sub">Not linked</span>
                  <span className="lba-acts">
                    <button type="button" className="lba-btn" disabled={s.busy} onClick={() => dispatch({ t: 'openLink', name: n.name })}>
                      Link
                    </button>
                  </span>
                </>
              )}
            </div>
          ))}
          {err('names')}
        </section>

        <section className="lba-group" aria-label="Moved phones">
          <h3 className="lba-head">Moved phones</h3>
          <button type="button" className="lba-btn" data-wide disabled={s.busy} onClick={() => dispatch({ t: 'openRelink' })}>
            Re-link a new phone
          </button>
          {g.relinks.map((r) => (
            <div key={r.newId} className="lba-row">
              <span className="lba-name lba-relink">{r.label}</span>
              <span className="lba-acts">
                <button type="button" className="lba-btn" disabled={s.busy} onClick={() => dispatch({ t: 'askUndo', newId: r.newId })}>
                  Undo
                </button>
              </span>
            </div>
          ))}
          {err('moved')}
        </section>

        <section className="lba-group" aria-label="Recent games">
          <h3 className="lba-head">{words.head}</h3>
          {rs.loaded && rows.length === 0 ? <p className="lba-note">{words.empty}</p> : null}
          {rows.map((r, i) => (
            <div key={r.gameId} className="lba-game" data-dim={r.dim || undefined}>
              <span className="lba-game-text">
                <span className="lba-game-when">
                  {r.when} · {r.mode}
                </span>
                <span className="lba-game-who">{r.who}</span>
                {r.tag ? <span className="lba-tag">{r.tag === 'Off in lobby' ? words.off : words.removed}</span> : null}
              </span>
              <span className="lba-slot">
                <button type="button" className="lba-btn" disabled={s.busy} onClick={() => void run(countOp(rs.games[i]!))}>
                  {r.action === 'Remove' ? words.remove : words.restore}
                </button>
              </span>
            </div>
          ))}
          {rs.more || (!rs.loaded && loadError) ? (
            <button type="button" className="lba-btn" data-wide disabled={s.busy || rs.loading} onClick={() => void loadGames(rs.loaded)}>
              {words.more}
            </button>
          ) : null}
          {err('games')}
          {loadError && s.error !== 'games' ? <p className="lba-error" role="alert">{ERROR}</p> : null}
        </section>
      </Sheet>
      {step.k === 'confirm' ? (
        <Confirm title={step.text} danger={s.busy ? 'Saving…' : step.yes} safe="Cancel" onDanger={() => !s.busy && void run(step.op as AdminChange)} onSafe={() => !s.busy && dispatch({ t: 'cancel' })} />
      ) : null}
    </>
  );
}
