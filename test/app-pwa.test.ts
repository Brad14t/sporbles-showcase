import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MANIFEST, PRECACHE_GLOBS } from '../src/app/pwa/manifest';

const root = join(__dirname, '..');
const fontsDir = join(root, 'src', 'app', 'fonts');

describe('PWA (phase-3-ui §2.3)', () => {
  it('pwa: manifest fields match phase-3-ui §2.3', () => {
    expect(MANIFEST).toMatchObject({
      name: 'Sporbles',
      short_name: 'Sporbles',
      display: 'standalone',
      orientation: 'portrait',
      start_url: '/',
      background_color: '#1B2333',
      theme_color: '#1B2333',
    });
    const sizes = MANIFEST.icons.map((i) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(MANIFEST.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it('pwa: every icon in the manifest exists in public/', () => {
    for (const icon of MANIFEST.icons) expect(existsSync(join(root, 'public', icon.src)), icon.src).toBe(true);
    for (const f of ['apple-touch-icon-180.png', 'splash-1179x2556.png']) expect(existsSync(join(root, 'public', f)), f).toBe(true);
  });

  it('pwa: precache globs include woff2, png, svg', () => {
    const exts = PRECACHE_GLOBS.join(' ');
    for (const ext of ['js', 'css', 'html', 'woff2', 'png', 'svg']) expect(exts, ext).toMatch(new RegExp(`\\b${ext}\\b`));
  });

  it('pwa: every font in fonts.css has its woff2 and licence file', () => {
    const css = readFileSync(join(fontsDir, 'fonts.css'), 'utf8');
    const families = new Set([...css.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]!));
    expect([...families].sort()).toEqual(['Bangers', 'Cinzel', 'Fredoka', 'Inter', 'Mountains of Christmas', 'Oswald', 'Press Start 2P']);
    const urls = [...css.matchAll(/url\('?\.\/([^')]+)'?\)/g)].map((m) => m[1]!);
    expect(urls.length).toBeGreaterThanOrEqual(families.size);
    for (const u of urls) expect(existsSync(join(fontsDir, u)), u).toBe(true);
    for (const f of families) {
      const licence = join(fontsDir, 'LICENSES', `${f.replace(/ /g, '')}.txt`);
      expect(existsSync(licence), licence).toBe(true);
    }
  });

  it('pwa: index.html has the iOS meta from phase-3-ui §2.3', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    expect(html).toMatch(/name="apple-mobile-web-app-capable" content="yes"/);
    expect(html).toMatch(/viewport-fit=cover/);
    expect(html).toMatch(/rel="apple-touch-startup-image"[^>]*splash-1179x2556\.png/);
    expect(html).toMatch(/rel="apple-touch-icon"[^>]*apple-touch-icon-180\.png/);
    expect(html).toMatch(/name="theme-color"/);
  });

  it('pwa: Cloudflare serves /sw.js with no-cache, and .node-version pins Node 26.13.1 (plan Q17)', () => {
    const headers = readFileSync(join(root, 'public', '_headers'), 'utf8');
    expect(headers).toMatch(/^\/sw\.js\r?\n[ \t]+Cache-Control: no-cache\s*$/m);
    expect(readFileSync(join(root, '.node-version'), 'utf8').trim()).toBe('26.13.1');
  });

  it("§2.4: wrangler.jsonc serves dist as static assets with SPA fallback, and runs the Worker first only for /api/* (plan Q17)", () => {
    const raw = readFileSync(join(root, "wrangler.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const cfg = JSON.parse(raw) as { name: string; compatibility_date: string; main?: string; workers_dev?: boolean; assets: { directory: string; not_found_handling: string; run_worker_first?: string[] }; durable_objects?: { bindings: { name: string; class_name: string }[] }; migrations?: { tag: string; new_sqlite_classes: string[] }[] };
    expect(cfg.name).toBe("your-worker-name");
    expect(cfg.compatibility_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(cfg.workers_dev).toBe(true); // served at your-worker-name.<account>.workers.dev
    // Phase 4: a Worker script for /api/* only; everything else is still a plain static asset, so _headers applies to it.
    expect(cfg.main).toBe("src/server/worker/index.ts");
    expect(cfg.assets).toEqual({ directory: "./dist", not_found_handling: "single-page-application", run_worker_first: ["/api/*"] });
    // Both Durable Objects are SQLite-backed (the only kind Workers Free allows).
    expect(cfg.durable_objects?.bindings.map((b) => b.class_name).sort()).toEqual(["DirectoryDO", "RoomDO"]);
    expect(cfg.migrations).toEqual([{ tag: "v1", new_sqlite_classes: ["RoomDO", "DirectoryDO"] }]);
  });
});
