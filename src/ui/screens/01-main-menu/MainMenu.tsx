// 01 Main Menu (DESIGN-SPEC §6.B; R-3.4, C-172; phase-3-ui §1, Q8, Q15).
import type { ReactNode } from 'react';
import { NAME_MAX } from '../../../app/profile';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { canCreateOrJoin, type Flair } from '../../logic/menu';
import { MENU_COPY } from '../copy';
import { MarbleRow, ThemeBackdrop } from '../shared';
import './main-menu.css';

/** Fixed [left %, size px, delay s] for the flair emoji, so every open looks the same (DESIGN-SPEC §6.B.0). */
const FLAIR_EMOJI: readonly [number, number, number][] = [
  [4, 18, 0],
  [62, 14, 0.9],
  [30, 16, 1.7],
  [86, 18, 0.4],
  [46, 13, 2.1],
];

export interface MainMenuProps {
  name: string;
  onName(name: string): void;
  /** Q15: null hides the Rejoin box. */
  rejoin: { line: string } | null;
  /** "Game #KQWZ ended while you were away" (§7.5). */
  notice: string | null;
  /** An online action that failed (can't reach the server, rate limit, Q12). */
  error?: string | null;
  flair: Flair;
  /** Q8: flair comes from fixture data, so it carries a "Sample data" tag. */
  sample: boolean;
  onCreate(): void;
  onJoin(): void;
  onPlayAi(): void;
  onLeaderboard(): void;
  onSettings(): void;
  onRejoin(): void;
  /** The Join modal (02) sits over this screen. */
  children?: ReactNode;
}

export function MainMenu(p: MainMenuProps) {
  const { theme } = useTheme();
  const copy = MENU_COPY[theme];
  const enabled = canCreateOrJoin(p.name);
  const badge = p.flair === 'fire' ? copy.firstBadge : p.flair === 'poop' ? copy.lastBadge : null;

  return (
    <div className="sp-screen mm">
      <ThemeBackdrop />
      <div className="mm-body" inert={p.children ? true : undefined}>
        <MarbleRow />
        <h1 className="mm-title">{copy.title}</h1>
        {copy.tagline ? <p className="mm-tagline">{copy.tagline}</p> : null}

        <div className="mm-name" data-flair={p.flair}>
          {p.flair === 'fire' ? <span className="mm-fire" aria-hidden="true" /> : null}
          <div className="mm-name-head">
            <label htmlFor="mm-name-input">{copy.nameLabel}</label>
            {badge ? <span className="mm-badge">{badge}</span> : null}
          </div>
          <input
            id="mm-name-input"
            className="mm-input"
            type="text"
            value={p.name}
            placeholder={copy.placeholder}
            maxLength={NAME_MAX}
            autoComplete="nickname"
            autoCapitalize="words"
            enterKeyHint="done"
            onChange={(e) => p.onName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          {p.flair === 'fire'
            ? FLAIR_EMOJI.map(([x, size, delay], i) => (
                <span key={i} className="mm-emoji mm-emoji-fire" aria-hidden="true" style={{ left: `${x}%`, fontSize: size, animationDelay: `${delay}s` }}>
                  🔥
                </span>
              ))
            : null}
          {p.flair === 'poop' ? (
            <>
              <span className="mm-drips" aria-hidden="true" />
              {FLAIR_EMOJI.slice(0, 4).map(([x, size, delay], i) => (
                <span key={i} className="mm-emoji mm-emoji-poop" aria-hidden="true" style={{ left: `${x}%`, fontSize: size, animationDelay: `${delay}s` }}>
                  💩
                </span>
              ))}
            </>
          ) : null}
          {p.sample && p.flair !== 'none' ? (
            <div className="mm-sample-row">
              <span className="mm-sample">Sample data</span>
            </div>
          ) : null}
        </div>

        {p.rejoin ? (
          <button type="button" className="mm-rejoin" onClick={p.onRejoin}>
            <span className="mm-rejoin-text">
              <span className="mm-rejoin-title">{copy.rejoinTitle}</span>
              <span className="mm-rejoin-sub">{p.rejoin.line}</span>
            </span>
            <span className="mm-rejoin-mark" aria-hidden="true" />
          </button>
        ) : null}
        {p.notice ? (
          <div className="mm-notice" role="status">
            <span aria-hidden="true">🏁</span>
            <span>{p.notice}</span>
          </div>
        ) : null}

        <div className="mm-primary">
          <button type="button" className="mm-create" disabled={!enabled} onClick={p.onCreate}>
            <span className="mm-label">{copy.create}</span>
            <span className="mm-create-icon" aria-hidden="true" />
            {/* Retro: a coin drops into the slot (frame 01 retro); hidden in the other themes. */}
            <span className="mm-coin-lane" aria-hidden="true">
              <span className="mm-coin" />
            </span>
          </button>
          <button type="button" className="mm-join" disabled={!enabled} onClick={p.onJoin}>
            <span className="mm-label mm-join-label">{copy.join}</span>
            <span className="mm-join-arrow" aria-hidden="true">→</span>
          </button>
          {!enabled ? <p className="mm-hint">{copy.noNameHint}</p> : null}
          {p.error ? (
            <p className="mm-hint" role="alert">
              {p.error}
            </p>
          ) : null}
        </div>

        <div className="mm-secondary">
          <button type="button" className="mm-tile mm-ai" onClick={p.onPlayAi}>
            <span className="mm-label">{copy.playAi}</span>
            <span className="mm-ai-icon" aria-hidden="true">🤖</span>
          </button>
          <button type="button" className="mm-tile mm-board" onClick={p.onLeaderboard}>
            <span className="mm-label">{copy.leaderboard}</span>
            <span className="mm-board-icon" aria-hidden="true" />
          </button>
          <button type="button" className="mm-settings" onClick={p.onSettings}>
            {copy.settings}
          </button>
        </div>
      </div>
      {p.children}
    </div>
  );
}
