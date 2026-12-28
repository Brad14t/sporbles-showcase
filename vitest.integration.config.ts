// Not part of `npm test`: runs scripts/integration/*.itest.ts against a live server (BASE_URL, default wrangler dev).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['scripts/integration/*.itest.ts'], testTimeout: 90_000, fileParallelism: false },
});
