// The competitive mode's clock tick (ADR 0019): every second the server asks the database to end
// on time the games nobody is looking at and to cancel the lobbies past their deadline. Each tick
// is also the server's heartbeat: a long gap since the last one is an outage, and the database
// moves the running clocks forward by it. The database measures the time; this only keeps asking.
// No Telegram calls: a game that ends queues its chat message through the render trigger, so a
// slow render can't delay a flag.
import type { TickCounts } from './store';

/**
 * How often the server ticks. Also `v_tick` in `compensate_clock_gap`
 * (supabase/schemas/70_competitive.sql): change both together.
 */
export const CLOCK_TICK_MS = 1_000;

export interface TickerOptions {
  periodMs?: number;
  /** Where to log; the console by default. */
  log?: Pick<Console, 'log' | 'error'>;
}

/**
 * Runs `tick` now and then every `periodMs`, never two at once: each run waits for the previous
 * one, less the time it took, so the cadence stays close to the period. Logs only what a tick
 * did, and a failing streak once, not every second while the database is down. Returns a
 * function that stops it and waits for the current run.
 */
export function startClockTicker(
  tick: () => Promise<TickCounts>,
  { periodMs = CLOCK_TICK_MS, log = console }: TickerOptions = {},
): () => Promise<void> {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();
  let failing = false;

  async function run() {
    try {
      const { flagged, cancelled, shifted } = await tick();
      if (failing) log.log('[clock] ticking again');
      failing = false;
      if (flagged + cancelled + shifted > 0) {
        log.log(`[clock] flagged ${flagged}, cancelled ${cancelled}, shifted ${shifted}`);
      }
    } catch (error) {
      if (!failing) log.error('[clock] tick failed; trying again every tick', error);
      failing = true;
    }
  }

  function schedule(delayMs: number) {
    if (stopped) return;
    timer = setTimeout(() => {
      const startedAt = Date.now();
      current = run().finally(() => {
        schedule(Math.max(0, periodMs - (Date.now() - startedAt)));
      });
    }, delayMs);
  }

  // At once: after a restart, the first tick compensates the outage before anyone moves.
  schedule(0);
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await current;
  };
}
