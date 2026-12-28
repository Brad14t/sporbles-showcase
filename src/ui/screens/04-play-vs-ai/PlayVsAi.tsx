// 04 Play vs AI (DESIGN-SPEC §14.8; phase-3-ui §1, §3.2). Decisions live in ui/logic/playVsAi.ts.
import { useTheme } from '../../../app/theme/ThemeProvider';
import { COLORS } from '../../../session/local/types';
import {
  DIFFICULTIES,
  FFA_MAX,
  FFA_MIN,
  MODES,
  stepPlayers,
  withMode,
  type PlayVsAiConfig,
} from '../../logic/playVsAi';
import { PLAY_AI_COPY } from '../copy';
import { Marble, ThemeBackdrop } from '../shared';
import './play-vs-ai.css';

export interface PlayVsAiProps {
  config: PlayVsAiConfig;
  /** The FFA stepper keeps its count while another mode is picked. */
  ffaCount: number;
  onConfig(next: PlayVsAiConfig, ffaCount: number): void;
  onStart(): void;
  onBack(): void;
}

export function PlayVsAi(p: PlayVsAiProps) {
  const { theme } = useTheme();
  const copy = PLAY_AI_COPY[theme];
  const c = p.config;
  const step = (d: -1 | 1) => {
    const n = stepPlayers(p.ffaCount, d);
    p.onConfig(withMode(c, 'FFA', n), n);
  };

  return (
    <div className="sp-screen ai">
      <ThemeBackdrop />
      <div className="ai-body">
        <div className="ai-head">
          <button type="button" className="ai-back" aria-label="Back to main menu" onClick={p.onBack}>
            <span aria-hidden="true" />
          </button>
          <h1 className="ai-title">
            {copy.title} <span aria-hidden="true">🤖</span>
          </h1>
        </div>

        <h2 className="ai-section" id="ai-mode">
          {copy.modeHeader}
        </h2>
        <div className="ai-modes" role="group" aria-labelledby="ai-mode">
          {MODES.map((m) => (
            <button key={m} type="button" className="ai-mode" aria-pressed={c.mode === m} onClick={() => p.onConfig(withMode(c, m, p.ffaCount), p.ffaCount)}>
              <span className="ai-mode-title">{copy.modes[m].title}</span>
              <span className="ai-mode-sub">{copy.modes[m].sub}</span>
            </button>
          ))}
        </div>
        {c.mode === 'FFA' ? (
          <div className="ai-stepper">
            <span className="ai-stepper-label" id="ai-players">
              {copy.players}
            </span>
            <button type="button" className="ai-step" aria-label="Fewer players" disabled={p.ffaCount <= FFA_MIN} onClick={() => step(-1)}>
              −
            </button>
            <output className="ai-count" aria-labelledby="ai-players" aria-live="polite">
              {p.ffaCount}
            </output>
            <button type="button" className="ai-step" aria-label="More players" disabled={p.ffaCount >= FFA_MAX} onClick={() => step(1)}>
              +
            </button>
          </div>
        ) : null}

        <h2 className="ai-section" id="ai-color">
          {copy.colorHeader}
        </h2>
        <div className="ai-colors" role="group" aria-labelledby="ai-color">
          {COLORS.map((col) => (
            <button key={col} type="button" className="ai-color" aria-label={col} aria-pressed={c.color === col} onClick={() => p.onConfig({ ...c, color: col }, p.ffaCount)}>
              <Marble color={col} />
            </button>
          ))}
        </div>

        <h2 className="ai-section" id="ai-diff">
          {copy.difficultyHeader} <span className="ai-section-note">{copy.difficultyNote}</span>
        </h2>
        <div className="ai-diffs" role="radiogroup" aria-labelledby="ai-diff">
          {DIFFICULTIES.map((d, i) => (
            <button key={d} type="button" role="radio" className="ai-diff" aria-checked={c.difficulty === d} onClick={() => p.onConfig({ ...c, difficulty: d }, p.ffaCount)}>
              <span className="ai-meter" aria-hidden="true">
                {[0, 1, 2, 3].map((b) => (
                  <span key={b} data-on={b <= i ? 'true' : undefined} />
                ))}
              </span>
              <span className="ai-diff-name">{copy.difficulties[d]}</span>
            </button>
          ))}
        </div>

        <div className="ai-start-wrap">
          <button type="button" className="ai-start" onClick={p.onStart}>
            <span className="ai-start-label">{copy.start}</span>
          </button>
        </div>
        <p className="ai-footer">{copy.footer}</p>
      </div>
    </div>
  );
}
