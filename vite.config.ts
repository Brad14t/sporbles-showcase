import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { MANIFEST, PRECACHE_GLOBS, PRECACHE_IGNORE } from './src/app/pwa/manifest.ts';
import { shortCommit } from './src/app/buildInfo.ts';

// 03 Settings shows the build (later.md, 2026-12-11): package.json version + short commit.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const commit = shortCommit(process.env, () => execSync('git rev-parse HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commit),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // updates wait until no game is on screen (src/app/pwa/updateGate.ts)
      injectRegister: false, // src/app/pwa/register.ts registers it (swUpdate.ts)
      manifest: MANIFEST,
      workbox: {
        globPatterns: PRECACHE_GLOBS,
        globIgnores: PRECACHE_IGNORE,
        // The server's API (phase-4-online §2.4) is never answered by the app shell.
        navigateFallbackDenylist: [/^\/api\//],
        // One-time hand-over from the Step 0 autoUpdate worker (public/sw-migrate.js).
        importScripts: ['sw-migrate.js'],
      },
    }),
  ],
});
