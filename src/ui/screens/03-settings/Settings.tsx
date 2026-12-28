// 03 Settings (DESIGN-SPEC §6.C; R-3.4 / C-171 as of RULES v1.1; phase-3-ui Q9, Q12).
import { versionLabel } from '../../../app/buildInfo';
import { profileFooter, type Profile } from '../../../app/profile';
import { TOGGLE_ROWS, toggleDesc, type AppSettings } from '../../../app/settings';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { THEMES } from '../../../app/theme/themes';
import { COLORS } from '../../../session/local/types';
import { SETTINGS_COPY, THEME_NAMES } from '../copy';
import { Marble, ThemeBackdrop } from '../shared';
import './settings.css';

/** Shown in the footer (design 03): package.json version + short commit, set at build time (vite.config.ts). */
export const APP_VERSION = versionLabel(
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev',
  typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : null,
);

export type SettingsPanel = 'theme' | 'color' | null;

export interface SettingsProps {
  settings: AppSettings;
  profile: Profile;
  open: SettingsPanel;
  onOpen(panel: SettingsPanel): void;
  onChange(next: AppSettings): void;
  onBack(): void;
}

export function Settings(p: SettingsProps) {
  const { theme } = useTheme();
  const copy = SETTINGS_COPY[theme];
  const s = p.settings;
  const toggle = (panel: Exclude<SettingsPanel, null>) => p.onOpen(p.open === panel ? null : panel);

  return (
    <div className="sp-screen st">
      <ThemeBackdrop />
      <div className="st-body">
        <div className="st-head">
          <button type="button" className="st-back" aria-label="Back to main menu" onClick={p.onBack}>
            <span aria-hidden="true" />
          </button>
          <h1 className="st-title">{copy.title}</h1>
        </div>

        {copy.lookHeader ? <h2 className="st-section">{copy.lookHeader}</h2> : null}
        <div className="st-list">
          <div className="st-card" data-open={p.open === 'theme' ? 'true' : undefined}>
            <button type="button" className="st-row-button" aria-expanded={p.open === 'theme'} aria-controls={p.open === 'theme' ? 'st-themes' : undefined} onClick={() => toggle('theme')}>
              <span className="st-row-title">Theme</span>
              <span className="st-value">
                {THEME_NAMES[s.theme]}
                <span className="st-chev" aria-hidden="true" />
              </span>
            </button>
            {p.open === 'theme' ? (
              <div id="st-themes" className="st-themes" role="listbox" aria-label="Theme">
                {THEMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="option"
                    aria-selected={t === s.theme}
                    className="st-theme"
                    onClick={() => p.onChange({ ...s, theme: t })}
                  >
                    {/* The preview carries the tile's theme; the tile and its ring stay in the viewer's (regal.md §5). */}
                    <span className="st-theme-preview" data-theme={t} aria-hidden="true">
                      <span className="st-dot" />
                      <span className="st-dot" />
                      <span className="st-dot" />
                      <span className="st-theme-bar" />
                    </span>
                    <span className="st-theme-name">
                      {t === s.theme ? <span aria-hidden="true">✓ </span> : null}
                      {THEME_NAMES[t]}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="st-card" data-open={p.open === 'color' ? 'true' : undefined}>
            <button type="button" className="st-row-button" aria-expanded={p.open === 'color'} aria-controls={p.open === 'color' ? 'st-colors' : undefined} onClick={() => toggle('color')}>
              <span className="st-row-title">Default color</span>
              <span className="st-value">
                {s.color ? <Marble color={s.color} className="st-value-marble" /> : null}
                {s.color ?? 'Not set'}
                <span className="st-chev" aria-hidden="true" />
              </span>
            </button>
            {p.open === 'color' ? (
              <div id="st-colors" className="st-colors" role="listbox" aria-label="Default color">
                {COLORS.map((c) => (
                  <button key={c} type="button" role="option" aria-selected={c === s.color} className="st-color" onClick={() => {
                      p.onChange({ ...s, color: c });
                      p.onOpen(null);
                    }}>
                    <Marble color={c} />
                    <span>{c}</span>
                    {c === s.color ? <span className="st-check" aria-hidden="true">✓</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {copy.gameHeader ? <h2 className="st-section">{copy.gameHeader}</h2> : null}
        <div className="st-list">
          {TOGGLE_ROWS.map((r) => {
            const on = s[r.id];
            return (
              <div key={r.id} className="st-card st-toggle-row">
                <div className="st-toggle-text">
                  <span id={`st-${r.id}`} className="st-row-title">
                    {r.title}
                  </span>
                  <span id={`st-${r.id}-desc`} className="st-desc">
                    {toggleDesc(r, on)}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-labelledby={`st-${r.id}`}
                  aria-describedby={`st-${r.id}-desc`}
                  className="st-switch"
                  onClick={() => p.onChange({ ...s, [r.id]: !on })}
                >
                  <span aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>

        <footer className="st-footer">
          <span>{profileFooter(p.profile)}</span>
          <span className="st-version">
            <span className="st-version-name">Sporbles </span>v{APP_VERSION}
          </span>
        </footer>
        <div className="st-corners" aria-hidden="true">
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}
