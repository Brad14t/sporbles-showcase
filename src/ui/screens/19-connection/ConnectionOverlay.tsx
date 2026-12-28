// 19 Connection (DESIGN-SPEC §6.F Connection; phase-4-online §7.3): the cards drawn over the washed-out board.
// Words per theme come from docs/design/screens/19-connection (the retro theme shouts).
import type { ThemeId } from '../../../app/theme/themes';
import type { Banner } from '../../logic/connection';
import './connection.css';

export const CONNECTION_WORDS: Record<ThemeId, { reconnecting: string; reconnectingText: string; noServer: string; noServerText: string; retry: string; menu: string }> = {
  none: { reconnecting: 'Reconnecting...', reconnectingText: "Your game is saved. You'll be back in your seat as soon as you're online.", noServer: "Can't reach the server", noServerText: "Check your connection. Your game is saved and we'll keep trying.", retry: 'Try again', menu: 'Back to main menu' },
  clean: { reconnecting: 'Reconnecting...', reconnectingText: "Your game is saved. You'll be back in your seat as soon as you're online.", noServer: "Can't reach the server", noServerText: "Check your connection. Your game is saved and we'll keep trying.", retry: 'Try again', menu: 'Back to main menu' },
  regal: { reconnecting: 'Riding back to court…', reconnectingText: "Your game is saved. You'll be back in your seat as soon as you're online.", noServer: 'The messenger is lost', noServerText: "Check your connection. Your game is saved and we'll keep trying.", retry: 'Try again', menu: 'Back to main menu' },
  retro: { reconnecting: 'PLEASE WAIT...', reconnectingText: "Your game is saved. You'll be back in your seat as soon as you're online.", noServer: 'NO SIGNAL', noServerText: "Check your connection. Your game is saved and we'll keep trying.", retry: 'TRY AGAIN', menu: 'Back to main menu' },
  christmas: { reconnecting: 'Reconnecting...', reconnectingText: "Your game is saved. You'll be back in your seat as soon as you're online.", noServer: "Can't reach the server", noServerText: "Check your connection. Your game is saved and we'll keep trying.", retry: 'Try again', menu: 'Back to main menu' },
};

export interface ConnectionOverlayProps {
  kind: Exclude<Banner, 'none'>;
  theme: ThemeId;
  /** "Try again": reconnect at once. */
  onRetry(): void;
  /** "Back to main menu": Leave game; the seat is kept (§7.3). */
  onMenu(): void;
}

export function ConnectionOverlay({ kind, theme, onRetry, onMenu }: ConnectionOverlayProps) {
  const w = CONNECTION_WORDS[theme];
  if (kind === 'reconnecting') {
    return (
      <div className="cn-scrim" role="alertdialog" aria-labelledby="cn-t">
        <div className="cn-card">
          <span className="cn-spin" aria-hidden="true" />
          <h2 id="cn-t" className="cn-title">{w.reconnecting}</h2>
          <p className="cn-text">{w.reconnectingText}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="cn-scrim" role="alertdialog" aria-labelledby="cn-t">
      <div className="cn-card" data-error>
        <span className="cn-icon" aria-hidden="true">📡</span>
        <h2 id="cn-t" className="cn-title">{w.noServer}</h2>
        <p className="cn-text">{w.noServerText}</p>
        <button type="button" className="cn-primary" onClick={onRetry}>{w.retry}</button>
        <button type="button" className="cn-secondary" onClick={onMenu}>{w.menu}</button>
      </div>
    </div>
  );
}

/** DESIGN-SPEC §20 "Offline + timer on": the note under the bar. */
export function OfflineNote({ text }: { text: string }) {
  return (
    <p className="cn-note" role="status">
      {text} <span aria-hidden="true">🔥</span>
    </p>
  );
}
