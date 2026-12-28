// Service worker registration (phase-3-ui §2.3: prompt mode; updates applied off the game screens).
import type { ScreenId } from '../screens';
import { startSwUpdates, type SwContainerLike, type SwUpdates } from './swUpdate';

let updates: SwUpdates | null = null;

export function registerServiceWorker(initial: ScreenId): void {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const container = navigator.serviceWorker as unknown as SwContainerLike;
  updates = startSwUpdates(container, '/sw.js', initial, () => window.location.reload());
}

/** §7.6: the server answered "update required": apply the update now and reload (the Rejoin follows on start-up). */
export function applyUpdateNow(): void {
  if (updates) updates.applyNow();
  else window.location.reload();
}

/** App calls this whenever the top screen changes. */
export function notifyScreen(screen: ScreenId): void {
  updates?.screenChanged(screen);
}
