// Dev only: force the iPhone safe-area insets, since desktop WebKit has no notch (phase-3-ui §2.3).
// `?insets` gives the iPhone 16 values (59 px top, 34 px bottom); `?insets=47,21` gives others. Pure.
export function forcedInsets(search: string): { top: number; bottom: number } | null {
  const q = new URLSearchParams(search);
  if (!q.has('insets')) return null;
  const m = /^(\d+),(\d+)$/.exec(q.get('insets') ?? '');
  return m ? { top: Number(m[1]), bottom: Number(m[2]) } : { top: 59, bottom: 34 };
}

/** Applies forced insets by overriding the safe-area variables on the root element. */
export function applyForcedInsets(root: HTMLElement, search: string): void {
  const f = forcedInsets(search);
  if (!f) return;
  root.style.setProperty('--sp-safe-top', `${f.top}px`);
  root.style.setProperty('--sp-safe-bottom', `${f.bottom}px`);
}

/** Dev only: `?bubbles` (3) or `?bubbles=N` shows N sample message bubbles on 09, for geometry checks. Pure. */
export function forcedBubbles(search: string): number {
  const q = new URLSearchParams(search);
  if (!q.has('bubbles')) return 0;
  const n = Number(q.get('bubbles'));
  return Number.isInteger(n) && n > 0 ? Math.min(n, 3) : 3;
}
