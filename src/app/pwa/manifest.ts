// Web app manifest and precache list (phase-3-ui §2.3). Used by vite.config.ts.
// Icons come from `npx pwa-assets-generator` (pwa-assets.config.ts).

export interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: 'any' | 'maskable';
}

/** Navy, the same for every theme: it matches the icon and splash (INDEX.md note 4). */
const NAVY = '#1B2333';

export const MANIFEST = {
  name: 'Sporbles',
  short_name: 'Sporbles',
  display: 'standalone',
  orientation: 'portrait',
  start_url: '/',
  scope: '/',
  background_color: NAVY,
  theme_color: NAVY,
  icons: [
    { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
    { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ] satisfies ManifestIcon[] as ManifestIcon[],
} as const;

/** The app shell, fonts, card/board/icon and elimination assets, so a local game works offline. */
export const PRECACHE_GLOBS = ['**/*.{js,css,html,woff2,png,svg,ico,webmanifest}'];

/** The 1024 master is only the icon generator's source. */
export const PRECACHE_IGNORE = ['**/app-icon-1024.png'];
