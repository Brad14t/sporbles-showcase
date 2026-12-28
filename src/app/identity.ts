// Silent registration of the device's Player ID (R-3.4 v1.3, C-170; phase-4-online §3). No screen, no prompt.
import { hashToken } from '../shared/hash';
import { postHello } from './api';
import { NAME_MAX, loadProfile, saveProfile, type Profile } from './profile';
import { loadSettings } from './settings';

export { hashToken };

/**
 * Asks the server to confirm this device's ID. Offline, or any answer we can't use, leaves the profile as it was and
 * still provisional. A new ID is accepted only while the old one was never confirmed (R-3.4): afterwards the ID never changes.
 */
export async function helloOnStart(store: Storage, fetcher: typeof fetch): Promise<Profile> {
  return (await hello(store, fetcher)).profile;
}

/** helloOnStart, plus whether the server answered at all (false = offline or an answer we can't read: try again later). */
async function hello(store: Storage, fetcher: typeof fetch): Promise<{ profile: Profile; reached: boolean }> {
  const profile = loadProfile(store);
  // Leaderboard Q12: the default marble colour goes with every hello (null = none chosen).
  const color = loadSettings(store).color;
  const res = await postHello(fetcher, { playerId: profile.playerId, token: profile.token, name: profile.name.slice(0, NAME_MAX), confirmed: profile.confirmed, color });
  if (!res) return { profile, reached: false };
  if (!res.ok) {
    // Code only: no token, name or ID in the log (§9).
    if (res.error === 'badToken') console.warn('hello refused: badToken');
    return { profile, reached: true };
  }
  if (profile.confirmed && res.playerId !== profile.playerId) return { profile: loadProfile(store), reached: true };
  // Merge into what is stored now, not what was loaded before the request: a rename made meanwhile survives (C-172).
  const next: Profile = { ...loadProfile(store), playerId: res.playerId, confirmed: true };
  saveProfile(store, next);
  return { profile: next, reached: true };
}

/** Leaderboard §6 (Blake, 2026-12-09): how long after the last name or colour change the hello goes (one call, not one per keystroke). */
export const HELLO_DELAY_MS = 2000;

/**
 * Leaderboard §6, Q12: keeps the server's name and default colour in step with the phone.
 * `changed()` after a rename or colour change (debounced); `now()` when the app comes back to the foreground; `online()` when
 * the connection returns (§6, Approved 2026-12-10): a hello that failed offline is sent again then, once, with what is
 * stored at that time. Each hello reads the profile and settings as stored at send time; `onDone` gets the profile it returns.
 */
export function helloSync(store: Storage, fetcher: typeof fetch, onDone: (p: Profile) => void): { changed(): void; now(): void; online(): void; stop(): void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let live = true;
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  // R-3.4 (R5 finding 1): one hello in flight at a time. A second one sent with the same provisional ID could get a
  // second new ID; a change made meanwhile is sent once, after the first answer, with what is stored then.
  let busy = false;
  let again = false;
  /** §6: the last hello did not reach the server, so the server may hold an old name or colour. */
  let pending = false;
  /** `online` fired while a hello was in flight: if that one fails, send again after it (never two at once, R-3.4). */
  let retryIfFailed = false;
  const send = () => {
    cancel();
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    void hello(store, fetcher).then(({ profile, reached }) => {
      busy = false;
      pending = !reached;
      const retry = retryIfFailed && !reached;
      retryIfFailed = false;
      if (!live) return;
      onDone(profile);
      if (again || retry) {
        again = false;
        send();
      }
    });
  };
  return {
    changed() {
      if (!live) return;
      cancel();
      timer = setTimeout(send, HELLO_DELAY_MS);
    },
    now() {
      if (live) send();
    },
    online() {
      if (!live) return;
      if (busy) {
        retryIfFailed = true;
        return;
      }
      if (pending) send();
    },
    stop() {
      live = false;
      cancel();
    },
  };
}

/**
 * §6: the app's two "send the hello again" moments, wired together so they are added and removed together: the app
 * coming back to the foreground (`now`) and the connection returning (`online`). Returns the remover.
 */
export function listenForResume(win: EventTarget, doc: EventTarget & { visibilityState: DocumentVisibilityState }, sync: { now(): void; online(): void }): () => void {
  const onVisible = () => {
    if (doc.visibilityState === 'visible') sync.now();
  };
  const onOnline = () => sync.online();
  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('online', onOnline);
  return () => {
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('online', onOnline);
  };
}
