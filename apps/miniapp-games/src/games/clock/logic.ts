// How the competitive mode's clocks look and when they act (ADR 0019). Pure, so it is tested
// without a DOM: the components in this folder only call these with the current time.
import type { Seat } from '@xesmona/games';
import { remainingMs, type ClockSnapshot } from '@xesmona/games/clock';

/** Under this the clock turns red. */
export const LOW_MS = 20_000;
/** Under this it shows tenths, and the viewer's own running clock ticks every second. */
export const CRITICAL_MS = 10_000;

export type ClockTone = 'normal' | 'low' | 'critical';

export const clockTone = (ms: number): ClockTone =>
  ms < CRITICAL_MS ? 'critical' : ms < LOW_MS ? 'low' : 'normal';

/**
 * "4:59", or "0:09.4" under 10 s. Whole seconds round up, so a full clock shows its base and
 * "0:00" means the time is really up; tenths round down, as a clock that is running out should.
 */
export function formatClock(ms: number): string {
  const left = Math.max(0, ms);
  if (left < CRITICAL_MS) {
    const tenths = Math.floor(left / 100);
    return `0:0${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const seconds = Math.ceil(left / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "1:42": a lobby's or a countdown's time left, in whole seconds rounded up. */
export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Server time now, as this device sees it with its measured skew. */
export const serverNow = (clientNowMs: number, skewMs: number) => clientNowMs + skewMs;

/**
 * Whole seconds left of the 3 s start countdown, or 0 once the clock has started. A clock that
 * waits for a replay (ADR 0024) shows no countdown: the replay on the board says it.
 */
export function startCountdown(clock: ClockSnapshot, clientNowMs: number, skewMs: number): number {
  if (clock.since === null || clock.lobby !== null || clock.pause === 'replay') return 0;
  return Math.max(0, Math.ceil((clock.since - serverNow(clientNowMs, skewMs)) / 1000));
}

/** `seat`'s clock is running now: it's the running seat and the countdown is over. */
export function isRunning(
  clock: ClockSnapshot,
  seat: Seat,
  clientNowMs: number,
  skewMs: number,
): boolean {
  return (
    clock.runningSeat === seat &&
    clock.since !== null &&
    serverNow(clientNowMs, skewMs) >= clock.since
  );
}

/**
 * Milliseconds until `seat`'s clock starts, while it waits for the start countdown or a replay
 * (ADR 0024); 0 when it runs already, or isn't the one to run. The player can't move before.
 */
export function clockStartsInMs(
  clock: ClockSnapshot | null,
  seat: Seat | null,
  clientNowMs: number,
  skewMs: number,
): number {
  if (clock === null || seat === null || clock.runningSeat !== seat || clock.since === null) {
    return 0;
  }
  return Math.max(0, clock.since - serverNow(clientNowMs, skewMs));
}

/**
 * Milliseconds until `seat`'s clock shows zero, counting any wait before it starts; null when it
 * isn't the clock to run. 0 once it shows zero: the server hasn't answered yet (ADR 0024).
 */
export function clockEndsInMs(
  clock: ClockSnapshot | null,
  seat: Seat | null,
  clientNowMs: number,
  skewMs: number,
): number | null {
  if (clock === null || seat === null || clock.runningSeat !== seat || clock.since === null) {
    return null;
  }
  return Math.max(0, clock.since + clock.ms[seat] - serverNow(clientNowMs, skewMs));
}

/**
 * The running clock shows zero: time for the Mini App to ask the server to end the game on time.
 * The server decides with its own clock; this only says when asking makes sense.
 */
export function shouldFlag(clock: ClockSnapshot, clientNowMs: number, skewMs: number): boolean {
  const seat = clock.runningSeat;
  return (
    seat !== null &&
    isRunning(clock, seat, clientNowMs, skewMs) &&
    remainingMs(clock, seat, clientNowMs, skewMs) === 0
  );
}

/** The viewer's own clock crossed a whole second under 10 s: its haptic tick. */
export const secondTicked = (previousMs: number, ms: number) =>
  ms > 0 && ms < CRITICAL_MS && Math.ceil(previousMs / 1000) !== Math.ceil(ms / 1000);
