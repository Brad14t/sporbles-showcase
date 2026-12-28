import { createContext, useContext, useEffect, type ReactNode } from 'react';
import './tokens.css';
import { themeAssets, type ThemeAssets, type ThemeId } from './themes';

const ThemeContext = createContext<{ theme: ThemeId; assets: ThemeAssets } | null>(null);

/**
 * Sets data-theme on <html> and the runtime theme-color meta (phase-3-ui §2.3, §2.4).
 * The dev gallery passes applyToDocument={false}: each frame carries its own data-theme.
 */
export function ThemeProvider({ theme, children, applyToDocument = true }: { theme: ThemeId; children: ReactNode; applyToDocument?: boolean }) {
  const assets = themeAssets(theme);
  useEffect(() => {
    if (!applyToDocument) return;
    document.documentElement.dataset.theme = theme;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = assets.themeColor;
  }, [theme, assets.themeColor, applyToDocument]);
  return <ThemeContext.Provider value={{ theme, assets }}>{children}</ThemeContext.Provider>;
}

export function useTheme(): { theme: ThemeId; assets: ThemeAssets } {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme outside ThemeProvider');
  return ctx;
}
