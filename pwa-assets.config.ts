// Icon set from the master icon (phase-3-ui §2.3). Run: npx pwa-assets-generator
// The apple-touch icon and splash are used as exported, so the preset makes none.
import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { sizes: [512], padding: 0.3, resizeOptions: { background: '#1B2333' } },
    apple: { sizes: [] },
  },
  images: ['public/app-icon-1024.png'],
});
