// The home-screen app's real height (phase-3-ui §2.3). Blake's iPhone 16 (2026-12-05): in the home-screen app
// the page came out about one status bar (59 pt) shorter than the screen, so 09's column ran short and the
// message bubbles rode up over the turn bar while the bottom of the screen sat empty. Pure, apart from apply.

export interface Screenish {
  /** navigator.standalone: running as the home-screen app. */
  standalone: boolean;
  innerWidth: number;
  innerHeight: number;
  screenWidth: number;
  screenHeight: number;
}

/** The height the app should fill, in pt, or null to keep the page's own (not the home-screen app, or sideways). */
export function appHeight(w: Screenish): number | null {
  if (!w.standalone || w.innerWidth > w.innerHeight) return null;
  // The app covers the whole screen in portrait.
  return Math.max(w.innerHeight, Math.max(w.screenWidth, w.screenHeight));
}

/** Sets --sp-app-height on the root element (and clears it when there is no override). */
export function applyAppHeight(root: HTMLElement, w: Screenish): void {
  const h = appHeight(w);
  if (h === null) root.style.removeProperty('--sp-app-height');
  else root.style.setProperty('--sp-app-height', `${h}px`);
}
