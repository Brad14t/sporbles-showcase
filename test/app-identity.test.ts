// Task 3.2: the device token and the silent hello on start-up (R-3.4 v1.3, C-170; phase-4-online §3).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { helloOnStart, hashToken, helloSync, HELLO_DELAY_MS, listenForResume } from '../src/app/identity';
import { loadOrCreateProfile, setName } from '../src/app/profile';
import { KEYS, load } from '../src/app/storage';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { Settings } from '../src/ui/screens/03-settings/Settings';
import { MainMenu } from '../src/ui/screens/01-main-menu/MainMenu';
import { DEFAULT_SETTINGS, saveSettings } from '../src/app/settings';
import { memoryStore } from './helpers/sessionDriver';

const TOKEN = /^[0-9a-f]{32}$/;
const fixed = (x: number) => () => x;
const stored = (store: Storage) => load(store, KEYS.profile, 1, (x) => x) as { playerId: string; name: string; token: string; confirmed: boolean };
const reply = (body: unknown, status = 200): typeof fetch => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe('R-3.4: the device token', () => {
  it('C-170: first launch creates a token and an unconfirmed ID with no screen', () => {
    const store = memoryStore();
    const p = loadOrCreateProfile(store, fixed(0.4821));
    expect(p).toMatchObject({ playerId: '#4821', name: '', confirmed: false });
    expect(p.token).toMatch(TOKEN);
    expect(stored(store)).toEqual(p);
    // A second launch keeps the same token.
    expect(loadOrCreateProfile(store, fixed(0.1)).token).toBe(p.token);
    // Two devices don't share one.
    expect(loadOrCreateProfile(memoryStore(), fixed(0.4821)).token).not.toBe(p.token);
  });

  it('C-170: an older profile without a token gets one on load and keeps its ID and name', () => {
    const store = memoryStore();
    store.setItem(KEYS.profile, JSON.stringify({ version: 1, value: { playerId: '#0042', name: 'Ann' } }));
    const p = loadOrCreateProfile(store, fixed(0.9));
    expect(p).toMatchObject({ playerId: '#0042', name: 'Ann', confirmed: false });
    expect(p.token).toMatch(TOKEN);
    expect(stored(store).token).toBe(p.token);
  });

  it('C-172: renaming keeps the token and the confirmation', () => {
    const store = memoryStore();
    const p = { ...loadOrCreateProfile(store, fixed(0.5)), confirmed: true };
    expect(setName(store, p, 'Blake')).toEqual({ ...p, name: 'Blake' });
  });

  it('§9: hashToken is SHA-256 in lower-case hex', async () => {
    expect(await hashToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('R-3.4: helloOnStart', () => {
  it('R-3.4: a changed ID from hello is saved and confirmed', async () => {
    const store = memoryStore();
    const before = loadOrCreateProfile(store, fixed(0.4821));
    let sent: { url: string; init: RequestInit } | null = null;
    const fetcher = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      return new Response(JSON.stringify({ ok: true, playerId: '#0777', changed: true }));
    }) as unknown as typeof fetch;
    const after = await helloOnStart(store, fetcher);
    expect(after).toEqual({ ...before, playerId: '#0777', confirmed: true });
    expect(stored(store)).toEqual(after);
    // What was sent: the device's own ID, token, name and whether it was confirmed already.
    expect(sent!.url).toBe('/api/hello');
    expect(sent!.init.method).toBe('POST');
    expect(JSON.parse(sent!.init.body as string)).toEqual({ playerId: '#4821', token: before.token, name: '', confirmed: false, color: null });
  });

  it('Q12 (leaderboard, 2026-12-09): the hello carries the default marble colour saved in Settings', async () => {
    const store = memoryStore();
    loadOrCreateProfile(store, fixed(0.4821));
    saveSettings(store, { ...DEFAULT_SETTINGS, color: 'Royal' });
    let body: unknown = null;
    const fetcher = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return new Response(JSON.stringify({ ok: true, playerId: '#4821', changed: false }));
    }) as unknown as typeof fetch;
    await helloOnStart(store, fetcher);
    expect(body).toMatchObject({ color: 'Royal' });
  });

  it('R-3.4: the same ID confirmed keeps it and marks it confirmed', async () => {
    const store = memoryStore();
    const before = loadOrCreateProfile(store, fixed(0.4821));
    const after = await helloOnStart(store, reply({ ok: true, playerId: '#4821', changed: false }));
    expect(after).toEqual({ ...before, confirmed: true });
  });

  it('R-3.4: once confirmed, a later hello can\'t change the ID (badToken leaves it and logs)', async () => {
    const store = memoryStore();
    loadOrCreateProfile(store, fixed(0.4821));
    const confirmed = await helloOnStart(store, reply({ ok: true, playerId: '#4821', changed: false }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = await helloOnStart(store, reply({ ok: false, error: 'badToken' }));
    expect(bad).toEqual(confirmed);
    expect(warn).toHaveBeenCalledTimes(1);
    // The log line carries the code only: no token, no name, no ID.
    expect(String(warn.mock.calls[0]!.join(' '))).not.toContain(confirmed.token);
    // A server that tried to move a confirmed ID is ignored too.
    expect(await helloOnStart(store, reply({ ok: true, playerId: '#9999', changed: true }))).toEqual(confirmed);
    expect(stored(store).playerId).toBe('#4821');
    warn.mockRestore();
  });

  it('C-172: a rename made while the hello is in flight survives it', async () => {
    const store = memoryStore();
    const before = loadOrCreateProfile(store, fixed(0.4821));
    const slow = (async () => {
      setName(store, before, 'Renamed'); // the player edits the name during the request
      return new Response(JSON.stringify({ ok: true, playerId: '#0777', changed: true }));
    }) as unknown as typeof fetch;
    const after = await helloOnStart(store, slow);
    expect(after).toMatchObject({ playerId: '#0777', confirmed: true, name: 'Renamed' });
    expect(stored(store)).toMatchObject({ playerId: '#0777', confirmed: true, name: 'Renamed' });
  });

  it('§3: offline hello leaves the ID provisional', async () => {
    const store = memoryStore();
    const before = loadOrCreateProfile(store, fixed(0.4821));
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await helloOnStart(store, offline)).toEqual(before);
    // A server error, an HTML page (static host without the API) and an idSpaceFull answer also leave it provisional.
    expect(await helloOnStart(store, reply({ ok: false }, 500))).toEqual(before);
    expect(await helloOnStart(store, (async () => new Response('<html>spa</html>')) as unknown as typeof fetch)).toEqual(before);
    expect(await helloOnStart(store, reply({ ok: false, error: 'idSpaceFull' }))).toEqual(before);
    expect(stored(store).confirmed).toBe(false);
  });
});

describe('§3: the token stays off the screen', () => {
  it('§3: the token never appears in rendered UI', () => {
    const profile = { playerId: '#4821', name: 'Blake', token: 'deadbeef'.repeat(4), confirmed: true };
    const none = () => {};
    const themed = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: node }));
    const settings = themed(createElement(Settings, { settings: DEFAULT_SETTINGS, profile, open: null, onOpen: none, onChange: none, onBack: none }));
    const menu = themed(createElement(MainMenu, { name: profile.name, flair: 'none', rejoin: null, notice: null, sample: false, onName: none, onCreate: none, onJoin: none, onPlayAi: none, onLeaderboard: none, onSettings: none, onRejoin: none }));
    expect(settings).toContain('#4821');
    for (const html of [settings, menu]) expect(html).not.toContain(profile.token);
  });
});

