// The platform's edge as the player is told about it.
import { DEFAULTS, radiusAt, type Tuning } from '@xesmona/games/cap-sumo';

export interface Edge {
  radius: number;
  /** The radius after the next shrink; the same as `radius` when there are no more. */
  next: number;
  /** Shots until it shrinks, the coming one included; null when it won't. */
  until: number | null;
}

/** The edge once `shots` have been played. */
export function edgeAt(shots: number, tuning: Tuning = DEFAULTS): Edge {
  const radius = radiusAt(shots, tuning),
    next = radiusAt(shots + tuning.shrinkEvery, tuning);
  const until = next < radius ? tuning.shrinkEvery - (shots % tuning.shrinkEvery) : null;
  return { radius, next, until };
}

/** Each player has one shot or less before it shrinks. */
export const isSoon = ({ until }: Edge) => until !== null && until <= 2;

export function shrinkText({ until }: Edge): string | null {
  if (until === null) return null;
  return until === 1 ? 'Shrinks after this shot' : `Shrinks in ${until} shots`;
}
