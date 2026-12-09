// The *.db.test.ts suites share one local database, and the competitive mode's clock heartbeat
// (`clock_heartbeat`, ADR 0019) is global: a suite that simulates a server outage
// (games/clock.db.test.ts) makes the next competitive call in any other suite compensate it,
// moving that suite's clocks and deadlines and bumping its versions mid-test. So one test file at
// a time; the tests in a file already run in order.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
  },
});
