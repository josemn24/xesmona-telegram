import { DEFAULTS, HOLES, type PlayedShot, type Tuning } from '@xesmona/games/cap-golf';
import { useEffect, useMemo, useState } from 'react';
import { Course } from './Course';
import { replay, sample } from './replay';

/**
 * Plays a shot on its hole. Mount it with a key of its own for each shot: a new object for the
 * same shot must not start it again.
 */
export function ShotReplay({
  shot,
  tuning = DEFAULTS,
  bot = false,
  onHoled,
  onDone,
}: {
  shot: PlayedShot;
  tuning?: Tuning;
  /** The bot's shot: its cap is highlighted first. */
  bot?: boolean;
  /** A cap drops into the hole. */
  onHoled?: (() => void) | undefined;
  onDone: () => void;
}) {
  const run = useMemo(() => replay(shot, tuning, bot), [shot, tuning, bot]);
  const [ms, setMs] = useState(0);
  const shown = sample(run, ms);
  const holed = run.drops.some((d) => d.into === 'hole' && ms >= d.at);
  useEffect(() => {
    const start = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      setMs(Math.max(0, now - start));
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [run]);
  useEffect(() => {
    if (holed) onHoled?.();
  }, [holed, onHoled]);
  useEffect(() => {
    if (shown.done) onDone();
  }, [shown.done, onDone]);
  return (
    <Course
      hole={HOLES[shot.hole]!}
      cup={tuning.cup}
      caps={shown.caps}
      dropping={shown.dropping}
      highlight={shown.highlight}
    />
  );
}
