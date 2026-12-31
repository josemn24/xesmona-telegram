import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Many of these tests play whole seeded games, all CPU. A busy CI runner takes ten times
    // as long as a laptop over them, so the default 5 s fails tests that are only slow.
    testTimeout: 30_000,
  },
});
