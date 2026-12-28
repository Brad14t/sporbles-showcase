// Screen 23 Notice: one themed card for the moments with no designed screen (connecting, updating, can't join, game ended,
// rematch wait). Replaces the borrowed Crash look; the real crash screen (22) stays in ErrorBoundary.
import type { ReactNode } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import './notice.css';

export interface NoticeProps {
  title: string;
  /** The one line under the title (the rematch wait puts its line after `children`). */
  text?: string;
  button: string;
  onButton(): void;
  /** Connecting and Updating: the theme spinner above the title. */
  spinner?: boolean;
  /** The quieter outline button (Connecting, Updating, Rematch wait); the main one is filled. */
  quiet?: boolean;
  /** Between the title and the line: the rematch rows and countdown. */
  children?: ReactNode;
  /** The rematch wait states its line after the rows. */
  textAfterChildren?: boolean;
  /** Retro rematch wait: the line in the pixel font (the words themselves are upper-cased by the caller). */
  caps?: boolean;
}

function Spinner({ theme }: { theme: string }) {
  if (theme === 'retro') {
    return (
      <span className="sp-notice-spin sp-notice-spin-retro" role="img" aria-label="Loading">
        {Array.from({ length: 9 }, (_, i) => (i === 4 ? <span key={i} /> : <span key={i} className="sp-notice-block" style={{ animationDelay: `${-[0.8, 0.7, 0.6, 0.1, 0, 0.5, 0.2, 0.3, 0.4][i]!}s` }} />))}
      </span>
    );
  }
  if (theme === 'christmas') {
    return (
      <span className="sp-notice-spin sp-notice-spin-xmas" role="img" aria-label="Loading">
        <svg aria-hidden="true" width="52" height="52" viewBox="0 0 52 52">
          {['#E3263C', '#F7C948', '#17603F', '#4FC3F7', '#E3263C', '#F7C948', '#17603F', '#4FC3F7'].map((fill, i) => {
            const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
            return <circle key={i} cx={26 + 19 * Math.cos(a)} cy={26 + 19 * Math.sin(a)} r={3 + i * 0.45} fill={fill} opacity={0.35 + i * 0.09} />;
          })}
          <circle cx="26" cy="26" r="6" fill="#C9921A" />
          <text x="26" y="29.5" textAnchor="middle" fontSize="9" fill="#FFFDF7">★</text>
        </svg>
      </span>
    );
  }
  return <span className="sp-notice-spin sp-notice-spin-ring" role="img" aria-label="Loading" />;
}

export function Notice({ title, text, button, onButton, spinner, quiet, children, textAfterChildren, caps }: NoticeProps) {
  const { theme } = useTheme();
  const line = text === undefined ? null : <p className="sp-notice-text">{text}</p>;
  return (
    <div className="sp-notice" role={spinner ? 'status' : 'alert'}>
      <div className={caps ? 'sp-notice-card sp-notice-caps' : 'sp-notice-card'}>
        {spinner ? <Spinner theme={theme} /> : null}
        <h1 className="sp-notice-title">{title}</h1>
        {textAfterChildren ? null : line}
        {children}
        {textAfterChildren ? line : null}
        <button type="button" className={quiet ? 'sp-notice-button sp-notice-quiet' : 'sp-notice-button'} onClick={onButton}>
          {button}
        </button>
      </div>
    </div>
  );
}
