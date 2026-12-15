// The clock ticker's timing and logs, with fake timers and a fake tick. The tick itself
// (`clock_tick()`) is covered by clock.db.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startClockTicker, type TickReport } from './clock';

const NOTHING: TickReport = { flagged: 0, cancelled: 0, shifted: 0, timedOut: 0 };

describe('startClockTicker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const quiet = () => ({ log: vi.fn(), error: vi.fn() });

  it('ticks at once, then every period', async () => {
    const tick = vi.fn(() => Promise.resolve(NOTHING));
    const stop = startClockTicker(tick, { periodMs: 1_000, log: quiet() });
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(tick).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(tick).toHaveBeenCalledTimes(5);
    await stop();
  });

  it('never runs two ticks at once, and keeps the cadence after a slow one', async () => {
    let running = 0;
    let most = 0;
    const tick = vi.fn(async () => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      running--;
      return NOTHING;
    });
    const stop = startClockTicker(tick, { periodMs: 1_000, log: quiet() });
    // Each tick takes 2.5 s, longer than the period: the next one starts as it ends (0, 2.5 s,
    // 5 s, 7.5 s, give or take Node's 1 ms minimum timeout), never during it.
    await vi.advanceTimersByTimeAsync(2_510);
    expect(tick).toHaveBeenCalledTimes(2);
    expect(most).toBe(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(tick).toHaveBeenCalledTimes(4);
    expect(most).toBe(1);
    // A tick is under way: stopping waits for it.
    const stopping = stop();
    await vi.advanceTimersByTimeAsync(2_500);
    await stopping;
  });

  it('logs only ticks that did something', async () => {
    const log = quiet();
    const tick = vi
      .fn<() => Promise<TickReport>>()
      .mockResolvedValueOnce(NOTHING)
      .mockResolvedValueOnce({ flagged: 1, cancelled: 2, shifted: 0, timedOut: 3 })
      .mockResolvedValue(NOTHING);
    const stop = startClockTicker(tick, { periodMs: 1_000, log });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(log.log).toHaveBeenCalledTimes(1);
    expect(log.log).toHaveBeenCalledWith('[clock] flagged 1, cancelled 2, shifted 0, timed out 3');
    await stop();
  });

  it('logs a failing streak once, and its end', async () => {
    const log = quiet();
    const tick = vi
      .fn<() => Promise<TickReport>>()
      .mockRejectedValueOnce(new Error('database down'))
      .mockRejectedValueOnce(new Error('database down'))
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValue(NOTHING);
    const stop = startClockTicker(tick, { periodMs: 1_000, log });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(tick).toHaveBeenCalledTimes(5);
    expect(log.error).toHaveBeenCalledTimes(1);
    expect(log.log).toHaveBeenCalledTimes(1);
    expect(log.log).toHaveBeenCalledWith('[clock] ticking again');
    await stop();
  });

  it('stops after the current tick', async () => {
    let finish: (counts: TickReport) => void = () => undefined;
    const tick = vi.fn(
      () =>
        new Promise<TickReport>((resolve) => {
          finish = resolve;
        }),
    );
    const stop = startClockTicker(tick, { periodMs: 1_000, log: quiet() });
    await vi.advanceTimersByTimeAsync(0);
    expect(tick).toHaveBeenCalledTimes(1);

    let stopped = false;
    const stopping = stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    finish(NOTHING);
    await stopping;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(tick).toHaveBeenCalledTimes(1);
  });
});
