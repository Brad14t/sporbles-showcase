// 20 Game over (docs/design/screens/20-game-over; R-12.1, R-12.2, C-145, C-146; DESIGN-SPEC §6.F "Game over").
// Props only: logic/gameOver.ts builds the view. `local` is a Play vs AI game: no host and no leaderboard record
// (R-12.5, C-184), so "Rematch · host starts it" becomes "Play again" and the saved line says bot games don't count
// (Blake, 2026-12-05). The gallery shows the designed copy (`local` false).
import type { CSSProperties } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import type { ThemeId } from '../../../app/theme/themes';
import { ordinal, type GameOverView, type SeatTag } from '../../logic/gameOver';
import { Dot } from '../../components/Marble/Marble';
import { ThemeBackdrop } from '../shared';
import './game-over.css';

const MEDAL_GLYPH = { gold: '🥇', silver: '🥈', bronze: '🥉' } as const;

interface Words {
  trophy: string;
  title: (v: GameOverView) => string;
  sub: (v: GameOverView) => string;
  standings: string;
  savedWin: string;
  savedResult: string;
  savedTeam: (names: string) => string;
  bots: string;
  /** v1.1 Q5: the host switched Counts on leaderboard off. */
  notCounted: string;
  again: string;
  rematchSub: string;
  menu: string;
  continueLine: string | null;
}

/** R-12.1 / C-146: team games have no places, so a losing teammate just hears "Good game!". */
const placedLine = (v: GameOverView, lower: boolean) => (v.yourPlace === null ? (lower ? 'good game' : 'Good game!') : `${lower ? 'you' : 'Good game! You'} placed ${ordinal(v.yourPlace)}`);
const kills = (n: number) => `${n} ${n === 1 ? 'kill' : 'kills'}`;
const PLAIN: Words = {
  trophy: '🏆',
  title: (v) => v.headline,
  sub: (v) => (v.youWon ? `${v.turns} turns · ${kills(v.kills)}` : `${placedLine(v, false)} · ${v.turns} turns`),
  standings: 'Final standings',
  savedWin: 'Win saved to the leaderboard',
  savedResult: 'Result saved to the leaderboard',
  savedTeam: (n) => `Win saved to the leaderboard for ${n}`,
  bots: "Bot games don't count on the leaderboard",
  notCounted: 'Not counted on the leaderboard',
  again: 'Rematch',
  rematchSub: 'Same players, same mode · host starts it',
  menu: 'Back to main menu',
  continueLine: null,
};

export const GAME_OVER_WORDS: Record<ThemeId, Words> = {
  none: PLAIN,
  clean: PLAIN,
  // Regal (handoff §3, G5): the lose line names the winner, so `sub` reads the view's winner.
  regal: {
    ...PLAIN,
    title: (v) => (v.youWon ? `Long may ${v.kind === 'team' ? v.headline.replace(' wins!', '') : v.winners[0]!.name} reign!` : 'Dethroned.'),
    sub: (v) => {
      const crown = `${v.kind === 'team' ? v.headline.replace(' wins!', '') : v.winners[0]!.name} takes the crown`;
      return v.youWon ? `${v.turns} turns · ${kills(v.kills)}` : `Good game! ${crown}${v.yourPlace === null ? '' : ` · you placed ${ordinal(v.yourPlace)}`} · ${v.turns} turns`;
    },
    standings: 'Final standings',
    savedWin: 'Win saved to the Hall of Fame',
    savedResult: 'Result saved to the Hall of Fame',
    savedTeam: (n) => `Win saved to the Hall of Fame for ${n}`,
    bots: "Bot games don't count in the Hall of Fame",
    notCounted: 'Not counted in the Hall of Fame',
  },
  retro: {
    ...PLAIN,
    title: (v) => (v.youWon ? (v.kind === 'team' ? v.headline.replace(' wins!', ' WINS!').toUpperCase() : 'YOU WIN!') : 'GAME OVER'),
    sub: (v) => (v.youWon ? `${v.turns} turns · ${kills(v.kills)}` : placedLine(v, true)),
    standings: 'HIGH SCORES',
    again: 'REMATCH',
    continueLine: 'CONTINUE?',
  },
  christmas: {
    ...PLAIN,
    title: (v) => (v.youWon ? (v.kind === 'team' ? v.headline : 'Winner!') : 'BAH HUMBUG'),
    sub: (v) => (v.youWon ? `${v.turns} turns · ${kills(v.kills)}` : placedLine(v, true)),
    standings: 'Nice list',
    savedWin: 'Win saved to the Nice list',
    savedResult: 'Result saved to the Nice list',
    savedTeam: (n) => `Win saved to the Nice list for ${n}`,
    bots: "Bot games don't count on the Nice list",
    notCounted: 'Not counted on the Nice list',
    again: 'Rematch 🎁',
  },
};

const list = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const mix = (c: SeatTag) => ({ '--m': `var(--sp-marble-${c.color.toLowerCase()})` }) as CSSProperties;

/** Four home-progress dots: filled for each marble home. */
function Progress({ tag, home }: { tag: SeatTag; home: number }) {
  return (
    <span className="go-dots" style={mix(tag)} role="img" aria-label={`${home} of 4 home`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="go-pip" data-on={i < home || undefined} />
      ))}
    </span>
  );
}

const CONFETTI = [4, 14, 24, 33, 43, 52, 61, 70, 79, 88, 96, 9, 38, 66];

