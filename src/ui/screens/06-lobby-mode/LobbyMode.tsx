// 06 Lobby · mode & settings (DESIGN-SPEC §6.E Mode stage, Game rules; R-3.1, R-3.2, R-2.3 per §19). Gallery / fixtures only.
import type { CSSProperties } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { useState } from 'react';
import { COLORS, type Color } from '../../../session/local/types';
import type { LobbyRules } from '../../../shared/protocol';
import type { ModeFixture } from '../../fixtures/lobby';
import { timerParts, type RuleKey } from '../../logic/lobbyLive';
import { canChangeColor, seatingDiagram, teamTag } from '../../logic/lobby';
import { MODE_STAGE_COPY, WAITING_COPY } from '../copy';
import { Marble, ThemeBackdrop } from '../shared';
import '../03-settings/settings.css';
import '../04-play-vs-ai/play-vs-ai.css';
import '../lobby.css';
import './lobby-mode.css';

/** Live handlers (phase-4-online §4.4, §4.5): gallery frames leave them out and the screen is a still. */
export interface ModeLive {
  host: boolean;
  rules: LobbyRules;
  onBack(): void;
  /** C-169, DESIGN-SPEC §20: the seat row the host tapped first (waiting for the second tap), or null. */
  swapFrom: number | null;
  /** C-169: a tap on a seat row. Only the host's taps do anything. */
  onSeat(seat: number): void;
  /** DESIGN-SPEC §6.E: each player changes their own colour. */
  onColor(color: Color): void;
  onToggle(key: RuleKey): void;
  onTimerValue(value: number): void;
  onTimerUnit(unit: 'sec' | 'min'): void;
  /** Start, or the colour fight when colours clash (R-2.3). */
  onStart(): void;
}

export interface LobbyModeProps extends ModeFixture {
  code: string;
  live?: ModeLive;
}

const marbleVar = (c: string) => ({ '--m': `var(--sp-marble-${c.toLowerCase()})` }) as CSSProperties;

