import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startSwUpdates, type SwContainerLike, type SwRegistrationLike, type SwWorkerLike } from '../src/app/pwa/swUpdate';

const root = join(__dirname, '..');

/** A fake service worker: records messages; tests drive its state. */
class FakeWorker implements SwWorkerLike {
  state = 'installing';
  messages: unknown[] = [];
  private fns: (() => void)[] = [];
  postMessage(m: unknown) {
    this.messages.push(m);
  }
  addEventListener(_t: 'statechange', fn: () => void) {
    this.fns.push(fn);
  }
  setState(s: string) {
    this.state = s;
    this.fns.forEach((f) => f());
  }
}

class FakeRegistration implements SwRegistrationLike {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  private fns: (() => void)[] = [];
  addEventListener(_t: 'updatefound', fn: () => void) {
    this.fns.push(fn);
  }
  /** A new version starts installing. */
  found(w: FakeWorker) {
    this.installing = w;
    this.fns.forEach((f) => f());
  }
}

function fakeContainer(reg: FakeRegistration, controlled: boolean) {
  const fns: (() => void)[] = [];
  const c: SwContainerLike & { changeController(): void } = {
    controller: controlled ? {} : null,
    register: async () => reg,
    addEventListener: (_t: 'controllerchange', fn: () => void) => void fns.push(fn),
    changeController: () => fns.forEach((f) => f()),
  };
  return c;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('app updates on launch (phase-3-ui §2.3; iPhone re-test after Task 1.2)', () => {
  it('pwa: on launch, an update already waiting is applied when no game is on screen (SKIP_WAITING, then one reload)', async () => {
    const reg = new FakeRegistration();
    const waiting = new FakeWorker();
    waiting.state = 'installed';
    reg.waiting = waiting;
    const c = fakeContainer(reg, true);
    let reloads = 0;
    startSwUpdates(c, '/sw.js', '01-main-menu', () => reloads++);
    await flush();
    expect(waiting.messages).toEqual([{ type: 'SKIP_WAITING' }]);
    expect(reloads).toBe(0);
    c.changeController();
    c.changeController();
    expect(reloads).toBe(1);
  });

  it('pwa: an update that finishes installing during a game waits until the game is left', async () => {
    const reg = new FakeRegistration();
    const c = fakeContainer(reg, true);
    let reloads = 0;
    const updates = startSwUpdates(c, '/sw.js', '01-main-menu', () => reloads++);
    await flush();
    updates.screenChanged('09-game-board');
    const w = new FakeWorker();
    reg.found(w);
    w.setState('installed');
    reg.waiting = w;
    expect(w.messages).toEqual([]);
    updates.screenChanged('20-game-over');
    expect(w.messages).toEqual([{ type: 'SKIP_WAITING' }]);
    c.changeController();
    expect(reloads).toBe(1);
  });

  it('pwa: the first install (page not yet controlled) is not an update and never reloads', async () => {
    const reg = new FakeRegistration();
    const c = fakeContainer(reg, false);
    let reloads = 0;
    startSwUpdates(c, '/sw.js', '01-main-menu', () => reloads++);
    await flush();
    const w = new FakeWorker();
    reg.found(w);
    w.setState('installed');
    expect(w.messages).toEqual([]);
    c.changeController();
    expect(reloads).toBe(0);
  });
});

/** Runs public/sw-migrate.js against a fake service-worker global. */
async function runMigrate(opts: { active: boolean; marked: boolean }) {
  const code = readFileSync(join(root, 'public', 'sw-migrate.js'), 'utf8');
  const handlers: Record<string, (e: { waitUntil(p: Promise<unknown>): void }) => void> = {};
  const opened: string[] = [];
  let skipped = 0;
  const self = {
    registration: { active: opts.active ? {} : null },
    addEventListener: (t: string, fn: (e: { waitUntil(p: Promise<unknown>): void }) => void) => void (handlers[t] = fn),
    skipWaiting: async () => void skipped++,
  };
  const caches = {
    has: async () => opts.marked,
    open: async (name: string) => void opened.push(name),
  };
  new Function('self', 'caches', code)(self, caches);
  const pending: Promise<unknown>[] = [];
  const event = { waitUntil: (p: Promise<unknown>) => void pending.push(p) };
  handlers.install!(event);
  handlers.activate!(event);
  await Promise.all(pending);
  return { skipped, opened };
}

describe('hand-over from the Step 0 autoUpdate worker (iPhone re-test after Task 1.2)', () => {
  it('pwa: a worker replacing an unmarked (pre-prompt) worker skips waiting; once marked, later updates wait', async () => {
    expect((await runMigrate({ active: true, marked: false })).skipped).toBe(1);
    expect((await runMigrate({ active: true, marked: true })).skipped).toBe(0);
    expect((await runMigrate({ active: false, marked: false })).skipped).toBe(0); // first install: nothing to replace
    expect((await runMigrate({ active: true, marked: true })).opened).toEqual(['sporbles-prompt-v1']);
  });

  it('pwa: the service worker imports sw-migrate.js, and Cloudflare serves it no-cache', () => {
    expect(readFileSync(join(root, 'vite.config.ts'), 'utf8')).toMatch(/importScripts:\s*\['sw-migrate\.js'\]/);
    expect(readFileSync(join(root, 'public', '_headers'), 'utf8')).toMatch(/^\/sw-migrate\.js\r?\n[ \t]+Cache-Control: no-cache\s*$/m);
  });
});

describe('§7.6: the server says "update required"', () => {
  it('§7.6: updateRequired applies a waiting update at once, even with a game on screen, then reloads once', async () => {
    const reg = new FakeRegistration();
    const waiting = new FakeWorker();
    waiting.state = 'installed';
    reg.waiting = waiting;
    const c = fakeContainer(reg, true);
    let reloads = 0;
    const u = startSwUpdates(c, '/sw.js', '09-game-board', () => reloads++);
    await flush();
    expect(waiting.messages).toEqual([]); // the update gate holds it during a game (phase-3-ui §2.3)
    u.applyNow();
    await flush();
    expect(waiting.messages).toEqual([{ type: 'SKIP_WAITING' }]);
    c.changeController();
    c.changeController();
    expect(reloads).toBe(1);
  });

  it('§7.6: with nothing waiting it asks the browser to check, applies what installs, and reloads', async () => {
    const reg = new FakeRegistration();
    const w = new FakeWorker();
    let checks = 0;
    (reg as unknown as { update: () => Promise<void> }).update = async () => {
      checks++;
      reg.found(w);
      queueMicrotask(() => {
        w.state = 'installed';
        reg.waiting = w;
        w.setState('installed');
      });
    };
    const c = fakeContainer(reg, true);
    let reloads = 0;
    const u = startSwUpdates(c, '/sw.js', '09-game-board', () => reloads++);
    await flush();
    u.applyNow();
    await flush();
    expect(checks).toBe(1);
    expect(w.messages).toEqual([{ type: 'SKIP_WAITING' }]);
    c.changeController();
    expect(reloads).toBe(1);
  });

  it('§7.6: with no service worker at all it just reloads', async () => {
    const reg = new FakeRegistration();
    const c = { ...fakeContainer(reg, false), register: () => Promise.reject(new Error('no sw')) } as SwContainerLike;
    let reloads = 0;
    const u = startSwUpdates(c, '/sw.js', '09-game-board', () => reloads++);
    await flush();
    u.applyNow();
    await flush();
    expect(reloads).toBe(1);
  });
});
