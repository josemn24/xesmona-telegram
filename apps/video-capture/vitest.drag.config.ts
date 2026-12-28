// The drag test needs a browser, so `pnpm check` doesn't run it: `pnpm test:drag` does.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/drag/*.browser.ts'],
    maxConcurrency: 4,
    testTimeout: 30_000,
    hookTimeout: 90_000,
  },
});
