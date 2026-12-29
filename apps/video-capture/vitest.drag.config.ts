// The drag test needs a browser, so `pnpm check` doesn't run it: `pnpm test:drag` does.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/drag/*.browser.ts'],
    // Each file starts the Mini App on the same port.
    fileParallelism: false,
    maxConcurrency: 4,
    testTimeout: 30_000,
    hookTimeout: 90_000,
  },
});