export interface GameOverProps {
  view: GameOverView;
  local: boolean;
  /** Online only (Q17): `host` can start the rematch; everyone else waits for it (DESIGN-SPEC §8). */
  online?: { host: boolean };
  onRematch(): void;
  onMenu(): void;
}

export function GameOver({ view, local, online, onRematch, onMenu }: GameOverProps) {
  const waiting = online !== undefined && !online.host;
  const { theme } = useTheme();
  const w = GAME_OVER_WORDS[theme];
  const won = view.youWon;
  const winner = view.winners[0]!;
  const saved = view.notCounted ? w.notCounted : !view.recorded ? w.bots : view.kind === 'team' ? w.savedTeam(list(view.winners.map((s) => s.name))) : won ? w.savedWin : w.savedResult;
  const icon = won ? w.trophy : theme === 'retro' ? '👾' : theme === 'christmas' ? '🪨' : '👏';
  return (
    <div className="sp-screen go" data-won={won || undefined} data-kind={view.kind}>
      <ThemeBackdrop />
      {won ? (
        <div className="go-confetti" aria-hidden="true">
          {CONFETTI.map((x, i) => (
            <span key={i} style={{ left: `${x}%`, animationDelay: `${-(i * 0.7)}s`, '--m': `var(--sp-marble-${['lime', 'cyan', 'orange', 'magenta'][i % 4]})` } as CSSProperties} />
          ))}
        </div>
      ) : null}
      <div className="go-body">
        <div className="go-hero">
          <span className="go-icon" aria-hidden="true" data-theme-icon={theme === 'retro' && !won ? 'invader' : undefined}>
            {icon}
          </span>
          <h1 className="go-title">
            {won || theme === 'none' || theme === 'clean' ? (
              <>
                {view.kind === 'ffa' ? <Dot color={winner.color} size={30} /> : null}
                <span>{w.title(view)}</span>
              </>
            ) : (
              <span>{w.title(view)}</span>
            )}
          </h1>
          {view.kind === 'team' && won ? (
            <p className="go-team">
              {view.winners.map((s, i) => (
                <span key={s.seat} className="go-team-one">
                  {i > 0 ? <span className="go-amp">&amp;</span> : null}
                  <Dot color={s.color} size={18} />
                  <span>{s.name}</span>
                </span>
              ))}
            </p>
          ) : null}
          {!won && theme !== 'none' && theme !== 'clean' && theme !== 'regal' ? (
            <p className="go-winsline">
              <span className="go-winsline-name">{view.kind === 'team' ? view.headline.replace(' wins!', ' wins') : `${winner.name} wins`}</span> · {w.sub(view)}
            </p>
          ) : (
            <p className="go-sub">{w.sub(view)}</p>
          )}
        </div>
        <h2 className="go-standings">{w.standings}</h2>
        <ol className="go-list">
          {view.rows
            ? view.rows.map((r) => (
                <li key={r.seat} className="go-row" data-win={r.place === 1 || undefined} data-you={(!won && r.you) || undefined} style={mix(r)}>
                  <span className="go-place">
                    {r.medal ? <span aria-hidden="true">{MEDAL_GLYPH[r.medal]}</span> : <span aria-hidden="true">{r.place}</span>}
                    <span className="go-sr">{ordinal(r.place)}</span>
                  </span>
                  <Dot color={r.color} size={24} />
                  <span className="go-name">{r.name}</span>
                  {!won && r.you ? <span className="go-you">You</span> : null}
                  <Progress tag={r} home={r.home} />
                </li>
              ))
            : view.teams!.map((t) => (
                <li key={t.team} className="go-row go-trow" data-win={t.place === 1 || undefined} data-you={(!won && t.you) || undefined}>
                  <span className="go-place">
                    {t.medal ? <span aria-hidden="true">{MEDAL_GLYPH[t.medal]}</span> : <span aria-hidden="true">{t.place}</span>}
                    <span className="go-sr">{ordinal(t.place)}</span>
                  </span>
                  <span className="go-tbody">
                    <span className="go-tlabel">
                      {t.label}
                      {!won && t.you ? <span className="go-you">You</span> : null}
                    </span>
                    {t.members.map((m) => (
                      <span key={m.seat} className="go-member">
                        <Dot color={m.color} size={20} />
                        <span className="go-mname">{m.name}</span>
                        <span className="go-mhome">{m.home}/4</span>
                      </span>
                    ))}
                  </span>
                  <span className="go-total">
                    {t.total}/{t.of} home
                  </span>
                </li>
              ))}
        </ol>
        <p className="go-saved">
          <span aria-hidden="true">🏅</span> {saved}
        </p>
        <div className="go-actions">
          {waiting ? null : (
            <>
              {w.continueLine ? <p className="go-continue">{w.continueLine}</p> : null}
              <button type="button" className="go-primary" onClick={onRematch}>
                {local ? w.again.replace('Rematch', 'Play again').replace('REMATCH', 'PLAY AGAIN') : w.again}
              </button>
              <p className="go-hint">{local ? 'Same players, same mode' : w.rematchSub}</p>
            </>
          )}
          <button type="button" className="go-secondary" onClick={onMenu}>
            {w.menu}
          </button>
          {waiting ? <p className="go-hint">Waiting for the host to start a rematch…</p> : null}
        </div>
      </div>
    </div>
  );
}
