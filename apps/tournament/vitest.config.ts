// Tests cover the pure modules only (rules, data, formatting), without a DOM. Kept apart from
// vite.config.ts so they don't load the React and Tailwind plugins.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
