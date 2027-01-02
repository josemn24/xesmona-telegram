// The competitive mode's clock tick (ADR 0019): every second the server asks the database to end
// on time the games nobody is looking at and to cancel the lobbies past their deadline. Each tick
// is also the server's heartbeat: a long gap since the last one is an outage, and the database
// moves the running clocks forward by it. The database measures the time; this only keeps asking.
// No Telegram calls: a game that ends queues its chat message through the render trigger, so a
// slow render can't delay a flag. Where running out of time is a rule of the game (ADR 0024), the
// database leaves the timeout to the server: each tick applies the ones it lists.
import type { GameEngine, TurnState } from '@xesmona/games';
import type { Game } from './model';
import { clockTick, loadGame, turnStore, type TickCounts } from './store';
import { applyTimeout } from './turns';

/** What one tick did: the database's counts, and the timeouts the server applied. */
export interface TickReport extends Omit<TickCounts, 'timeoutsDue'> {
  /** Timeouts applied (ADR 0024). */
  timedOut: number;
}

/** The engine of a game type, for the timeouts a tick lists; undefined for an unknown type. */
export type EngineFor = (type: string) => GameEngine<TurnState, unknown, string> | undefined;

/**
 * How long one tick may spend on timeouts. Ticks never overlap, and a gap of over 5 s between
 * them reads as an outage that gives every competitive game time back (`compensate_clock_gap`),
 * so a burst of timeouts must not hold the next tick back that long.
 */
export const TIMEOUT_BUDGET_MS = 2_000;

/**
 * One tick: `clock_tick()`, then each timeout it lists, one at a time (ADR 0024), within
 * `budgetMs`. A timeout left over or that fails waits for the next tick, which lists it again
 * while its time is still up.
 */
export async function tickClocks(
  db: Parameters<typeof clockTick>[0],
  engineFor: EngineFor,
  log: Pick<Console, 'error'> = console,
  { budgetMs = TIMEOUT_BUDGET_MS, now = Date.now }: { budgetMs?: number; now?: () => number } = {},
): Promise<TickReport> {
  const { timeoutsDue, ...counts } = await clockTick(db);
  const deadline = now() + budgetMs;
  const store = turnStore(db);
  let timedOut = 0;
  for (const id of timeoutsDue) {
    if (now() >= deadline) break;
    try {
      const game = await loadGame(db, id);
      const engine = game && engineFor(game.gameType);
      if (!game || !engine) continue;
      // The store keeps states as the engine's JSON, so a game of this type has its State.
      if (await applyTimeout(store, engine, game as Game<TurnState>)) timedOut++;
    } catch (error) {
      log.error(`[clock] timeout of game ${id} failed; trying again next tick`, error);
    }
  }
  return { ...counts, timedOut };
}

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
  tick: () => Promise<TickReport>,
  { periodMs = CLOCK_TICK_MS, log = console }: TickerOptions = {},
): () => Promise<void> {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();
  let failing = false;

  async function run() {
    try {
      const { flagged, cancelled, shifted, timedOut } = await tick();
      if (failing) log.log('[clock] ticking again');
      failing = false;
      if (flagged + cancelled + shifted + timedOut > 0) {
        log.log(
          `[clock] flagged ${flagged}, cancelled ${cancelled}, shifted ${shifted}, timed out ${timedOut}`,
        );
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
