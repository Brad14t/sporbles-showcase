// Marbles on the board and the small colour dots in the turn bar (DESIGN-SPEC §6.A: colours are locked,
// only the finish follows the theme). Christmas draws them as glass ornaments with a gold cap.
import type { CSSProperties } from 'react';
import type { Color } from '../../../session/local/types';
import './marble.css';

const mvar = (c: Color) => ({ '--m': `var(--sp-marble-${c.toLowerCase()})` }) as CSSProperties;

/** A marble on the board, centred on `at`. Moves fly straight (CSS transition, Reduce Motion: none). */
export function BoardMarble({ color, size, at, ring = null, stepping = false, hidden = false }: { color: Color; size: number; at: { x: number; y: number }; ring?: 'pick' | 'picked' | null; stepping?: boolean; hidden?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="gb-marble"
      data-color={color}
      data-ring={ring ?? undefined}
      data-step={stepping || undefined}
      data-hidden={hidden || undefined}
      style={{ ...mvar(color), width: size, height: size, transform: `translate(${at.x - size / 2}px, ${at.y - size / 2}px) scale(var(--gem-scale, 1))` }}
    >
      <span className="gb-marble-cap" />
    </span>
  );
}

/** The dot before a name in the turn bar, Starting next and the round strip. */
export function Dot({ color, size = 10 }: { color: Color; size?: number }) {
  return (
    <span aria-hidden="true" className="gb-dot" data-color={color} style={{ ...mvar(color), '--d': `${size}px` } as CSSProperties}>
      <span className="gb-dot-shine" />
      <span className="gb-dot-cap" />
    </span>
  );
}
