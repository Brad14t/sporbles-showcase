// When a downloaded app update may be applied (phase-3-ui §2.3). Pure.
// Applying reloads the page, so it waits while a game screen (09–18) is showing.
import type { ScreenId } from '../screens';

export function isGameScreen(screen: ScreenId): boolean {
  const n = Number(screen.slice(0, 2));
  return n >= 9 && n <= 18;
}

export interface UpdateGate {
  /** The service worker has a new version waiting. */
  updateReady(): void;
  /** The screen on top of the stack changed. */
  screenChanged(screen: ScreenId): void;
}

export function createUpdateGate(apply: () => void, initial: ScreenId): UpdateGate {
  let screen = initial;
  let waiting = false;
  const tryApply = () => {
    if (!waiting || isGameScreen(screen)) return;
    waiting = false;
    apply();
  };
  return {
    updateReady() {
      waiting = true;
      tryApply();
    },
    screenChanged(next) {
      screen = next;
      tryApply();
    },
  };
}
