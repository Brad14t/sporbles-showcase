// Pieces shared by the menu screens: marbles and each theme's backdrop (DESIGN-SPEC §6.A). Colours come from tokens only.
import type { CSSProperties } from 'react';
import { COLORS, type Color } from '../../session/local/types';
import './shared.css';
import './regal-menu.css';
import './regal-lobby.css';
import './regal-game.css';
import './regal-end.css';

/** A marble in one of the 8 locked colours (DESIGN-SPEC §6.A: identical in every theme). */
export function Marble({ color, className }: { color: Color; className?: string }) {
  const style = { '--m': `var(--sp-marble-${color.toLowerCase()})` } as CSSProperties;
  return <span aria-hidden="true" className={`sp-marble ${className ?? ''}`} data-color={color} style={style} />;
}

/** The 8 colours in list order (DESIGN-SPEC §6.B row 1). */
export function MarbleRow() {
  return (
    <div className="sp-marble-row" aria-hidden="true">
      {COLORS.map((c) => (
        <Marble key={c} color={c} />
      ))}
    </div>
  );
}

// Fixed positions so the sky looks the same on every open (no randomness in render).
const STARS: readonly [number, number, number][] = [
  [129, 109, 1.5], [145, 44, 1.5], [31, 67, 2.5], [369, 444, 1.5], [380, 37, 1.5], [49, 219, 1.5], [76, 72, 1.5],
  [195, 375, 2], [143, 177, 1.5], [225, 371, 2], [381, 86, 2.5], [363, 298, 1.5], [341, 223, 2], [180, 590, 2],
  [27, 494, 2.5], [261, 20, 2.5], [194, 156, 2], [155, 612, 1.5], [111, 100, 2.5], [164, 254, 2.5], [72, 166, 1.5],
  [289, 162, 2.5], [15, 199, 2], [137, 568, 2], [312, 63, 1.5], [293, 338, 1.5], [37, 664, 2.5], [183, 462, 2.5],
];

/** Retro: starfield, sunset and moving grid. Christmas: stars, moon, falling snow and snowy hills. Others: nothing. */
export function ThemeBackdrop() {
  return (
    <div className="sp-backdrop" aria-hidden="true">
      <div className="sp-stars">
        {STARS.map(([x, y, r], i) => (
          <span key={i} style={{ left: x, top: y, width: r, height: r, animationDelay: `${(i % 7) * 0.4}s` }} />
        ))}
      </div>
      <div className="sp-sun" />
      <div className="sp-grid-wrap">
        <div className="sp-grid" />
      </div>
      <div className="sp-horizon" />
      <div className="sp-moon" />
      <div className="sp-snow">
        {STARS.slice(0, 16).map(([x, , r], i) => (
          <span key={i} style={{ left: x, width: r * 2, height: r * 2, animationDelay: `${-i * 0.9}s`, animationDuration: `${9 + (i % 5)}s` }} />
        ))}
      </div>
      <div className="sp-hills" />
      {/* Regal: four filigree corners (CSS shows them in Regal only). */}
      {(['tl', 'tr', 'bl', 'br'] as const).map((p) => (
        <span key={p} className="sp-corner" data-pos={p} />
      ))}
    </div>
  );
}
