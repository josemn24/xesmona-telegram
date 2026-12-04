// Tests cover the pure modules only (status line, errors, later the Walls geometry), without a
// DOM. Kept apart from vite.config.ts so they don't load the React and Tailwind plugins.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
