// 09 new-round (Retro and Christmas frames; Blake, 2026-12-04: built in Step 5): a centre banner while the round's
// strip shows — Retro "ROUND 2 / GET READY" on a CRT turn-on, Christmas a gift tag "Round 2 / Unwrap your cards".
// Clean and No theme show only the strip. Props only.
import type { ThemeId } from '../../../app/theme/themes';
import './new-round.css';

export function NewRoundBanner({ theme, round }: { theme: ThemeId; round: number }) {
  if (theme === 'retro') {
    return (
      <div className="nr-retro" aria-hidden="true">
        <span className="nr-retro-title">ROUND {round}</span>
        <span className="nr-retro-sub">GET READY</span>
      </div>
    );
  }
  if (theme === 'christmas') {
    return (
      <div className="nr-xmas" aria-hidden="true">
        <div className="nr-xmas-tag">
          <span className="nr-xmas-hole" />
          <div className="nr-xmas-title">Round {round}</div>
          <div className="nr-xmas-sub">Unwrap your cards</div>
        </div>
      </div>
    );
  }
  if (theme === 'regal') {
    // Regal (handoff §3): an ivory card "Round 2 · By royal decree".
    return (
      <div className="nr-regal" aria-hidden="true">
        <div className="nr-regal-card">
          <div className="nr-regal-title">Round {round}</div>
          <div className="nr-regal-sub">By royal decree</div>
        </div>
      </div>
    );
  }
  return null;
}