export function LobbyMode(p: LobbyModeProps) {
  const { theme } = useTheme();
  const copy = MODE_STAGE_COPY[theme];
  const swapCopy = WAITING_COPY[theme];
  const n = p.players.length;
  const d = seatingDiagram(n);
  const team = p.mode !== 'FFA';

  // R-2.3 (DESIGN-SPEC §19): players sharing a colour fight at Start.
  const counts = new Map<string, number>();
  for (const pl of p.players) if (!pl.bot) counts.set(pl.color, (counts.get(pl.color) ?? 0) + 1); // R-2.3 C-176: a bot never fights
  const clash = p.players.filter((pl) => !pl.bot && counts.get(pl.color)! > 1);
  const teams = ['A', 'B', 'C'].filter((t) => p.players.some((_, i) => teamTag(p.mode, i) === t));

  const live = p.live;
  const swapName = live?.swapFrom != null ? (p.players[live.swapFrom]?.name ?? null) : null;
  const [picking, setPicking] = useState(false);
  const rules = live?.rules;
  // OPEN_HANDS exists only in dev builds (§5.2); the production server refuses it, so the live screen hides the row there.
  const showOpenHands = !live || import.meta.env.DEV;
  const toggles: [keyof typeof copy.rows, boolean][] = [
    ['counts', rules ? rules.countsOnLeaderboard !== false && !p.bots : true], // v1.1 §3.2: first in every mode
    ['homeLock', rules ? rules.homeLock : false],
    ...(team ? ([['teammate', rules ? rules.teammateControl : false]] as [keyof typeof copy.rows, boolean][]) : []),
    ...(showOpenHands ? ([['openHands', rules ? rules.openHands : false]] as [keyof typeof copy.rows, boolean][]) : []),
    ['timer', rules ? rules.turnTimerSeconds !== null : true],
  ];
  const parts = timerParts(p.timerSeconds);
  // R-15.5: an online game needs at least 2 people; bots fill the other seats.
  const needPeople = live !== undefined && p.people !== undefined && p.people < 2;

  return (
    <div className="sp-screen lb lm">
      <ThemeBackdrop />
      <div className="lb-body">
        <div className="lm-head">
          <button type="button" className="ai-back lm-back" aria-label="Back to modes" onClick={live?.onBack}>
            <span aria-hidden="true" />
          </button>
          <h1 className="lm-title">{copy.title[p.mode]}</h1>
          <span className="lm-code">
            {copy.codePrefix}
            {p.code}
          </span>
        </div>

        {clash.length > 1 ? (
          <div className="lm-banner" role="alert">
            <div className="lm-banner-text">
              {copy.conflictTitle ? <span className="lm-banner-title">{copy.conflictTitle}</span> : null}
              <span>{copy.conflict(clash[0]!.name, clash[1]!.name, clash[0]!.color)}</span>
            </div>
            <button type="button" className="lm-fight" onClick={live?.onStart} disabled={live ? !live.host : undefined}>
              {copy.fight}
            </button>
          </div>
        ) : null}

        <div className="lm-diagram" role="img" aria-label={`Board seating: ${p.players.map((pl) => pl.name).join(', ')} clockwise`}>
          <svg aria-hidden="true" width="150" height="150" viewBox="0 0 150 150">
            <path className="lm-track" d={`M${d.outline.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')} Z`} strokeWidth={d.stroke} />
            {d.lanes.map(([[x1, y1], [x2, y2]], i) => (
              <path key={i} className="lm-lane" d={`M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`} strokeWidth={d.stroke} />
            ))}
          </svg>
          {d.seats.map((s, i) => (
            <span key={i}>
              <span className="lm-seat-pos" style={{ left: s.x, top: s.y }}>
                <Marble color={p.players[i]!.color} className="lm-seat" />
              </span>
              <span className="lm-label" style={{ left: s.lx, top: s.ly, transform: `translate(${s.tx}, ${s.ty})` }}>
                {p.players[i]!.name}
              </span>
            </span>
          ))}
        </div>

        {team ? (
          <div className="lm-teams">
            {teams.map((t, k) => (
              <div key={t} className="lm-team-wrap">
                {k > 0 ? <span className="lm-vs">{copy.vs}</span> : null}
                <div className="lm-team">
                  <span className="lm-team-label" data-team={t}>
                    {copy.teamLabel(t)}
                  </span>
                  {p.players
                    .filter((_, i) => teamTag(p.mode, i) === t)
                    .map((pl) => (
                      <span key={pl.name} className="lm-team-member">
                        <Marble color={pl.color} className="lm-dot" />
                        {pl.name}
                      </span>
                    ))}
                </div>
              </div>
            ))}
          </div>
        ) : copy.ffaLine ? (
          <p className="lm-ffa">{copy.ffaLine}</p>
        ) : null}

        <h2 className="lb-section">{swapName ? swapCopy.swapHeading(swapName) : copy.seats}</h2>
        <ol className="lm-seats">
          {p.players.map((pl, i) => {
            const tag = teamTag(p.mode, i);
            const clashing = !pl.bot && counts.get(pl.color)! > 1;
            const tappable = live !== undefined && live.host;
            const swapping = live?.swapFrom === i;
            return (
              <li
                key={i}
                className="lm-row"
                style={marbleVar(pl.color)}
                data-clash={clashing ? 'true' : undefined}
                data-swap={swapping ? 'true' : undefined}
                data-tappable={tappable ? 'true' : undefined}
                // C-169: the colour button and swatches keep their own taps.
                onClick={tappable ? (e) => !(e.target as HTMLElement).closest('button') && live.onSeat(i) : undefined}
              >
                <span className="lm-num">{i + 1}</span>
                {canChangeColor(p.viewer, i) ? (
                  <button type="button" className="lm-color" aria-label={`Change ${pl.name}'s color`} aria-expanded={live ? picking : undefined} onClick={live ? () => setPicking((x) => !x) : undefined}>
                    <Marble color={pl.color} />
                    <span className="lm-chev" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="lm-color" data-static="true">
                    <Marble color={pl.color} />
                  </span>
                )}
                <span className="lm-who">
                  <span className="lm-name">
                    <span className="lm-name-text">{pl.name}</span>
                    {i === 0 ? <span className="lm-host">{copy.host}</span> : null}
                  </span>
                  {clashing ? (
                    <span className="lm-clash">
                      {copy.rowConflict}
                      <span className="lm-fists" aria-hidden="true">
                        <span>🤜</span>
                        <span>🤛</span>
                      </span>
                    </span>
                  ) : null}
                </span>
                {swapping ? (
                  <span className="lm-tag lm-swap-tag">
                    <span aria-hidden="true">⇅ </span>
                    {swapCopy.swapTag}
                  </span>
                ) : tag ? (
                  <span className="lm-tag" data-team={tag}>
                    {copy.teamLabel(tag).replace('🎁 ', '')}
                  </span>
                ) : null}
                {live && picking && canChangeColor(p.viewer, i) ? (
                  <div className="lm-swatches" role="radiogroup" aria-label="Your color">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={c === pl.color}
                        aria-label={c}
                        className="lm-swatch"
                        onClick={() => {
                          setPicking(false);
                          live.onColor(c);
                        }}
                      >
                        <Marble color={c} />
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>

        <h2 className="lb-section">{copy.rules}</h2>
        <div className="st-list lm-rules">
          {toggles.map(([id, on]) => (
            <div key={id} className="st-card st-toggle-row lm-rule">
              <div className="lm-rule-top">
                <div className="st-toggle-text">
                  <span className="st-row-title" id={`lm-${id}`}>
                    {copy.rows[id][0]}
                  </span>
                  <span className="st-desc">{id === 'counts' && p.bots ? copy.botsLocked : id === 'counts' && !on ? copy.rows.counts[2] : copy.rows[id][1]}</span>
                </div>
                <button type="button" role="switch" aria-checked={on} aria-labelledby={`lm-${id}`} className="st-switch" disabled={live ? !live.host || (id === 'counts' && p.bots === true) : undefined} data-locked={id === 'counts' && p.bots ? 'true' : undefined} onClick={live ? () => live.onToggle(id as RuleKey) : undefined}>
                  <span aria-hidden="true" />
                </button>
              </div>
              {id === 'timer' ? (
                <div className="lm-length">
                  <span>{copy.turnLength}</span>
                  {live ? (
                    <input
                      className="lm-length-value lm-length-input"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      aria-label="Turn length"
                      disabled={!live.host || !on}
                      defaultValue={parts.value}
                      key={`${parts.value}-${parts.unit}`}
                      onBlur={(e) => e.currentTarget.value !== String(parts.value) && live.onTimerValue(Number(e.currentTarget.value))}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  ) : (
                    <span className="lm-length-value">{p.timerSeconds}</span>
                  )}
                  <span className="lm-unit" role="radiogroup" aria-label="Unit">
                    <span role="radio" aria-checked={parts.unit === 'sec'} onClick={live && live.host && on ? () => live.onTimerUnit('sec') : undefined}>
                      {copy.sec}
                    </span>
                    <span role="radio" aria-checked={parts.unit === 'min'} onClick={live && live.host && on ? () => live.onTimerUnit('min') : undefined}>
                      {copy.min}
                    </span>
                  </span>
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="lb-foot">
          {clash.length > 1 ? <p className="lm-fight-first">{copy.fightFirst}</p> : null}
          <div className="ai-start-wrap lm-start-wrap">
            <button type="button" className="ai-start" onClick={live?.onStart} disabled={live ? !live.host || needPeople : undefined}>
              <span className="ai-start-label">{copy.start}</span>
            </button>
            {needPeople ? <p className="lm-need-people">{copy.needPeople}</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