describe('leaderboard §6 (Blake, 2026-12-09): name and colour reach the server right away', () => {
  const spy = () => {
    const sent: { name: string; color: unknown }[] = [];
    const fetcher = (async (_u: string, init: RequestInit) => {
      const b = JSON.parse(init.body as string) as { playerId: string; name: string; color: unknown };
      sent.push({ name: b.name, color: b.color });
      return new Response(JSON.stringify({ ok: true, playerId: b.playerId, changed: false }));
    }) as unknown as typeof fetch;
    return { sent, fetcher };
  };

  it('§6: a rename sends one hello with the new name about 2 s after the last keystroke, not one per keystroke', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      let p = { ...loadOrCreateProfile(store, fixed(0.5)), confirmed: true };
      const { sent, fetcher } = spy();
      const sync = helloSync(store, fetcher, () => {});
      for (const n of ['B', 'Br', 'Bra', 'Blake']) {
        p = setName(store, p, n);
        sync.changed();
        await vi.advanceTimersByTimeAsync(300);
      }
      expect(sent).toEqual([]);
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS);
      expect(sent).toEqual([{ name: 'Blake', color: null }]);
      sync.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Q12: a default colour change sends a hello with the new colour', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      loadOrCreateProfile(store, fixed(0.5));
      const { sent, fetcher } = spy();
      const sync = helloSync(store, fetcher, () => {});
      saveSettings(store, { ...DEFAULT_SETTINGS, color: 'Cyan' });
      sync.changed();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS);
      expect(sent).toEqual([{ name: '', color: 'Cyan' }]);
      sync.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('§6: coming back to the foreground sends a hello at once (and drops a pending one); stop cancels', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      let p = loadOrCreateProfile(store, fixed(0.5));
      const { sent, fetcher } = spy();
      const got: unknown[] = [];
      const sync = helloSync(store, fetcher, (x) => got.push(x));
      p = setName(store, p, 'Ann');
      sync.changed();
      sync.now();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(sent).toEqual([{ name: 'Ann', color: null }]);
      expect(got).toHaveLength(1);
      sync.changed();
      sync.stop();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(sent).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('R-3.4 (R5 finding 1): only one hello is in flight; a change meanwhile is sent once, after it, with the latest name', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      let p = loadOrCreateProfile(store, fixed(0.5));
      const bodies: { playerId: string; name: string; confirmed: boolean }[] = [];
      const release: (() => void)[] = [];
      const fetcher = ((_u: string, init: RequestInit) => {
        const b = JSON.parse(init.body as string) as { playerId: string; name: string; confirmed: boolean };
        bodies.push(b);
        return new Promise<Response>((res) => release.push(() => res(new Response(JSON.stringify({ ok: true, playerId: '#0777', changed: true })))));
      }) as unknown as typeof fetch;
      const sync = helloSync(store, fetcher, () => {});
      sync.now();
      p = setName(store, p, 'Ann');
      sync.changed();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      sync.now();
      expect(bodies).toHaveLength(1);
      release.shift()!();
      await vi.advanceTimersByTimeAsync(0);
      // The second hello goes with the ID the first one confirmed, so the ID changes once only.
      expect(bodies).toHaveLength(2);
      expect(bodies[1]).toMatchObject({ playerId: '#0777', name: 'Ann', confirmed: true });
      release.shift()!();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(bodies).toHaveLength(2);
      sync.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});


describe('leaderboard §6 (Approved 2026-12-10): a rename made offline is sent when the connection returns', () => {
  /** A fake network: offline throws as fetch does; each call is recorded and, if `hold`, waits for release. */
  function net() {
    const n = { online: false, hold: false, bodies: [] as { name: string }[], release: [] as (() => void)[] };
    const fetcher = ((_u: string, init: RequestInit) => {
      n.bodies.push(JSON.parse(init.body as string) as { name: string });
      if (!n.online) return Promise.reject(new TypeError('Load failed'));
      const ok = () => new Response(JSON.stringify({ ok: true, playerId: '#5000', changed: false }));
      if (!n.hold) return Promise.resolve(ok());
      return new Promise<Response>((res) => n.release.push(() => res(ok())));
    }) as unknown as typeof fetch;
    return { n, fetcher };
  }

  it('leaderboard §6: a rename made offline is sent when `online` fires', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      const p = loadOrCreateProfile(store, fixed(0.5));
      const { n, fetcher } = net();
      const sync = helloSync(store, fetcher, () => {});
      setName(store, p, 'Ann');
      sync.changed();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(n.bodies).toHaveLength(1); // tried, and failed offline
      n.online = true;
      sync.online();
      await vi.advanceTimersByTimeAsync(0);
      expect(n.bodies).toHaveLength(2);
      expect(n.bodies[1]).toMatchObject({ name: 'Ann' });
      sync.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('§6: two renames while offline send one hello with the latest name', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      let p = loadOrCreateProfile(store, fixed(0.5));
      const { n, fetcher } = net();
      const sync = helloSync(store, fetcher, () => {});
      p = setName(store, p, 'Ann');
      sync.changed();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      setName(store, p, 'Bea');
      sync.changed();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      const tried = n.bodies.length;
      n.online = true;
      sync.online();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(n.bodies.slice(tried)).toEqual([expect.objectContaining({ name: 'Bea' })]);
      sync.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('§6: `online` with nothing pending sends nothing', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      const p = loadOrCreateProfile(store, fixed(0.5));
      const { n, fetcher } = net();
      n.online = true;
      const sync = helloSync(store, fetcher, () => {});
      sync.online(); // nothing was ever tried
      await vi.advanceTimersByTimeAsync(0);
      expect(n.bodies).toHaveLength(0);
      setName(store, p, 'Ann');
      sync.changed();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(n.bodies).toHaveLength(1); // reached the server
      sync.online();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(n.bodies).toHaveLength(1);
      sync.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('R-3.4: an `online` during an in-flight hello does not start a second one', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore();
      const p = loadOrCreateProfile(store, fixed(0.5));
      const { n, fetcher } = net();
      const sync = helloSync(store, fetcher, () => {});
      setName(store, p, 'Ann');
      sync.changed();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2); // failed offline: pending
      n.online = true;
      n.hold = true;
      sync.now(); // the app comes back: a hello is in flight
      expect(n.bodies).toHaveLength(2);
      sync.online();
      await vi.advanceTimersByTimeAsync(0);
      expect(n.bodies).toHaveLength(2);
      n.release.shift()!();
      await vi.advanceTimersByTimeAsync(HELLO_DELAY_MS * 2);
      expect(n.bodies).toHaveLength(2); // it reached the server: nothing is left to send
      sync.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('§6: the app listens for `online` and the foreground together, and removes both', () => {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' as DocumentVisibilityState });
    const calls: string[] = [];
    const off = listenForResume(win, doc, { now: () => calls.push('now'), online: () => calls.push('online') });
    win.dispatchEvent(new Event('online'));
    doc.dispatchEvent(new Event('visibilitychange')); // still hidden: nothing
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(calls).toEqual(['online', 'now']);
    off();
    win.dispatchEvent(new Event('online'));
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(calls).toEqual(['online', 'now']);
  });
});
