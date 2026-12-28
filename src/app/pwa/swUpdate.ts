// Service-worker updates (phase-3-ui §2.3): a new version is applied (SKIP_WAITING, then one reload)
// only while no game is on screen. This includes one that is already waiting when the app launches.
// The browser objects are passed in, so tests use fakes.
import type { ScreenId } from '../screens';
import { createUpdateGate } from './updateGate';

export interface SwWorkerLike {
  state: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', fn: () => void): void;
}

export interface SwRegistrationLike {
  waiting: SwWorkerLike | null;
  installing: SwWorkerLike | null;
  addEventListener(type: 'updatefound', fn: () => void): void;
  /** Checks the server for a new version. */
  update?(): Promise<unknown>;
}

export interface SwContainerLike {
  /** Null on the very first install: there is nothing to update from. */
  controller: unknown;
  register(url: string, options: { scope: string }): Promise<SwRegistrationLike>;
  addEventListener(type: 'controllerchange', fn: () => void): void;
}

export interface SwUpdates {
  screenChanged(screen: ScreenId): void;
  /**
   * §7.6: the server said this app is too old. Applies the update now whatever screen is showing (the gate's one exception):
   * uses what is waiting, else checks for a new version and applies it, else just reloads. The page reloads once.
   */
  applyNow(): void;
}

export function startSwUpdates(container: SwContainerLike, url: string, initial: ScreenId, reload: () => void): SwUpdates {
  let reg: SwRegistrationLike | null = null;
  let reloading = false;

  // The generated sw.js calls skipWaiting() when it gets this message; the page then reloads once.
  const apply = () => {
    const waiting = reg?.waiting;
    if (!waiting) return;
    container.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      reload();
    });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  };
  const gate = createUpdateGate(apply, initial);

  void container
    .register(url, { scope: '/' })
    .then((r) => {
      reg = r;
      // An update is only an update when this page is already controlled.
      if (!container.controller) return;
      if (r.waiting) gate.updateReady(); // launch: a version is already waiting
      r.addEventListener('updatefound', () => {
        const w = r.installing;
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed') gate.updateReady();
        });
      });
    })
    .catch(() => {
      // No service worker (private mode, blocked): the app still runs online.
    });

  /** How long a freshly found version may take to install before the page just reloads (the network may be slow). */
  const INSTALL_WAIT_MS = 8_000;
  const applyNow = () => {
    const finish = () => (reg?.waiting ? apply() : reload());
    if (reg?.waiting) return apply();
    if (!reg || !reg.update) return reload();
    void reg
      .update()
      .then(() => {
        if (reg?.waiting) return apply();
        const w = reg?.installing;
        if (!w) return reload();
        // A version is installing: apply it when it is ready, or reload anyway after a while.
        const timer = setTimeout(finish, INSTALL_WAIT_MS);
        w.addEventListener('statechange', () => {
          if (w.state === 'installed') {
            clearTimeout(timer);
            finish();
          }
        });
      })
      .catch(reload);
  };

  return { screenChanged: (s) => gate.screenChanged(s), applyNow };
}
