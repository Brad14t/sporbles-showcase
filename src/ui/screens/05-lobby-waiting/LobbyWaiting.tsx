// 05 Lobby · waiting (DESIGN-SPEC §6.E Waiting stage, §20 swap seats; R-3.1, C-169). Gallery / fixtures only in Phase 3.
import type { CSSProperties } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { COLORS, type BotLevel, type Mode } from '../../../session/local/types';
import type { WaitingFixture } from '../../fixtures/lobby';
import { modeTiles } from '../../logic/lobby';
import { rowKeySwaps } from '../../logic/lobbyLive';
import { WAITING_COPY } from '../copy';
import { Marble, ThemeBackdrop } from '../shared';
import '../lobby.css';
import './lobby-waiting.css';

/** Live handlers (phase-4-online §4): gallery frames leave them out and the screen is a still. */
export interface WaitingLive {
  onInvite(): void;
  /** C-169: a tap on a player (the host's tap-tap swap). */
  onChip(seat: number): void;
  onMode(mode: Mode): void;
  onNext(): void;
  onLeave(): void;
  /** online-bots §6.E (R-3.3): the host's Add a bot and ✕ on a bot row. */
  onAddBot?(): void;
  onRemoveBot?(id: string): void;
  /** bot-levels §5: the host's tap on a bot's level chip (the bot's ID and its current level). */
  onBotLevel?(id: string, level: BotLevel): void;
}

export interface LobbyWaitingProps extends WaitingFixture {
  code: string;
  live?: WaitingLive;
}

const SLOTS = 8;
const BOT_RANK: Record<BotLevel, number> = { easy: 0, medium: 1, hard: 2, impossible: 3 };

