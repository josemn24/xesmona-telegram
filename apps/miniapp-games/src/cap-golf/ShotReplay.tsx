import { DEFAULTS, type Hole, type PlayedShot, type Tuning } from '@xesmona/games/cap-golf';
import { useEffect, useMemo, useState } from 'react';
import type { Skins } from './ball';
import { Course } from './Course';
import { replay, sample } from './replay';

/**
 * Plays a shot. Mount it with a key of its own for each one: a new object for the same shot must
 * not start it again.
 */
export function ShotReplay({
  hole,
  shot,
  start,
  tuning = DEFAULTS,
  bot = false,
  onHoled,
  onDone,
}: {
  hole: Hole;
  shot: PlayedShot;
  /** How the balls lie before it. */
  start: Skins;
  tuning?: Tuning;
  /** The bot's shot: its cap is highlighted first. */
  bot?: boolean;
  /** A ball drops into the hole. */
  onHoled?: (() => void) | undefined;
  /** Told how it leaves the balls. */
  onDone: (skins: Skins) => void;
}) {
  const run = useMemo(
    () => replay(hole, shot, start, tuning, bot),
    [hole, shot, start, tuning, bot],
  );
  const [ms, setMs] = useState(0);
  const { done, skins, ...shown } = sample(run, ms);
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
    if (done) onDone(skins);
  }, [done, skins, onDone]);
  return <Course hole={hole} {...shown} skins={skins} cup={tuning.cup} />;
}
