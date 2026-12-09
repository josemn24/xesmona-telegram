// One player's clock in a competitive game (ADR 0019), counted down on this device from the last
// snapshot or broadcast. The running one is highlighted; under 20 s it turns red and under 10 s it
// shows tenths, with a light haptic each second on the viewer's own clock. When the running clock
// shows zero, it asks the server to end the game on time (`onZero`): only the server decides.
import type { Seat } from '@xesmona/games';
import { remainingMs, type ClockSnapshot } from '@xesmona/games/clock';
import { useEffect, useRef } from 'react';
import { clockTick } from '../../telegram';
import { clockTone, formatClock, isRunning, secondTicked, shouldFlag } from './logic';
import { useNow } from './useNow';

const TONES = {
  normal: '',
  low: 'text-red-500',
  critical: 'text-red-500',
} as const;

interface ClockProps {
  clock: ClockSnapshot;
  seat: Seat;
  name: string;
  /** The viewer's own clock: it ticks under 10 s. */
  mine: boolean;
  skewMs: () => number;
  onZero: () => void;
}

export function Clock({ clock, seat, name, mine, skewMs, onZero }: ClockProps) {
  // Only a clock that runs, or is about to (the start countdown), needs every frame.
  const now = useNow(clock.runningSeat === seat);
  const skew = skewMs();
  const ms = remainingMs(clock, seat, now, skew);
  const running = isRunning(clock, seat, now, skew);
  const tone = clockTone(ms);

  const previous = useRef(ms);
  useEffect(() => {
    if (mine && running && secondTicked(previous.current, ms)) clockTick();
    previous.current = ms;
  }, [mine, ms, running]);

  const atZero = running && shouldFlag(clock, now, skew);
  useEffect(() => {
    if (atZero) onZero();
  }, [atZero, onZero]);

  return (
    <div
      className={`flex items-center justify-between rounded-xl px-3 py-1.5 ${
        running ? 'bg-tg-surface-strong font-semibold' : 'bg-tg-surface text-tg-hint'
      }`}
      aria-label={`${name}'s clock`}
    >
      <span className="truncate text-sm">{name}</span>
      <span className={`font-mono text-xl tabular-nums ${TONES[tone]}`} role="timer">
        {formatClock(ms)}
      </span>
    </div>
  );
}