export function LobbyWaiting(p: LobbyWaitingProps) {
  const { theme } = useTheme();
  const copy = WAITING_COPY[theme];
  const n = p.players.length;
  const tiles = modeTiles(n);
  const lit = tiles.filter((t) => t.available);
  const dim = tiles.filter((t) => !t.available);
  const swapName = p.swapFrom === null ? null : p.players[p.swapFrom]!.name;
  const slots = copy.waitingSlot === null ? n : SLOTS;

  return (
    <div className="sp-screen lb lw" data-guest={p.host ? undefined : 'true'}>
      <ThemeBackdrop />
      <div className="lb-body">
        {n < SLOTS ? (
        <button type="button" className="lw-invite" onClick={p.live?.onInvite}>
          <span className="lw-invite-icon" aria-hidden="true" />
          <span className="lw-invite-label">{copy.invite(n + 1)}</span>
          <span className="lw-invite-arrow" aria-hidden="true">
            →
          </span>
        </button>
        ) : null}
        <div className="lw-code">
          <span className="lw-code-label">{copy.codeLabel}</span>
          <span className="lw-code-value">
            {copy.codePrefix}
            {p.code}
          </span>
        </div>

        {p.host ? null : (
          <div className="lw-guest" role="status">
            <span className="lw-guest-text">{copy.guestWaiting}</span>
            <div className="lw-track" aria-hidden="true">
              <div className="lw-train">
                {COLORS.map((c) => (
                  <Marble key={c} color={c} />
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="lb-head">
          <h2 className="lb-section">{swapName ? copy.swapHeading(swapName) : copy.players(n)}</h2>
          {copy.count(n) ? <span className="lw-count">{copy.count(n)}</span> : null}
        </div>
        <ul className="lw-players" data-bots={p.players.some((x) => x.bot) ? 'true' : undefined}>
          {Array.from({ length: slots }, (_, i) => {
            const pl = p.players[i];
            if (!pl) {
              return (
                <li key={i} className="lw-chip" data-empty="true">
                  <span className="lw-slot">P{i + 1}</span>
                  <span className="lw-sock" aria-hidden="true" />
                  <span className="lw-name">{copy.waitingSlot}</span>
                </li>
              );
            }
            const style = { '--m': `var(--sp-marble-${pl.color.toLowerCase()})` } as CSSProperties;
            const swapping = p.swapFrom === i;
            return (
              <li
                key={i}
                className="lw-chip"
                style={style}
                data-swap={swapping ? 'true' : undefined}
                data-host={i === 0 ? 'true' : undefined}
                data-tappable={p.live && p.host ? 'true' : undefined}
                data-bot-host={pl.bot && p.host && p.swapFrom === null ? 'true' : undefined}
                role={p.live && p.host ? 'button' : undefined}
                tabIndex={p.live && p.host ? 0 : undefined}
                onClick={p.live && p.host ? () => p.live!.onChip(i) : undefined}
                onKeyDown={p.live && p.host ? (e) => rowKeySwaps(e.key, e.target, e.currentTarget) && p.live!.onChip(i) : undefined}
              >
                {p.fire === i ? <span className="lw-fire" aria-hidden="true"><span>🔥</span><span>🔥</span><span>🔥</span></span> : null}
                <span className="lw-slot">P{i + 1}</span>
                <Marble color={pl.color} className="lw-marble" />
                <span className="lw-sock" aria-hidden="true" />
                <span className="lw-name" data-bot={pl.bot ? 'true' : undefined}>
                  <span className="lw-name-text">{pl.name}</span>
                  {pl.bot ? <span className="lw-bot" role="img" aria-label="Bot">🤖</span> : null}
                </span>
                {i === 0 ? (
                  <span className="lw-tag" aria-label="Host">
                    {copy.host}
                  </span>
                ) : swapping ? (
                  <span className="lw-tag lw-swap-tag">
                    <span aria-hidden="true">⇅ </span>
                    {copy.swapTag}
                  </span>
                ) : p.swapFrom !== null ? (
                  <span className="lw-swap-icon" aria-label="Swap here">
                    ⇅
                  </span>
                ) : null}
                {pl.bot && pl.level ? (
                  p.host && p.swapFrom === null ? (
                    <button
                      type="button"
                      className="lw-level"
                      aria-label={copy.levelChip(pl.name, copy.botLevels[pl.level])}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (pl.id) p.live?.onBotLevel?.(pl.id, pl.level!);
                      }}
                    >
                      <span className="lw-level-pill">
                        <span className="lw-meter" aria-hidden="true">
                          {[0, 1, 2, 3].map((b) => (
                            <span key={b} data-on={b <= BOT_RANK[pl.level!] ? 'true' : undefined} />
                          ))}
                        </span>
                        {copy.botLevels[pl.level]}
                      </span>
                    </button>
                  ) : (
                    <span className="lw-level-text">{copy.botLevels[pl.level]}</span>
                  )
                ) : null}
                {pl.bot && p.host && p.swapFrom === null ? (
                  <button
                    type="button"
                    className="lw-remove"
                    aria-label={copy.removeBot(pl.name)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (pl.id) p.live?.onRemoveBot?.(pl.id);
                    }}
                  >
                    <span aria-hidden="true">✕</span>
                  </button>
                ) : null}
                {p.poop === i ? <span className="lw-poop" aria-hidden="true"><span>💩</span><span>💩</span></span> : null}
              </li>
            );
          })}
        </ul>
        {p.host && n < SLOTS && (p.live || p.botLevel) ? (
          <button type="button" className="lw-addbot" onClick={p.live?.onAddBot}>
            <span className="lw-addbot-label">{copy.addBot}</span>
            <span className="lw-addbot-level">{copy.botLevel}</span>
          </button>
        ) : null}

        <h2 className="lb-section">{copy.modesHeader(p.host)}</h2>
        <div className="lw-modes" role="radiogroup" aria-label={copy.modesHeader(p.host)}>
          {lit.map((t) => (
            <button key={t.mode} type="button" role="radio" aria-checked={p.selected === t.mode} className="lw-mode" disabled={!p.host} onClick={() => p.live?.onMode(t.mode)}>
              <span className="lw-mode-text">
                <span className="lw-mode-title">{copy.modeTitle[t.mode]}</span>
                <span className="lw-mode-sub">{copy.modeSub[t.mode]}</span>
              </span>
              {p.host ? <span className="lw-ring" aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
        {copy.unavailableHeader ? <h2 className="lb-section lw-dim-head">{copy.unavailableHeader}</h2> : null}
        <div className="lw-modes lw-dim">
          {dim.map((t) => (
            <div key={t.mode} className="lw-mode" data-dim="true">
              <span className="lw-mode-text">
                <span className="lw-mode-title">{copy.modeTitle[t.mode]}</span>
                <span className="lw-mode-sub">{copy.need(t.need)}</span>
              </span>
            </div>
          ))}
        </div>

        <div className="lb-foot">
          {p.selected ? (
            <button type="button" className="lw-next" onClick={p.live?.onNext} disabled={p.live ? !p.host : undefined}>
              {copy.next(copy.modeTitle[p.selected])}
            </button>
          ) : null}
          <button type="button" className="lw-leave" onClick={p.live?.onLeave}>
            {copy.leave}
          </button>
        </div>
      </div>
    </div>
  );
}
