import { DEFAULTS, type State, type Tuning } from '@xesmona/games/cap-sumo';
import { useEffect, useMemo, useState } from 'react';
import { edgeAt } from './edge';
import { Platform } from './Platform';
import { replay, sample } from './replay';

/**
 * Plays a shot on the platform. Mount it with a key of its own for each shot: a new
 * object for the same shot must not start it again.
 */
export function ShotReplay({
  last,
  shots,
  tuning = DEFAULTS,
  flipped = false,
  bot = false,
  onFall,
  onDone,
}: {
  last: NonNullable<State['last']>;
  /** Shots played before this one. */
  shots: number;
  tuning?: Tuning;
  flipped?: boolean;
  /** The bot's shot: its cap is highlighted first. */
  bot?: boolean;
  /** The first cap goes over the edge. */
  onFall?: (() => void) | undefined;
  onDone: () => void;
}) {
  const run = useMemo(() => replay(last, shots, tuning, bot), [last, shots, tuning, bot]);
  const [ms, setMs] = useState(0);
  const shown = sample(run, ms);
  const fallen = run.falls.some((f) => ms >= f.at);
  useEffect(() => {
    const start = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      setMs(Math.max(0, now - start));
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [run]);
  useEffect(() => {
    if (fallen) onFall?.();
  }, [fallen, onFall]);
  useEffect(() => {
    if (shown.done) onDone();
  }, [shown.done, onDone]);
  const edge = edgeAt(shots, tuning);
  return (
    <Platform
      caps={shown.caps}
      radius={shown.radius}
      next={edge.next}
      soon={edge.until === 1}
      falling={shown.falling}
      highlight={shown.highlight}
      flipped={flipped}
    />
  );
}
