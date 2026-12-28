// Always portrait (phase-3-ui §2.3). iOS ignores the manifest's orientation and web apps can't lock
// it, so when the phone is turned sideways the app counter-rotates and keeps its portrait layout.
// Pure: reads only what it is given.

/** How the phone is turned: 90 = counter-clockwise (its top on the left), -90 = clockwise. */
export type Turn = 0 | 90 | -90;

export interface OrientationSource {
  /** iOS Safari's window.orientation: 0, 90, -90 or 180. */
  orientation?: number;
  screen?: { orientation?: { angle?: number } };
  innerWidth?: number;
  innerHeight?: number;
}

export function deviceTurn(w: OrientationSource): Turn {
  const fromAngle = (a: number): Turn => (a === 90 ? 90 : a === -90 || a === 270 ? -90 : 0);
  if (typeof w.orientation === 'number') return fromAngle(w.orientation);
  const angle = w.screen?.orientation?.angle;
  if (typeof angle === 'number') return fromAngle(angle);
  // No angle at all: landscape of unknown direction counts as counter-clockwise.
  return (w.innerWidth ?? 0) > (w.innerHeight ?? 0) ? 90 : 0;
}

export interface PortraitFrame {
  /** The app's size: the portrait width and height. */
  width: number;
  height: number;
  /** CSS transform with transform-origin at the top-left corner. */
  transform: string;
  /** Which viewport safe-area inset becomes the app's top and bottom. */
  safeTop: 'left' | 'right';
  safeBottom: 'left' | 'right';
}

/** The counter-rotation for a landscape viewport (vw × vh), or null when upright. */
export function portraitFrame(turn: Turn, vw: number, vh: number): PortraitFrame | null {
  if (turn === 0) return null;
  // Portrait size: the short side is the width.
  if (turn === 90) return { width: vh, height: vw, transform: `translateY(${vh}px) rotate(-90deg)`, safeTop: 'left', safeBottom: 'right' };
  return { width: vh, height: vw, transform: `translateX(${vw}px) rotate(90deg)`, safeTop: 'right', safeBottom: 'left' };
}
