// 16 Game info (the 16 frames): "💀 This game" Kills / Deaths (R-15.3, DESIGN-SPEC §14.6), "Recent plays" (§6.F
// Moves) and "🃏 Everyone's hands" (R-5.4 OPEN_HANDS). Props only: the rows come from logic/movesLog.ts.
import { Card } from '../../components/Card/Card';
import { Dot } from '../../components/Marble/Marble';
import { Sheet } from '../../components/Sheet/Sheet';
import { withRoundHeaders, type HandsRow, type MoveRow, type RankRow } from '../../logic/movesLog';
import { miniCardEdge } from '../../logic/miniCard';
import { useTheme } from '../../../app/theme/ThemeProvider';
import type { Card as EngineCard } from '../../../session/local/types';
import './game-info.css';

const PLACE = ['1st', '2nd', '3rd'];
const placeLabel = (n: number) => PLACE[n - 1] ?? `${n}th`;

/** `bots`: online-bots §6.D, the names of the bot seats in seat order; the muted line shows only when there are some. */
export function KillsSheet({ rows, tab, onTab, onClose, bots = [] }: { rows: RankRow[]; tab: 'kills' | 'deaths'; onTab(t: 'kills' | 'deaths'): void; onClose(): void; bots?: readonly string[] }) {
  return (
    <Sheet
      label="This game"
      title={
        <>
          <span aria-hidden="true">💀</span> This game
        </>
      }
      head={
        <>
          {bots.length ? <p className="gi-bots">🤖 Easy bots: {bots.join(', ')}</p> : null}
          <div className="gi-tabs" role="tablist">
          {(['kills', 'deaths'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className="gi-tab" data-on={tab === t || undefined} onClick={() => onTab(t)}>
              {t === 'kills' ? 'Kills' : 'Deaths'}
            </button>
          ))}
          </div>
        </>
      }
      foot={
        <p className="gi-note">
          {tab === 'kills' ? (
            <>
              <span aria-hidden="true">💀</span> kills · <span aria-hidden="true">⚡</span> of those were eliminations
            </>
          ) : (
            <>
              <span aria-hidden="true">🪦</span> times a player&apos;s marble was killed (eliminations included)
            </>
          )}
        </p>
      }
      onClose={onClose}
    >
      {rows.map((r) => (
        <div key={r.seat} className="gi-rank" data-leader={r.leader || undefined}>
          <span className="gi-coin" data-medal={r.medal ?? 'none'}>
            {placeLabel(r.place)}
          </span>
          <Dot color={r.color} size={12} />
          <span className="gi-rank-name">{r.name}</span>
          <span className="gi-sr">{tab === 'kills' ? `${r.count} ${r.count === 1 ? 'kill' : 'kills'}, ${r.eliminations} ${r.eliminations === 1 ? 'elimination' : 'eliminations'}` : `${r.count} ${r.count === 1 ? 'death' : 'deaths'}`}</span>
          <span className="gi-rank-count" aria-hidden="true">
            {r.count} <span aria-hidden="true">{tab === 'kills' ? '💀' : '🪦'}</span>
            {tab === 'kills' ? (
              <>
                <span className="gi-rank-elim">· {r.eliminations}</span>
                <span aria-hidden="true" className="gi-rank-bolt">
                  ⚡
                </span>
              </>
            ) : null}
          </span>
        </div>
      ))}
    </Sheet>
  );
}

const TAG_TEXT = { KILL: 'KILL', ELIMINATION: 'ELIMINATION', HOME: 'HOME 🏠', BURN: 'BURN 🔥' } as const;

export function MovesSheet({ rows, onClose }: { rows: MoveRow[]; onClose(): void }) {
  const { theme } = useTheme();
  return (
    <Sheet label="Recent plays" title="Recent plays" onClose={onClose}>
      {rows.length === 0 ? <p className="gi-empty">No plays yet</p> : null}
      {withRoundHeaders(rows).map((item, i) => {
        // Blake, 2026-12-05: a "Round N" header above each round's plays, newest round on top.
        if (item.kind === 'round')
          return (
            <h3 key={`r${item.round}`} className="gi-round">
              Round {item.round}
            </h3>
          );
        const r = item.row;
        return (
        <div key={r.key} className="gi-play" data-alt={i % 2 === 0 || undefined} style={{ '--m': `var(--sp-marble-${r.color.toLowerCase()})` } as React.CSSProperties}>
          <span className="gi-play-card" style={{ '--edge': miniCardEdge(theme, r.color) } as React.CSSProperties}>{r.rank ? <Card card={{ rank: (r.rank === 'Joker' ? 'JOKER' : r.rank) as EngineCard['rank'] }} color={r.color} width={28.8} /> : null}</span>
          <span className="gi-play-text">
            <span className="gi-play-who">
              <Dot color={r.color} size={10} />
              <span className="gi-play-name">{r.name}</span>
            </span>
            <span className="gi-play-what">{r.text}</span>
          </span>
          {r.tags.map((t) => (
            <span key={t} className="gi-tag" data-tag={t}>
              {TAG_TEXT[t]}
            </span>
          ))}
        </div>
        );
      })}
    </Sheet>
  );
}

export function HandsSheet({ rows, onClose }: { rows: HandsRow[]; onClose(): void }) {
  const { theme } = useTheme();
  return (
    <Sheet label="Everyone's hands" title="🃏 Everyone's hands" onClose={onClose}>
      {rows.map((r) => (
        <div key={r.seat} className="gi-hand" style={{ '--m': `var(--sp-marble-${r.color.toLowerCase()})` } as React.CSSProperties}>
          <span className="gi-hand-who">
            <Dot color={r.color} size={11} />
            {r.name}
            <span className="gi-hand-count">
              {r.cards.length} {r.cards.length === 1 ? 'card' : 'cards'}
            </span>
          </span>
          <span className="gi-hand-cards" style={{ '--edge': miniCardEdge(theme, r.color) } as React.CSSProperties}>
            {r.cards.map((c) => (
              <Card key={c.id} card={c} color={r.color} width={36} />
            ))}
          </span>
        </div>
      ))}
    </Sheet>
  );
}
